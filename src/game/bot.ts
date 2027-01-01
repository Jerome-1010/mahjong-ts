/**
 * 簡単な打ち手（ボット）。エンジンの動作確認や、観戦用の対局に使う。
 *
 * 方針:
 * - 和了できるときは必ず和了する（ツモ・ロン・槍槓）
 * - 門前で聴牌したら立直する
 * - 鳴きは役牌のポンだけ
 * - 打牌は向聴数が最も小さく、受け入れ枚数が最も多い牌を選ぶ
 * - 他家が立直していて自分が聴牌していなければ、現物・筋・字牌など安全な牌から切る（簡単なベタオリ）
 */

import { analyzeDiscards } from "../shanten.js";
import { isDragon, isHonor, numberOf, TILE_KIND_COUNT, type TileKind, toCounts } from "../tile.js";
import type { Round } from "./round.js";
import { SEATS, type Seat, seatWindOf } from "./settlement.js";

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
  let best = options[0];
  // 他家の立直に対して、聴牌していなければ安全な牌を切る
  const threats = SEATS.filter((s) => s !== seat && round.playerView(s).riichi);
  if (threats.length > 0 && best && best.shanten >= 1) {
    const danger = dangerMap(round, seat, threats);
    const order = new Map(options.map((o, i) => [o.discard, i]));
    best = [...options].sort(
      (a, b) =>
        (danger[a.discard] ?? 0) - (danger[b.discard] ?? 0) ||
        (order.get(a.discard) ?? 0) - (order.get(b.discard) ?? 0),
    )[0];
  }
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

/**
 * 立直している他家に対する各牌の危険度（0 が最も安全）。
 * 現物（その人の捨て牌と、立直後に誰かが切って通った牌）を 0 とし、
 * 見えている枚数の多い字牌、筋の数牌、それ以外の順に危険とみなす。複数人いれば最大値を使う。
 */
export function dangerMap(round: Round, self: Seat, threats: readonly Seat[]): number[] {
  const visible = toCounts([
    ...round.handOf(self).concealed,
    ...SEATS.flatMap((s) => {
      const v = round.playerView(s);
      return [...v.discards.map((d) => d.tile), ...v.melds.flatMap((m) => m.tiles)];
    }),
    ...round.doraIndicators,
  ]);
  const result = new Array<number>(TILE_KIND_COUNT).fill(0);
  for (const threat of threats) {
    const safe = safeKinds(round, threat);
    for (let k = 0; k < TILE_KIND_COUNT; k++) {
      result[k] = Math.max(result[k] ?? 0, tileDanger(k, safe, visible[k] ?? 0));
    }
  }
  return result;
}

/** 立直者に対する現物の種類（本人の捨て牌と、立直宣言後に他の人が切った牌）。 */
function safeKinds(round: Round, threat: Seat): Set<TileKind> {
  const safe = new Set<TileKind>(round.playerView(threat).discards.map((d) => d.tile.kind));
  let afterRiichi = false;
  for (const e of round.events) {
    if (e.type !== "discard") continue;
    if (e.seat === threat && e.riichi) afterRiichi = true;
    else if (afterRiichi) safe.add(e.tile.kind);
  }
  return safe;
}

function tileDanger(kind: TileKind, safe: Set<TileKind>, visible: number): number {
  if (safe.has(kind)) return 0;
  if (isHonor(kind)) return visible >= 3 ? 1 : visible === 2 ? 2 : 4;
  const n = numberOf(kind);
  const below = n >= 4 ? safe.has(kind - 3) : true;
  const above = n <= 6 ? safe.has(kind + 3) : true;
  const edge = n === 1 || n === 9 ? 0 : n === 2 || n === 8 ? 1 : 2;
  return (below && above ? 3 : 6) + edge;
}
