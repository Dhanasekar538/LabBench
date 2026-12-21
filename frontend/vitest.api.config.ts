import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig(({ mode }) => {
  // Load frontend/.env at runtime (all prefixes) into the test process env.
  const env = loadEnv(mode, process.cwd(), "");
  return {
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    test: {
      environment: "node",
      include: ["tests/api/**/*.test.ts"],
      testTimeout: 60000,
      hookTimeout: 60000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL ?? "",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        SUPABASE_SERVICE_ROLE_KEY:
          env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
        SEED_USER_PASSWORD: env.SEED_USER_PASSWORD ?? process.env.SEED_USER_PASSWORD ?? "",
        API_BASE_URL:
          process.env.TEST_API_BASE_URL ??
          process.env.API_BASE_URL ??
          env.API_BASE_URL ??
          "http://localhost:3101",
      },
    },
  };
});
