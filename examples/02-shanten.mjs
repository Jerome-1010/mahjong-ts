// 手牌の向聴数・待ち・打牌候補を調べる。
// 実行: pnpm run build && node examples/02-shanten.mjs
import { analyzeDiscards, calculateShanten, getWaits, kindToString, parseHand } from "mahjong-ts";

const hand = parseHand("123m456p789s11225z");
console.log(`向聴数: ${calculateShanten(hand).shanten}`);

for (const option of analyzeDiscards(hand).slice(0, 3)) {
  const accept = option.acceptance.map(kindToString).join(" ");
  console.log(
    `${kindToString(option.discard)}切り → ${option.shanten}向聴、受け入れ ${option.acceptanceCount}枚（${accept}）`,
  );
}

const waits = getWaits(parseHand("1112345678999m")).map(kindToString);
console.log(`九蓮宝燈の待ち: ${waits.join(" ")}`);
