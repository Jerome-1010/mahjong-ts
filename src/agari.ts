/**
 * 和了形の判定と面子分解。
 */

import { type Hand, isOpenMeld, type Meld, meldKind } from "./hand.js";
import { isHonor, numberOf, TILE_KIND_COUNT, type TileKind, YAOCHU_KINDS } from "./tile.js";

export type MentsuKind = "shuntsu" | "koutsu" | "kantsu";

/** 面子。順子なら `first` は先頭の牌、刻子・槓子ならその牌。 */
export interface Mentsu {
  readonly kind: MentsuKind;
  readonly first: TileKind;
  /** 明刻・明槓・チーなど、門前でない面子なら true。ロンで完成した刻子は明刻扱いで true。 */
  readonly open: boolean;
  /** 副露から来た面子なら true。 */
  readonly fromMeld: boolean;
}

export interface StandardForm {
  readonly form: "standard";
  readonly pair: TileKind;
  /** 副露を含む4つの面子。 */
  readonly mentsu: readonly Mentsu[];
}

export interface ChiitoitsuForm {
  readonly form: "chiitoitsu";
  readonly pairs: readonly TileKind[];
}

export interface KokushiForm {
  readonly form: "kokushi";
  /** 2枚ある幺九牌。 */
  readonly pair: TileKind;
}

export type AgariForm = StandardForm | ChiitoitsuForm | KokushiForm;

/** 手の内だけの分解結果（副露を含まない）。 */
export interface ConcealedDecomposition {
  readonly pair: TileKind;
  readonly sets: readonly { kind: "shuntsu" | "koutsu"; first: TileKind }[];
}

function canStartSequence(kind: TileKind): boolean {
  return !isHonor(kind) && numberOf(kind) <= 7;
}

/**
 * 枚数配列（合計 3n+2 枚）を「雀頭1つ + 面子 n 個」に分解するすべての方法を列挙する。
 * 同じ組み合わせは1回だけ返す。
 */
export function decomposeConcealed(counts: readonly number[]): ConcealedDecomposition[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total % 3 !== 2) return [];
  const results: ConcealedDecomposition[] = [];
  const seen = new Set<string>();
  const work = [...counts];
  for (let pair = 0; pair < TILE_KIND_COUNT; pair++) {
    if ((work[pair] ?? 0) < 2) continue;
    work[pair] = (work[pair] ?? 0) - 2;
    const sets: { kind: "shuntsu" | "koutsu"; first: TileKind }[] = [];
    extractSets(work, 0, sets, (found) => {
      const key = `${pair}|${found
        .map((s) => `${s.kind[0]}${s.first}`)
        .sort()
        .join(",")}`;
      if (seen.has(key)) return;
      seen.add(key);
      results.push({ pair, sets: [...found] });
    });
    work[pair] = (work[pair] ?? 0) + 2;
  }
  return results;
}

function extractSets(
  work: number[],
  start: number,
  sets: { kind: "shuntsu" | "koutsu"; first: TileKind }[],
  emit: (sets: { kind: "shuntsu" | "koutsu"; first: TileKind }[]) => void,
): void {
  let i = start;
  while (i < TILE_KIND_COUNT && (work[i] ?? 0) === 0) i++;
  if (i >= TILE_KIND_COUNT) {
    emit(sets);
    return;
  }
  const c = work[i] ?? 0;
  if (c >= 3) {
    work[i] = c - 3;
    sets.push({ kind: "koutsu", first: i });
    extractSets(work, i, sets, emit);
    sets.pop();
    work[i] = c;
  }
  if (canStartSequence(i) && (work[i + 1] ?? 0) > 0 && (work[i + 2] ?? 0) > 0) {
    work[i] = c - 1;
    work[i + 1] = (work[i + 1] ?? 0) - 1;
    work[i + 2] = (work[i + 2] ?? 0) - 1;
    sets.push({ kind: "shuntsu", first: i });
    extractSets(work, i, sets, emit);
    sets.pop();
    work[i] = c;
    work[i + 1] = (work[i + 1] ?? 0) + 1;
    work[i + 2] = (work[i + 2] ?? 0) + 1;
  }
}

const completeCache = new Map<number, boolean>();

