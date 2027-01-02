/**
 * 翻・符から点数を求める。
 */

import type { RuleConfig } from "./rules.ts";

export type LimitName =
  "none" | "mangan" | "haneman" | "baiman" | "sanbaiman" | "kazoeYakuman" | "yakuman";

export const LIMIT_NAMES: Record<LimitName, string> = {
  none: "",
  mangan: "満貫",
  haneman: "跳満",
  baiman: "倍満",
  sanbaiman: "三倍満",
  kazoeYakuman: "数え役満",
  yakuman: "役満",
};

export interface BasePoints {
  /** 基本点（子のロンで4倍、親のロンで6倍になる点）。 */
  readonly base: number;
  readonly limit: LimitName;
  /** 役満の倍数（役満でなければ 0）。 */
  readonly yakumanMultiplier: number;
}

/**
 * 基本点を求める。
 * @param han 翻数（ドラを含む）
 * @param fu 符（切り上げ済み）
 * @param yakumanMultiplier 役満の倍数（役満でなければ 0）
 */
export function basePoints(
  han: number,
  fu: number,
  yakumanMultiplier: number,
  rules: RuleConfig,
): BasePoints {
  if (yakumanMultiplier > 0) {
    return { base: 8000 * yakumanMultiplier, limit: "yakuman", yakumanMultiplier };
  }
  if (han >= 13) {
    if (rules.kazoeYakuman) return { base: 8000, limit: "kazoeYakuman", yakumanMultiplier: 1 };
    return { base: 6000, limit: "sanbaiman", yakumanMultiplier: 0 };
  }
  if (han >= 11) return { base: 6000, limit: "sanbaiman", yakumanMultiplier: 0 };
  if (han >= 8) return { base: 4000, limit: "baiman", yakumanMultiplier: 0 };
  if (han >= 6) return { base: 3000, limit: "haneman", yakumanMultiplier: 0 };
  if (han >= 5) return { base: 2000, limit: "mangan", yakumanMultiplier: 0 };
  const raw = fu * 2 ** (han + 2);
  if (raw >= 2000) return { base: 2000, limit: "mangan", yakumanMultiplier: 0 };
  if (rules.kiriageMangan && ((han === 4 && fu === 30) || (han === 3 && fu === 60))) {
    return { base: 2000, limit: "mangan", yakumanMultiplier: 0 };
  }
  return { base: raw, limit: "none", yakumanMultiplier: 0 };
}

function ceil100(n: number): number {
  return Math.ceil(n / 100) * 100;
}

export interface Payment {
  /** ロンの場合、放銃者が支払う点（本場を含む）。 */
  readonly ron?: number;
  /** 子のツモの場合、親が支払う点（本場を含む）。 */
  readonly tsumoFromDealer?: number;
  /** ツモの場合、子がそれぞれ支払う点（本場を含む）。親のツモでは全員がこの点を払う。 */
  readonly tsumoFromNonDealer?: number;
  /** 本場・供託を含まない和了点。 */
  readonly handPoints: number;
  /** 和了者の収入の合計（本場・供託を含む）。 */
  readonly total: number;
  /** 表示用の文字列（例: "7700", "2000-3900", "4000オール"）。 */
  readonly label: string;
}

export interface PaymentOptions {
  readonly dealer: boolean;
  readonly tsumo: boolean;
  readonly honba?: number;
  readonly riichiSticks?: number;
}

/**
 * 基本点から支払いを求める。
 * 三人麻雀（rules.players が 3）のツモは、北家がいない分を rules.sanmaTsumo に従って扱う。
 */
export function calculatePayment(base: number, opts: PaymentOptions, rules: RuleConfig): Payment {
  const honba = opts.honba ?? 0;
  const sticks = (opts.riichiSticks ?? 0) * 1000;
  const honbaTotal = honba * rules.honbaPoints;
  const payers = rules.players - 1;
  // ツモの本場は払う人数で等分する（四人麻雀は3人、三人麻雀は2人）
  const honbaEach = honbaTotal / payers;
  const split = rules.players === 3 && rules.sanmaTsumo === "split";

  if (!opts.tsumo) {
    const handPoints = ceil100(base * (opts.dealer ? 6 : 4));
    const ron = handPoints + honbaTotal;
    return { ron, handPoints, total: ron + sticks, label: String(handPoints) };
  }
  if (opts.dealer) {
    // 折半なら北家の分（基本点の2倍）を2人で半分ずつ
    const each = ceil100(base * (split ? 3 : 2));
    const handPoints = each * payers;
    const pay = each + honbaEach;
    return {
      tsumoFromNonDealer: pay,
      handPoints,
      total: pay * payers + sticks,
      label: `${each}オール`,
    };
  }
  // 子のツモ。折半なら北家の分（基本点の1倍）を親と子で半分ずつ
  const fromDealer = ceil100(base * (split ? 2.5 : 2));
  const fromNonDealer = ceil100(base * (split ? 1.5 : 1));
  const others = payers - 1;
  const handPoints = fromDealer + fromNonDealer * others;
  return {
    tsumoFromDealer: fromDealer + honbaEach,
    tsumoFromNonDealer: fromNonDealer + honbaEach,
    handPoints,
    total: handPoints + honbaEach * payers + sticks,
    label: `${fromNonDealer}-${fromDealer}`,
  };
}
