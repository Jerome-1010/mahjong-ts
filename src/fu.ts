/**
 * 符の計算。
 */

import type { Mentsu } from "./agari.ts";
import type { WinContext } from "./context.ts";
import type { Interpretation } from "./interpret.ts";
import type { RuleConfig } from "./rules.ts";
import { isDragon, isYaochu, kindToString } from "./tile.ts";
import type { Yaku } from "./yaku.ts";

export interface FuItem {
  readonly label: string;
  readonly fu: number;
}

export interface FuResult {
  /** 切り上げ後の符。 */
  readonly fu: number;
  /** 切り上げ前の符。 */
  readonly rawFu: number;
  /** 内訳。 */
  readonly items: readonly FuItem[];
}

function mentsuFu(m: Mentsu): FuItem | null {
  if (m.kind === "shuntsu") return null;
  const yaochu = isYaochu(m.first);
  let fu = m.kind === "kantsu" ? 8 : 2;
  if (yaochu) fu *= 2;
  if (!m.open) fu *= 2;
  const name = m.kind === "kantsu" ? (m.open ? "明槓" : "暗槓") : m.open ? "明刻" : "暗刻";
  return { label: `${name} ${kindToString(m.first)}${yaochu ? "（幺九牌）" : ""}`, fu };
}

/**
 * 符を計算する。
 * @param menzen 門前かどうか
 * @param yakuList 判定済みの役（平和の有無で扱いが変わる）
 */
export function calculateFu(
  interp: Interpretation,
  menzen: boolean,
  ctx: WinContext,
  rules: RuleConfig,
  yakuList: readonly Yaku[],
): FuResult {
  const form = interp.form;
  if (form.form === "chiitoitsu") {
    return { fu: 25, rawFu: 25, items: [{ label: "七対子", fu: 25 }] };
  }
  if (form.form === "kokushi") {
    // 国士無双は役満のため符は点数に影響しない
    return { fu: 0, rawFu: 0, items: [] };
  }

  const pinfu = yakuList.some((y) => y.id === "pinfu");
  if (pinfu) {
    if (ctx.tsumo) return { fu: 20, rawFu: 20, items: [{ label: "平和ツモ", fu: 20 }] };
    return {
      fu: 30,
      rawFu: 30,
      items: [
        { label: "副底", fu: 20 },
        { label: "門前ロン", fu: 10 },
      ],
    };
  }

  const items: FuItem[] = [{ label: "副底", fu: 20 }];
  if (menzen && !ctx.tsumo) items.push({ label: "門前ロン", fu: 10 });
  if (ctx.tsumo) items.push({ label: "ツモ", fu: 2 });

  for (const m of form.mentsu) {
    const item = mentsuFu(m);
    if (item) items.push(item);
  }

  const pair = form.pair;
  const seat = pair === ctx.seatWind;
  const round = pair === ctx.roundWind;
  if (isDragon(pair)) items.push({ label: `雀頭 ${kindToString(pair)}（三元牌）`, fu: 2 });
  if (seat && round) {
    items.push({ label: `雀頭 ${kindToString(pair)}（連風牌）`, fu: rules.doubleWindPairFu });
  } else if (seat) {
    items.push({ label: `雀頭 ${kindToString(pair)}（自風）`, fu: 2 });
  } else if (round) {
    items.push({ label: `雀頭 ${kindToString(pair)}（場風）`, fu: 2 });
  }

  if (interp.wait === "kanchan") items.push({ label: "嵌張待ち", fu: 2 });
  if (interp.wait === "penchan") items.push({ label: "辺張待ち", fu: 2 });
  if (interp.wait === "tanki") items.push({ label: "単騎待ち", fu: 2 });

  let rawFu = items.reduce((sum, i) => sum + i.fu, 0);
  if (!menzen && rawFu === 20) {
    // 副露した平和形のロンは 30 符とする
    items.push({ label: "喰い平和形の加符", fu: 10 });
    rawFu = 30;
  }
  const fu = Math.ceil(rawFu / 10) * 10;
  return { fu, rawFu, items };
}
