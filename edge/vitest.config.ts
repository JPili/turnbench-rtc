import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        compatibilityDate: "2026-04-24",
        assets: {
          directory: "./tests/fixtures/assets",
          binding: "ASSETS",
        },
        bindings: {
          DAILY_SESSION_QUOTA: "25",
          IP_HOURLY_SESSION_QUOTA: "3",
          SESSION_TTL_SECONDS: "45",
        },
      },
    }),
  ],
});
