/**
 * 牌の表現。
 *
 * 牌の種類は 0〜33 の整数（TileKind）で表す。
 *
 * | 範囲   | 内容                         |
 * | ------ | ---------------------------- |
 * | 0〜8   | 萬子 1m〜9m                  |
 * | 9〜17  | 筒子 1p〜9p                  |
 * | 18〜26 | 索子 1s〜9s                  |
 * | 27〜30 | 風牌 東・南・西・北 (1z〜4z) |
 * | 31〜33 | 三元牌 白・發・中 (5z〜7z)   |
 *
 * 赤ドラは種類としては通常の5と同じで、`Tile.red` フラグで区別する。
 */

import { MahjongError } from "./errors.js";

/** 牌の種類（0〜33）。 */
export type TileKind = number;

/** 1枚の牌。赤ドラかどうかの情報を持つ。 */
export interface Tile {
  readonly kind: TileKind;
  readonly red: boolean;
}

export type Suit = "m" | "p" | "s" | "z";

export const TILE_KIND_COUNT = 34;

export const MAN_1 = 0;
export const PIN_1 = 9;
export const SOU_1 = 18;
export const EAST = 27;
export const SOUTH = 28;
export const WEST = 29;
export const NORTH = 30;
export const HAKU = 31;
export const HATSU = 32;
export const CHUN = 33;

/** 風牌（東南西北）の種類。 */
export type Wind = typeof EAST | typeof SOUTH | typeof WEST | typeof NORTH;

export const WINDS: readonly Wind[] = [EAST, SOUTH, WEST, NORTH];
export const DRAGONS: readonly TileKind[] = [HAKU, HATSU, CHUN];

