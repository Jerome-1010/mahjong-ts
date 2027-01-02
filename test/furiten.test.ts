import { checkFuriten, parseHand, parseTiles } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

const hand = parseHand("23m456p789s11122z"); // 1m-4m 待ち

describe("フリテン", () => {
  it("待ち牌を捨てていなければフリテンではない", () => {
    const r = checkFuriten({ hand, discards: parseTiles("9m5z") });
    expect(r.furiten).toBe(false);
    expect(r.waits).toHaveLength(2);
  });

  it("待ち牌のどれか1つでも捨てていれば捨て牌フリテン", () => {
    const r = checkFuriten({ hand, discards: parseTiles("4m") });
    expect(r.furiten).toBe(true);
    expect(r.kinds).toEqual(["discard"]);
  });

  it("見逃しによる同巡内フリテンと立直後フリテン", () => {
    expect(
      checkFuriten({ hand, discards: [], passedSinceLastDiscard: parseTiles("1m") }).kinds,
    ).toEqual(["temporary"]);
    expect(checkFuriten({ hand, discards: [], passedAfterRiichi: parseTiles("4m") }).kinds).toEqual(
      ["riichi"],
    );
  });

  it("聴牌していなければフリテンではない", () => {
    const r = checkFuriten({ hand: parseHand("23m456p789s11123z"), discards: parseTiles("1m") });
    expect(r.furiten).toBe(false);
  });

  it("役のない待ちでもフリテンになる", () => {
    // 副露した手で役がない待ちでも、形として和了になる牌は待ちとして扱う
    const r = checkFuriten({ hand: parseHand("[789s] 23m456p11122z"), discards: parseTiles("1m") });
    expect(r.furiten).toBe(true);
  });
});
