/**
 * 鳴き（チー）の候補や喰い替えの判定など、局の進行で使う牌の操作。
 */

import { isHonor, numberOf, suitOf, type Tile, type TileKind } from "../tile.js";

/** 同じ牌（種類と赤の有無）を1枚ずつにまとめる。 */
export function uniqueTiles(tiles: readonly Tile[]): Tile[] {
  const result: Tile[] = [];
  for (const t of tiles) if (!result.some((x) => sameTile(x, t))) result.push(t);
  return result;
}

export function sameTile(a: Tile, b: Tile | null): boolean {
  return b !== null && a.kind === b.kind && a.red === b.red;
}

/** 赤の指定が一致する牌を優先して探し、なければ同じ種類の牌を探す。 */
export function findTile(tiles: readonly Tile[], t: Tile): number {
  const exact = tiles.findIndex((x) => sameTile(x, t));
  return exact >= 0 ? exact : tiles.findIndex((x) => x.kind === t.kind);
}

export function removeOne(tiles: readonly Tile[], t: Tile): Tile[] {
  const result = [...tiles];
  result.splice(findTile(result, t), 1);
  return result;
}

/** チーに使える手牌2枚の組み合わせ（赤5の有無で別の候補にする）。 */
export function chiOptions(concealed: readonly Tile[], t: Tile): [Tile, Tile][] {
  if (isHonor(t.kind)) return [];
  const n = numberOf(t.kind);
  const pick = (kind: TileKind): Tile[] => {
    if (suitOf(kind) !== suitOf(t.kind)) return [];
    const found = concealed.filter((x) => x.kind === kind);
    const normal = found.find((x) => !x.red);
    const red = found.find((x) => x.red);
    return [normal, red].filter((x): x is Tile => x !== undefined);
  };
  const result: [Tile, Tile][] = [];
  const offsets: [number, number][] = [];
  if (n >= 3) offsets.push([-2, -1]);
  if (n >= 2 && n <= 8) offsets.push([-1, 1]);
  if (n <= 7) offsets.push([1, 2]);
  for (const [a, b] of offsets) {
    for (const x of pick(t.kind + a)) for (const y of pick(t.kind + b)) result.push([x, y]);
  }
  return result;
}

/** 喰い替えで打牌できない牌（鳴いた牌と、両面の反対側の筋）。 */
export function kuikaeKinds(called: TileKind, pair: readonly [Tile, Tile]): TileKind[] {
  const kinds = [called];
  const [a, b] = [pair[0].kind, pair[1].kind].sort((x, y) => x - y) as [number, number];
  const n = numberOf(called);
  if (a === called + 1 && b === called + 2 && n <= 6) kinds.push(called + 3);
  if (a === called - 2 && b === called - 1 && n >= 4) kinds.push(called - 3);
  return kinds;
}
