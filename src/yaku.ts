/**
 * 役の判定。
 */

import type { Mentsu, StandardForm } from "./agari.js";
import type { WinContext } from "./context.js";
import { allTiles, type Hand, isKan, isMenzen } from "./hand.js";
import type { Interpretation } from "./interpret.js";
import type { RuleConfig } from "./rules.js";
import {
  CHUN,
  DRAGONS,
  EAST,
  HAKU,
  HATSU,
  isDragon,
  isHonor,
  isTerminal,
  isWind,
  isYaochu,
  numberOf,
  suitOf,
  type TileKind,
  toCounts,
} from "./tile.js";

export type YakuId =
  // 1翻
  | "riichi"
  | "ippatsu"
  | "menzenTsumo"
  | "pinfu"
  | "tanyao"
  | "iipeikou"
  | "haku"
  | "hatsu"
  | "chun"
  | "seatWind"
  | "roundWind"
  | "rinshan"
  | "chankan"
  | "haitei"
  | "houtei"
  // 2翻
  | "doubleRiichi"
  | "sanshokuDoujun"
  | "ittsu"
  | "chanta"
  | "chiitoitsu"
  | "toitoi"
  | "sanankou"
  | "sanshokuDoukou"
  | "sankantsu"
  | "shousangen"
  | "honroutou"
  // 3翻以上
  | "ryanpeikou"
  | "junchan"
  | "honitsu"
  | "chinitsu"
  | "renhouMangan"
  // 役満
  | "tenhou"
  | "chiihou"
  | "renhou"
  | "kokushi"
  | "kokushi13"
  | "suuankou"
  | "suuankouTanki"
  | "daisangen"
  | "tsuuiisou"
  | "ryuuiisou"
  | "chinroutou"
  | "shousuushii"
  | "daisuushii"
  | "suukantsu"
  | "chuuren"
  | "junseiChuuren"
  // ローカル役満（設定で採用したときだけ）
  | "daisharin"
  | "daisuurin"
  | "daichikurin";

export const YAKU_NAMES: Record<YakuId, string> = {
  riichi: "立直",
  ippatsu: "一発",
  menzenTsumo: "門前清自摸和",
  pinfu: "平和",
  tanyao: "断幺九",
  iipeikou: "一盃口",
  haku: "役牌 白",
  hatsu: "役牌 發",
  chun: "役牌 中",
  seatWind: "自風牌",
  roundWind: "場風牌",
  rinshan: "嶺上開花",
  chankan: "槍槓",
  haitei: "海底摸月",
  houtei: "河底撈魚",
  doubleRiichi: "ダブル立直",
  sanshokuDoujun: "三色同順",
  ittsu: "一気通貫",
  chanta: "混全帯幺九",
  chiitoitsu: "七対子",
  toitoi: "対々和",
  sanankou: "三暗刻",
  sanshokuDoukou: "三色同刻",
  sankantsu: "三槓子",
  shousangen: "小三元",
  honroutou: "混老頭",
  ryanpeikou: "二盃口",
  junchan: "純全帯幺九",
  honitsu: "混一色",
  chinitsu: "清一色",
  renhouMangan: "人和",
  tenhou: "天和",
  chiihou: "地和",
  renhou: "人和",
  kokushi: "国士無双",
  kokushi13: "国士無双十三面待ち",
  suuankou: "四暗刻",
  suuankouTanki: "四暗刻単騎",
  daisangen: "大三元",
  tsuuiisou: "字一色",
  ryuuiisou: "緑一色",
  chinroutou: "清老頭",
  shousuushii: "小四喜",
  daisuushii: "大四喜",
  suukantsu: "四槓子",
  chuuren: "九蓮宝燈",
  junseiChuuren: "純正九蓮宝燈",
  daisharin: "大車輪",
  daisuurin: "大数隣",
  daichikurin: "大竹林",
};

