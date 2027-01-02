import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { before, describe, expect, it } from "./harness.ts";

// examples/ のスクリプトは利用者と同じく "mahjong-ts"（ビルド済みの dist）を読み込むので、先にビルドする。
const root = new URL("..", import.meta.url).pathname;

function run(file: string): string {
  return execFileSync(process.execPath, [`examples/${file}`], { cwd: root, encoding: "utf8" });
}

const expected: Record<string, string[]> = {
  "01-score.mjs": ["点数: 6翻 跳満 3000-6000"],
  "02-shanten.mjs": [
    "5z切り → 0向聴、受け入れ 4枚（1z 2z）",
    "九蓮宝燈の待ち: 1m 2m 3m 4m 5m 6m 7m 8m 9m",
  ],
  "03-bot-round.mjs": ["東1局 0本場", "牌譜の件数:"],
  "04-hanchan.mjs": ["局で終局", "1位 P"],
  "05-replay.mjs": ["点数の増減が同じ: true"],
  "07-sanma.mjs": ["北抜き:", "3位 P"],
  "06-rules.mjs": ["既定:         30符4翻 7700", "切り上げ満貫: 4翻 満貫 8000", "三麻折半:"],
};

describe("examples/ のスクリプトとページ一式", () => {
  before(() => {
    execFileSync(process.execPath, ["--run", "build"], { cwd: root, stdio: "ignore" });
  }, 120_000);

  it("すべてのスクリプトに期待する出力がある", () => {
    const files = readdirSync(`${root}examples`).filter((f) => f.endsWith(".mjs"));
    expect(files.sort()).toEqual(Object.keys(expected).sort());
  });

  for (const [file, lines] of Object.entries(expected)) {
    it(`${file} が動く`, () => {
      const out = run(file);
      for (const line of lines) expect(out).toContain(line);
    });
  }

  it("GitHub Pages に置くページ一式を site/ に集められる", async () => {
    const { existsSync, readFileSync, rmSync } = await import("node:fs");
    execFileSync(process.execPath, ["scripts/site.mjs"], { cwd: root, stdio: "ignore" });
    for (const f of [
      "index.html",
      "dist/index.js",
      "playground/game.html",
      "playground/index.html",
    ]) {
      expect(existsSync(`${root}site/${f}`)).toBe(true);
    }
    const page = readFileSync(`${root}site/playground/game.html`, "utf8");
    expect(page).toContain('"../dist/index.js"');
    rmSync(`${root}site`, { recursive: true, force: true });
  });
});
