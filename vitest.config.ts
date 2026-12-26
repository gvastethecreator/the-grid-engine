import { defineConfig } from "vitest/config";
import { engineAliases } from "./playground/vite.config.ts";

export default defineConfig({
  resolve: { alias: engineAliases },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/__tests__/**/*.test.{ts,tsx}", "playground/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/__tests__/**", "src/index.ts"],
    },
    // Experimental in Vitest 5. Keep the vitest dependency exact.
    typecheck: {
      enabled: true,
      tsconfig: "./tsconfig.test.json",
    },
  },
});