/** 役の英語名（ローマ字表記）。 */
export const YAKU_NAMES_EN: Record<YakuId, string> = {
  riichi: "Riichi",
  ippatsu: "Ippatsu",
  menzenTsumo: "Menzen Tsumo",
  pinfu: "Pinfu",
  tanyao: "Tanyao",
  iipeikou: "Iipeikou",
  haku: "Yakuhai (Haku)",
  hatsu: "Yakuhai (Hatsu)",
  chun: "Yakuhai (Chun)",
  seatWind: "Seat Wind",
  roundWind: "Round Wind",
  rinshan: "Rinshan Kaihou",
  chankan: "Chankan",
  haitei: "Haitei Raoyue",
  houtei: "Houtei Raoyui",
  doubleRiichi: "Double Riichi",
  sanshokuDoujun: "Sanshoku Doujun",
  ittsu: "Ittsu",
  chanta: "Chanta",
  chiitoitsu: "Chiitoitsu",
  toitoi: "Toitoi",
  sanankou: "Sanankou",
  sanshokuDoukou: "Sanshoku Doukou",
  sankantsu: "Sankantsu",
  shousangen: "Shousangen",
  honroutou: "Honroutou",
  ryanpeikou: "Ryanpeikou",
  junchan: "Junchan",
  honitsu: "Honitsu",
  chinitsu: "Chinitsu",
  renhouMangan: "Renhou",
  tenhou: "Tenhou",
  chiihou: "Chiihou",
  renhou: "Renhou",
  kokushi: "Kokushi Musou",
  kokushi13: "Kokushi Musou 13-sided Wait",
  suuankou: "Suuankou",
  suuankouTanki: "Suuankou Tanki",
  daisangen: "Daisangen",
  tsuuiisou: "Tsuuiisou",
  ryuuiisou: "Ryuuiisou",
  chinroutou: "Chinroutou",
  shousuushii: "Shousuushii",
  daisuushii: "Daisuushii",
  suukantsu: "Suukantsu",
  chuuren: "Chuuren Poutou",
  junseiChuuren: "Junsei Chuuren Poutou",
  daisharin: "Daisharin",
  daisuurin: "Daisuurin",
  daichikurin: "Daichikurin",
};

export interface Yaku {
  readonly id: YakuId;
  readonly name: string;
  /** 英語名（ローマ字表記）。 */
  readonly nameEn: string;
  /** 翻数。役満の場合は 0。 */
  readonly han: number;
  /** 役満の倍数（役満でなければ 0、役満は 1、ダブル役満は 2）。 */
  readonly yakuman: number;
}

function yaku(id: YakuId, han: number): Yaku {
  return { id, name: YAKU_NAMES[id], nameEn: YAKU_NAMES_EN[id], han, yakuman: 0 };
}

function yakuman(id: YakuId, multiplier = 1): Yaku {
  return { id, name: YAKU_NAMES[id], nameEn: YAKU_NAMES_EN[id], han: 0, yakuman: multiplier };
}

/** 役判定に使う、手牌と状況から求めた情報。 */
interface Facts {
  readonly interp: Interpretation;
  readonly hand: Hand;
  readonly ctx: WinContext;
  readonly rules: RuleConfig;
  readonly menzen: boolean;
  readonly dealer: boolean;
  /** 副露を含むすべての牌の種類（槓は4枚）。 */
  readonly kinds: readonly TileKind[];
  /** 手の内の14枚相当の枚数配列（副露を除く）。 */
  readonly concealedCounts: readonly number[];
}

const GREEN_KINDS: ReadonlySet<TileKind> = new Set([19, 20, 21, 23, 25, HATSU]);

function isTriplet(m: Mentsu): boolean {
  return m.kind === "koutsu" || m.kind === "kantsu";
}

function mentsuHasYaochu(m: Mentsu): boolean {
  if (m.kind === "shuntsu") return numberOf(m.first) === 1 || numberOf(m.first) === 7;
  return isYaochu(m.first);
}

