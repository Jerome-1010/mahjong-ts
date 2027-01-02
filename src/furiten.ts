/**
 * フリテンの判定。
 *
 * - 捨て牌フリテン: 自分の待ち牌を自分で捨てている（鳴かれた牌も含む）。
 * - 同巡内フリテン: 自分が最後に打牌してから、和了牌を見逃した。次の自分の打牌まで続く。
 * - 立直後フリテン: 立直後に和了牌を見逃した。その局の間ずっと続く。
 *
 * フリテンでもツモ和了はできるが、ロン和了はできない。
 */

import type { Hand } from "./hand.ts";
import { getWaits } from "./shanten.ts";
import type { Tile, TileKind } from "./tile.ts";

export type FuritenKind = "discard" | "temporary" | "riichi";

export interface FuritenInput {
  /** 聴牌している手牌（槓を3枚と数えて13枚）。 */
  readonly hand: Hand;
  /** 自分の捨て牌（他家に鳴かれた牌も含む）。 */
  readonly discards: readonly (Tile | TileKind)[];
  /** 自分が最後に打牌してから見逃した和了牌（同巡内フリテン）。 */
  readonly passedSinceLastDiscard?: readonly (Tile | TileKind)[];
  /** 立直後に見逃した和了牌（立直後フリテン）。 */
  readonly passedAfterRiichi?: readonly (Tile | TileKind)[];
}

export interface FuritenResult {
  readonly furiten: boolean;
  readonly kinds: readonly FuritenKind[];
  /** 判定に使った待ち牌。 */
  readonly waits: readonly TileKind[];
}

const kindOf = (t: Tile | TileKind): TileKind => (typeof t === "number" ? t : t.kind);

/** フリテンかどうかを判定する。聴牌していなければフリテンではない。 */
export function checkFuriten(input: FuritenInput): FuritenResult {
  // 役の有無にかかわらず、形として和了になる牌はすべて待ちとして扱う
  const waits = getWaits(input.hand);
  const hits = (tiles: readonly (Tile | TileKind)[] | undefined) =>
    (tiles ?? []).some((t) => waits.includes(kindOf(t)));
  const kinds: FuritenKind[] = [];
  if (hits(input.discards)) kinds.push("discard");
  if (hits(input.passedSinceLastDiscard)) kinds.push("temporary");
  if (hits(input.passedAfterRiichi)) kinds.push("riichi");
  return { furiten: kinds.length > 0, kinds, waits };
}
