// 1局を JSON に保存し、保存した記録から同じ局を再現する。
// 実行: pnpm run build && node examples/05-replay.mjs
import { playRoundWithBots, Round } from "mahjong-ts";

const round = new Round({ seed: 3 });
playRoundWithBots(round);

const saved = JSON.stringify(round.toRecord());
const again = Round.replay(JSON.parse(saved));

console.log(`記録の大きさ: ${saved.length}文字`);
console.log(`元の結果: ${round.result?.type}、再現した結果: ${again.result?.type}`);
console.log(
  `点数の増減が同じ: ${JSON.stringify(round.result?.deltas) === JSON.stringify(again.result?.deltas)}`,
);