/** 門前かつ副露なし（暗槓も含まない）か。九蓮宝燈・天和などの判定用。 */
function noMelds(f: Facts): boolean {
  return f.hand.melds.length === 0;
}

function suitsUsed(kinds: readonly TileKind[]): { numberSuits: Set<string>; honors: boolean } {
  const numberSuits = new Set<string>();
  let honors = false;
  for (const k of kinds) {
    if (isHonor(k)) honors = true;
    else numberSuits.add(suitOf(k));
  }
  return { numberSuits, honors };
}

/**
 * 役を判定する。役満があれば役満だけを返し、なければ通常役を返す。
 * ドラは役ではないのでここでは数えない。
 */
export function detectYaku(
  interp: Interpretation,
  hand: Hand,
  ctx: WinContext,
  rules: RuleConfig,
): Yaku[] {
  const counts = toCounts(hand.concealed);
  const f: Facts = {
    interp,
    hand,
    ctx,
    rules,
    menzen: isMenzen(hand),
    dealer: ctx.seatWind === EAST,
    kinds: allTiles(hand).map((t) => t.kind),
    concealedCounts: counts,
  };
  const ym = detectYakuman(f);
  if (ym.length > 0) {
    if (!rules.multipleYakuman) {
      const best = ym.reduce((a, b) => (b.yakuman > a.yakuman ? b : a));
      return [best];
    }
    return ym;
  }
  return detectNormalYaku(f);
}

function detectYakuman(f: Facts): Yaku[] {
  const result: Yaku[] = [];
  const { interp, ctx, rules } = f;
  const form = interp.form;

  if (ctx.firstTurn && noMelds(f)) {
    if (ctx.tsumo && f.dealer) result.push(yakuman("tenhou"));
    else if (ctx.tsumo && !f.dealer) result.push(yakuman("chiihou"));
    else if (!ctx.tsumo && !f.dealer && rules.renhou === "yakuman") result.push(yakuman("renhou"));
  }

  const kinds = f.kinds;
  if (kinds.every(isHonor)) result.push(yakuman("tsuuiisou"));
  if (kinds.every(isTerminal)) result.push(yakuman("chinroutou"));
  if (
    kinds.every((k) => GREEN_KINDS.has(k)) &&
    (!rules.ryuuiisouRequiresHatsu || kinds.includes(HATSU))
  ) {
    result.push(yakuman("ryuuiisou"));
  }

  if (form.form === "kokushi") {
    if (interp.wait === "kokushi13") {
      result.push(yakuman("kokushi13", rules.doubleYakuman.kokushi13 ? 2 : 1));
    } else {
      result.push(yakuman("kokushi"));
    }
    return result;
  }
  if (form.form === "chiitoitsu") {
    const local = detectDaisharin(f);
    if (local) result.push(local);
    return result;
  }

  const mentsu = form.mentsu;
  const triplets = mentsu.filter(isTriplet);
  const concealedTriplets = triplets.filter((m) => !m.open);

  if (concealedTriplets.length === 4) {
    if (interp.wait === "tanki") {
      result.push(yakuman("suuankouTanki", rules.doubleYakuman.suuankouTanki ? 2 : 1));
    } else {
      result.push(yakuman("suuankou"));
    }
  }
  if (DRAGONS.every((d) => triplets.some((m) => m.first === d))) result.push(yakuman("daisangen"));

  const windTriplets = triplets.filter((m) => isWind(m.first)).length;
  if (windTriplets === 4) {
    result.push(yakuman("daisuushii", rules.doubleYakuman.daisuushii ? 2 : 1));
  } else if (windTriplets === 3 && isWind(form.pair)) {
    result.push(yakuman("shousuushii"));
  }
  if (mentsu.filter((m) => m.kind === "kantsu").length === 4) result.push(yakuman("suukantsu"));

  const chuuren = detectChuuren(f);
  if (chuuren) result.push(chuuren);
  return result;
}

/**
 * 大車輪（2〜8の筒子の七対子）と、萬子の大数隣・索子の大竹林。
 * rules.daisharin が "pinzu" なら大車輪だけ、"allSuits" なら3種すべてを役満にする。
 */
