#!/usr/bin/env node
// 실호출 게이트 — 지하철 출구 번호를 실제 도보 경로로 다시 고르기(A85, spec `2026-12-08-a85-subway-exit-choice-design.md` §5).
// provider(`getTransitRouteWithExitReport`)를 그대로 태워 응답의 출구 번호와 판정 단계(① 카카오 문장 · ② 도보 거리 · ODsay 유지),
// 출구 판정 단계가 걸린 시간을 행마다 적는다. 기대 번호는 2026-12-08 실측값이다.
//
// 저장 응답(corpus): 공용 규약 `scripts/lib/odsay-corpus.mjs`. ODsay Flex는 호출당 과금이라 실호출은 반드시 `--out`으로 저장하고,
//   다시 돌릴 때는 `--from-corpus`로 돌린다. 카카오 호출(도보·출구 검색, 무료분 안)은 가로채지 않는다 — 오프라인에서도 실호출이다.
//
// 사용법: node scripts/verify-transit-exit-choice.mjs --out <dir> | --from-corpus <dir>
//   exit 0 = 통과 / 1 = 기대와 다름 또는 호출 불가 / 3 = 오프라인 corpus에 없는 요청(호출 0, 판정 불가) / 64 = 인자 오류
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { corpusArgsOrExit, openCorpus, storableOdsayBody } from "./lib/odsay-corpus.mjs";

const corpusArgs = corpusArgsOrExit(process.argv.slice(2));

try {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch { /* CI 등에서는 환경변수 직접 주입 */ }

const results = [];
function check(name, cond, detail) {
  results.push({ name, pass: Boolean(cond), detail });
  console.log(`${cond ? "PASS" : "FAIL"} — ${name}${detail ? ` (${detail})` : ""}`);
}

// 표본 좌표(spec §5). 등촌 출발지는 실측 자료의 길동 쪽 끝점이다(9호선으로 등촌에 내리는 경로를 받기 위해).
const GILDONG_SIDE = { lat: 37.53448686345178, lng: 127.14271234726625 };
const EOULLIM_PLAZA = { lat: 37.55314857720161, lng: 126.8612594174864 };
const GUUI_3DONG = { lat: 37.5379818127072, lng: 127.091961310777 };
const GURO_DIGITAL_SIDE = { lat: 37.45725314643252, lng: 126.89674921449215 };
const NEPAL_TOURISM = { lat: 37.5423133721244, lng: 126.948967771915 };
const SAMGAKJI_SIDE = { lat: 37.537328445140126, lng: 126.96771266640813 };
// 지하철 → 버스 환승 표본: 남산 위(지하철역이 없어 마지막 탈것이 버스다).
const NAMSAN_TOWER = { lat: 37.551169, lng: 126.988227 };

const workDir = mkdtempSync(join(tmpdir(), "exit-choice-gate-"));
const entryPath = join(workDir, "entry.ts");
const bundlePath = join(workDir, "odsay.mjs");
const stubPath = join(workDir, "next-cache-stub.mjs");
writeFileSync(stubPath, "export const unstable_cache = (fn) => fn;\n");
writeFileSync(
  entryPath,
  [
    `export { getTransitRouteWithExitReport } from ${JSON.stringify(resolve("src/lib/providers/odsay"))};`,
    `export { readOdsayError, isNoRouteError } from ${JSON.stringify(resolve("src/lib/providers/odsay-envelope"))};`,
  ].join("\n"),
);

/** 카카오 호출을 세고 도보 요청의 끝 좌표를 남긴다(가로채지 않고 통과). */
const kakao = { walk: 0, local: 0, walkEnds: [] };
function countKakao() {
  const inner = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname === "dapi.kakao.com") {
      if (url.pathname.includes("/routing/walk")) {
        kakao.walk++;
        kakao.walkEnds.push({ lat: Number(url.searchParams.get("end_y")), lng: Number(url.searchParams.get("end_x")) });
      } else kakao.local++;
    }
    return inner(input, init);
  };
}

const SOURCE = { kakao: "①", distance: "②", odsay: "ODsay" };

