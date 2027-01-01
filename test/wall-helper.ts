import { createTileSet, DEFAULT_RULES, parseTiles, type Tile } from "../src/index.js";

export interface WallSpec {
  /** 親から順に4人分の配牌（各13枚）。 */
  hands: [string, string, string, string];
  /** 配牌後のツモ順（親から順に1枚ずつ）。 */
  draws?: string;
  /** 王牌の先頭から（嶺上牌4枚、ドラ表示牌、裏ドラ表示牌、…）。 */
  dead?: string;
  /** 残りを埋める牌の順番を決める関数（既定は元の並び順）。 */
  filler?: (rest: Tile[]) => Tile[];
}

/** 指定した配牌・ツモ・王牌になる136枚の牌山を作る。 */
export function makeWall(spec: WallSpec): Tile[] {
  const pool = createTileSet(DEFAULT_RULES);
  const take = (notation: string): Tile[] =>
    parseTiles(notation).map((t) => {
      const i = pool.findIndex((x) => x.kind === t.kind && x.red === t.red);
      if (i < 0) throw new Error(`牌が足りません: ${notation}`);
      return pool.splice(i, 1)[0] as Tile;
    });
  const hands = spec.hands.map((h) => {
    const tiles = take(h);
    if (tiles.length !== 13) throw new Error(`配牌は13枚です: ${h}`);
    return tiles;
  });
  const draws = spec.draws ? take(spec.draws) : [];
  const dead = spec.dead ? take(spec.dead) : [];
  const rest = spec.filler ? spec.filler(pool) : pool;
  const liveFill = rest.slice(0, 122 - 52 - draws.length);
  const deadFill = rest.slice(122 - 52 - draws.length);
  const wall = [...hands.flat(), ...draws, ...liveFill, ...dead, ...deadFill];
  if (wall.length !== 136) throw new Error(`牌山が136枚になりません: ${wall.length}`);
  return wall;
}
