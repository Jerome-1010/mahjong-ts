/**
 * 簡単な打ち手（ボット）。エンジンの動作確認や、観戦用の対局に使う。
 *
 * 方針:
 * - 和了できるときは必ず和了する（ツモ・ロン・槍槓）
 * - 門前で聴牌したら立直する
 * - 鳴きは役牌のポンだけ
 * - 打牌は向聴数が最も小さく、受け入れ枚数が最も多い牌を選ぶ
 * - 守備（危険牌の判断）はしない
 */

import { analyzeDiscards } from "../shanten.js";
import { isDragon } from "../tile.js";
import type { Round } from "./round.js";
import { seatWindOf } from "./settlement.js";

/** ボットの方針で1手進める。局が終わっていれば何もしない。 */
export function botStep(round: Round): void {
  switch (round.phase) {
    case "draw":
      round.draw();
      return;
    case "discard":
      botDiscardPhase(round);
      return;
    case "afterDiscard":
    case "afterKakan":
      botCallPhase(round);
      return;
    case "ended":
      return;
  }
}

/** 局が終わるまでボットの方針で進める。 */
export function playRoundWithBots(round: Round, maxSteps = 5000): void {
  for (let i = 0; i < maxSteps && round.phase !== "ended"; i++) botStep(round);
}

function botDiscardPhase(round: Round): void {
  if (round.canTsumo()) {
    round.tsumo();
    return;
  }
  const seat = round.currentSeat;
  const view = round.playerView(seat);
  if (view.riichi) {
    const drawn = round.drawnTile;
    if (drawn && round.canAnkan(drawn.kind)) {
      round.ankan(drawn.kind);
      return;
    }
    const [only] = round.legalDiscards();
    if (only) round.discard(only);
    return;
  }
  const hand = round.handOf(seat);
  const legal = round.legalDiscards();
  const options = analyzeDiscards(hand).filter((o) => legal.some((t) => t.kind === o.discard));
  const best = options[0];
  const tile =
    legal.find((t) => t.kind === best?.discard && !t.red) ??
    legal.find((t) => t.kind === best?.discard) ??
    legal[0];
  if (!tile) throw new Error("打牌できる牌がありません");
  const riichi = round.riichiDiscards().some((t) => t.kind === tile.kind);
  round.discard(tile, { riichi });
}

function botCallPhase(round: Round): void {
  const calls = round.availableCalls();
  const ron = calls.filter((c) => c.ron).map((c) => c.seat);
  if (ron.length > 0) {
    round.ron(ron);
    return;
  }
  if (round.phase === "afterDiscard") {
    const discard = round.lastDiscarded;
    for (const c of calls) {
      if (!c.pon || !discard) continue;
      const kind = discard.tile.kind;
      const yakuhai =
        isDragon(kind) || kind === seatWindOf(c.seat, round.dealer) || kind === round.roundWind;
      if (yakuhai) {
        round.pon(c.seat);
        return;
      }
    }
  }
  round.pass();
}
