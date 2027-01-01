/** 以前の全探索による通常形の向聴数（テストの検算用）。 */
import { isHonor, numberOf, TILE_KIND_COUNT } from "../src/index.js";

export function referenceStandardShanten(counts: readonly number[], meldCount = 0): number {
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
