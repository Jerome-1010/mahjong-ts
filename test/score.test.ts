import { EAST, SOUTH } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { calc, win, yakuIds } from "./helpers.ts";

describe("基本的な和了", () => {
  it("平和のみ 30符1翻 1000点", () => {
    const r = win("23m456678p234s55s", "1m");
    expect(yakuIds(r)).toEqual(["pinfu"]);
    expect(r.fu).toBe(30);
    expect(r.han).toBe(1);
    expect(r.payment.ron).toBe(1000);
    expect(r.wait).toBe("ryanmen");
  });

  it("平和・断幺九 30符2翻 2000点", () => {
    const r = win("23m456678p234s55s", "4m");
    expect(yakuIds(r)).toEqual(["pinfu", "tanyao"]);
    expect(r.payment.ron).toBe(2000);
  });

  it("立直・ツモ・平和・断幺九 20符4翻 1300-2600", () => {
    const r = win("34m567p22s345678s", "2m", { tsumo: true, riichi: true });
    expect(yakuIds(r)).toEqual(["menzenTsumo", "pinfu", "riichi", "tanyao"]);
    expect(r.fu).toBe(20);
    expect(r.han).toBe(4);
    expect(r.payment.tsumoFromDealer).toBe(2600);
    expect(r.payment.tsumoFromNonDealer).toBe(1300);
    expect(r.payment.label).toBe("1300-2600");
    expect(r.payment.total).toBe(5200);
  });

  it("ツモ・平和・断幺九 20符3翻 700-1300", () => {
    const r = win("34m567p22s345678s", "2m", { tsumo: true });
    expect(r.payment.label).toBe("700-1300");
  });

  it("ツモ平和 20符2翻 400-700", () => {
    const r = win("23m456678p234s55s", "1m", { tsumo: true });
    expect(yakuIds(r)).toEqual(["menzenTsumo", "pinfu"]);
    expect(r.payment.label).toBe("400-700");
  });

  it("ツモ平和なしのルールでは平和がつかず30符になる", () => {
    const r = win("23m456678p234s55s", "1m", { tsumo: true }, { pinfuTsumo: false });
    expect(yakuIds(r)).toEqual(["menzenTsumo"]);
    expect(r.fu).toBe(30);
    expect(r.payment.label).toBe("300-500");
  });

  it("親の 30符3翻 5800点", () => {
    const r = win("34m567p22s345678s", "5m", { riichi: true, seatWind: EAST });
    expect(r.han).toBe(3);
    expect(r.payment.ron).toBe(5800);
  });

  it("親の 30符4翻 11600点、切り上げ満貫なら 12000点", () => {
    const opts = { riichi: true, ippatsu: true, seatWind: EAST } as const;
    expect(win("34m567p22s345678s", "2m", opts).payment.ron).toBe(11600);
    const kiriage = win("34m567p22s345678s", "2m", opts, { kiriageMangan: true });
    expect(kiriage.payment.ron).toBe(12000);
    expect(kiriage.limitName).toBe("満貫");
  });

  it("役牌（副露）30符1翻、ツモなら 300-500", () => {
    const r = win("123m456p789s5z [777z]", "5z");
    expect(yakuIds(r)).toEqual(["chun"]);
    expect(r.fu).toBe(30);
    expect(r.payment.ron).toBe(1000);
    expect(win("123m456p789s5z [777z]", "5z", { tsumo: true }).payment.label).toBe("300-500");
  });

  it("13枚でも14枚でも同じ結果になる", () => {
    const a = win("23m456678p234s55s", "1m");
    const b = win("123m456678p234s55s", "1m");
    expect(b.payment).toEqual(a.payment);
  });
});

describe("和了できない場合", () => {
  it("役がない", () => {
    const r = calc("[123m] 456p789s23m55p", "1m");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no-yaku");
  });

  it("ドラだけでは和了できない", () => {
    const r = calc("[123m] 456p789s23m55p", "1m", { dora: "4p" });
    expect(r.ok).toBe(false);
  });

  it("和了形でない", () => {
    const r = calc("123m456p789s1123z", "4z");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("not-agari");
  });

  it("不正な状況は例外にする", () => {
    expect(() => calc("23m456678p234s55s", "1m", { ippatsu: true })).toThrow();
    expect(() => calc("[123m] 456p789s23m55p", "1m", { riichi: true })).toThrow();
    expect(() => calc("23m456678p234s55s", "1m", { rinshan: true, tsumo: true })).toThrow();
    expect(() => calc("23m456678p234s55s", "1m", { chankan: true, tsumo: true })).toThrow();
  });

  it("不正な手牌は例外にする", () => {
    expect(() => calc("11111m456p789s11z", "2z")).toThrow();
    expect(() => calc("23m456678p234s5s", "1m")).toThrow();
    expect(() => calc("23m406678p234s55s", "0p")).toThrow(); // 赤5pが2枚
  });
});

