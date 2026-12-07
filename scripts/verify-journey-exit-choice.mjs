#!/usr/bin/env node
// 실호출 게이트 — 복합 경로(`journey`)의 지하철 출구 판정(A85, spec `2026-12-08-a85-subway-exit-choice-design.md` §10.4).
// `getJourney`를 실제 provider(`journeyDeps`)로 태워, 승차만 지정한 복합 경로에서 떼고 남는 하차 출구가 다시 골라지는지
// (등촌 하차 1, ODsay 8)와 떼일 승차 출구에 카카오 도보를 쓰지 않는지를 본다. 비교할 ODsay 값은 같은 후보 조회를
// 저장 응답으로 다시 읽어 얻는다(추가 과금 없음).
//
// 저장 응답(corpus): 공용 규약 `scripts/lib/odsay-corpus.mjs`. ODsay Flex는 호출당 과금이라 실호출은 `--out`으로 저장하고
//   다시 돌릴 때는 `--from-corpus`. 실호출 ODsay는 `ODSAY_CAP`에서 멈춘다. 카카오(도보·장소, 무료분 안)는 가로채지 않는다.
//   Tmap(택시 앞 구간)은 실호출 모드에서만 실제로 부르고 센다. 오프라인에서는 택시 시간을 고정값으로 바꾼다(출구 판정과 무관).
//
// 사용법: node scripts/verify-journey-exit-choice.mjs --out <dir> | --from-corpus <dir>
//   exit 0 = 통과 / 1 = 기대와 다름 또는 호출 불가 / 3 = 오프라인 corpus에 없는 요청(호출 0, 판정 불가) / 64 = 인자 오류
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { corpusArgsOrExit, openCorpus, ODSAY_HOST, storableOdsayBody } from "./lib/odsay-corpus.mjs";

const ODSAY_CAP = 5;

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

// 표본(공공 지점): 출발 국회의사당, 승차 국회의사당역(9호선), 도착 서울시 어울림플라자. 좌표는 카카오 키워드 1순위(2026-12-08).
const NATIONAL_ASSEMBLY = { lat: 37.53190827313679, lng: 126.91416237338858 };
const ASSEMBLY_STATION = { name: "국회의사당역", coord: { lat: 37.5281465047706, lng: 126.91783895106 }, line: "수도권9호선" };
const EOULLIM_PLAZA = { lat: 37.55314857720161, lng: 126.8612594174864 };

const workDir = mkdtempSync(join(tmpdir(), "journey-exit-choice-gate-"));
const entryPath = join(workDir, "entry.ts");
const bundlePath = join(workDir, "journey.mjs");
const stubPath = join(workDir, "next-cache-stub.mjs");
writeFileSync(stubPath, "export const unstable_cache = (fn) => fn;\n");
writeFileSync(
  entryPath,
  [
    `export { getJourney, journeyDeps } from ${JSON.stringify(resolve("src/lib/journey/assemble"))};`,
    `export { getTransitCandidates } from ${JSON.stringify(resolve("src/lib/providers/odsay"))};`,
    `export { readOdsayError, isNoRouteError } from ${JSON.stringify(resolve("src/lib/providers/odsay-envelope"))};`,
  ].join("\n"),
);

/** ODsay 실호출 상한·카카오·Tmap 호출 수. 카카오 도보 요청의 끝 좌표를 남긴다(승차 출구 판정 여부를 가린다). */
const calls = { odsayLive: 0, walk: 0, local: 0, tmap: 0, walkEnds: [] };
function countCalls() {
  const inner = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname === ODSAY_HOST) {
      // corpus가 저장본이 없을 때만 여기로 온다(= 과금 호출).
      if (calls.odsayLive >= ODSAY_CAP) throw new Error(`ODsay 실호출 상한 ${ODSAY_CAP} 도달 — 멈추고 보고한다`);
      calls.odsayLive++;
    } else if (url.hostname === "dapi.kakao.com") {
      if (url.pathname.includes("/routing/walk")) {
        calls.walk++;
        calls.walkEnds.push({ lat: Number(url.searchParams.get("end_y")), lng: Number(url.searchParams.get("end_x")) });
      } else calls.local++;
    } else if (url.hostname.endsWith("openapi.sk.com")) calls.tmap++;
    return inner(input, init);
  };
}

const sameCoord = (a, b) => Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6;
const vehicles = (route) => route.legs.filter((l) => l.mode !== "walk");
const legSig = (l) => `${l.mode}|${l.lineName}|${l.fromName}|${l.toName}`;

