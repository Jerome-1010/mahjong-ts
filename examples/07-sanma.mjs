// 三人麻雀の東風戦をボット3人で打ち、北抜きの回数と最終順位を表示する。
// 実行: pnpm run build && node examples/07-sanma.mjs
import { Game, playRoundWithBots } from "mahjong-ts";

const game = new Game({ rules: { players: 3 }, length: "tonpuu", seed: 5 });
let kita = 0;
do {
  playRoundWithBots(game.round);
  kita += game.round.events.filter((e) => e.type === "kita").length;
} while (game.advance());

console.log(`北抜き: ${kita}回`);
for (const r of [...game.finalResult()].sort((a, b) => a.rank - b.rank)) {
  console.log(
    `${r.rank}位 P${r.seat + 1} ${r.points}点 (${r.score > 0 ? "+" : ""}${r.score.toFixed(1)})`,
  );
}