describe("本場と供託", () => {
  it("ロンは1本場につき300点、供託は和了者が受け取る", () => {
    const r = win("23m456678p234s55s", "1m", { honba: 2, riichiSticks: 1 });
    expect(r.payment.ron).toBe(1600);
    expect(r.payment.handPoints).toBe(1000);
    expect(r.payment.total).toBe(2600);
  });

  it("ツモは1本場につき各自100点", () => {
    const r = win("34m567p22s345678s", "2m", { tsumo: true, riichi: true, honba: 1 });
    expect(r.payment.tsumoFromDealer).toBe(2700);
    expect(r.payment.tsumoFromNonDealer).toBe(1400);
    expect(r.payment.total).toBe(5500);
  });

  it("親ツモはオール", () => {
    const r = win("34m567p22s345678s", "2m", { tsumo: true, riichi: true, seatWind: EAST });
    expect(r.payment.label).toBe("2600オール");
    expect(r.payment.total).toBe(7800);
  });
});

describe("七対子", () => {
  it("立直・七対子 25符3翻 3200点", () => {
    const r = win("1122m3344p5566s7z", "7z", { riichi: true });
    expect(yakuIds(r)).toEqual(["chiitoitsu", "riichi"]);
    expect(r.fu).toBe(25);
    expect(r.payment.ron).toBe(3200);
  });

  it("門前ツモ・七対子 25符3翻 800-1600", () => {
    const r = win("1122m3344p5566s7z", "7z", { tsumo: true });
    expect(r.payment.label).toBe("800-1600");
  });

  it("二盃口と七対子の両方に読める形は二盃口を採用する", () => {
    const r = win("112233m445566p2z", "2z", { riichi: true });
    expect(yakuIds(r)).toEqual(["riichi", "ryanpeikou"]);
    expect(r.payment.ron).toBe(8000);
  });

  it("断幺九・混一色などと複合する", () => {
    const r = win("2244m6688p3355s7s", "7s");
    expect(yakuIds(r)).toEqual(["chiitoitsu", "tanyao"]);
    const h = win("1133557799m1122z", "2z");
    expect(h.yaku.map((y) => y.id)).toContain("honitsu");
  });
});

describe("待ちの読み分け", () => {
  it("嵌張と両面の両方に読めるときは高い方（平和）を採用する", () => {
    // 3455 6m + 4m は 345m+456m。4m を 345m の嵌張とも 456m の両面とも読める
    const r = win("34556m789p123s99s", "4m", { riichi: true });
    expect(r.wait).toBe("ryanmen");
    expect(yakuIds(r)).toEqual(["pinfu", "riichi"]);
    expect(r.payment.ron).toBe(2000);
  });

  it("ロンで完成した刻子は明刻扱い（四暗刻にならない）", () => {
    const ron = win("111m333p555s2277z", "7z");
    expect(yakuIds(ron)).toEqual(["chun", "sanankou", "toitoi"]);
    expect(ron.fu).toBe(60);
    expect(ron.payment.ron).toBe(8000);
    const tsumo = win("111m333p555s2277z", "7z", { tsumo: true });
    expect(yakuIds(tsumo)).toEqual(["suuankou"]);
    expect(tsumo.payment.label).toBe("8000-16000");
  });

  it("嵌張・辺張は2符", () => {
    const r = win("123m123p12s456p99m", "3s");
    expect(r.wait).toBe("penchan");
    expect(yakuIds(r)).toEqual(["sanshokuDoujun"]);
    expect(r.fu).toBe(40);
    expect(r.payment.ron).toBe(2600);
  });
});

