/**
 * 牌山の生成とシャッフル。
 */

import type { RuleConfig } from "../rules.ts";
import { numberOf, TILE_KIND_COUNT, type Tile, tile } from "../tile.ts";

/** 0以上1未満の乱数を返す関数。 */
export type Random = () => number;

/** 再現可能な乱数（mulberry32）。同じシードなら同じ列を返す。 */
export function createRandom(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 牌一式を作る（4人なら136枚、三人麻雀なら2萬〜8萬を除いた108枚）。
 * 赤ドラはルールの枚数だけ通常の5と置き換える。
 */
export function createTileSet(
  rules: Pick<RuleConfig, "redFives"> & Partial<Pick<RuleConfig, "players">>,
): Tile[] {
  const tiles: Tile[] = [];
  for (let kind = 0; kind < TILE_KIND_COUNT; kind++) {
    if (rules.players === 3 && kind >= 1 && kind <= 7) continue;
    let reds = 0;
    if (kind < 27 && numberOf(kind) === 5) {
      reds = [rules.redFives.m, rules.redFives.p, rules.redFives.s][Math.floor(kind / 9)] ?? 0;
    }
    for (let i = 0; i < 4; i++) tiles.push(tile(kind, i < reds));
  }
  return tiles;
}

/** Fisher–Yates 法でシャッフルした新しい配列を返す。 */
export function shuffle<T>(items: readonly T[], random: Random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}
