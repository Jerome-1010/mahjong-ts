/**
 * 向聴数・待ち・受け入れの計算。
 *
 * 向聴数は「あと何枚有効牌を引けば聴牌するか」を表す。
 * 0 なら聴牌、-1 なら和了形。
 */

import { isAgari } from "./agari.ts";
import { allTiles, type Hand } from "./hand.ts";
import { TILE_KIND_COUNT, type Tile, type TileKind, toCounts, YAOCHU_KINDS } from "./tile.ts";

interface Combo {
  readonly m: number;
  readonly t: number;
}

interface GroupCombos {
  /** 雀頭を含まない面子・搭子の組み合わせ（劣るものは除く）。 */
  readonly withoutPair: readonly Combo[];
  /** 雀頭を1つ含む組み合わせ。 */
  readonly withPair: readonly Combo[];
}

const groupCache = new Map<number, GroupCombos>();
const GROUP_CACHE_LIMIT = 200_000;

/** 面子数・搭子数ともに他より劣らない組み合わせだけを残す。 */
function pareto(combos: Combo[]): Combo[] {
  const result: Combo[] = [];
  for (const c of combos) {
    if (combos.some((o) => o !== c && o.m >= c.m && o.t >= c.t && (o.m > c.m || o.t > c.t)))
      continue;
    if (result.some((o) => o.m === c.m && o.t === c.t)) continue;
    result.push(c);
  }
  return result;
}

/**
 * 1つの色（萬子・筒子・索子・字牌のいずれか）について、取りうる面子数・搭子数の組み合わせを列挙する。
 * 結果は枚数の並びごとにキャッシュする。
 */
function groupCombos(counts: readonly number[], offset: number, numbered: boolean): GroupCombos {
  const size = numbered ? 9 : 7;
  let key = numbered ? 1 : 2;
  for (let i = 0; i < size; i++) key = key * 5 + (counts[offset + i] ?? 0);
  const cached = groupCache.get(key);
  if (cached) return cached;

  const work = counts.slice(offset, offset + size);
  const noPair: Combo[] = [];
  const pair: Combo[] = [];
  const dfs = (start: number, m: number, t: number, hasPair: boolean): void => {
    let i = start;
    while (i < size && (work[i] ?? 0) === 0) i++;
    if (i >= size) {
      (hasPair ? pair : noPair).push({ m, t });
      return;
    }
    const c = work[i] ?? 0;
    if (c >= 3) {
      work[i] = c - 3;
      dfs(i, m + 1, t, hasPair);
      work[i] = c;
    }
    if (numbered && i <= 6 && (work[i + 1] ?? 0) > 0 && (work[i + 2] ?? 0) > 0) {
      work[i] = c - 1;
      (work[i + 1] as number)--;
      (work[i + 2] as number)--;
      dfs(i, m + 1, t, hasPair);
      work[i] = c;
      (work[i + 1] as number)++;
      (work[i + 2] as number)++;
    }
    if (c >= 2) {
      work[i] = c - 2;
      if (!hasPair) dfs(i, m, t, true);
      dfs(i, m, t + 1, hasPair);
      work[i] = c;
    }
    if (numbered && i <= 7 && (work[i + 1] ?? 0) > 0) {
      work[i] = c - 1;
      (work[i + 1] as number)--;
      dfs(i, m, t + 1, hasPair);
      work[i] = c;
      (work[i + 1] as number)++;
    }
    if (numbered && i <= 6 && (work[i + 2] ?? 0) > 0) {
      work[i] = c - 1;
      (work[i + 2] as number)--;
      dfs(i, m, t + 1, hasPair);
      work[i] = c;
      (work[i + 2] as number)++;
    }
    work[i] = c - 1;
    dfs(i, m, t, hasPair);
    work[i] = c;
  };
  dfs(0, 0, 0, false);
  const result: GroupCombos = { withoutPair: pareto(noPair), withPair: pareto(pair) };
  if (groupCache.size >= GROUP_CACHE_LIMIT) groupCache.clear();
  groupCache.set(key, result);
  return result;
}

/**
 * 通常形（4面子1雀頭）の向聴数。
 * 色ごとに面子・搭子の取り方を列挙して組み合わせる（色ごとの結果はキャッシュする）。
 * @param counts 手の内の牌の枚数配列
 * @param meldCount 副露（暗槓を含む）の数
 */