let corpus;
try {
  execFileSync(
    "npx",
    ["esbuild", entryPath, "--bundle", "--format=esm", "--platform=node", `--alias:next/cache=${stubPath}`, `--outfile=${bundlePath}`],
    { stdio: "pipe" },
  );
  const { getJourney, journeyDeps, getTransitCandidates, readOdsayError, isNoRouteError } = await import(bundlePath);
  countCalls();
  corpus = openCorpus({ ...corpusArgs, shouldStore: storableOdsayBody({ readOdsayError, isNoRouteError }) });
  corpus.installFetch();

  // 출구 판정 로그 한 줄(`[journey-exit]`)을 받아 적는다.
  const exitLogs = [];
  const info = console.info;
  console.info = (...args) => {
    if (String(args[0]).startsWith("[journey-exit]")) exitLogs.push(String(args[0]));
    info(...args);
  };

  const deps = corpusArgs.offline
    ? {
        ...journeyDeps,
        car: async () => ({ distanceMeters: 1000, durationSeconds: 300, taxiFare: 4800, tollFare: 0, guides: [], provider: "tmap" }),
      }
    : journeyDeps;
  const req = { from: NATIONAL_ASSEMBLY, to: EOULLIM_PLAZA, board: ASSEMBLY_STATION };
  let reservedCost = null;
  const startedAt = Date.now();
  const out = await getJourney(req, deps, (cost) => {
    reservedCost = cost;
    return "ok";
  });
  const elapsed = Date.now() - startedAt;
  if (out.kind !== "ok") throw new Error(`복합 경로 결과 ${out.kind}`);
  const { variants } = out.result;

  // 같은 후보 조회(저장 응답 재생)에서 ODsay 원래 값을 읽는다. 지하철만 후보는 routeKey 접두가 `s`다.
  const odsayRoutes = new Map();
  for (const modeAxis of [undefined, "subwayOnly"]) {
    const prefix = modeAxis ? "s" : "p";
    if (!variants.some((v) => v.transit.routeKey.startsWith(prefix))) continue;
    const c = await getTransitCandidates({ origin: ASSEMBLY_STATION.coord, dest: EOULLIM_PLAZA, includeStops: true, ...(modeAxis ? { modeAxis } : {}) });
    for (const r of c?.ranked ?? []) odsayRoutes.set(r.routeKey, r);
  }

  console.log(`\n[국회의사당 승차 → 어울림플라자] 변형 ${variants.length}개, 조회 ${elapsed}ms, Tmap 예약 ${reservedCost}`);
  for (const line of exitLogs) console.log(`  ${line}`);
  const dcRows = [];
  for (const v of variants) {
    const original = odsayRoutes.get(v.transit.routeKey);
    const originalBySig = new Map((original ? vehicles(original) : []).map((l) => [legSig(l), l]));
    console.log(`  ${v.kind} ${v.transit.routeKey}: ${vehicles(v.transit).map((l) => `${l.lineName} ${l.fromName}→${l.toName}`).join(", ")}`);
    for (const leg of vehicles(v.transit)) {
      const before = originalBySig.get(legSig(leg))?.exit;
      if (!before && !leg.exit) continue;
      console.log(`    ${leg.fromName}→${leg.toName} 출구 ODsay ${JSON.stringify(before ?? null)} → ${JSON.stringify(leg.exit ?? null)}`);
      if (leg.mode === "subway" && leg.toName === "등촌" && before?.alight) dcRows.push({ v, before: before.alight, after: leg.exit?.alight });
    }
  }

  check("등촌 하차 출구 1(ODsay 8)", dcRows.length > 0 && dcRows.every((r) => r.after === "1"),
    dcRows.map((r) => `${r.v.kind} ${r.before}→${r.after}`).join(", ") || "등촌 하차 없음");

  const boardStops = variants.flatMap((v) => (v.boardStation ? [v.boardStation.coord] : []));
  const boardJudged = calls.walkEnds.filter((e) => boardStops.some((s) => sameCoord(e, s))).length;
  const boardExitLeft = variants.filter((v) => vehicles(v.transit)[0]?.exit?.board !== undefined).length;
  check("떼일 승차 출구는 판정하지 않는다(승차역으로 가는 카카오 도보 0, 첫 탈것 승차 출구 없음)",
    boardJudged === 0 && boardExitLeft === 0, `도보 ${boardJudged}건, 남은 승차 출구 ${boardExitLeft}`);
} catch (e) {
  check("provider 실호출", false, String(e?.stack ?? e).slice(0, 400));
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

if (corpus) {
  console.log(`\nODsay 실호출 ${calls.odsayLive}건(상한 ${ODSAY_CAP}) · 카카오 도보 ${calls.walk}건 · 카카오 장소 ${calls.local}건 · Tmap ${calls.tmap}건`);
  console.log(corpus.summary());
  corpus.exitIfMissed();
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length > 0 ? 1 : 0);