/** 출구 판정 내역을 구간 이름과 함께 한 줄씩. */
function describe(result, report) {
  const routes = result ? [result.recommended, ...result.alternatives] : [];
  const byKey = new Map(routes.map((r) => [r.routeKey, r]));
  return (report?.decisions ?? []).map((d) => {
    const leg = byKey.get(d.routeKey)?.legs[d.legIndex];
    const station = d.side === "alight" ? leg?.toName : leg?.fromName;
    return {
      ...d,
      station,
      line: leg?.lineName,
      text: `${d.routeKey} ${d.side === "alight" ? "하차" : "승차"} ${station}(${leg?.lineName}) ODsay ${d.odsayExit} → ${d.choice.exit} [${SOURCE[d.choice.source]}${d.choice.reason ? ` ${d.choice.reason}` : ""}]`,
    };
  });
}

async function run(label, getRoute, params) {
  const before = { walk: kakao.walk, local: kakao.local };
  const { result, exitReport } = await getRoute(params);
  const rows = describe(result, exitReport);
  const s = exitReport?.stats;
  console.log(`\n[${label}] 경로 ${result ? 1 + result.alternatives.length : 0}개, 출구 판정 ${s ? `${s.judged}건 · ①${s.kakao} · ②${s.distance} · ODsay ${s.odsay} · ${s.ms}ms` : "없음"}` +
    ` · 카카오 도보 ${kakao.walk - before.walk}건 · 카카오 장소 ${kakao.local - before.local}건`);
  for (const r of rows) console.log(`  ${r.text}`);
  return { result, exitReport, rows, kakaoCalls: kakao.walk - before.walk + kakao.local - before.local };
}

const sameCoord = (a, b) => Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6;

