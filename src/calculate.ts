/**
 * 和了した手牌の役・符・翻・点数をまとめて計算する。
 */

import { type AgariForm, findAgariForms } from "./agari.js";
import type { WinContext } from "./context.js";
import { countDora, countRedFives } from "./dora.js";
import { MahjongError } from "./errors.js";
import { calculateFu, type FuItem } from "./fu.js";
import {
  addTile,
  allTiles,
  effectiveTileCount,
  type Hand,
  handToString,
  isKan,
  isMenzen,
} from "./hand.js";
import { interpretForm, type WaitType } from "./interpret.js";
import { type RuleConfig, type RuleOverrides, resolveRules } from "./rules.js";
import {
  basePoints,
  calculatePayment,
  LIMIT_NAMES,
  type LimitName,
  type Payment,
} from "./score.js";
import { EAST, NORTH, suitOf, TILE_KIND_COUNT, type Tile, tileToString, toCounts } from "./tile.js";
import { detectYaku, totalHan, totalYakuman, YAKU_NAMES, type Yaku } from "./yaku.js";

export interface DoraCount {
  readonly dora: number;
  readonly uraDora: number;
  readonly redFives: number;
  /** 三人麻雀の抜きドラ（抜いた北）の翻数。抜いていなければ省略。 */
  readonly kita?: number;
}

export interface ScoreResult {
  readonly ok: true;
  /** 成立した役（ドラは含まない）。 */
  readonly yaku: readonly Yaku[];
  readonly dora: DoraCount;
  /** 翻数（ドラを含む）。役満の場合は 0。 */
  readonly han: number;
  /** 符（切り上げ後）。役満でも参考値として計算する。 */
  readonly fu: number;
  readonly fuItems: readonly FuItem[];
  /** 役満の倍数（数え役満を含む。役満でなければ 0）。 */
  readonly yakuman: number;
  readonly limit: LimitName;
  /** 満貫・跳満などの名前（該当なしなら空文字）。 */
  readonly limitName: string;
  readonly payment: Payment;
  /** 採用した和了形と待ち。 */
  readonly form: AgariForm;
  readonly wait: WaitType;
  /** 表示用の要約（例: "30符4翻 7700", "6翻 跳満 3000-6000"）。 */
  readonly summary: string;
}

export interface ScoreFailure {
  readonly ok: false;
  /** not-agari: 和了形でない / no-yaku: 役がない */
  readonly reason: "not-agari" | "no-yaku";
  readonly message: string;
}

export type ScoreOutcome = ScoreResult | ScoreFailure;

/**
 * 手牌の枚数・赤ドラの枚数などが正しいか確かめ、不正なら例外を投げる。
 * @param hand 和了時の手牌（14枚相当）
 */
export function validateHand(hand: Hand, rules: RuleConfig): void {
  const tiles = allTiles(hand);
  const counts = toCounts(tiles);
  for (let k = 0; k < TILE_KIND_COUNT; k++) {
    if ((counts[k] ?? 0) > 4) {
      throw new MahjongError(`同じ牌が5枚以上あります: ${handToString(hand)}`);
    }
  }
  const reds = { m: 0, p: 0, s: 0 };
  for (const t of tiles) {
    if (!t.red) continue;
    const s = suitOf(t.kind) as "m" | "p" | "s";
    reds[s]++;
  }
  for (const s of ["m", "p", "s"] as const) {
    if (reds[s] > rules.redFives[s]) {
      throw new MahjongError(`赤5${s}の枚数がルールの上限（${rules.redFives[s]}枚）を超えています`);
    }
  }
  if (hand.melds.length > 4) throw new MahjongError("副露は4つまでです");
  if (rules.players === 3) {
    if (tiles.some((t) => t.kind >= 1 && t.kind <= 7)) {
      throw new MahjongError("三人麻雀では2萬〜8萬を使いません");
    }
    if (hand.melds.some((m) => m.type === "chi")) {
      throw new MahjongError("三人麻雀ではチーできません");
    }
  }
}

