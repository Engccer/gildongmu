import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 브라우저에서 도는 코드는 `AbortSignal.any`를 부르지 않는다. Safari 17.4부터 있는데 Next.js 지원 하한은 16.4라, 그 사이
 * 기기에서는 부르는 순간 던지고 조회가 나가지도 않은 채 「조회 실패」로 끝난다. 대신 `withBudget`(`src/lib/abort-budget.ts`)을 쓴다.
 * 서버에서만 도는 자리는 아래에 적는다. 새 파일은 적기 전까지 브라우저 코드로 본다.
 */
const SERVER_ONLY = [
  /^src\/app\/.*\/route\.ts$/,
  /^src\/lib\/providers\//,
  /^src\/lib\/vergilius\//,
  /^src\/lib\/chat\/openai-chat\.ts$/,
  /^src\/__ab__\//,
];
const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((name) => join("src", name))
  .filter((path) => /\.tsx?$/.test(path) && !path.includes("__tests__"));
const callers = files.filter((path) => /AbortSignal\s*\.any\s*\(/.test(readFileSync(path, "utf8")));

describe("AbortSignal.any", () => {
  it("서버 전용 파일에서만 부른다", () => {
    expect(callers.filter((path) => !SERVER_ONLY.some((server) => server.test(path)))).toEqual([]);
  });

  it("스캔이 실제로 부르는 자리를 본다", () => {
    expect(callers).toContain("src/app/api/chat/route.ts");
  });
});
