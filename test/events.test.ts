import {
  playRoundWithBots,
  Round,
  type RoundEvent,
  type Tile,
  tilesToString,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

function removeExact(hand: Tile[], t: Tile): void {
  let i = hand.findIndex((x) => x.kind === t.kind && x.red === t.red);
  if (i < 0) i = hand.findIndex((x) => x.kind === t.kind);
  if (i < 0)
    throw new Error(`牌譜の再生で手牌にない牌を取り除こうとしました: ${tilesToString([t])}`);
  hand.splice(i, 1);
}

/** 牌譜だけから各人の手の内を再現する。 */
function replay(events: readonly RoundEvent[]): Tile[][] {
  let hands: Tile[][] = [];
  let lastDiscard: Tile | null = null;
  for (const e of events) {
    switch (e.type) {
      case "deal":
        hands = e.hands.map((h) => [...h]);
        break;
      case "draw":
        hands[e.seat]?.push(e.tile);
        break;
      case "discard":
        removeExact(hands[e.seat] as Tile[], e.tile);
        lastDiscard = e.tile;
        break;
      case "call": {
        const rest = [...e.meld.tiles];
        removeExact(rest, lastDiscard as Tile);
        for (const t of rest) removeExact(hands[e.seat] as Tile[], t);
        break;
      }
      case "ankan":
        for (const t of e.meld.tiles) removeExact(hands[e.seat] as Tile[], t);
        break;
      case "kakan": {
        const hand = hands[e.seat] as Tile[];
        const added = hand.find((t) => t.kind === e.meld.tiles[0]?.kind) as Tile;
        removeExact(hand, added);
        break;
      }
      default:
        break;
    }
  }
  return hands;
}

describe("牌譜", () => {
  it("牌譜だけから終局時の手牌を再現できる", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const round = new Round({ seed });
      playRoundWithBots(round);
      const events = round.events;
      expect(events[0]?.type).toBe("deal");
      expect(events.at(-1)?.type).toBe("end");
      const hands = replay(events);
      for (const s of [0, 1, 2, 3] as const) {
        expect(tilesToString(hands[s] as Tile[])).toBe(tilesToString(round.handOf(s).concealed));
      }
      const draws = events.filter((e) => e.type === "draw").length;
      const discards = events.filter((e) => e.type === "discard").length;
      const totalDiscards = [0, 1, 2, 3].reduce(
        (n, s) => n + round.playerView(s as 0 | 1 | 2 | 3).discards.length,
        0,
      );
      expect(discards).toBe(totalDiscards);
      // チー・ポンの後はツモなしで打牌する
      const calls = events.filter((e) => e.type === "call" && e.meld.type !== "minkan").length;
      expect(draws + calls).toBeGreaterThanOrEqual(discards);
      const doraEvents = events.filter((e) => e.type === "dora").length;
      expect(doraEvents + 1).toBe(round.doraIndicators.length);
    }
  });
});
