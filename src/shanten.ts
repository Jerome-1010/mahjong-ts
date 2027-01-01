/**
 * 向聴数・待ち・受け入れの計算。
 *
 * 向聴数は「あと何枚有効牌を引けば聴牌するか」を表す。
 * 0 なら聴牌、-1 なら和了形。
 */

import { isAgari } from "./agari.js";
import { allTiles, type Hand } from "./hand.js";
import {
  isHonor,
  numberOf,
  TILE_KIND_COUNT,
  type Tile,
  type TileKind,
  toCounts,
  YAOCHU_KINDS,
} from "./tile.js";

/**
 * 通常形（4面子1雀頭）の向聴数。
 * @param counts 手の内の牌の枚数配列
 * @param meldCount 副露（暗槓を含む）の数
 */
export function standardShanten(counts: readonly number[], meldCount = 0): number {
  const work = [...counts];
  const maxSets = 4 - meldCount;
  let best = 8 - meldCount * 2;

  const dfs = (start: number, sets: number, taatsu: number, pair: boolean): void => {
    let i = start;
    while (i < TILE_KIND_COUNT && (work[i] ?? 0) === 0) i++;
    if (i >= TILE_KIND_COUNT) {
      const t = Math.min(taatsu, maxSets - sets);
      const s = 8 - 2 * (sets + meldCount) - t - (pair ? 1 : 0);
      if (s < best) best = s;
      return;
    }
    const c = work[i] ?? 0;
    const numbered = !isHonor(i);
    const n = numberOf(i);

    // 面子を抜く
    if (sets < maxSets) {
      if (c >= 3) {
        work[i] = c - 3;
        dfs(i, sets + 1, taatsu, pair);
        work[i] = c;
      }
      if (numbered && n <= 7 && (work[i + 1] ?? 0) > 0 && (work[i + 2] ?? 0) > 0) {
        work[i] = c - 1;
        (work[i + 1] as number)--;
        (work[i + 2] as number)--;
        dfs(i, sets + 1, taatsu, pair);
        work[i] = c;
        (work[i + 1] as number)++;
        (work[i + 2] as number)++;
      }
    }
    // 雀頭・搭子を抜く
    if (c >= 2) {
      work[i] = c - 2;
      if (!pair) dfs(i, sets, taatsu, true);
      if (sets + taatsu < maxSets) dfs(i, sets, taatsu + 1, pair);
      work[i] = c;
    }
    if (sets + taatsu < maxSets && numbered) {
      if (n <= 8 && (work[i + 1] ?? 0) > 0) {
        work[i] = c - 1;
        (work[i + 1] as number)--;
        dfs(i, sets, taatsu + 1, pair);
        work[i] = c;
        (work[i + 1] as number)++;
      }
      if (n <= 7 && (work[i + 2] ?? 0) > 0) {
        work[i] = c - 1;
        (work[i + 2] as number)--;
        dfs(i, sets, taatsu + 1, pair);
        work[i] = c;
        (work[i + 2] as number)++;
      }
    }
    // 孤立牌として捨てる
    work[i] = c - 1;
    dfs(i, sets, taatsu, pair);
    work[i] = c;
  };

  dfs(0, 0, 0, false);
  return best;
}

