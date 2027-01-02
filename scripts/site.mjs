// GitHub Pages などに置くファイル一式を site/ に集める（pnpm run site）。
// ページは ../dist/index.js を読み込むので、playground/ と dist/ を同じ階層に置く。
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

if (!existsSync("dist/index.js")) {
  console.error("dist/ がありません。先に pnpm run build を実行してください。");
  process.exit(1);
}
rmSync("site", { recursive: true, force: true });
mkdirSync("site");
cpSync("dist", "site/dist", { recursive: true, filter: (p) => !p.endsWith(".map") });
cpSync("playground", "site/playground", { recursive: true });
writeFileSync(
  "site/index.html",
  `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <title>mahjong-ts</title>
    <meta http-equiv="refresh" content="0; url=./playground/game.html" />
  </head>
  <body>
    <p><a href="./playground/game.html">ボット3人と対局</a> / <a href="./playground/index.html">点数計算</a></p>
  </body>
</html>
`,
);
console.log("site/ にページを集めました。");