function validateContext(hand: Hand, ctx: WinContext, rules: RuleConfig): void {
  const riichi = ctx.riichi || ctx.doubleRiichi;
  if (riichi && !isMenzen(hand)) throw new MahjongError("副露していると立直できません");
  if (ctx.ippatsu && !riichi) throw new MahjongError("一発は立直しているときだけ成立します");
  if (ctx.rinshan && !ctx.tsumo) throw new MahjongError("嶺上開花はツモ和了だけです");
  if (ctx.rinshan && !hand.melds.some(isKan) && !(ctx.kita && ctx.kita > 0)) {
    throw new MahjongError("嶺上開花には槓（三人麻雀では北抜きでもよい）が必要です");
  }
  if (ctx.chankan && ctx.tsumo) throw new MahjongError("槍槓はロン和了だけです");
  if (ctx.rinshan && ctx.lastTile) throw new MahjongError("嶺上牌は海底牌になりません");
  if (ctx.chankan && ctx.lastTile) throw new MahjongError("槍槓と河底撈魚は同時に成立しません");
  for (const n of [ctx.honba ?? 0, ctx.riichiSticks ?? 0]) {
    if (!Number.isInteger(n) || n < 0) throw new MahjongError("本場数と供託本数は0以上の整数です");
  }
  const kita = ctx.kita ?? 0;
  if (kita !== 0) {
    if (rules.players !== 3) throw new MahjongError("北抜き（kita）は三人麻雀だけです");
    const northInHand = allTiles(hand).filter((t) => t.kind === NORTH).length;
    if (!Number.isInteger(kita) || kita < 0 || kita + northInHand > 4) {
      throw new MahjongError("抜いた北の枚数が不正です（手牌の北と合わせて4枚まで）");
    }
  }
  if (rules.players === 3 && (ctx.seatWind === NORTH || ctx.roundWind === NORTH)) {
    throw new MahjongError("三人麻雀に北家・北場はありません");
  }
  if (ctx.firstTurn) {
    const conflicts =
      ctx.riichi || ctx.doubleRiichi || ctx.ippatsu || ctx.rinshan || ctx.chankan || ctx.lastTile;
    if (conflicts) {
      throw new MahjongError(
        "第一巡の和了（天和・地和・人和）は立直・一発・嶺上開花・槍槓・海底河底と同時に成立しません",
      );
    }
  }
}

/**
 * 和了時の手牌を14枚相当に揃える。
 * 13枚相当なら和了牌を加え、14枚相当なら和了牌が含まれているか確かめる。
 */
export function completeHand(hand: Hand, ctx: WinContext): Hand {
  const n = effectiveTileCount(hand);
  if (n === 13) return addTile(hand, ctx.winTile);
  if (n === 14) {
    // 赤5の区別も含めて一致する牌が必要（赤ドラを取りこぼさないため）
    const w = ctx.winTile;
    if (!hand.concealed.some((t) => t.kind === w.kind && t.red === w.red)) {
      throw new MahjongError(`手牌に和了牌 ${tileToString(ctx.winTile)} がありません`);
    }
    return hand;
  }
  throw new MahjongError(`手牌の枚数が不正です（槓を3枚と数えて${n}枚）`);
}

/**
 * 和了した手牌の点数を計算する。
 *
 * @param hand 手牌。和了牌を含まない13枚相当でも、含む14枚相当でもよい。
 * @param ctx 和了時の状況
 * @param rules ルール（一部だけ指定すれば残りは既定値）
 */