/** 1色の枚数の並びがすべて面子（と、needPair なら雀頭1つ）に分けられるか。 */
function groupComplete(counts: readonly number[], offset: number, numbered: boolean): boolean {
  const size = numbered ? 9 : 7;
  let key = numbered ? 1 : 2;
  let total = 0;
  for (let i = 0; i < size; i++) {
    const c = counts[offset + i] ?? 0;
    key = key * 5 + c;
    total += c;
  }
  if (total % 3 === 1) return false;
  const cached = completeCache.get(key);
  if (cached !== undefined) return cached;
  const work = counts.slice(offset, offset + size);
  const solve = (needPair: boolean): boolean => {
    let i = 0;
    while (i < size && (work[i] ?? 0) === 0) i++;
    if (i >= size) return !needPair;
    const c = work[i] ?? 0;
    if (needPair && c >= 2) {
      work[i] = c - 2;
      const ok = solve(false);
      work[i] = c;
      if (ok) return true;
    }
    if (c >= 3) {
      work[i] = c - 3;
      const ok = solve(needPair);
      work[i] = c;
      if (ok) return true;
    }
    if (numbered && i <= 6 && (work[i + 1] ?? 0) > 0 && (work[i + 2] ?? 0) > 0) {
      work[i] = c - 1;
      (work[i + 1] as number)--;
      (work[i + 2] as number)--;
      const ok = solve(needPair);
      work[i] = c;
      (work[i + 1] as number)++;
      (work[i + 2] as number)++;
      if (ok) return true;
    }
    return false;
  };
  const result = solve(total % 3 === 2);
  if (completeCache.size > 200_000) completeCache.clear();
  completeCache.set(key, result);
  return result;
}

/** 通常形（4面子1雀頭）で和了っているか。枚数が 3n+2 でなければ false。 */
export function isStandardAgari(counts: readonly number[]): boolean {
  let pairGroups = 0;
  for (let g = 0; g < 4; g++) {
    let total = 0;
    for (let i = g * 9; i < Math.min(g * 9 + 9, TILE_KIND_COUNT); i++) total += counts[i] ?? 0;
    if (total % 3 === 1) return false;
    if (total % 3 === 2) pairGroups++;
  }
  if (pairGroups !== 1) return false;
  return (
    groupComplete(counts, 0, true) &&
    groupComplete(counts, 9, true) &&
    groupComplete(counts, 18, true) &&
    groupComplete(counts, 27, false)
  );
}

/** 七対子の形か（14枚、異なる7種の対子。4枚使いは認めない）。 */
export function isChiitoitsu(counts: readonly number[]): boolean {
  let pairs = 0;
  for (const c of counts) {
    if (c === 2) pairs++;
    else if (c !== 0) return false;
  }
  return pairs === 7;
}

/** 国士無双の形か（幺九牌13種すべてと、そのうち1種がもう1枚）。 */
export function isKokushi(counts: readonly number[]): boolean {
  let total = 0;
  let hasPair = false;
  for (let k = 0; k < TILE_KIND_COUNT; k++) {
    const c = counts[k] ?? 0;
    total += c;
    if (c === 0) continue;
    if (!YAOCHU_KINDS.includes(k)) return false;
    if (c === 2) {
      if (hasPair) return false;
      hasPair = true;
    } else if (c !== 1) {
      return false;
    }
  }
  return total === 14 && hasPair;
}

/**
 * 手の内の枚数配列が和了形かどうか。
 * 副露がある場合（手の内が14枚未満）は通常形のみを判定する。
 */
export function isAgari(counts: readonly number[]): boolean {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 14 && (isChiitoitsu(counts) || isKokushi(counts))) return true;
  return isStandardAgari(counts);
}

function meldToMentsu(meld: Meld): Mentsu {
  const kind: MentsuKind =
    meld.type === "chi" ? "shuntsu" : meld.type === "pon" ? "koutsu" : "kantsu";
  return { kind, first: meldKind(meld), open: isOpenMeld(meld), fromMeld: true };
}

/**
 * 和了した手牌（手の内 + 副露で14枚相当）のすべての和了形を列挙する。
 * ここではロン/ツモによる明刻の扱いは考慮しない（すべて暗刻として返す）。
 */
export function findAgariForms(hand: Hand): AgariForm[] {
  const counts = new Array<number>(TILE_KIND_COUNT).fill(0);
  for (const t of hand.concealed) counts[t.kind] = (counts[t.kind] ?? 0) + 1;
  const forms: AgariForm[] = [];
  const meldMentsu = hand.melds.map(meldToMentsu);
  for (const d of decomposeConcealed(counts)) {
    forms.push({
      form: "standard",
      pair: d.pair,
      mentsu: [
        ...meldMentsu,
        ...d.sets.map((s) => ({ kind: s.kind, first: s.first, open: false, fromMeld: false })),
      ],
    });
  }
  if (hand.melds.length === 0) {
    if (isChiitoitsu(counts)) {
      forms.push({
        form: "chiitoitsu",
        pairs: counts.flatMap((c, k) => (c === 2 ? [k] : [])),
      });
    }
    if (isKokushi(counts)) {
      forms.push({ form: "kokushi", pair: counts.indexOf(2) });
    }
  }
  return forms;
}
