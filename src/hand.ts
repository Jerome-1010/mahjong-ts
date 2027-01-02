/**
 * 手牌と副露（鳴き）の表現。
 */

import { MahjongError } from "./errors.ts";
import {
  isHonor,
  numberOf,
  parseTiles,
  sortTiles,
  suitOf,
  type Tile,
  type TileKind,
  tilesToString,
  toCounts,
} from "./tile.ts";

/**
 * 副露の種類。
 * - chi: チー（順子）
 * - pon: ポン（刻子）
 * - minkan: 大明槓
 * - kakan: 加槓（ポンに1枚加えた槓）
 * - ankan: 暗槓（門前扱い）
 */
export type MeldType = "chi" | "pon" | "minkan" | "kakan" | "ankan";

export interface Meld {
  readonly type: MeldType;
  /** 副露を構成する牌（昇順）。 */
  readonly tiles: readonly Tile[];
}

export interface Hand {
  /** 手の内の牌（副露を除く）。 */
  readonly concealed: readonly Tile[];
  /** 副露した面子。暗槓もここに含める。 */
  readonly melds: readonly Meld[];
}

export function isOpenMeld(meld: Meld): boolean {
  return meld.type !== "ankan";
}

export function isKan(meld: Meld): boolean {
  return meld.type === "minkan" || meld.type === "kakan" || meld.type === "ankan";
}

/** 門前（暗槓以外の副露がない）かどうか。 */
export function isMenzen(hand: Hand): boolean {
  return hand.melds.every((m) => !isOpenMeld(m));
}

function isSequence(tiles: readonly Tile[]): boolean {
  if (tiles.length !== 3) return false;
  const [a, b, c] = tiles.map((t) => t.kind) as [number, number, number];
  if (isHonor(a) || suitOf(a) !== suitOf(c)) return false;
  return b === a + 1 && c === a + 2 && numberOf(a) <= 7;
}

function isSameKind(tiles: readonly Tile[]): boolean {
  const first = tiles[0];
  return first !== undefined && tiles.every((t) => t.kind === first.kind);
}

/** 副露を作る。形が不正なら例外を投げる。 */
export function makeMeld(type: MeldType, tiles: readonly Tile[]): Meld {
  const sorted = sortTiles(tiles);
  const label = tilesToString(sorted);
  switch (type) {
    case "chi":
      if (!isSequence(sorted)) throw new MahjongError(`チーは同じ種類の連続した3枚です: ${label}`);
      break;
    case "pon":
      if (sorted.length !== 3 || !isSameKind(sorted)) {
        throw new MahjongError(`ポンは同じ牌3枚です: ${label}`);
      }
      break;
    case "minkan":
    case "kakan":
    case "ankan":
      if (sorted.length !== 4 || !isSameKind(sorted)) {
        throw new MahjongError(`槓は同じ牌4枚です: ${label}`);
      }
      break;
  }
  return { type, tiles: sorted };
}

/** 副露の牌の種類（順子なら先頭、刻子・槓子ならその牌）。 */
export function meldKind(meld: Meld): TileKind {
  return (meld.tiles[0] as Tile).kind;
}

/**
 * 手牌の表記をパースする。
 *
 * 手の内の牌を MPSZ 表記で書き、副露は括弧で続ける。
 * - `[...]` 明示した副露。連続3枚ならチー、同じ3枚ならポン、同じ4枚なら大明槓。
 * - `{...}` 加槓（同じ4枚）。
 * - `(...)` 暗槓（同じ4枚）。
 *
 * 例: `"123m456p11z [789s] (1111z)"`
 */
export function parseHand(notation: string): Hand {
  const melds: Meld[] = [];
  let concealedPart = "";
  let i = 0;
  while (i < notation.length) {
    const ch = notation[i] as string;
    const close = ch === "[" ? "]" : ch === "{" ? "}" : ch === "(" ? ")" : null;
    if (close === null) {
      concealedPart += ch;
      i++;
      continue;
    }
    const end = notation.indexOf(close, i + 1);
    if (end < 0) throw new MahjongError(`括弧が閉じていません: ${notation}`);
    const tiles = parseTiles(notation.slice(i + 1, end));
    melds.push(meldFromBracket(ch, tiles));
    i = end + 1;
  }
  return { concealed: parseTiles(concealedPart), melds };
}

function meldFromBracket(open: string, tiles: Tile[]): Meld {
  if (open === "(") return makeMeld("ankan", tiles);
  if (open === "{") return makeMeld("kakan", tiles);
  if (tiles.length === 4) return makeMeld("minkan", tiles);
  if (tiles.length === 3 && isSameKind(tiles)) return makeMeld("pon", tiles);
  return makeMeld("chi", tiles);
}

export function meldToString(meld: Meld): string {
  const body = tilesToString(meld.tiles);
  switch (meld.type) {
    case "ankan":
      return `(${body})`;
    case "kakan":
      return `{${body}}`;
    default:
      return `[${body}]`;
  }
}

export function handToString(hand: Hand): string {
  const parts = [tilesToString(hand.concealed), ...hand.melds.map(meldToString)];
  return parts.filter((p) => p.length > 0).join(" ");
}

/** 槓を3枚として数えた手牌の枚数（通常は13か14）。 */
export function effectiveTileCount(hand: Hand): number {
  return hand.concealed.length + hand.melds.length * 3;
}

/** 手の内と副露をすべて合わせた牌の一覧。 */
export function allTiles(hand: Hand): Tile[] {
  return [...hand.concealed, ...hand.melds.flatMap((m) => m.tiles)];
}

/** 手の内の牌の種類ごとの枚数。 */
export function concealedCounts(hand: Hand): number[] {
  return toCounts(hand.concealed);
}

/** 手牌に1枚加えた新しい手牌を返す。 */
export function addTile(hand: Hand, t: Tile): Hand {
  return { concealed: sortTiles([...hand.concealed, t]), melds: hand.melds };
}

/**
 * 手の内から1枚取り除いた新しい手牌を返す。
 * 赤ドラの指定が一致する牌を優先し、なければ同じ種類の牌を取り除く。
 */
export function removeTile(hand: Hand, t: Tile): Hand {
  const concealed = [...hand.concealed];
  let idx = concealed.findIndex((x) => x.kind === t.kind && x.red === t.red);
  if (idx < 0) idx = concealed.findIndex((x) => x.kind === t.kind);
  if (idx < 0) throw new MahjongError(`手牌にない牌は取り除けません: ${tilesToString([t])}`);
  concealed.splice(idx, 1);
  return { concealed, melds: hand.melds };
}
