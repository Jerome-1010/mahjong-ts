import { basePoints, DEFAULT_RULES, EAST, SOUTH } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { calc, win, yakuIds } from "./helpers.ts";

describe("役の細かい条件", () => {
  it("自風の雀頭では平和にならない", () => {
    const r = win("23m456678p234s22z", "1m", { riichi: true }); // 南家で南の雀頭
    expect(yakuIds(r)).toEqual(["riichi"]);
    expect(r.fu).toBe(40);
  });

  it("客風の雀頭なら平和になる", () => {
    const r = win("23m456678p234s33z", "1m", { riichi: true }); // 西は客風
    expect(yakuIds(r)).toEqual(["pinfu", "riichi"]);
  });

  it("ダブ東の刻子は2翻", () => {
    const r = win("[111z] 23m456p789s55m", "1m", { seatWind: EAST, roundWind: EAST });
    expect(yakuIds(r)).toEqual(["roundWind", "seatWind"]);
    expect(r.han).toBe(2);
  });

  it("副露した一盃口は役にならない", () => {
    const r = calc("[789s] 112233m45p99s", "3p");
    expect(r.ok).toBe(false);
  });

  it("副露した三色同順は1翻、混全帯幺九も1翻", () => {
    const r = win("[123m] 123p12399s11z", "1z");
    expect(yakuIds(r)).toEqual(["chanta", "roundWind", "sanshokuDoujun"]);
    expect(r.han).toBe(3);
  });

  it("七対子の混老頭と字一色", () => {
    expect(yakuIds(win("1199m1199p11s1122z", "2z"))).toEqual(["chiitoitsu", "honroutou"]);
    expect(yakuIds(win("11223344556677z", "7z"))).toEqual(["tsuuiisou"]);
  });

  it("暗槓を含む四暗刻", () => {
    const r = win("(1111m) 333p555s7772z", "2z", { tsumo: true });
    expect(yakuIds(r)).toEqual(["suuankouTanki"]);
  });

  it("副露した大三元", () => {
    const r = win("[555z] [666z] 777z23m44p", "1m");
    expect(yakuIds(r)).toEqual(["daisangen"]);
    expect(r.payment.ron).toBe(32000);
  });

  it("親の純正九蓮宝燈ツモ", () => {
    const r = win("1112345678999p", "9p", { tsumo: true, seatWind: EAST });
    expect(yakuIds(r)).toEqual(["junseiChuuren"]);
    expect(r.payment.label).toBe("32000オール");
  });

  it("三暗刻はロンした刻子を数えない", () => {
    // 5s をロンすると 555s は明刻になり、三暗刻にならない（役なし）
    expect(calc("111m333p55s789s22z", "5s").ok).toBe(false);
    expect(yakuIds(win("111m333p55s789s22z", "5s", { riichi: true }))).toEqual(["riichi"]);
  });

  it("三暗刻（ツモなら3つ目の刻子も暗刻）", () => {
    const r = win("111m333p55s789s22z", "5s", { tsumo: true });
    expect(yakuIds(r)).toEqual(["menzenTsumo", "sanankou"]);
  });

  it("小四喜と混一色の複合は役満だけを数える", () => {
    const r = win("[111z] 222z333z44z12m", "3m");
    expect(yakuIds(r)).toEqual(["shousuushii"]);
  });

  it("一気通貫は同じ色の123・456・789", () => {
    expect(yakuIds(calcOk("123m456p789s11z23s", "1s"))).not.toContain("ittsu");
  });

  it("南場の南家は南の刻子でダブ南", () => {
    const r = win("[222z] 23m456p789s55m", "1m", { seatWind: SOUTH, roundWind: SOUTH });
    expect(r.han).toBe(2);
  });

  it("符: 幺九牌の暗槓は32符", () => {
    const r = win("(9999m) 123p456s78p55s", "9p", { riichi: true });
    expect(r.fuItems.find((i) => i.label.startsWith("暗槓"))?.fu).toBe(32);
    // 20 + 10(門前ロン) + 32 = 62 → 70符
    expect(r.fu).toBe(70);
  });

  it("符: ツモの2符は平和でなければ加わる", () => {
    const r = win("[555z] 456p789s23s11m", "1s", { tsumo: true });
    // 副底20 + 明刻(幺九)4 + ツモ2 = 26 → 30
    expect(r.fuItems.map((i) => i.fu)).toEqual([20, 2, 4]);
    expect(r.fu).toBe(30);
  });
});

function calcOk(hand: string, w: string) {
  const r = calc(hand, w, { riichi: true });
  if (!r.ok) throw new Error(r.message);
  return r;
}