function detectDaisharin(f: Facts): Yaku | null {
  if (f.rules.daisharin === "none" || !noMelds(f)) return null;
  const counts = f.concealedCounts;
  const ids: Record<string, YakuId> = { m: "daisuurin", p: "daisharin", s: "daichikurin" };
  for (const [suit, base] of [
    ["m", 0],
    ["p", 9],
    ["s", 18],
  ] as const) {
    if (suit !== "p" && f.rules.daisharin !== "allSuits") continue;
    const ok = counts.every((c, k) => (k >= base + 1 && k <= base + 7 ? c === 2 : c === 0));
    if (ok) return yakuman(ids[suit] as YakuId);
  }
  return null;
}

function detectChuuren(f: Facts): Yaku | null {
  if (!noMelds(f)) return null;
  const counts = f.concealedCounts;
  const first = counts.findIndex((c) => c > 0);
  if (first < 0 || isHonor(first)) return null;
  const base = first - (first % 9);
  const suitCounts = counts.slice(base, base + 9);
  if (suitCounts.reduce((a, b) => a + b, 0) !== 14) return null;
  const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  if (!suitCounts.every((c, i) => c >= (need[i] as number))) return null;
  const win = f.ctx.winTile.kind - base;
  const withoutWin = suitCounts.map((c, i) => (i === win ? c - 1 : c));
  const junsei = withoutWin.every((c, i) => c === need[i]);
  if (junsei) return yakuman("junseiChuuren", f.rules.doubleYakuman.junseiChuuren ? 2 : 1);
  return yakuman("chuuren");
}

function detectNormalYaku(f: Facts): Yaku[] {
  const result: Yaku[] = [];
  const { ctx, rules, menzen, interp } = f;
  const form = interp.form;
  const open = !menzen;
  /** 喰い下がり役の翻数 */
  const kuisagari = (closed: number) => (open ? closed - 1 : closed);

  // 状況役
  if (ctx.doubleRiichi) result.push(yaku("doubleRiichi", 2));
  else if (ctx.riichi) result.push(yaku("riichi", 1));
  if (ctx.ippatsu && rules.ippatsu && (ctx.riichi || ctx.doubleRiichi))
    result.push(yaku("ippatsu", 1));
  if (menzen && ctx.tsumo) result.push(yaku("menzenTsumo", 1));
  if (ctx.rinshan && ctx.tsumo) result.push(yaku("rinshan", 1));
  if (ctx.chankan && !ctx.tsumo) result.push(yaku("chankan", 1));
  if (ctx.lastTile && ctx.tsumo && !ctx.rinshan) result.push(yaku("haitei", 1));
  if (ctx.lastTile && !ctx.tsumo && !ctx.chankan) result.push(yaku("houtei", 1));
  if (ctx.firstTurn && !ctx.tsumo && !f.dealer && noMelds(f) && rules.renhou === "mangan") {
    result.push(yaku("renhouMangan", 5));
  }

  // 牌の構成だけで決まる役
  const kinds = f.kinds;
  if (kinds.every((k) => !isYaochu(k)) && (menzen || rules.kuitan)) result.push(yaku("tanyao", 1));
  const { numberSuits, honors } = suitsUsed(kinds);
  if (numberSuits.size === 1 && !honors) result.push(yaku("chinitsu", kuisagari(6)));
  else if (numberSuits.size === 1 && honors) result.push(yaku("honitsu", kuisagari(3)));
  // 混老頭（老頭牌だけなら清老頭、字牌だけなら字一色でどちらも役満として処理済み）
  if (kinds.every(isYaochu) && numberSuits.size > 0 && honors) result.push(yaku("honroutou", 2));

  if (form.form === "chiitoitsu") {
    result.push(yaku("chiitoitsu", 2));
    return result;
  }
  if (form.form !== "standard") return result;

  detectStandardYaku(f, form, result, kuisagari);
  return result;
}

