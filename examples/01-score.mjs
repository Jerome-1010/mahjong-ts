// 和了した手の役・符・点数を計算する。
// 実行: pnpm run build && node examples/01-score.mjs
import {
  calculateScore,
  EAST,
  formatScore,
  parseHand,
  parseTile,
  parseTiles,
  SOUTH,
} from "mahjong-ts";

const result = calculateScore(parseHand("34m567p22s340678s"), {
  winTile: parseTile("2m"),
  tsumo: true,
  seatWind: SOUTH,
  roundWind: EAST,
  riichi: true,
  doraIndicators: parseTiles("1m"),
});

if (result.ok) {
  console.log(`役: ${result.yaku.map((y) => y.name).join("・")}`);
  console.log(`点数: ${result.summary}`);
  console.log("");
  console.log(formatScore(result));
} else {
  console.log(`和了になりません: ${result.message}`);
}