describe("入力の検証（レビューの指摘）", () => {
  it("14枚の手牌で赤5を和了牌にするなら、手牌にも赤5が必要", () => {
    expect(() => calc("34m456p789s123m55p5m", "0m", { riichi: true })).toThrow();
    const r = win("34m456p789s123m55p0m", "0m", { riichi: true });
    expect(r.dora.redFives).toBe(1);
  });

  it("第一巡の和了と立直などの同時指定は例外", () => {
    expect(() =>
      calc("123m456p789s1122z", "1z", {
        tsumo: true,
        seatWind: EAST,
        firstTurn: true,
        riichi: true,
      }),
    ).toThrow();
    expect(() =>
      calc("123m456p789s1122z", "1z", { tsumo: true, firstTurn: true, lastTile: true }),
    ).toThrow();
  });

  it("本場と供託は整数", () => {
    expect(() => calc("23m456678p234s55s", "1m", { honba: 0.5 })).toThrow();
    expect(() => calc("23m456678p234s55s", "1m", { riichiSticks: 1.5 })).toThrow();
  });
});

describe("状況役の組み合わせ", () => {
  it("ダブル立直・一発・ツモ・平和・海底摸月で跳満", () => {
    const r = win("23m456678p234s55s", "1m", {
      tsumo: true,
      doubleRiichi: true,
      ippatsu: true,
      lastTile: true,
    });
    expect(yakuIds(r)).toEqual(["doubleRiichi", "haitei", "ippatsu", "menzenTsumo", "pinfu"]);
    expect(r.payment.label).toBe("3000-6000");
  });

  it("立直・河底撈魚", () => {
    const r = win("23m456678p234s55s", "1m", { riichi: true, lastTile: true });
    expect(yakuIds(r)).toEqual(["houtei", "pinfu", "riichi"]);
  });

  it("暗槓からの嶺上開花はツモの2符と槓の符がつく", () => {
    const r = win("(2222p) 456m78s11s345p", "9s", { tsumo: true, rinshan: true });
    expect(yakuIds(r)).toEqual(["menzenTsumo", "rinshan"]);
    // 副底20 + ツモ2 + 暗槓(中張)16 = 38 → 40符
    expect(r.fu).toBe(40);
  });

  it("副露した手でも槍槓だけで役になる", () => {
    const r = win("13m456p789s55s [789p]", "2m", { chankan: true });
    expect(yakuIds(r)).toEqual(["chankan"]);
    expect(r.wait).toBe("kanchan");
  });

  it("嶺上開花は副露していても成立する", () => {
    const r = win("[5555m] 123p789s34s99p", "2s", { tsumo: true, rinshan: true });
    expect(yakuIds(r)).toEqual(["rinshan"]);
  });
});

describe("大きな符", () => {
  it("幺九牌の暗槓2つと単騎待ちで100符", () => {
    const r = win("(1111m) (9999p) 234s567s5z", "5z", { riichi: true });
    // 副底20 + 門前ロン10 + 暗槓32×2 + 単騎2 + 三元牌の雀頭2 = 98 → 100符
    expect(r.fu).toBe(100);
    expect(r.payment.ron).toBe(3200);
  });
});

describe("人和の扱い", () => {
  const first = { firstTurn: true } as const;

  it("満貫として扱うルールでは、平和だけの手でも満貫", () => {
    const r = win("23m456678p234s55s", "1m", first, { renhou: "manganFixed" });
    expect(yakuIds(r)).toEqual(["renhouMangan"]);
    expect(r.payment.ron).toBe(8000);
  });

  it("通常の点数の方が高ければそちらを採用する", () => {
    const r = win("123m456m789m1112z", "2z", first, { renhou: "manganFixed" });
    expect(yakuIds(r)).toEqual(["honitsu", "ittsu", "roundWind"]);
    expect(r.payment.ron).toBe(12000);
  });

  it("役がなくても人和だけで満貫", () => {
    expect(calc("123m456p78s11z999m", "9s", first).ok).toBe(false);
    const r = win("123m456p78s11z999m", "9s", first, { renhou: "manganFixed" });
    expect(r.payment.ron).toBe(8000);
  });

  it("5翻の役として複合するルール", () => {
    const r = win("23m456678p234s55s", "4m", first, { renhou: "mangan" });
    expect(yakuIds(r)).toEqual(["pinfu", "renhouMangan", "tanyao"]);
    expect(r.han).toBe(7);
  });
});

