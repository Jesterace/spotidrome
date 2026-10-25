import { defineConfig } from "vitest/config";

// Unit tests run in plain Node (no browser). src/test/setup.ts provides the
// few browser bits the code touches (localStorage, window events).
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify("test"),
    __BUILD_TIME__: JSON.stringify("1970-01-01T00:00:00.000Z"),
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/test/setup.ts"],
  },
});
