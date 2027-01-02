// ボット4人で東風戦を最後まで打ち、最終順位を表示する。
// 実行: pnpm run build && node examples/04-hanchan.mjs
import { Game, playRoundWithBots } from "mahjong-ts";

const game = new Game({ length: "tonpuu", seed: 7 });
let rounds = 0;
do {
  playRoundWithBots(game.round);
  rounds++;
} while (game.advance());

console.log(`${rounds}局で終局`);
for (const r of [...game.finalResult()].sort((a, b) => a.rank - b.rank)) {
  console.log(
    `${r.rank}位 P${r.seat + 1} ${r.points}点 (${r.score > 0 ? "+" : ""}${r.score.toFixed(1)})`,
  );
}
