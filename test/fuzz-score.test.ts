/**
 * 副露を含む乱数の和了形で点数計算を試し、結果が満たすべき性質を確かめる。
 */

import {
  calculateScore,
  createRandom,
  EAST,
  type Hand,
  type Meld,
  makeMeld,
  removeTile,
  type Tile,
  tile,
  WINDS,
  type Wind,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

const MENZEN_ONLY = new Set([
  "riichi",
  "doubleRiichi",
  "ippatsu",
  "menzenTsumo",
  "pinfu",
  "iipeikou",
  "ryanpeikou",
  "chiitoitsu",
]);

interface Generated {
  hand: Hand;
  winTile: Tile;
}

/** 4面子1雀頭の和了形を作り、いくつかの面子を副露にする。和了牌は手の内から選ぶ。 */
function generate(rand: () => number): Generated | null {
  const used = new Array<number>(34).fill(0);
  const take = (k: number, n: number) => {
    if ((used[k] ?? 0) + n > 4) return false;
    used[k] = (used[k] ?? 0) + n;
    return true;
  };
  const pair = Math.floor(rand() * 34);
  if (!take(pair, 2)) return null;
  const concealed: Tile[] = [tile(pair), tile(pair)];
  const melds: Meld[] = [];
  for (let i = 0; i < 4; i++) {
    const r = rand();
    if (r < 0.55) {
      const start = Math.floor(rand() * 3) * 9 + Math.floor(rand() * 7);
      if (!(take(start, 1) && take(start + 1, 1) && take(start + 2, 1))) return null;
      const tiles = [tile(start), tile(start + 1), tile(start + 2)];
      if (rand() < 0.3) melds.push(makeMeld("chi", tiles));
      else concealed.push(...tiles);
    } else {
      const k = Math.floor(rand() * 34);
      const kan = rand() < 0.2;
      if (!take(k, kan ? 4 : 3)) return null;
      const tiles = Array.from({ length: kan ? 4 : 3 }, () => tile(k));
      const m = rand();
      if (kan) melds.push(makeMeld(m < 0.5 ? "ankan" : "minkan", tiles));
      else if (m < 0.3) melds.push(makeMeld("pon", tiles));
      else concealed.push(...tiles);
    }
  }
  const winTile = concealed[Math.floor(rand() * concealed.length)] as Tile;
  return { hand: { concealed, melds }, winTile };
}

describe("副露を含む乱数手牌の点数計算", () => {
  it("結果が満たすべき性質", () => {
    const rand = createRandom(2027);
    let checked = 0;
    let scored = 0;
    while (checked < 1500) {
      const g = generate(rand);
      if (!g) continue;
      checked++;
      const menzen = g.hand.melds.every((m) => m.type === "ankan");
      const tsumo = rand() < 0.5;
      const riichi = menzen && rand() < 0.4;
      const hasKan = g.hand.melds.some((m) => m.type !== "chi" && m.type !== "pon");
      const ctx = {
        winTile: g.winTile,
        tsumo,
        riichi,
        seatWind: WINDS[Math.floor(rand() * 4)] as Wind,
        roundWind: EAST as Wind,
        rinshan: tsumo && hasKan && rand() < 0.2,
        honba: Math.floor(rand() * 3),
      };
      const r = calculateScore(g.hand, ctx);
      // 13枚で渡しても同じ結果になる
      const r13 = calculateScore(removeTile(g.hand, g.winTile), ctx);
      expect(r13).toEqual(r);
      if (!r.ok) {
        expect(r.reason).toBe("no-yaku");
        expect(riichi || (menzen && tsumo) || ctx.rinshan).toBe(false);
        continue;
      }
      scored++;
      const ids: string[] = r.yaku.map((y) => y.id);
      if (!menzen) for (const id of ids) expect(MENZEN_ONLY.has(id)).toBe(false);
      if (r.yakuman > 0) {
        expect(r.han).toBe(0);
        expect(r.dora).toEqual({ dora: 0, uraDora: 0, redFives: 0 });
      } else {
        expect(r.han).toBeGreaterThanOrEqual(1);
        expect(r.fu).toBeGreaterThanOrEqual(20);
        expect(r.fu === 25 || r.fu % 10 === 0).toBe(true);
        // 門前ロンは必ず30符以上、副露した手も30符以上（平和ツモの20符だけが例外）
        if (r.fu === 20) expect(ids).toContain("pinfu");
        // 翻数の内訳が合う
        expect(r.yaku.reduce((a, y) => a + y.han, 0)).toBe(r.han);
      }
      // 同時に成立しない役の組み合わせ
      const never = [
        ["iipeikou", "ryanpeikou"],
        ["chanta", "junchan"],
        ["honitsu", "chinitsu"],
        ["riichi", "doubleRiichi"],
        ["chanta", "honroutou"],
        ["pinfu", "toitoi"],
        ["haitei", "rinshan"],
      ];
      for (const [a, b] of never)
        expect(ids.includes(a as string) && ids.includes(b as string)).toBe(false);
      expect(r.payment.handPoints % 100).toBe(0);
      expect(r.payment.total).toBeGreaterThanOrEqual(r.payment.handPoints);
    }
    expect(scored).toBeGreaterThan(500);
  });
});

describe("三人麻雀の乱数手牌", () => {
  /** 2萬〜8萬を使わない門前の4面子1雀頭を作る。 */
  function generate3(rand: () => number): Generated | null {
    const kinds = Array.from({ length: 34 }, (_, k) => k).filter((k) => k === 0 || k >= 8);
    const used = new Array<number>(34).fill(0);
    const take = (k: number, n: number) => {
      if ((used[k] ?? 0) + n > 4) return false;
      used[k] = (used[k] ?? 0) + n;
      return true;
    };
    const pick = () => kinds[Math.floor(rand() * kinds.length)] as number;
    const pair = pick();
    if (!take(pair, 2)) return null;
    const concealed: Tile[] = [tile(pair), tile(pair)];
    for (let i = 0; i < 4; i++) {
      if (rand() < 0.5) {
        const start = (1 + Math.floor(rand() * 2)) * 9 + Math.floor(rand() * 7);
        if (!(take(start, 1) && take(start + 1, 1) && take(start + 2, 1))) return null;
        concealed.push(tile(start), tile(start + 1), tile(start + 2));
      } else {
        const k = pick();
        if (!take(k, 3)) return null;
        concealed.push(tile(k), tile(k), tile(k));
      }
    }
    const winTile = concealed[Math.floor(rand() * concealed.length)] as Tile;
    return { hand: { concealed, melds: [] }, winTile };
  }

  it("ロンは4人と同じ点、ツモはツモ損 ≦ 折半、ツモ損 ≦ 4人", () => {
    const rand = createRandom(31);
    let checked = 0;
    for (let i = 0; i < 3000 && checked < 800; i++) {
      const g = generate3(rand);
      if (!g) continue;
      const seatWind = ([EAST, 28, 29] as const)[Math.floor(rand() * 3)] as Wind;
      const base = {
        winTile: g.winTile,
        seatWind,
        roundWind: EAST as Wind,
        riichi: true,
        honba: Math.floor(rand() * 3),
      };
      const ron4 = calculateScore(g.hand, { ...base, tsumo: false });
      const ron3 = calculateScore(g.hand, { ...base, tsumo: false }, { players: 3 });
      expect(ron3.ok).toBe(ron4.ok);
      if (!ron3.ok || !ron4.ok) continue;
      // 和了点は同じ。本場は三人麻雀が1本200点、四人麻雀が300点
      expect(ron3.payment.handPoints).toBe(ron4.payment.handPoints);
      expect(ron4.payment.total - ron3.payment.total).toBe(base.honba * 100);
      const t4 = calculateScore(g.hand, { ...base, tsumo: true });
      const t3 = calculateScore(g.hand, { ...base, tsumo: true }, { players: 3 });
      const split = calculateScore(
        g.hand,
        { ...base, tsumo: true },
        { players: 3, sanmaTsumo: "split" },
      );
      if (!t4.ok || !t3.ok || !split.ok) throw new Error("ツモでも和了のはず");
      expect(t3.payment.total).toBeLessThanOrEqual(t4.payment.total);
      expect(split.payment.total).toBeGreaterThanOrEqual(t3.payment.total);
      checked++;
    }
    expect(checked).toBeGreaterThan(300);
  });
});