function detectStandardYaku(
  f: Facts,
  form: StandardForm,
  result: Yaku[],
  kuisagari: (closed: number) => number,
): void {
  const { ctx, rules, menzen, interp } = f;
  const mentsu = form.mentsu;
  const shuntsu = mentsu.filter((m) => m.kind === "shuntsu");
  const triplets = mentsu.filter(isTriplet);

  // 平和
  const pairIsYakuhai =
    isDragon(form.pair) || form.pair === ctx.seatWind || form.pair === ctx.roundWind;
  if (
    menzen &&
    shuntsu.length === 4 &&
    !pairIsYakuhai &&
    interp.wait === "ryanmen" &&
    (!ctx.tsumo || rules.pinfuTsumo)
  ) {
    result.push(yaku("pinfu", 1));
  }

  // 一盃口・二盃口
  if (menzen) {
    const byFirst = new Map<TileKind, number>();
    for (const m of shuntsu) byFirst.set(m.first, (byFirst.get(m.first) ?? 0) + 1);
    let pairs = 0;
    for (const c of byFirst.values()) pairs += Math.floor(c / 2);
    if (pairs >= 2) result.push(yaku("ryanpeikou", 3));
    else if (pairs === 1) result.push(yaku("iipeikou", 1));
  }

  // 役牌
  for (const m of triplets) {
    if (m.first === HAKU) result.push(yaku("haku", 1));
    if (m.first === HATSU) result.push(yaku("hatsu", 1));
    if (m.first === CHUN) result.push(yaku("chun", 1));
    if (m.first === ctx.seatWind) result.push(yaku("seatWind", 1));
    if (m.first === ctx.roundWind) result.push(yaku("roundWind", 1));
  }

  // 三色同順
  for (let n = 0; n < 7; n++) {
    if ([0, 9, 18].every((base) => shuntsu.some((m) => m.first === base + n))) {
      result.push(yaku("sanshokuDoujun", kuisagari(2)));
      break;
    }
  }

  // 一気通貫
  for (const base of [0, 9, 18]) {
    if ([0, 3, 6].every((o) => shuntsu.some((m) => m.first === base + o))) {
      result.push(yaku("ittsu", kuisagari(2)));
      break;
    }
  }

  // 混全帯幺九・純全帯幺九（順子を1つ以上含む）
  if (shuntsu.length > 0 && isYaochu(form.pair) && mentsu.every(mentsuHasYaochu)) {
    const hasHonor =
      isHonor(form.pair) || mentsu.some((m) => m.kind !== "shuntsu" && isHonor(m.first));
    if (hasHonor) result.push(yaku("chanta", kuisagari(2)));
    else result.push(yaku("junchan", kuisagari(3)));
  }

  // 対々和・三暗刻・三色同刻・三槓子
  if (triplets.length === 4) result.push(yaku("toitoi", 2));
  if (triplets.filter((m) => !m.open).length === 3) result.push(yaku("sanankou", 2));
  for (let n = 0; n < 9; n++) {
    if ([0, 9, 18].every((base) => triplets.some((m) => m.first === base + n))) {
      result.push(yaku("sanshokuDoukou", 2));
      break;
    }
  }
  if (f.hand.melds.filter(isKan).length === 3) result.push(yaku("sankantsu", 2));

  // 小三元
  const dragonTriplets = triplets.filter((m) => isDragon(m.first)).length;
  if (dragonTriplets === 2 && isDragon(form.pair)) result.push(yaku("shousangen", 2));
}

/** 役の一覧から翻数の合計を求める（役満は含めない）。 */
export function totalHan(yakuList: readonly Yaku[]): number {
  return yakuList.reduce((sum, y) => sum + y.han, 0);
}

/** 役の一覧から役満の倍数の合計を求める。 */
export function totalYakuman(yakuList: readonly Yaku[]): number {
  return yakuList.reduce((sum, y) => sum + y.yakuman, 0);
}