let corpus;
try {
  execFileSync(
    "npx",
    ["esbuild", entryPath, "--bundle", "--format=esm", "--platform=node", `--alias:next/cache=${stubPath}`, `--outfile=${bundlePath}`],
    { stdio: "pipe" },
  );
  const { getTransitRouteWithExitReport: getRoute, readOdsayError, isNoRouteError } = await import(bundlePath);
  corpus = openCorpus({ ...corpusArgs, shouldStore: storableOdsayBody({ readOdsayError, isNoRouteError }) });
  corpus.installFetch();
  countKakao();

  // 1. 등촌역 하차 → 어울림플라자
  const dc = await run("등촌 하차", getRoute, { origin: GILDONG_SIDE, dest: EOULLIM_PLAZA, includeStops: true, exitChoice: true });
  const dcRows = dc.rows.filter((r) => r.side === "alight" && r.station === "등촌");
  check("등촌 하차 출구 1(ODsay 8)", dcRows.length > 0 && dcRows.every((r) => r.choice.exit === "1"),
    dcRows.map((r) => `${r.odsayExit}→${r.choice.exit}[${SOURCE[r.choice.source]}]`).join(", ") || "등촌 하차 없음");

  // 2. 구의역 승차
  const gu = await run("구의 승차", getRoute, { origin: GUUI_3DONG, dest: GURO_DIGITAL_SIDE, includeStops: true, exitChoice: true });
  const guRows = gu.rows.filter((r) => r.side === "board" && r.station === "구의");
  check("구의 승차 출구 2(ODsay 3)", guRows.length > 0 && guRows.every((r) => r.choice.exit === "2"),
    guRows.map((r) => `${r.odsayExit}→${r.choice.exit}[${SOURCE[r.choice.source]}]`).join(", ") || "구의 승차 없음");

  // 3. 공덕역 승차 — 노선 무관 1
  const gd = await run("공덕 승차", getRoute, { origin: NEPAL_TOURISM, dest: SAMGAKJI_SIDE, includeStops: true, exitChoice: true });
  const gdRows = gd.rows.filter((r) => r.side === "board" && r.station === "공덕");
  check("공덕 승차 어느 노선이든 1(ODsay 8)", gdRows.length > 0 && gdRows.every((r) => r.choice.exit === "1"),
    gdRows.map((r) => `${r.line} ${r.odsayExit}→${r.choice.exit}[${SOURCE[r.choice.source]}]`).join(", ") || "공덕 승차 없음");
  for (const r of gdRows.filter((x) => !/6호선/.test(x.line ?? ""))) {
    console.log(`  (공덕 ${r.line}: ${SOURCE[r.choice.source]}로 정해짐)`);
  }

  // 4. 등촌 지하철만
  const ds = await run("등촌 지하철만", getRoute, { origin: GILDONG_SIDE, dest: EOULLIM_PLAZA, includeStops: true, modeAxis: "subwayOnly", exitChoice: true });
  const dsRows = ds.rows.filter((r) => r.side === "alight" && r.station === "등촌");
  check("지하철만(pathType=1) 등촌 하차 출구 1", dsRows.length > 0 && dsRows.every((r) => r.choice.exit === "1"),
    dsRows.map((r) => `${r.routeKey} ${r.odsayExit}→${r.choice.exit}[${SOURCE[r.choice.source]}]`).join(", ") || "등촌 하차 없음");

  // 5. 지하철 → 버스 환승
  const walkStart = kakao.walkEnds.length;
  const sb = await run("지하철→버스", getRoute, { origin: GUUI_3DONG, dest: NAMSAN_TOWER, includeStops: true, exitChoice: true });
  const sbWalkEnds = kakao.walkEnds.slice(walkStart);
  const sbRoutes = sb.result ? [sb.result.recommended, ...sb.result.alternatives] : [];
  const toBus = [];
  for (const route of sbRoutes) {
    route.legs.forEach((leg, i) => {
      if (leg.mode !== "subway" || !leg.exit?.alight) return;
      const next = route.legs.slice(i + 1).find((l) => l.mode !== "walk");
      if (next?.mode === "bus") toBus.push({ route, i, leg, bus: next });
    });
  }
  check("지하철→버스 경로가 있고 하차 출구가 실린다", toBus.length > 0, `${toBus.length}구간`);
  const busEndpointUsed = toBus.some(({ bus }) => {
    const first = bus.stops?.[0];
    return first && sbWalkEnds.some((e) => sameCoord(e, first));
  });
  // 하차 판정의 ① 조회는 역 → 끝점이다. 끝점이 버스 정류장이면 도보 요청의 끝 좌표가 버스 첫 정류 좌표와 같다.
  check("지하철→버스 하차 출구의 끝점이 버스 정류장이다", busEndpointUsed,
    toBus.map(({ bus }) => `${bus.fromName}`).join(", "));
  const transferExit = sbRoutes.concat(
    ...[dc, gu, gd, ds].map((x) => (x.result ? [x.result.recommended, ...x.result.alternatives] : [])),
  ).some((route) =>
    route.legs.some((leg, i) => {
      const next = route.legs[i + 1];
      return leg.mode === "subway" && next?.mode === "subway" && (leg.exit?.alight || next.exit?.board);
    }),
  );
  check("환승역 안 구간(지하철 → 지하철, 0m 통로)에는 출구 없음", !transferExit);

  // 6. includeStops 없는 요청 — 라우트는 includeStops=1일 때만 exitChoice를 켠다. ODsay URL이 1번과 같아 corpus를 탄다.
  const plain = await run("includeStops 없음", getRoute, { origin: GILDONG_SIDE, dest: EOULLIM_PLAZA, exitChoice: false });
  const plainRoutes = plain.result ? [plain.result.recommended, ...plain.result.alternatives] : [];
  check("includeStops 없는 요청: 출구 키 없음, 카카오 호출 0",
    plainRoutes.length > 0 && !JSON.stringify(plainRoutes).includes('"exit"') && plain.kakaoCalls === 0 && plain.exitReport === null,
    `경로 ${plainRoutes.length}, 카카오 ${plain.kakaoCalls}`);
} catch (e) {
  check("provider 실호출", false, String(e?.stack ?? e).slice(0, 400));
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

if (corpus) {
  console.log(`\n카카오 도보 ${kakao.walk}건 · 카카오 장소 ${kakao.local}건`);
  console.log(corpus.summary());
  corpus.exitIfMissed();
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length > 0 ? 1 : 0);