describe("役", () => {
  it("一気通貫（副露で1翻・喰い平和形は30符）", () => {
    const r = win("[123m] 456m789m23p55s", "1p");
    expect(yakuIds(r)).toEqual(["ittsu"]);
    expect(r.han).toBe(1);
    expect(r.fu).toBe(30);
  });

  it("混一色・一気通貫・場風 で跳満", () => {
    const r = win("123m456m789m1112z", "2z");
    expect(yakuIds(r)).toEqual(["honitsu", "ittsu", "roundWind"]);
    expect(r.han).toBe(6);
    expect(r.limitName).toBe("跳満");
    expect(r.payment.ron).toBe(12000);
  });

  it("副露した清一色・一気通貫 で跳満", () => {
    const r = win("[123p] 456p789p11p23p", "4p");
    expect(yakuIds(r)).toEqual(["chinitsu", "ittsu"]);
    expect(r.han).toBe(6);
  });

  it("混全帯幺九", () => {
    const r = win("123m789p789s99s11z", "1z");
    expect(yakuIds(r)).toEqual(["chanta", "roundWind"]);
    expect(r.fu).toBe(40);
    expect(r.payment.ron).toBe(5200);
  });

  it("純全帯幺九", () => {
    const r = win("123m789p789s11m99s", "9s");
    expect(yakuIds(r)).toEqual(["junchan"]);
    expect(r.payment.ron).toBe(5200);
  });

  it("三色同刻・三暗刻・断幺九 で満貫", () => {
    const r = win("222m222p222s345m6m", "6m");
    expect(yakuIds(r)).toEqual(["sanankou", "sanshokuDoukou", "tanyao"]);
    expect(r.payment.ron).toBe(8000);
  });

  it("三槓子 60符3翻 7700点", () => {
    const r = win("[2222m] [3333p] (4444s) 567m8p", "8p");
    expect(yakuIds(r)).toEqual(["sankantsu", "tanyao"]);
    expect(r.fu).toBe(60);
    expect(r.payment.ron).toBe(7700);
  });

  it("小三元・役牌2つ で満貫", () => {
    const r = win("55566677z123m45p", "3p");
    expect(yakuIds(r)).toEqual(["haku", "hatsu", "shousangen"]);
    expect(r.payment.ron).toBe(8000);
  });

  it("混老頭・対々和", () => {
    const r = win("[111m] [999p] 111z 99s 22z", "9s");
    expect(yakuIds(r)).toEqual(["honroutou", "roundWind", "toitoi"]);
  });

  it("喰いタンなしのルールでは副露した断幺九は役にならない", () => {
    const hand = "[234m] 567p22s34678s";
    expect(yakuIds(win(hand, "5s"))).toEqual(["tanyao"]);
    const r = calc(hand, "5s", {}, { kuitan: false });
    expect(r.ok).toBe(false);
  });

  it("連風牌の雀頭は4符（設定で2符）", () => {
    const opts = { seatWind: EAST, roundWind: EAST, riichi: true } as const;
    const item = (rules?: { doubleWindPairFu: 2 | 4 }) =>
      win("111m456p789s13s11z", "2s", opts, rules).fuItems.find((i) => i.label.includes("連風"));
    expect(item()?.fu).toBe(4);
    expect(item({ doubleWindPairFu: 2 })?.fu).toBe(2);
  });

  it("嶺上開花・海底摸月・河底撈魚・槍槓", () => {
    expect(yakuIds(win("[1111m] 456p789s23s55z", "1s", { tsumo: true, rinshan: true }))).toEqual([
      "rinshan",
    ]);
    expect(yakuIds(win("[123m] 456p789s23s55z", "1s", { tsumo: true, lastTile: true }))).toEqual([
      "haitei",
    ]);
    expect(yakuIds(win("[123m] 456p789s23s55z", "1s", { lastTile: true }))).toEqual(["houtei"]);
    expect(yakuIds(win("[123m] 456p789s23s55z", "1s", { chankan: true }))).toEqual(["chankan"]);
  });

  it("ダブル立直と一発", () => {
    const r = win("23m456678p234s55s", "1m", { doubleRiichi: true, ippatsu: true });
    expect(yakuIds(r)).toEqual(["doubleRiichi", "ippatsu", "pinfu"]);
    expect(r.han).toBe(4);
  });
});

describe("ドラ", () => {
  it("表ドラ・赤ドラ・裏ドラを数える", () => {
    const r = win("23m456678p234s50s", "1m", { riichi: true, dora: "4s", ura: "5p" });
    expect(r.dora).toEqual({ dora: 2, uraDora: 2, redFives: 1 });
    expect(r.han).toBe(7);
    expect(r.limitName).toBe("跳満");
  });

  it("立直していなければ裏ドラは数えない", () => {
    const r = win("23m456678p234s50s", "1m", { dora: "4s", ura: "5p" });
    expect(r.dora.uraDora).toBe(0);
  });

  it("槓ドラなしのルールでは最初の表示牌だけを使う", () => {
    const r = win("23m456678p234s55s", "1m", { dora: "4s4s" }, { kanDora: false });
    expect(r.dora.dora).toBe(2);
    expect(win("23m456678p234s55s", "1m", { dora: "4s4s" }).dora.dora).toBe(4);
  });
});