/** 七対子の向聴数（副露があれば Infinity）。 */
export function chiitoitsuShanten(counts: readonly number[], meldCount = 0): number {
  if (meldCount > 0) return Number.POSITIVE_INFINITY;
  let pairs = 0;
  let kinds = 0;
  for (const c of counts) {
    if (c >= 1) kinds++;
    if (c >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

/** 国士無双の向聴数（副露があれば Infinity）。 */
export function kokushiShanten(counts: readonly number[], meldCount = 0): number {
  if (meldCount > 0) return Number.POSITIVE_INFINITY;
  let kinds = 0;
  let pair = false;
  for (const k of YAOCHU_KINDS) {
    const c = counts[k] ?? 0;
    if (c >= 1) kinds++;
    if (c >= 2) pair = true;
  }
  return 13 - kinds - (pair ? 1 : 0);
}

export interface ShantenResult {
  /** 3つの形のうち最小の向聴数。 */
  readonly shanten: number;
  readonly standard: number;
  readonly chiitoitsu: number;
  readonly kokushi: number;
}

/** 手牌の向聴数を通常形・七対子・国士無双のそれぞれについて求める。 */
export function calculateShanten(hand: Hand): ShantenResult {
  const counts = toCounts(hand.concealed);
  const m = hand.melds.length;
  const standard = standardShanten(counts, m);
  const chiitoitsu = chiitoitsuShanten(counts, m);
  const kokushi = kokushiShanten(counts, m);
  return { shanten: Math.min(standard, chiitoitsu, kokushi), standard, chiitoitsu, kokushi };
}

/** 手牌の向聴数。 */
export function shanten(hand: Hand): number {
  return calculateShanten(hand).shanten;
}

/**
 * 聴牌している手牌（槓を3枚と数えて13枚）の待ち牌の種類を返す。
 * 手牌と副露ですでに4枚使っている牌（純カラ）は含めない。
 * 聴牌していなければ空配列を返す。
 */
export function getWaits(hand: Hand): TileKind[] {
  const counts = toCounts(hand.concealed);
  const visible = toCounts(allTiles(hand));
  const waits: TileKind[] = [];
  for (let k = 0; k < TILE_KIND_COUNT; k++) {
    if ((visible[k] ?? 0) >= 4) continue;
    counts[k] = (counts[k] ?? 0) + 1;
    if (isAgari(counts)) waits.push(k);
    counts[k] = (counts[k] ?? 0) - 1;
  }
  return waits;
}

/** 聴牌しているか。 */
export function isTenpai(hand: Hand): boolean {
  return getWaits(hand).length > 0;
}

export interface DiscardOption {
  /** 捨てる牌の種類。 */
  readonly discard: TileKind;
  /** 捨てた後の向聴数。 */
  readonly shanten: number;
  /** 向聴数を進める牌（聴牌時は待ち牌）の種類。 */
  readonly acceptance: readonly TileKind[];
  /** 受け入れ枚数（自分の手牌に見えている枚数を除いた残り枚数の合計）。 */
  readonly acceptanceCount: number;
}

/**
 * 14枚相当の手牌について、各打牌候補の向聴数と受け入れを調べる。
 * 向聴数が小さい順、同じなら受け入れ枚数が多い順に並べて返す。
 */
export function analyzeDiscards(hand: Hand): DiscardOption[] {
  const counts = toCounts(hand.concealed);
  const visible = toCounts(allTiles(hand));
  const m = hand.melds.length;
  const options: DiscardOption[] = [];
  const shantenOf = (cs: number[]): number =>
    Math.min(standardShanten(cs, m), chiitoitsuShanten(cs, m), kokushiShanten(cs, m));

  for (let d = 0; d < TILE_KIND_COUNT; d++) {
    if ((counts[d] ?? 0) === 0) continue;
    counts[d] = (counts[d] ?? 0) - 1;
    const base = shantenOf(counts);
    const acceptance: TileKind[] = [];
    let acceptanceCount = 0;
    for (let k = 0; k < TILE_KIND_COUNT; k++) {
      const remaining = 4 - (visible[k] ?? 0);
      if (remaining <= 0) continue;
      counts[k] = (counts[k] ?? 0) + 1;
      if (shantenOf(counts) < base) {
        acceptance.push(k);
        acceptanceCount += remaining;
      }
      counts[k] = (counts[k] ?? 0) - 1;
    }
    counts[d] = (counts[d] ?? 0) + 1;
    options.push({ discard: d, shanten: base, acceptance, acceptanceCount });
  }
  return options.sort(
    (a, b) =>
      a.shanten - b.shanten || b.acceptanceCount - a.acceptanceCount || a.discard - b.discard,
  );
}

/** 牌の配列から向聴数を計算する簡易関数（副露なし）。 */
export function shantenOfTiles(tiles: readonly Tile[]): number {
  return shanten({ concealed: tiles, melds: [] });
}
