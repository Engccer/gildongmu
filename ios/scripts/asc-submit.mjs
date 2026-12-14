/**
 * App Store Connect 제출 자동화 (REST API).
 *
 * 브라우저 로그인 없이 버전 생성 → 릴리스 노트 입력 → 빌드 연결 → 심사 제출까지
 * 수행한다. 종전 절차는 ASC 웹 폼을 JS 네이티브 setter로 조작해야 했고(React가
 * 프로그래매틱 입력을 되돌린다), 세션이 만료되면 사람이 로그인해야 멈췄다.
 *
 * ## 사전 준비 (1회, 위원장 직접)
 *
 * ASC > Users and Access > Integrations > App Store Connect API > Team Keys >
 * Generate API Key. 권한은 **App Manager** 이상.
 *   - 내려받은 `AuthKey_XXXXXXXXXX.p8`를 `~/.appstoreconnect/private_keys/`에 둔다
 *     (파일명 그대로. 이 경로는 xcodebuild·altool도 자동으로 찾는다).
 *   - Key ID(10자)와 Issuer ID(UUID)를 아래 env로 넘긴다.
 * ⚠ .p8는 재다운로드가 불가능하다. 분실하면 키를 폐기하고 새로 만들어야 한다.
 *
 * ## 사용
 *
 *   export ASC_KEY_ID=XXXXXXXXXX ASC_ISSUER_ID=xxxxxxxx-xxxx-...
 *   node ios/scripts/asc-submit.mjs --version 1.3 --build 9 \
 *     --notes-ko docs/appstore/notes/1.3-ko.txt \
 *     --notes-en docs/appstore/notes/1.3-en.txt \
 *     [--review-notes docs/appstore/notes/1.3-review.txt]
 *
 * `--review-notes`는 심사 노트(App Review Information > Notes)를 그 파일 내용으로
 * 맞춘다. ASC가 직전 버전 값을 승계하므로 대개 필요 없고, 심사에 설명할 내용이
 * 늘어나는 버전에서만 준다(정본 `docs/appstore/1.0-submission-draft.md` §9).
 *
 * 기본은 **드라이런**이다(무엇을 바꿀지만 출력). 실제 반영은 `--apply`,
 * 심사 제출까지는 `--apply --submit`. 제출은 되돌리기 어려우므로 두 플래그를
 * 분리했다 — `--apply`만으로는 초안까지만 만들어지고 제출되지 않는다.
 */
import { execFileSync } from "node:child_process";
import { createSign } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BUNDLE_ID = "space.dodoplanet.gildongmu";
const BASE = "https://api.appstoreconnect.apple.com/v1";
const PLATFORM = "IOS";
/** ko는 ASC에서 `ko`, 영어는 `en-US`. 웹 로케일 코드와 다르니 여기서 못 박는다. */
const LOCALES = { ko: "ko", en: "en-US" };

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")
    ? process.argv[i + 1]
    : fallback;
}
const has = (name) => process.argv.includes(`--${name}`);

const APPLY = has("apply");
const SUBMIT = has("submit");
const CHECK = has("check");

const KEY_DIR = join(homedir(), ".appstoreconnect", "private_keys");

/**
 * 자격 증명 해석. env가 우선이고, 없으면 저장소 `.env.local`(gitignore 대상)을
 * 읽는다 — 매번 export하지 않게 하려는 것이고, 이 파일은 이미 다른 키들이
 * 사는 곳이라 새 관리 지점을 만들지 않는다.
 *
 * Key ID는 파일명(`AuthKey_XXXXXXXXXX.p8`)에서 유일하게 유도되므로, 키가
 * 한 개뿐이면 `ASC_KEY_ID`도 생략할 수 있다. 사람이 옮겨 적을 값을 줄이면
 * 오타로 실패하는 경로가 그만큼 줄어든다.
 */
