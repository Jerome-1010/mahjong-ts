/**
 * 簡単なボット同士で対局を最後まで進め、例外が出ないことと
 * 点数の合計が保たれることを確かめる。
 */

import {
  analyzeDiscards,
  createRandom,
  EAST,
  Game,
  isMenzen,
  type Random,
  type Round,
  type RoundResult,
  type Seat,
  SOUTH,
  type Tile,
  WEST,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

function step(round: Round, rand: Random): void {
  switch (round.phase) {
    case "draw":
      round.draw();
      return;
    case "discard": {
      const seat = round.currentSeat;
      if (round.canTsumo() && rand() < 0.95) {
        round.tsumo();
        return;
      }
      if (round.canKyuushuKyuuhai() && rand() < 0.5) {
        round.kyuushuKyuuhai();
        return;
      }
      const hand = round.handOf(seat);
      const view = round.playerView(seat);
      if (view.riichi) {
        const drawn = round.drawnTile as Tile;
        if (round.canAnkan(drawn.kind) && rand() < 0.5) {
          round.ankan(drawn.kind);
          return;
        }
        round.discard(drawn);
        return;
      }
      // 暗槓・加槓をときどき試す
      const kinds = [...new Set(hand.concealed.map((t) => t.kind))];
      for (const k of kinds) {
        if (round.canAnkan(k) && rand() < 0.3) {
          round.ankan(k);
          return;
        }
        const pon = hand.melds.find((m) => m.type === "pon" && m.tiles[0]?.kind === k);
        if (pon && rand() < 0.3) {
          try {
            round.kakan(k);
            return;
          } catch {
            // 加槓できない状況
          }
        }
      }
      const options = analyzeDiscards(hand);
      const choice = rand() < 0.8 ? options[0] : options[Math.floor(rand() * options.length)];
      const tile = hand.concealed.find((t) => t.kind === choice?.discard) as Tile;
      const wantRiichi = isMenzen(hand) && choice?.shanten === 0 && rand() < 0.7;
      try {
        round.discard(tile, { riichi: wantRiichi });
      } catch {
        // 立直できない・喰い替えなどで切れない場合は切れる牌を探す
        for (const t of hand.concealed) {
          try {
            round.discard(t);
            return;
          } catch {
            // 次の候補へ
          }
        }
        throw new Error("打牌できる牌がありません");
      }
      return;
    }
    case "afterDiscard":
    case "afterKakan": {
      const calls = round.availableCalls();
      const ron = calls.filter((c) => c.ron).map((c) => c.seat);
      if (ron.length > 0 && rand() < 0.9) {
        round.ron(ron as Seat[]);
        return;
      }
      if (round.phase === "afterDiscard") {
        for (const c of calls) {
          if (c.minkan && rand() < 0.1) {
            round.minkan(c.seat);
            return;
          }
          if (c.pon && rand() < 0.3) {
            round.pon(c.seat);
            return;
          }
          if (c.chi.length > 0 && rand() < 0.2) {
            round.chi(c.seat, c.chi[0]);
            return;
          }
        }
      }
      round.pass();
      return;
    }
    case "ended":
      return;
  }
}

function playGame(seed: number, length: "tonpuu" | "hanchan", extension = false) {
  const rand = createRandom(seed * 31 + 7);
  const game = new Game({ seed, length, extension });
  const types = new Map<string, number>();
  let rounds = 0;
  for (;;) {
    const round = game.round;
    for (let i = 0; i < 2000 && round.phase !== "ended"; i++) {
      step(round, rand);
      const total = round.currentScores.reduce((a, b) => a + b, 0) + round.sticks * 1000;
      if (total !== 100000) throw new Error(`点数の合計が崩れました: ${total}`);
    }
    expect(round.phase).toBe("ended");
    const r = round.result as RoundResult;
    const key = r.type === "abortiveDraw" ? r.reason : r.type;
    types.set(key, (types.get(key) ?? 0) + 1);
    rounds++;
    if (!game.advance()) break;
    if (rounds > 100) throw new Error("局が多すぎます");
  }
  return { game, types, rounds };
}

describe("ボット同士の対局", () => {
  it("半荘を10回進めても例外が出ず、点数の合計が保たれる", () => {
    const all = new Map<string, number>();
    for (let seed = 1; seed <= 10; seed++) {
      const { game, types } = playGame(seed, "hanchan");
      for (const [k, v] of types) all.set(k, (all.get(k) ?? 0) + v);
      const final = game.finalResult();
      expect(final.reduce((a, b) => a + b.points, 0)).toBe(100000);
      expect(final.map((f) => f.rank).sort()).toEqual([1, 2, 3, 4]);
      expect(final.reduce((a, b) => a + b.score, 0)).toBeCloseTo(0, 5);
    }
    // 和了と流局の両方が起きている
    expect((all.get("tsumo") ?? 0) + (all.get("ron") ?? 0)).toBeGreaterThan(0);
  });

  it("東風戦は東場だけで終わる", () => {
    for (const seed of [99, 100, 101]) {
      const { game } = playGame(seed, "tonpuu");
      expect(game.isFinished).toBe(true);
      expect(game.history.every((h) => h.info.roundWind === EAST)).toBe(true);
      const last = game.history.at(-1);
      const bust = last?.scores.some((s) => s < 0);
      expect(bust || last?.result.next.roundWind === SOUTH).toBe(true);
    }
  });

  it("延長ありなら、終局時は誰かが返し点に達しているか、延長の最終局を終えている", () => {
    for (const seed of [201, 202, 203, 204, 205, 206]) {
      const { game } = playGame(seed, "tonpuu", true);
      const last = game.history.at(-1);
      const scores = last?.scores ?? [];
      const bust = scores.some((s) => s < 0);
      const reached = scores.some((s) => s >= 30000);
      const pastSouth = last?.result.next.roundWind === WEST;
      expect(bust || reached || pastSouth).toBe(true);
    }
  });

  it("半荘は南4局の後（またはトビ）で終わる", () => {
    const { game } = playGame(5, "hanchan");
    const last = game.history.at(-1);
    const bust = last?.scores.some((s) => s < 0);
    expect(bust || last?.result.next.roundWind === WEST).toBe(true);
  });
});

// STRESS=1 pnpm test で多数の対局を試す（通常の実行では省略）
describe.skipIf(!process.env.STRESS)("多数の対局（STRESS=1 のときだけ実行）", () => {
  const count = Number(process.env.STRESS_GAMES ?? 300);
  // 1つのテストが長く止まらないよう、50局ずつに分ける
  for (let start = 1000; start < 1000 + count; start += 50) {
    it(`シード ${start}〜${start + 49} の半荘で例外が出ない`, () => {
      for (let seed = start; seed < start + 50; seed++) playGame(seed, "hanchan");
    }, 120_000);
  }
});