describe("大車輪（ローカル役満）", () => {
  it("既定では採用せず、二盃口・清一色などで数える", () => {
    const r = win("2233445566778p", "8p", { riichi: true });
    expect(r.yaku.some((y) => y.id === "daisharin")).toBe(false);
    expect(yakuIds(r)).toContain("ryanpeikou");
    expect(yakuIds(r)).toContain("chinitsu");
  });

  it("採用すると役満になる", () => {
    const r = win("2233445566778p", "8p", {}, { daisharin: "pinzu" });
    expect(yakuIds(r)).toEqual(["daisharin"]);
    expect(r.payment.total).toBe(32000);
  });

  it("pinzu 設定では萬子の形は役満にならない", () => {
    const r = win("2233445566778m", "8m", {}, { daisharin: "pinzu" });
    expect(r.yaku.some((y) => y.yakuman > 0)).toBe(false);
  });

  it("allSuits 設定では萬子の大数隣・索子の大竹林も役満", () => {
    expect(yakuIds(win("2233445566778m", "8m", {}, { daisharin: "allSuits" }))).toEqual([
      "daisuurin",
    ]);
    expect(yakuIds(win("2233445566778s", "8s", {}, { daisharin: "allSuits" }))).toEqual([
      "daichikurin",
    ]);
  });

  it("1や9を含む七対子は大車輪ではない", () => {
    const r = win("1122334455667p", "7p", {}, { daisharin: "allSuits" });
    expect(r.yaku.some((y) => y.yakuman > 0)).toBe(false);
  });
});

describe("役と符の見直しで確かめた例", () => {
  it("幺九牌の暗槓と嶺上開花: 32符＋ツモ2符＋場風の雀頭2符で60符", () => {
    const r = win("(1111m) 234p567s11z45p", "3p", { tsumo: true, rinshan: true });
    expect(yakuIds(r)).toEqual(["menzenTsumo", "rinshan"]);
    expect(r.fu).toBe(60);
    expect(r.payment.label).toBe("1000-2000");
  });

  it("三連刻の形は三暗刻で数える方が高い", () => {
    const r = win("222333444m678s5s", "5s");
    expect(yakuIds(r)).toEqual(["sanankou", "tanyao"]);
    expect(r.fu).toBe(50);
  });

  it("混老頭と七対子は複合して25符4翻", () => {
    const r = win("1199m1199p11s22z3z", "3z");
    expect(yakuIds(r)).toEqual(["chiitoitsu", "honroutou"]);
    expect(r.payment.total).toBe(6400);
  });

  it("二盃口と平和は複合する", () => {
    const r = win("22334455m66p778p", "8p", { riichi: true });
    expect(yakuIds(r)).toEqual(["pinfu", "riichi", "ryanpeikou", "tanyao"]);
  });
});

describe("ミューテーションテストで見つかった抜けを埋める", () => {
  it("三元牌の雀頭は2符で、平和にならない", () => {
    const r = win("234m456p789s67m55z", "5m", { riichi: true });
    expect(yakuIds(r)).toEqual(["riichi"]);
    expect(r.fu).toBe(40);
  });

  it("10翻は倍満、11翻から三倍満", () => {
    expect(basePoints(10, 30, 0, DEFAULT_RULES).limit).toBe("baiman");
    expect(basePoints(11, 30, 0, DEFAULT_RULES).limit).toBe("sanbaiman");
    expect(basePoints(12, 30, 0, DEFAULT_RULES).limit).toBe("sanbaiman");
  });

  it("緑一色に發を必要とする設定では、發なしは役満にならない", () => {
    expect(yakuIds(win("2233446668882s", "2s"))).toEqual(["ryuuiisou"]);
    const r = win("2233446668882s", "2s", {}, { ryuuiisouRequiresHatsu: true });
    expect(r.yakuman).toBe(0);
  });

  it("風牌の刻子3つでも雀頭が風牌でなければ小四喜ではない", () => {
    const r = win("111z222z333z123m5p", "5p");
    expect(r.yakuman).toBe(0);
  });
});

describe("役の英語名", () => {
  it("すべての役に英語名があり、結果の役にも入る", async () => {
    const { YAKU_NAMES, YAKU_NAMES_EN } = await import("../src/index.ts");
    expect(Object.keys(YAKU_NAMES_EN).sort()).toEqual(Object.keys(YAKU_NAMES).sort());
    for (const name of Object.values(YAKU_NAMES_EN)) expect(name).toMatch(/^[A-Za-z0-9 ()-]+$/);
    const r = win("2233445566778p", "8p", { riichi: true });
    expect(r.yaku.find((y) => y.id === "ryanpeikou")?.nameEn).toBe("Ryanpeikou");
    const renhou = win("23m456678p234s55s", "1m", { firstTurn: true }, { renhou: "manganFixed" });
    expect(renhou.yaku[0]?.nameEn).toBe("Renhou");
  });
});