describe("数え役満と上限", () => {
  it("13翻以上は数え役満、設定で三倍満止まり", () => {
    const opts = { tsumo: true, riichi: true } as const;
    const r = win("2233445566778p", "8p", opts);
    expect(r.limit).toBe("kazoeYakuman");
    expect(r.payment.label).toBe("8000-16000");
    const capped = win("2233445566778p", "8p", opts, { kazoeYakuman: false });
    expect(capped.limit).toBe("sanbaiman");
    expect(capped.payment.label).toBe("6000-12000");
  });
});

describe("役満", () => {
  it("国士無双十三面待ちはダブル役満", () => {
    const r = win("19m19p19s1234567z", "1m");
    expect(yakuIds(r)).toEqual(["kokushi13"]);
    expect(r.yakuman).toBe(2);
    expect(r.payment.ron).toBe(64000);
    expect(r.limitName).toBe("ダブル役満");
  });

  it("国士無双（単騎）", () => {
    expect(win("19m19p19s1234566z", "7z").payment.ron).toBe(32000);
  });

  it("ダブル役満を採用しない設定", () => {
    const r = win("19m19p19s1234567z", "1m", {}, { doubleYakuman: { kokushi13: false } });
    expect(r.payment.ron).toBe(32000);
  });

  it("四暗刻単騎", () => {
    const r = win("111m333p555s7772z", "2z");
    expect(yakuIds(r)).toEqual(["suuankouTanki"]);
    expect(r.payment.ron).toBe(64000);
  });

  it("大三元", () => {
    expect(yakuIds(win("555666777z23m44p", "1m"))).toEqual(["daisangen"]);
  });

  it("字一色", () => {
    expect(yakuIds(win("[111z] [555z] 222z666z7z", "7z"))).toEqual(["tsuuiisou"]);
  });

  it("字一色・大四喜・四暗刻単騎の複合", () => {
    const r = win("1112223334445z", "5z");
    expect(yakuIds(r)).toEqual(["daisuushii", "suuankouTanki", "tsuuiisou"]);
    expect(r.yakuman).toBe(5);
  });

  it("複合役満を認めない設定では最も高い役満1つ", () => {
    const r = win("1112223334445z", "5z", {}, { multipleYakuman: false });
    expect(r.yakuman).toBe(2);
  });

  it("緑一色", () => {
    expect(yakuIds(win("223344s666s888s6z", "6z"))).toEqual(["ryuuiisou"]);
  });

  it("清老頭", () => {
    expect(yakuIds(win("[111m] [999p] 111s999s1p", "1p"))).toEqual(["chinroutou"]);
  });

  it("大四喜と小四喜", () => {
    const dai = win("[111z] 222z333z444z5m", "5m");
    expect(yakuIds(dai)).toEqual(["daisuushii"]);
    expect(dai.payment.ron).toBe(64000);
    expect(yakuIds(win("[111z] 222z333z44z55m", "5m"))).toEqual(["shousuushii"]);
  });

  it("四槓子", () => {
    expect(yakuIds(win("[1111m] [2222p] (3333s) (4444z) 5z", "5z"))).toEqual(["suukantsu"]);
  });

  it("純正九蓮宝燈と九蓮宝燈", () => {
    const junsei = win("1112345678999m", "5m");
    expect(yakuIds(junsei)).toEqual(["junseiChuuren"]);
    expect(junsei.payment.ron).toBe(64000);
    const chuuren = win("1112345678899m", "9m");
    expect(yakuIds(chuuren)).toEqual(["chuuren"]);
    expect(chuuren.payment.ron).toBe(32000);
  });

  it("天和・地和", () => {
    const tenhou = win("123m456p789s1122z", "1z", { tsumo: true, seatWind: EAST, firstTurn: true });
    expect(yakuIds(tenhou)).toEqual(["tenhou"]);
    expect(tenhou.payment.label).toBe("16000オール");
    const chiihou = win("123m456p789s1122z", "1z", {
      tsumo: true,
      seatWind: SOUTH,
      firstTurn: true,
    });
    expect(yakuIds(chiihou)).toEqual(["chiihou"]);
  });

  it("人和は既定では採用しない", () => {
    const r = win("23m456678p234s55s", "1m", { firstTurn: true });
    expect(yakuIds(r)).toEqual(["pinfu"]);
    const y = win("23m456678p234s55s", "1m", { firstTurn: true }, { renhou: "yakuman" });
    expect(yakuIds(y)).toEqual(["renhou"]);
  });
});
