import { createTileSet, DEFAULT_RULES, parseTiles, type Tile } from "../src/index.js";

export interface WallSpec {
  /** 親から順に4人分（三人麻雀なら3人分）の配牌（各13枚）。 */
  hands: [string, string, string, string] | [string, string, string];
  /** 配牌後のツモ順（親から順に1枚ずつ）。 */
  draws?: string;
  /** 王牌の先頭から（嶺上牌4枚、ドラ表示牌、裏ドラ表示牌、…）。 */
  dead?: string;
  /** 残りを埋める牌の順番を決める関数（既定は元の並び順）。 */
  filler?: (rest: Tile[]) => Tile[];
}

/** 指定した配牌・ツモ・王牌になる牌山を作る（4人なら136枚、3人なら108枚）。 */
export function makeWall(spec: WallSpec): Tile[] {
  const sanma = spec.hands.length === 3;
  const pool = createTileSet(
    sanma ? { redFives: { m: 0, p: 1, s: 1 }, players: 3 } : DEFAULT_RULES,
  );
  const total = sanma ? 108 : 136;
  const live = total - 14;
  const dealt = spec.hands.length * 13;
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
  const liveFill = rest.slice(0, live - dealt - draws.length);
  const deadFill = rest.slice(live - dealt - draws.length);
  const wall = [...hands.flat(), ...draws, ...liveFill, ...dead, ...deadFill];
  if (wall.length !== total) throw new Error(`牌山が${total}枚になりません: ${wall.length}`);
  return wall;
}
