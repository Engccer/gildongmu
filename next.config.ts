import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  agentRules: false, // AGENTS.md는 CLAUDE.md에서 생성한다.
  cacheComponents: true,
  partialPrefetching: true,
};

export default withNextIntl(nextConfig);