export function standardShanten(counts: readonly number[], meldCount = 0): number {
  const maxSets = 4 - meldCount;
  const g0 = groupCombos(counts, 0, true);
  const g1 = groupCombos(counts, 9, true);
  const g2 = groupCombos(counts, 18, true);
  const g3 = groupCombos(counts, 27, false);
  let best = 8 - meldCount * 2;
  // 4色の組み合わせを、雀頭をどの色から取るか（取らないか）で分けて調べる
  for (let pairGroup = -1; pairGroup < 4; pairGroup++) {
    const l0 = pairGroup === 0 ? g0.withPair : g0.withoutPair;
    const l1 = pairGroup === 1 ? g1.withPair : g1.withoutPair;
    const l2 = pairGroup === 2 ? g2.withPair : g2.withoutPair;
    const l3 = pairGroup === 3 ? g3.withPair : g3.withoutPair;
    const pair = pairGroup >= 0 ? 1 : 0;
    for (let i0 = 0; i0 < l0.length; i0++) {
      const a = l0[i0] as Combo;
      for (let i1 = 0; i1 < l1.length; i1++) {
        const b = l1[i1] as Combo;
        for (let i2 = 0; i2 < l2.length; i2++) {
          const c = l2[i2] as Combo;
          const m3 = a.m + b.m + c.m;
          const t3 = a.t + b.t + c.t;
          for (let i3 = 0; i3 < l3.length; i3++) {
            const d = l3[i3] as Combo;
            const m = m3 + d.m;
            const t = t3 + d.t;
            const sets = m < maxSets ? m : maxSets;
            const rest = maxSets - sets;
            const v = 8 - 2 * (sets + meldCount) - (t < rest ? t : rest) - pair;
            if (v < best) best = v;
          }
        }
      }
    }
  }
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
  // 13枚相当の手牌なら、聴牌していなければ調べるまでもない
  if (hand.concealed.length + hand.melds.length * 3 === 13 && shanten(hand) !== 0) return [];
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
 * ただし受け入れが0枚の候補（自分で4枚使っている牌待ちの聴牌など）は、向聴数を1つ多いものとして並べる。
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
    const standard = standardShanten(counts, m);
    const chiitoitsu = chiitoitsuShanten(counts, m);
    const kokushi = kokushiShanten(counts, m);
    const base = Math.min(standard, chiitoitsu, kokushi);
    const kinds = counts.reduce((n, c) => n + (c > 0 ? 1 : 0), 0);
    const acceptance: TileKind[] = [];
    let acceptanceCount = 0;
    for (let k = 0; k < TILE_KIND_COUNT; k++) {
      const remaining = 4 - (visible[k] ?? 0);
      if (remaining <= 0) continue;
      let after: number;
      if (isIsolated(counts, k)) {
        // 手牌のどの牌とも面子・搭子・対子にならない牌は通常形の向聴数を変えない。
        // 七対子は種類が7未満なら、国士無双は新しい幺九牌なら1つ進む
        const c = chiitoitsu - (kinds < 7 ? 1 : 0);
        const y = YAOCHU_SET.has(k) ? kokushi - 1 : kokushi;
        after = Math.min(standard, c, y);
      } else {
        counts[k] = (counts[k] ?? 0) + 1;
        after = shantenOf(counts);
        counts[k] = (counts[k] ?? 0) - 1;
      }
      if (after < base) {
        acceptance.push(k);
        acceptanceCount += remaining;
      }
    }
    counts[d] = (counts[d] ?? 0) + 1;
    options.push({ discard: d, shanten: base, acceptance, acceptanceCount });
  }
  // 受け入れが0枚の形（純カラの聴牌など）は実質的に1つ手前の向聴数として並べる
  const effective = (o: DiscardOption) => o.shanten + (o.acceptanceCount === 0 ? 1 : 0);
  return options.sort(
    (a, b) =>
      effective(a) - effective(b) ||
      b.acceptanceCount - a.acceptanceCount ||
      a.shanten - b.shanten ||
      a.discard - b.discard,
  );
}

const YAOCHU_SET: ReadonlySet<TileKind> = new Set(YAOCHU_KINDS);

/** 手牌に同じ牌がなく、数牌なら前後2つ以内に同じ色の牌もない（面子・搭子・対子にならない）か。 */
function isIsolated(counts: readonly number[], k: TileKind): boolean {
  if ((counts[k] ?? 0) > 0) return false;
  if (k >= 27) return true;
  const n = k % 9;
  for (let dn = -2; dn <= 2; dn++) {
    if (dn === 0) continue;
    const j = n + dn;
    if (j >= 0 && j < 9 && (counts[k + dn] ?? 0) > 0) return false;
  }
  return true;
}

/** 牌の配列から向聴数を計算する簡易関数（副露なし）。 */
export function shantenOfTiles(tiles: readonly Tile[]): number {
  return shanten({ concealed: tiles, melds: [] });
}