export function calculateScore(hand: Hand, ctx: WinContext, rules?: RuleOverrides): ScoreOutcome {
  const config = resolveRules(rules);
  const full = completeHand(hand, ctx);
  validateHand(full, config);
  validateContext(full, ctx, config);

  const forms = findAgariForms(full);
  if (forms.length === 0) {
    return {
      ok: false,
      reason: "not-agari",
      message: `和了形ではありません: ${handToString(full)}`,
    };
  }

  const menzen = isMenzen(full);
  const dealer = ctx.seatWind === EAST;
  const tiles = allTiles(full);
  const kanDora = config.kanDora;
  const indicators = kanDora ? (ctx.doraIndicators ?? []) : (ctx.doraIndicators ?? []).slice(0, 1);
  const uraIndicators = kanDora
    ? (ctx.uraDoraIndicators ?? [])
    : (ctx.uraDoraIndicators ?? []).slice(0, 1);
  const riichi = ctx.riichi || ctx.doubleRiichi;
  const players = config.players;
  // 抜いた北は手牌の外にあるが、北がドラなら表ドラ・裏ドラとしても数える
  const kita = ctx.kita ?? 0;
  const kitaTiles: Tile[] = Array.from({ length: kita }, () => ({ kind: NORTH, red: false }));
  const doraTiles = [...tiles, ...kitaTiles];
  const useUra = riichi && config.uraDora;
  const dora: DoraCount = {
    dora: countDora(doraTiles, indicators, players),
    uraDora: useUra ? countDora(doraTiles, uraIndicators, players) : 0,
    redFives: countRedFives(tiles),
    ...(kita > 0 ? { kita } : {}),
  };
  const doraHan = dora.dora + dora.uraDora + dora.redFives + kita;

  let best: ScoreResult | null = null;
  for (const form of forms) {
    for (const interp of interpretForm(form, ctx.winTile.kind, ctx.tsumo)) {
      const yakuList = detectYaku(interp, full, ctx, config);
      if (yakuList.length === 0) continue;
      const yakumanCount = totalYakuman(yakuList);
      const fuResult = calculateFu(interp, menzen, ctx, config, yakuList);
      const han = yakumanCount > 0 ? 0 : totalHan(yakuList) + doraHan;
      const bp = basePoints(han, fuResult.fu, yakumanCount, config);
      const payment = calculatePayment(
        bp.base,
        { dealer, tsumo: ctx.tsumo, honba: ctx.honba ?? 0, riichiSticks: ctx.riichiSticks ?? 0 },
        config,
      );
      const result: ScoreResult = {
        ok: true,
        yaku: yakuList,
        dora: yakumanCount > 0 ? { dora: 0, uraDora: 0, redFives: 0 } : dora,
        han,
        fu: fuResult.fu,
        fuItems: fuResult.items,
        yakuman: bp.yakumanMultiplier,
        limit: bp.limit,
        limitName: limitLabel(bp.limit, bp.yakumanMultiplier),
        payment,
        form: interp.form,
        wait: interp.wait,
        summary: summarize(han, fuResult.fu, bp.limit, bp.yakumanMultiplier, payment),
      };
      if (best === null || isBetter(result, best)) best = result;
      // 人和を満貫として扱うルール: 他の役と複合させず、通常の点数と高い方を採用する
      if (config.renhou === "manganFixed" && isRenhou(full, ctx)) {
        const renhou: Yaku = {
          id: "renhouMangan",
          name: YAKU_NAMES.renhouMangan,
          han: 5,
          yakuman: 0,
        };
        const fixed = calculatePayment(
          2000,
          { dealer, tsumo: false, honba: ctx.honba ?? 0, riichiSticks: ctx.riichiSticks ?? 0 },
          config,
        );
        const candidate: ScoreResult = {
          ...result,
          yaku: [renhou],
          dora: { dora: 0, uraDora: 0, redFives: 0 },
          han: 5,
          yakuman: 0,
          limit: "mangan",
          limitName: LIMIT_NAMES.mangan,
          payment: fixed,
          summary: summarize(5, fuResult.fu, "mangan", 0, fixed),
        };
        if (isBetter(candidate, best)) best = candidate;
      }
    }
  }
  if (best === null && config.renhou === "manganFixed" && isRenhou(full, ctx)) {
    // 役がなくても人和だけで満貫。符が最も高い読み方で表示する
    const fixed = calculatePayment(
      2000,
      { dealer, tsumo: false, honba: ctx.honba ?? 0, riichiSticks: ctx.riichiSticks ?? 0 },
      config,
    );
    for (const form of forms) {
      for (const interp of interpretForm(form, ctx.winTile.kind, ctx.tsumo)) {
        const fuResult = calculateFu(interp, menzen, ctx, config, []);
        if (best !== null && best.fu >= fuResult.fu) continue;
        best = {
          ok: true,
          yaku: [{ id: "renhouMangan", name: YAKU_NAMES.renhouMangan, han: 5, yakuman: 0 }],
          dora: { dora: 0, uraDora: 0, redFives: 0 },
          han: 5,
          fu: fuResult.fu,
          fuItems: fuResult.items,
          yakuman: 0,
          limit: "mangan",
          limitName: LIMIT_NAMES.mangan,
          payment: fixed,
          form: interp.form,
          wait: interp.wait,
          summary: summarize(5, fuResult.fu, "mangan", 0, fixed),
        };
      }
    }
  }
  if (best === null) {
    return {
      ok: false,
      reason: "no-yaku",
      message: "役がありません（ドラだけでは和了できません）",
    };
  }
  return best;
}

/** 人和の条件（子のロンで、誰も鳴いていない第一巡）を満たすか。 */
function isRenhou(hand: Hand, ctx: WinContext): boolean {
  return ctx.firstTurn === true && !ctx.tsumo && ctx.seatWind !== EAST && hand.melds.length === 0;
}

function isBetter(a: ScoreResult, b: ScoreResult): boolean {
  if (a.payment.handPoints !== b.payment.handPoints) {
    return a.payment.handPoints > b.payment.handPoints;
  }
  if (a.han !== b.han) return a.han > b.han;
  return a.fu > b.fu;
}

function limitLabel(limit: LimitName, yakuman: number): string {
  if (limit === "yakuman" && yakuman >= 2) {
    const prefix = ["", "", "ダブル", "トリプル"][yakuman] ?? `${yakuman}倍`;
    return `${prefix}役満`;
  }
  return LIMIT_NAMES[limit];
}

function summarize(
  han: number,
  fu: number,
  limit: LimitName,
  yakuman: number,
  payment: Payment,
): string {
  if (limit === "yakuman") return `${limitLabel(limit, yakuman)} ${payment.label}`;
  const name = LIMIT_NAMES[limit];
  if (name) return `${han}翻 ${name} ${payment.label}`;
  return `${fu}符${han}翻 ${payment.label}`;
}
