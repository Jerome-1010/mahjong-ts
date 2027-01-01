/**
 * 乱数で作った手牌を使い、計算同士の整合性を確かめるテスト。
 * 乱数は固定シードなので結果は毎回同じになる。
 */
import { describe, expect, it } from "vitest";
import {
  calculateScore,
  chiitoitsuShanten,
  EAST,
  isAgari,
  kokushiShanten,
  parseTile,
  standardShanten,
  TILE_KIND_COUNT,
  type Tile,
  tile,
  WINDS,
  type Wind,
} from "../src/index.js";
import { referenceStandardShanten } from "./reference-shanten.js";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomCounts(rand: () => number, n: number): number[] {
  const wall: number[] = [];
  for (let k = 0; k < TILE_KIND_COUNT; k++) for (let i = 0; i < 4; i++) wall.push(k);
  const counts = new Array<number>(TILE_KIND_COUNT).fill(0);
  for (let i = 0; i < n; i++) {
    const j = Math.floor(rand() * wall.length);
    const k = wall.splice(j, 1)[0] as number;
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}

const shantenOf = (c: number[]) =>
  Math.min(standardShanten(c), chiitoitsuShanten(c), kokushiShanten(c));

describe("向聴数の整合性", () => {
  const rand = rng(12345);

  it("色ごとに分けた計算は、全探索の結果と一致する", () => {
    for (let i = 0; i < 500; i++) {
      const melds = Math.floor(rand() * 4);
      const size = 14 - melds * 3 - (rand() < 0.5 ? 1 : 0);
      const c = randomCounts(rand, size);
      expect(standardShanten(c, melds)).toBe(referenceStandardShanten(c, melds));
    }
  });

  it("清一色のような1色に偏った手でも全探索と一致する", () => {
    // 全探索は1色に偏った手で遅いため件数を絞る
    for (let i = 0; i < 40; i++) {
      const c = new Array<number>(TILE_KIND_COUNT).fill(0);
      let n = 0;
      while (n < 13 + (i % 2)) {
        const k = Math.floor(rand() * 9) + (i % 3) * 9;
        if ((c[k] ?? 0) >= 4) continue;
        c[k] = (c[k] ?? 0) + 1;
        n++;
      }
      expect(standardShanten(c)).toBe(referenceStandardShanten(c));
    }
  });

  it("14枚の向聴数が -1 になるのは和了形のときだけ", () => {
    for (let i = 0; i < 300; i++) {
      const c = randomCounts(rand, 14);
      expect(shantenOf(c) === -1).toBe(isAgari(c));
    }
  });

  it("14枚の向聴数は、1枚捨てた13枚の向聴数の最小値に等しい", () => {
    for (let i = 0; i < 100; i++) {
      const c = randomCounts(rand, 14);
      let min = Number.POSITIVE_INFINITY;
      for (let k = 0; k < TILE_KIND_COUNT; k++) {
        if ((c[k] ?? 0) === 0) continue;
        c[k] = (c[k] ?? 0) - 1;
        min = Math.min(min, standardShanten(c));
        c[k] = (c[k] ?? 0) + 1;
      }
      expect(standardShanten(c)).toBe(min);
    }
  });

  it("13枚の手に1枚加えると向聴数はちょうど1つ進められる（牌の枚数制限を除く）", () => {
    for (let i = 0; i < 100; i++) {
      const c = randomCounts(rand, 13);
      const base = standardShanten(c);
      let min = Number.POSITIVE_INFINITY;
      for (let k = 0; k < TILE_KIND_COUNT; k++) {
        c[k] = (c[k] ?? 0) + 1;
        const s = standardShanten(c);
        expect(s === base || s === base - 1).toBe(true);
        min = Math.min(min, s);
        c[k] = (c[k] ?? 0) - 1;
      }
      expect(min).toBe(base - 1);
    }
  });

  it("13枚の向聴数が0なら、和了になる牌が存在する", () => {
    let checked = 0;
    for (let i = 0; i < 3000 && checked < 30; i++) {
      // 和了形から1枚抜いて聴牌形を作る
      const c = randomAgariCounts(rand);
      const k = c.findIndex((x) => x > 0);
      c[k] = (c[k] ?? 0) - 1;
      expect(standardShanten(c)).toBe(0);
      checked++;
    }
    expect(checked).toBe(30);
  });
});

/** 4面子1雀頭の和了形（副露なし）をランダムに作る。 */
function randomAgariCounts(rand: () => number): number[] {
  for (;;) {
    const c = new Array<number>(TILE_KIND_COUNT).fill(0);
    const pair = Math.floor(rand() * TILE_KIND_COUNT);
    c[pair] = 2;
    for (let i = 0; i < 4; i++) {
      if (rand() < 0.6) {
        const suit = Math.floor(rand() * 3);
        const start = suit * 9 + Math.floor(rand() * 7);
        for (let j = 0; j < 3; j++) c[start + j] = (c[start + j] ?? 0) + 1;
      } else {
        const k = Math.floor(rand() * TILE_KIND_COUNT);
        c[k] = (c[k] ?? 0) + 3;
      }
    }
    if (c.every((x) => x <= 4)) return c;
  }
}

describe("点数計算の整合性", () => {
  const rand = rng(777);

  it("ランダムな和了形で例外が出ず、結果が妥当な範囲に収まる", () => {
    let scored = 0;
    for (let i = 0; i < 400; i++) {
      const counts = randomAgariCounts(rand);
      const tiles: Tile[] = [];
      counts.forEach((c, k) => {
        for (let j = 0; j < c; j++) tiles.push(tile(k));
      });
      const winTile = tiles[Math.floor(rand() * tiles.length)] as Tile;
      const seatWind = WINDS[Math.floor(rand() * 4)] as Wind;
      const tsumo = rand() < 0.5;
      const riichi = rand() < 0.5;
      const r = calculateScore(
        { concealed: tiles, melds: [] },
        {
          winTile,
          tsumo,
          seatWind,
          roundWind: EAST,
          riichi,
          doraIndicators: [parseTile("1m")],
        },
      );
      if (!r.ok) {
        expect(r.reason).toBe("no-yaku");
        expect(riichi || tsumo).toBe(false); // 門前なら立直かツモで必ず役がある
        continue;
      }
      scored++;
      expect(r.yaku.length).toBeGreaterThan(0);
      if (r.yakuman === 0) {
        expect(r.han).toBeGreaterThanOrEqual(1);
        expect(r.fu === 25 || r.fu % 10 === 0).toBe(true);
        expect(r.fu).toBeGreaterThanOrEqual(20);
      }
      expect(r.payment.handPoints).toBeGreaterThanOrEqual(1000);
      expect(r.payment.handPoints % 100).toBe(0);
      const dealer = seatWind === EAST;
      if (!tsumo) expect(r.payment.ron).toBe(r.payment.handPoints);
      if (tsumo && dealer) expect(r.payment.tsumoFromDealer).toBeUndefined();
    }
    expect(scored).toBeGreaterThan(200);
  });
});