function credentials() {
  const env = { ...process.env };
  const local = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), ".env.local");
  if (existsSync(local)) {
    for (const line of readFileSync(local, "utf8").split("\n")) {
      const m = /^(ASC_KEY_ID|ASC_ISSUER_ID|ASC_KEY_PATH)=(.+)$/.exec(line.trim());
      // 값을 감싼 따옴표는 벗긴다(`vercel env pull`이 모든 값을 큰따옴표로 감싸 쓴다. 안 벗기면 Key ID가 `"XXXX"`가 되어
      // .p8 파일을 못 찾고 「자격 증명이 준비되지 않았다」로 끝난다, 2026-12-15 실측).
      if (m && !env[m[1]]) env[m[1]] = m[2].trim().replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  let keyId = env.ASC_KEY_ID;
  let keyPath = env.ASC_KEY_PATH;
  if (!keyPath && existsSync(KEY_DIR)) {
    const keys = readdirSync(KEY_DIR).filter((f) => /^AuthKey_.+\.p8$/.test(f));
    if (!keyId && keys.length === 1) keyId = keys[0].slice(8, -3);
    if (keyId) {
      const guess = join(KEY_DIR, `AuthKey_${keyId}.p8`);
      if (existsSync(guess)) keyPath = guess;
    }
  }
  return { keyId, issuerId: env.ASC_ISSUER_ID, keyPath, keysSeen: existsSync(KEY_DIR) ? readdirSync(KEY_DIR).filter((f) => f.endsWith(".p8")) : [] };
}

/** ES256 JWT. Node의 `ieee-p1363` 인코딩이 JOSE 형식과 같아 DER 변환이 불필요하다. */
function makeToken(keyId, issuerId, privateKey, nowSec) {
  const b64 = (o) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");
  const header = b64({ alg: "ES256", kid: keyId, typ: "JWT" });
  // exp는 20분 이내여야 한다(Apple 제약). 여유를 두고 15분.
  const payload = b64({
    iss: issuerId,
    iat: nowSec,
    exp: nowSec + 15 * 60,
    aud: "appstoreconnect-v1",
  });
  const signer = createSign("SHA256");
  signer.update(`${header}.${payload}`);
  const sig = signer.sign({ key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${sig.toString("base64url")}`;
}

let TOKEN;
async function api(method, path, body) {
  const res = await fetch(path.startsWith("http") ? path : `${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (res.status === 204) return null;
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // ASC가 JSON이 아닌 본문을 주면 원문을 보여 준다(원인 없는 SyntaxError 방지).
    throw new Error(`${method} ${path} → 비-JSON 응답 ${res.status}: ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    const detail = json?.errors?.map((e) => `${e.title}: ${e.detail}`).join(" / ") ?? text.slice(0, 300);
    throw new Error(`${method} ${path} → ${res.status} ${detail}`);
  }
  return json;
}

function step(msg) {
  console.log(`  ${APPLY ? "▶" : "·"} ${msg}`);
}

/** 자격 증명이 준비됐는지 사람이 읽을 수 있게 진단한다(무엇이 없는지까지). */
function setupHelp({ keyId, issuerId, keyPath, keysSeen }) {
  const lines = ["자격 증명이 준비되지 않았다.", ""];
  lines.push(`  .p8 위치   ${KEY_DIR}`);
  lines.push(`  발견된 키  ${keysSeen.length ? keysSeen.join(", ") : "(없음)"}`);
  lines.push(`  Key ID     ${keyId ?? "(미설정)"}`);
  lines.push(`  Issuer ID  ${issuerId ?? "(미설정)"}`);
  if (!keysSeen.length) {
    lines.push("", "① ASC > Users and Access > Integrations > App Store Connect API >");
    lines.push("   Team Keys > Generate API Key (권한 App Manager 이상)");
    lines.push(`② 내려받은 AuthKey_*.p8를 ${KEY_DIR}/ 에 둔다 (.p8는 재다운로드 불가)`);
  }
  if (!issuerId) {
    lines.push("", "③ 저장소 .env.local에 아래 한 줄을 추가한다(Key ID는 파일명에서 자동 인식):");
    lines.push("   ASC_ISSUER_ID=<ASC의 Issuer ID(UUID)>");
  }
  lines.push("", "준비되면 검증: node ios/scripts/asc-submit.mjs --check");
  return lines.join("\n");
}

/**
 * 산출물 Info.plist 사전 점검 (spec §7.2). 백그라운드 모드·권한 문구가 빠진 채로
 * 나가면 빌드는 성공하고 전경에서도 정상인데 화면을 끄면 안내가 죽는다 — 제출
 * 직전이 그것을 잡는 마지막 관문이다. 실패하면 throw되어 제출이 멈춘다.
 */
function checkReleaseArtifact() {
  step("산출물 Info.plist 사전 점검");
  const script = join(dirname(fileURLToPath(import.meta.url)), "check-release-artifact.mjs");
  // ⚠ 버전·빌드를 반드시 넘긴다. 안 넘기면 검사가 "가장 최근 아카이브"를 고르는데
  // 그것이 지금 올린 빌드라는 보장이 없어, 낡은 산출물을 보고 통과를 내줄 수 있다.
  // 통과가 무엇을 보증하는지 불분명해지면 이 관문은 없는 것과 같다.
  const args = [script];
  const version = arg("version");
  const build = arg("build");
  if (version) args.push("--expect-version", version);
  if (build) args.push("--expect-build", build);
  try {
    execFileSync(process.execPath, args, { stdio: "inherit" });
  } catch {
    // 실패 내역은 위 stdio로 이미 나왔다. 여기서 되풀이하면 노이즈만 된다.
    throw new Error("산출물 점검에서 막혔다. 위 항목을 고치고 Release로 다시 아카이브하라.");
  }
}

async function main() {
  // ASC를 건드리기 전에 막아야 하므로 자격 증명보다 앞이다. 실제 제출 경로에서만
  // 돌린다 — `--check`나 드라이런은 아카이브가 없을 수 있다.
  if (APPLY && SUBMIT) checkReleaseArtifact();

  const cred = credentials();
  if (!cred.keyId || !cred.issuerId || !cred.keyPath) {
    throw new Error(setupHelp(cred));
  }
  TOKEN = makeToken(cred.keyId, cred.issuerId, readFileSync(cred.keyPath, "utf8"), Math.floor(Date.now() / 1000));

  if (CHECK) {
    const app = (await api("GET", `/apps?filter[bundleId]=${BUNDLE_ID}`)).data[0];
    if (!app) throw new Error(`인증은 됐으나 앱을 못 찾음: ${BUNDLE_ID} (키 권한 확인)`);
    const vs = (await api("GET", `/apps/${app.id}/appStoreVersions?limit=3`)).data;
    const bs = (await api("GET", `/builds?filter[app]=${app.id}&limit=3`)).data;
    console.log(`\n인증 성공 — ${app.attributes.name} (${app.id})`);
    console.log(`  키       ${cred.keyId} (${cred.keyPath})`);
    console.log(`  최근 버전 ${vs.map((v) => `${v.attributes.versionString} ${v.attributes.appStoreState}`).join(" · ")}`);
    console.log(`  최근 빌드 ${bs.map((b) => `${b.attributes.version} ${b.attributes.processingState}`).join(" · ")}\n`);
    return;
  }

  // 심사 취소(`--cancel-review 1.19 [--apply]`). 대기·진행 중인 review submission 가운데
  // 그 버전을 담은 것만 `canceled: true`로 닫는다. 버전을 지우지는 않으므로 같은 빌드로
  // 다시 제출할 수 있다. 기본은 드라이런이다.
  const cancelVersion = arg("cancel-review");
  if (cancelVersion) {
    const app = (await api("GET", `/apps?filter[bundleId]=${BUNDLE_ID}`)).data[0];
    if (!app) throw new Error(`앱을 찾지 못함: ${BUNDLE_ID}`);
    const states = "READY_FOR_REVIEW,WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES";
    const subs = (
      await api("GET", `/reviewSubmissions?filter[app]=${app.id}&filter[state]=${states}&limit=10`)
    ).data;
    let target = null;
    for (const s of subs) {
      const items = (await api("GET", `/reviewSubmissions/${s.id}/items?include=appStoreVersion`)).included ?? [];
      if (items.some((i) => i.type === "appStoreVersions" && i.attributes.versionString === cancelVersion)) {
        target = s;
        break;
      }
    }
    if (!target) throw new Error(`버전 ${cancelVersion}을 담은 대기·진행 중 심사 제출이 없다(상태 ${states})`);
    console.log(`\n[${APPLY ? "APPLY" : "DRY RUN"}] 심사 취소 — 제출 ${target.id} (${target.attributes.state}, 버전 ${cancelVersion})\n`);
    step("reviewSubmission canceled: true");
    if (APPLY) {
      await api("PATCH", `/reviewSubmissions/${target.id}`, {
        data: { type: "reviewSubmissions", id: target.id, attributes: { canceled: true } },
      });
      const v = (
        await api("GET", `/apps/${app.id}/appStoreVersions?filter[versionString]=${cancelVersion}&limit=1`)
      ).data[0];
      console.log(`  취소 완료. 버전 ${cancelVersion} 상태: ${v?.attributes.appStoreState}`);
    }
    return;
  }

  const version = arg("version");
  const buildNumber = arg("build");
  if (!version || !buildNumber) {
    throw new Error(
      "사용법: --check | --version 1.3 --build 9 [--notes-ko FILE --notes-en FILE] [--review-notes FILE] [--apply [--submit]]",
    );
  }

  const notes = {};
  for (const [k, file] of [["ko", arg("notes-ko")], ["en", arg("notes-en")]]) {
    if (file) notes[k] = readFileSync(file, "utf8").trim();
  }

  console.log(`\n[${APPLY ? (SUBMIT ? "APPLY+SUBMIT" : "APPLY") : "DRY RUN"}] 버전 ${version} / 빌드 ${buildNumber}\n`);

  const app = (await api("GET", `/apps?filter[bundleId]=${BUNDLE_ID}`)).data[0];
  if (!app) throw new Error(`앱을 찾지 못함: ${BUNDLE_ID}`);
  console.log(`앱: ${app.attributes.name} (${app.id})`);

  // 1) 버전 초안 확보
  const existing = (
    await api("GET", `/apps/${app.id}/appStoreVersions?filter[versionString]=${version}&limit=1`)
  ).data[0];
  let versionId = existing?.id;
  if (existing) {
    console.log(`버전 ${version} 이미 존재 (${existing.attributes.appStoreState})`);
  } else {
    step(`버전 ${version} 생성`);
    if (APPLY) {
      const created = await api("POST", "/appStoreVersions", {
        data: {
          type: "appStoreVersions",
          attributes: { platform: PLATFORM, versionString: version },
          relationships: { app: { data: { type: "apps", id: app.id } } },
        },
      });
      versionId = created.data.id;
    }
  }

  /**
   * 직전 버전의 프로모션 텍스트. ASC는 새 버전 초안에 이 값을 승계하지 않아
   * 1.1~1.4가 네 번 연속 빈 값이었고 매번 사람이 손으로 복사했다(BACKLOG D9).
   * 조회는 한 번만 하고 로케일별로 캐시한다.
   */
  let priorPromo = null;
  async function inheritedPromotionalText(locale) {
    if (priorPromo === null) {
      priorPromo = {};
      const wanted = Object.values(LOCALES);
      const prior = (await api("GET", `/apps/${app.id}/appStoreVersions?limit=5`)).data.filter(
        (v) => v.id !== versionId,
      );
      for (const v of prior) {
        const locs = (await api("GET", `/appStoreVersions/${v.id}/appStoreVersionLocalizations`)).data;
        for (const l of locs) {
          const text = l.attributes.promotionalText;
          if (text && !priorPromo[l.attributes.locale]) priorPromo[l.attributes.locale] = text;
        }
        if (wanted.every((w) => priorPromo[w])) break;
      }
    }
    return priorPromo[locale] ?? null;
  }

  // 2) 릴리스 노트. whatsNew 외에는 건드리지 않되, **비어 있는** 프로모션 텍스트만
  //    직전 버전 값으로 채운다 — "값이 있으면 손대지 않는다"는 조건이 빈 값
  //    덮어쓰기 사고를 막고, 비운 채 제출하면 스토어에서 그 줄이 사라진다.
  if (versionId && Object.keys(notes).length) {
    const locs = (await api("GET", `/appStoreVersions/${versionId}/appStoreVersionLocalizations`)).data;
    for (const [key, text] of Object.entries(notes)) {
      const want = LOCALES[key];
      const loc = locs.find((l) => l.attributes.locale === want);
      if (!loc) {
        console.log(`  ⚠ 로케일 ${want} 없음 — 건너뜀(ASC에서 먼저 추가할 것)`);
        continue;
      }
      const promo = loc.attributes.promotionalText;
      if (!promo) {
        const inherited = await inheritedPromotionalText(want);
        if (inherited) {
          step(`${want} 프로모션 텍스트 ${inherited.length}자 승계(직전 버전 값)`);
          if (APPLY) {
            await api("PATCH", `/appStoreVersionLocalizations/${loc.id}`, {
              data: {
                type: "appStoreVersionLocalizations",
                id: loc.id,
                attributes: { promotionalText: inherited },
              },
            });
          }
        } else {
          console.log(`  ⚠ ${want} 프로모션 텍스트가 비어 있고 직전 버전에도 없다 — 별도 입력 필요`);
        }
      }
      step(`${want} What's New ${text.length}자 기록`);
      if (APPLY) {
        await api("PATCH", `/appStoreVersionLocalizations/${loc.id}`, {
          data: { type: "appStoreVersionLocalizations", id: loc.id, attributes: { whatsNew: text } },
        });
      }
    }
  }

  // 2-2) 심사 노트. ASC는 직전 버전 값을 승계하므로 대개 손댈 것이 없지만, 앱이
  //      심사에 설명할 내용이 늘어나는 버전이 있다(1.7의 백그라운드 오디오 절 —
  //      백그라운드 오디오는 심사가 실제로 들여다보는 항목이다). 승계된 값이 보내려는
  //      값과 같으면 건드리지 않고, 다를 때만 갱신한다. 정본은
  //      `docs/appstore/1.0-submission-draft.md` §9이고 이 파일은 그 파생물이다.
  if (versionId && arg("review-notes")) {
    const want = readFileSync(arg("review-notes"), "utf8").trim();
    let detail;
    try {
      detail = (await api("GET", `/appStoreVersions/${versionId}/appStoreReviewDetail`)).data;
    } catch (e) {
      // 자동 생성하지 않는다 — 연락처 필드를 지어내야 하고, 그것이 틀리면 심사가
      // 사람에게 연락하지 못한다. 사람이 ASC에서 한 번 만들면 이후 버전은 승계된다.
      throw new Error(`심사 노트를 읽지 못했다(ASC에서 App Review Information을 먼저 채울 것): ${e.message}`);
    }
    if (detail?.attributes?.notes?.trim() === want) {
      console.log(`  심사 노트 이미 최신 (${want.length}자)`);
    } else {
      step(`심사 노트 ${want.length}자 갱신`);
      if (APPLY) {
        await api("PATCH", `/appStoreReviewDetails/${detail.id}`, {
          data: { type: "appStoreReviewDetails", id: detail.id, attributes: { notes: want } },
        });
      }
    }
  }

  // 3) 빌드 연결
  const build = (
    await api(
      "GET",
      `/builds?filter[app]=${app.id}&filter[version]=${buildNumber}&filter[preReleaseVersion.version]=${version}.0&limit=1`,
    )
  ).data[0] ??
    (await api("GET", `/builds?filter[app]=${app.id}&filter[version]=${buildNumber}&limit=1`)).data[0];
  if (!build) throw new Error(`빌드 ${buildNumber}를 찾지 못함(업로드·처리 완료 확인)`);
  console.log(`빌드: ${buildNumber} (${build.attributes.processingState})`);
  if (build.attributes.processingState !== "VALID") {
    throw new Error(`빌드 처리 미완료: ${build.attributes.processingState}`);
  }
  if (versionId) {
    step("버전에 빌드 연결");
    if (APPLY) {
      await api("PATCH", `/appStoreVersions/${versionId}/relationships/build`, {
        data: { type: "builds", id: build.id },
      });
    }
  }

  // 4) 심사 제출. 되돌리기 어려우므로 --submit을 따로 요구한다.
  if (!SUBMIT) {
    console.log("\n제출은 하지 않았다(--submit 미지정). 초안 상태로 남는다.\n");
    return;
  }
  if (!APPLY) {
    console.log("\n드라이런이라 제출하지 않는다. 실제 제출은 --apply --submit.\n");
    return;
  }
  // ⚠ 세 호출(생성 · 항목 추가 · 제출)은 각각 실패할 수 있고, 마지막 제출 PATCH만
  //    ASC 500으로 죽은 실측이 있다(2026-08-11, 1.5). 그때 처음부터 다시 돌리면
  //    미제출 submission이 하나 더 생기므로, 각 단계는 이미 있는 것을 재사용한다.
  const pending = (
    await api("GET", `/reviewSubmissions?filter[app]=${app.id}&filter[state]=READY_FOR_REVIEW&limit=1`)
  ).data[0];
  let subId = pending?.id;
  if (pending) {
    console.log(`  기존 미제출 reviewSubmission 재사용 (${subId})`);
  } else {
    step("reviewSubmission 생성");
    subId = (
      await api("POST", "/reviewSubmissions", {
        data: {
          type: "reviewSubmissions",
          attributes: { platform: PLATFORM },
          relationships: { app: { data: { type: "apps", id: app.id } } },
        },
      })
    ).data.id;
  }

  const items = (await api("GET", `/reviewSubmissions/${subId}/items?include=appStoreVersion`)).data;
  const already = items.some((i) => i.relationships?.appStoreVersion?.data?.id === versionId);
  if (already) {
    console.log(`  버전 ${version}은 이미 제출 항목에 있다`);
  } else {
    step("버전을 제출 항목으로 추가");
    await api("POST", "/reviewSubmissionItems", {
      data: {
        type: "reviewSubmissionItems",
        relationships: {
          reviewSubmission: { data: { type: "reviewSubmissions", id: subId } },
          appStoreVersion: { data: { type: "appStoreVersions", id: versionId } },
        },
      },
    });
  }

  step("심사 제출");
  await api("PATCH", `/reviewSubmissions/${subId}`, {
    data: { type: "reviewSubmissions", id: subId, attributes: { submitted: true } },
  });
  console.log("\n제출 완료. 최대 48시간 내 심사 결과 이메일.\n");
}

main().catch((e) => {
  console.error(`\n실패: ${e.message}\n`);
  process.exit(1);
});
