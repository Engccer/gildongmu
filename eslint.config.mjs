import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 안드로이드 Gradle 산출물(기기 시험 보고서 JS 등). android/.gitignore가 숨기지만 ESLint는 하위 .gitignore를 읽지 않는다.
    "android/**/build/**",
  ]),
  // underscore-prefix 인자는 "의도적 미사용" 표준 신호로 허용한다.
  // (예: render.ts의 _locale — 향후 요약 현지화를 위해 배선만 해둔 인자)
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
]);

export default eslintConfig;
