// ボット4人で1局を打ち、結果と牌譜の件数を表示する。
// 実行: pnpm run build && node examples/03-bot-round.mjs
import { formatRoundResult, playRoundWithBots, Round } from "mahjong-ts";

const round = new Round({ seed: 42 });
playRoundWithBots(round, { level: "standard" });

if (round.result) console.log(formatRoundResult(round.info, round.result));
console.log(`牌譜の件数: ${round.events.length}`);
