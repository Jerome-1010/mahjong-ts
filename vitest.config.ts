import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // ボット対局や全探索との検算は、カバレッジ計測時や CI で時間がかかる
    testTimeout: 30_000,
    coverage: {
      include: ["src/**/*.ts"],
      exclude: ["src/bin.ts"],
      reporter: ["text-summary", "text"],
      // これを下回ったら CI を失敗させる
      thresholds: { statements: 90, branches: 80, functions: 90, lines: 90 },
    },
    benchmark: {
      include: ["bench/**/*.bench.ts"],
    },
  },
});