/** 幺九牌（一九字牌）の種類一覧。国士無双の13種。 */
export const YAOCHU_KINDS: readonly TileKind[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

const SUITS: readonly Suit[] = ["m", "p", "s", "z"];

export function isValidKind(kind: number): kind is TileKind {
  return Number.isInteger(kind) && kind >= 0 && kind < TILE_KIND_COUNT;
}

export function suitOf(kind: TileKind): Suit {
  return SUITS[Math.floor(kind / 9)] as Suit;
}

/** 数牌なら 1〜9、字牌なら 1〜7 を返す。 */
export function numberOf(kind: TileKind): number {
  return (kind % 9) + 1;
}

export function isHonor(kind: TileKind): boolean {
  return kind >= EAST;
}

export function isNumber(kind: TileKind): boolean {
  return kind < EAST;
}

export function isWind(kind: TileKind): kind is Wind {
  return kind >= EAST && kind <= NORTH;
}

export function isDragon(kind: TileKind): boolean {
  return kind >= HAKU && kind <= CHUN;
}

/** 老頭牌（数牌の1と9）。 */
export function isTerminal(kind: TileKind): boolean {
  if (isHonor(kind)) return false;
  const n = numberOf(kind);
  return n === 1 || n === 9;
}

/** 幺九牌（老頭牌と字牌）。 */
export function isYaochu(kind: TileKind): boolean {
  return isHonor(kind) || isTerminal(kind);
}

/** 中張牌（数牌の2〜8）。 */
export function isSimple(kind: TileKind): boolean {
  return !isYaochu(kind);
}

export function makeKind(suit: Suit, num: number): TileKind {
  const max = suit === "z" ? 7 : 9;
  if (!Number.isInteger(num) || num < 1 || num > max) {
    throw new MahjongError(`不正な牌番号です: ${num}${suit}`);
  }
  return SUITS.indexOf(suit) * 9 + (num - 1);
}

export function tile(kind: TileKind, red = false): Tile {
  if (!isValidKind(kind)) {
    throw new MahjongError(`不正な牌の種類です: ${kind}`);
  }
  if (red && (isHonor(kind) || numberOf(kind) !== 5)) {
    throw new MahjongError(`赤ドラにできるのは数牌の5だけです: ${kindToString(kind)}`);
  }
  return { kind, red };
}

/**
 * MPSZ 表記の文字列を牌の配列に変換する。
 *
 * - 数字の後ろに種類の文字（m=萬子, p=筒子, s=索子, z=字牌）を付ける。例: `123m456p789s11z`
 * - `0` は赤5を表す。例: `0m` は赤五萬。
 * - 字牌は `1z`〜`7z` が 東南西北白發中 に対応する。
 * - 空白は無視する。
 */
export function parseTiles(notation: string): Tile[] {
  const result: Tile[] = [];
  let pending: string[] = [];
  for (const ch of notation) {
    if (ch === " " || ch === "\t" || ch === "\n") continue;
    if (ch >= "0" && ch <= "9") {
      pending.push(ch);
      continue;
    }
    if (ch === "m" || ch === "p" || ch === "s" || ch === "z") {
      if (pending.length === 0) {
        throw new MahjongError(`種類の文字 "${ch}" の前に数字がありません: ${notation}`);
      }
      for (const d of pending) {
        const n = Number(d);
        if (n === 0) {
          if (ch === "z") throw new MahjongError(`字牌に 0 は使えません: ${notation}`);
          result.push(tile(makeKind(ch, 5), true));
        } else {
          result.push(tile(makeKind(ch, n)));
        }
      }
      pending = [];
      continue;
    }
    throw new MahjongError(`解釈できない文字 "${ch}" があります: ${notation}`);
  }
  if (pending.length > 0) {
    throw new MahjongError(`末尾の数字に種類の文字がありません: ${notation}`);
  }
  return result;
}

/** 1枚だけの牌表記（例: `5m`, `0p`, `7z`）をパースする。 */
export function parseTile(notation: string): Tile {
  const tiles = parseTiles(notation);
  if (tiles.length !== 1) {
    throw new MahjongError(`牌1枚の表記ではありません: ${notation}`);
  }
  return tiles[0] as Tile;
}

export function kindToString(kind: TileKind): string {
  return `${numberOf(kind)}${suitOf(kind)}`;
}

export function tileToString(t: Tile): string {
  return t.red ? `0${suitOf(t.kind)}` : kindToString(t.kind);
}

/** 牌の並びを種類順に並べ、MPSZ 表記にまとめる。 */
export function tilesToString(tiles: readonly Tile[]): string {
  const sorted = sortTiles(tiles);
  let out = "";
  let digits = "";
  let current: Suit | null = null;
  for (const t of sorted) {
    const s = suitOf(t.kind);
    if (current !== null && s !== current) {
      out += digits + current;
      digits = "";
    }
    current = s;
    digits += t.red ? "0" : String(numberOf(t.kind));
  }
  if (current !== null) out += digits + current;
  return out;
}

/** 種類順（同じ種類なら赤を後ろ）に並べた新しい配列を返す。 */
export function sortTiles(tiles: readonly Tile[]): Tile[] {
  return [...tiles].sort((a, b) => a.kind - b.kind || Number(a.red) - Number(b.red));
}

const HONOR_NAMES = ["東", "南", "西", "北", "白", "發", "中"];
const KANJI_NUMBERS = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
const SUIT_NAMES: Record<Exclude<Suit, "z">, string> = { m: "萬", p: "筒", s: "索" };

/** 日本語の牌名（例: 一萬, 赤五筒, 東）。 */
export function tileName(t: Tile | TileKind): string {
  const kind = typeof t === "number" ? t : t.kind;
  const red = typeof t === "number" ? false : t.red;
  if (isHonor(kind)) return HONOR_NAMES[kind - EAST] as string;
  const suit = suitOf(kind) as Exclude<Suit, "z">;
  return `${red ? "赤" : ""}${KANJI_NUMBERS[numberOf(kind) - 1]}${SUIT_NAMES[suit]}`;
}

const HONOR_UNICODE = [0x1f000, 0x1f001, 0x1f002, 0x1f003, 0x1f006, 0x1f005, 0x1f004];
const SUIT_UNICODE_BASE: Record<Exclude<Suit, "z">, number> = {
  m: 0x1f007,
  s: 0x1f010,
  p: 0x1f019,
};

/** Unicode の麻雀牌の文字（例: 🀇）。赤ドラの区別はない。 */
export function tileToUnicode(t: Tile | TileKind): string {
  const kind = typeof t === "number" ? t : t.kind;
  if (isHonor(kind)) return String.fromCodePoint(HONOR_UNICODE[kind - EAST] as number);
  const suit = suitOf(kind) as Exclude<Suit, "z">;
  return String.fromCodePoint(SUIT_UNICODE_BASE[suit] + numberOf(kind) - 1);
}

/** 牌の配列を種類ごとの枚数（長さ34の配列）に変換する。 */
export function toCounts(tiles: readonly (Tile | TileKind)[]): number[] {
  const counts = new Array<number>(TILE_KIND_COUNT).fill(0);
  for (const t of tiles) {
    const kind = typeof t === "number" ? t : t.kind;
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}

/** 種類ごとの枚数を種類の配列（昇順）に戻す。 */
export function countsToKinds(counts: readonly number[]): TileKind[] {
  const kinds: TileKind[] = [];
  counts.forEach((c, kind) => {
    for (let i = 0; i < c; i++) kinds.push(kind);
  });
  return kinds;
}

/**
 * ドラ表示牌から実際のドラの種類を求める。
 * 数牌は次の数字（9の次は1）、風牌は 東→南→西→北→東、三元牌は 白→發→中→白。
 */
export function doraFromIndicator(indicator: TileKind, players: 3 | 4 = 4): TileKind {
  // 三人麻雀では萬子の2〜8を抜くので、1萬の次は9萬、9萬の次は1萬
  if (players === 3 && indicator === 0) return 8;
  if (players === 3 && indicator === 8) return 0;
  if (isNumber(indicator)) {
    const base = indicator - (indicator % 9);
    return base + (((indicator % 9) + 1) % 9);
  }
  if (isWind(indicator)) {
    return EAST + ((indicator - EAST + 1) % 4);
  }
  return HAKU + ((indicator - HAKU + 1) % 3);
}
