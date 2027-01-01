/**
 * ドラ（表ドラ・裏ドラ・赤ドラ）の枚数を数える。
 */

import { doraFromIndicator, type Tile } from "./tile.js";

/** ドラ表示牌の一覧から、手牌に含まれるドラの枚数を数える。表示牌が重なれば重複して数える。 */
export function countDora(tiles: readonly Tile[], indicators: readonly Tile[]): number {
  let count = 0;
  for (const ind of indicators) {
    const dora = doraFromIndicator(ind.kind);
    for (const t of tiles) if (t.kind === dora) count++;
  }
  return count;
}

/** 赤ドラの枚数を数える。 */
export function countRedFives(tiles: readonly Tile[]): number {
  return tiles.filter((t) => t.red).length;
}
