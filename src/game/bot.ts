/**
 * 簡単な打ち手（ボット）。エンジンの動作確認や、観戦用の対局に使う。
 *
 * 方針:
 * - 和了できるときは必ず和了する（ツモ・ロン・槍槓）
 * - 門前で聴牌したら立直する
 * - 鳴きは、役牌のポンと、向聴数が進んで役（役牌・断幺九）が見込める場合のポン・チー
 *   （level: "basic" では役牌のポンだけ）
 * - 打牌は向聴数が最も小さく、受け入れ枚数が最も多い牌を選ぶ
 * - 他家が立直していて自分が聴牌していなければ、現物・筋・字牌など安全な牌から切る（簡単なベタオリ）
 */

import { type Hand, type Meld, makeMeld } from "../hand.js";
import { analyzeDiscards, shanten } from "../shanten.js";
import {
  isDragon,
  isHonor,
  isYaochu,
  numberOf,
  TILE_KIND_COUNT,
  type Tile,
  type TileKind,
  toCounts,
} from "../tile.js";
import { kuikaeKinds } from "./calls.js";
import type { Round } from "./round.js";
import { SEATS, type Seat, seatWindOf } from "./settlement.js";

export interface BotOptions {
  /** "basic" は役牌のポンだけ鳴く。"standard"（既定）は向聴数が進む鳴きもする。 */
  readonly level?: "basic" | "standard";
}

/** 席ごとに方針を変えたい場合は関数で渡す。 */
export type BotConfig = BotOptions | ((seat: Seat) => BotOptions);

function optionsFor(config: BotConfig, seat: Seat): BotOptions {
  return typeof config === "function" ? config(seat) : config;
}

/** ボットの方針で1手進める。局が終わっていれば何もしない。 */
export function botStep(round: Round, config: BotConfig = {}): void {
  switch (round.phase) {
    case "draw":
      round.draw();
      return;
    case "discard":
      botDiscardPhase(round);
      return;
    case "afterDiscard":
    case "afterKakan":
      botCallPhase(round, config);
      return;
    case "ended":
      return;
  }
}

/** 局が終わるまでボットの方針で進める。 */
export function playRoundWithBots(
  round: Round,
  config: BotConfig | number = {},
  maxSteps = 5000,
): void {
  // 以前の呼び出し方 playRoundWithBots(round, maxSteps) にも対応する
  const options = typeof config === "number" ? {} : config;
  const limit = typeof config === "number" ? config : maxSteps;
  for (let i = 0; i < limit && round.phase !== "ended"; i++) botStep(round, options);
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

function botCallPhase(round: Round, config: BotConfig): void {
  const calls = round.availableCalls();
  const ron = calls.filter((c) => c.ron).map((c) => c.seat);
  if (ron.length > 0) {
    round.ron(ron);
    return;
  }
  const discard = round.lastDiscarded;
  if (round.phase === "afterDiscard" && discard) {
    // ポン（役牌・有効な鳴き）を先に、チーを後に調べる
    for (const c of calls) {
      if (!c.pon) continue;
      const kind = discard.tile.kind;
      const yakuhai = isYakuhai(round, c.seat, kind);
      const level = optionsFor(config, c.seat).level ?? "standard";
      if (yakuhai || (level === "standard" && worthCalling(round, c.seat, "pon", discard.tile))) {
        round.pon(c.seat);
        return;
      }
    }
    for (const c of calls) {
      if (c.chi.length === 0 || (optionsFor(config, c.seat).level ?? "standard") !== "standard") {
        continue;
      }
      const pair = c.chi.find((p) => worthCalling(round, c.seat, "chi", discard.tile, p));
      if (pair) {
        round.chi(c.seat, pair);
        return;
      }
    }
  }
  round.pass();
}

function isYakuhai(round: Round, seat: Seat, kind: TileKind): boolean {
  return isDragon(kind) || kind === seatWindOf(seat, round.dealer) || kind === round.roundWind;
}

/**
 * 鳴くと向聴数が進み、役（役牌の刻子・断幺九）が見込めるか。
 * 他家が立直している間は、聴牌になる鳴きだけをする。
 */
function worthCalling(
  round: Round,
  seat: Seat,
  type: "pon" | "chi",
  called: Tile,
  pair?: readonly [Tile, Tile],
): boolean {
  const hand = round.handOf(seat);
  const before = shanten(hand);
  const used: Tile[] = [];
  const concealed = [...hand.concealed];
  const take = (kind: TileKind, red?: boolean) => {
    let i = concealed.findIndex((t) => t.kind === kind && (red === undefined || t.red === red));
    if (i < 0) i = concealed.findIndex((t) => t.kind === kind);
    if (i < 0) return false;
    used.push(concealed.splice(i, 1)[0] as Tile);
    return true;
  };
  if (type === "pon") {
    if (!take(called.kind) || !take(called.kind)) return false;
  } else if (pair) {
    if (!take(pair[0].kind, pair[0].red) || !take(pair[1].kind, pair[1].red)) return false;
  }
  const meld: Meld = makeMeld(type, [...used, called]);
  const melds = [...hand.melds, meld];
  // 喰い替えで切れない牌は、鳴いた直後の打牌の候補から外す
  const forbidden = !round.rules.kuikaeForbidden
    ? []
    : type === "pon"
      ? [called.kind]
      : kuikaeKinds(called.kind, pair as readonly [Tile, Tile]);
  let after = Number.POSITIVE_INFINITY;
  for (let i = 0; i < concealed.length; i++) {
    if (forbidden.includes((concealed[i] as Tile).kind)) continue;
    const rest = concealed.filter((_, j) => j !== i);
    after = Math.min(after, shanten({ concealed: rest, melds }));
  }
  if (after >= before) return false;
  const threatened = SEATS.some((s) => s !== seat && round.playerView(s).riichi);
  if (threatened && after > 0) return false;
  return hasYakuPath(round, seat, { concealed, melds });
}

/** 副露した手に役の見込みがあるか（役牌の刻子、または断幺九）。 */
function hasYakuPath(round: Round, seat: Seat, hand: Hand): boolean {
  const counts = toCounts(hand.concealed);
  const yakuhaiMeld = hand.melds.some(
    (m) => m.type !== "chi" && isYakuhai(round, seat, (m.tiles[0] as Tile).kind),
  );
  const yakuhaiInHand = counts.some((c, k) => c >= 3 && isYakuhai(round, seat, k));
  if (yakuhaiMeld || yakuhaiInHand) return true;
  if (!round.rules.kuitan) return false;
  const meldsSimple = hand.melds.every((m) => m.tiles.every((t) => !isYaochu(t.kind)));
  const yaochuLeft = hand.concealed.filter((t) => isYaochu(t.kind)).length;
  return meldsSimple && yaochuLeft <= 1;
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
      // 鳴かれた捨て牌は副露の側で数える
      const river = v.discards.filter((d) => !d.called).map((d) => d.tile);
      return [...river, ...v.melds.flatMap((m) => m.tiles)];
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
