/**
 * ターミナルでボット3人と対局する対話モード。
 *
 * 入出力は GameIO で差し替えられるので、テストでは入力を台本として渡せる。
 */

import { formatRoundResult } from "./format.js";
import { botStep } from "./game/bot.js";
import { Game } from "./game/game.js";
import type { Round } from "./game/round.js";
import { roundName, type Seat, seatsOf, seatWindOf } from "./game/settlement.js";
import { handToString, meldToString } from "./hand.js";
import { analyzeDiscards, getWaits } from "./shanten.js";
import {
  isDragon,
  kindToString,
  parseTile,
  sortTiles,
  type Tile,
  tilesToString,
  tileToString,
  type Wind,
} from "./tile.js";

export interface GameIO {
  /** 文字列を表示する。 */
  write(text: string): void;
  /** 1行読み込む。入力が終わったら null。 */
  read(prompt: string): Promise<string | null>;
}

export interface InteractiveOptions {
  readonly seed?: number;
  readonly length?: "tonpuu" | "hanchan";
  /** 自分の席（既定: 0 = 起家）。 */
  readonly humanSeat?: Seat;
}

const WIND_NAMES = ["東", "南", "西", "北"];

class Quit extends Error {}

/** 対話モードで1回対局する。入力が終わるか q を入力すると途中で終わる。 */
export async function playInteractive(io: GameIO, options: InteractiveOptions = {}): Promise<void> {
  const human = options.humanSeat ?? 0;
  const game = new Game({ seed: options.seed ?? Date.now(), length: options.length ?? "hanchan" });
  io.write(
    `${game.length === "tonpuu" ? "東風戦" : "半荘戦"}を始めます。あなたは P${human + 1} です。\n` +
      "打牌は番号か牌の表記（例: 5m）、立直は「r 5m」、ツモは「t」、槓は「k 1m」、終了は「q」。\n" +
      "何も入力せずに Enter を押すとツモ切りします。\n",
  );
  try {
    for (;;) {
      const round = game.round;
      io.write(
        `\n===== ${roundName(round.info)} ${round.info.honba}本場（供託 ${round.sticks}本）=====\n`,
      );
      await playRound(io, round, human);
      const result = round.result;
      if (result) io.write(`${formatRoundResult(round.info, result)}\n`);
      io.write(`持ち点: ${round.currentScores.map((s, i) => `P${i + 1} ${s}`).join(" / ")}\n`);
      if (!game.advance()) break;
    }
    io.write("\n===== 終局 =====\n");
    for (const f of [...game.finalResult()].sort((a, b) => a.rank - b.rank)) {
      const mark = f.seat === human ? "（あなた）" : "";
      io.write(
        `${f.rank}位 P${f.seat + 1}${mark} ${f.points}点 (${f.score > 0 ? "+" : ""}${f.score.toFixed(1)})\n`,
      );
    }
  } catch (e) {
    if (e instanceof Quit) {
      io.write("対局を終了しました。\n");
      return;
    }
    throw e;
  }
}

async function ask(io: GameIO, prompt: string): Promise<string> {
  const line = await io.read(prompt);
  if (line === null) throw new Quit();
  const trimmed = line.trim();
  if (trimmed === "q" || trimmed === "quit") throw new Quit();
  return trimmed;
}

async function playRound(io: GameIO, round: Round, human: Seat): Promise<void> {
  for (let guard = 0; guard < 5000 && round.phase !== "ended"; guard++) {
    if (round.phase === "draw") {
      round.draw();
    } else if (round.phase === "discard") {
      if (round.currentSeat === human) await humanTurn(io, round, human);
      else botStep(round);
    } else {
      await resolveCalls(io, round, human);
    }
  }
}

function describeTable(round: Round, human: Seat): string {
  const lines: string[] = [];
  const dora = round.doraIndicators.map(tileToString).join(" ");
  lines.push(`ドラ表示牌: ${dora}  残り ${round.remainingTiles}枚`);
  for (const s of seatsOf(round.playerCount)) {
    const v = round.playerView(s);
    const wind = WIND_NAMES[(seatWindOf(s, round.dealer, round.playerCount) as Wind) - 27];
    const who = s === human ? "あなた" : `P${s + 1}`;
    const melds = v.melds.map(meldToString).join(" ");
    const discards = v.discards
      .map((d) => `${tileToString(d.tile)}${d.riichi ? "*" : ""}${d.called ? "'" : ""}`)
      .join(" ");
    lines.push(
      `${who}(${wind}) ${v.score}点${v.riichi ? " 立直" : ""}${melds ? ` 副露: ${melds}` : ""}\n  捨て牌: ${discards || "なし"}`,
    );
  }
  return lines.join("\n");
}

function handLine(tiles: readonly Tile[], drawn: Tile | null): string {
  const rest = [...tiles];
  if (drawn) {
    const i = rest.findIndex((t) => t.kind === drawn.kind && t.red === drawn.red);
    if (i >= 0) rest.splice(i, 1);
  }
  const ordered = sortTiles(rest);
  if (drawn) ordered.push(drawn);
  return ordered.map((t, i) => `${i + 1}:${tileToString(t)}`).join(" ");
}

async function humanTurn(io: GameIO, round: Round, human: Seat): Promise<void> {
  const drawn = round.drawnTile;
  for (;;) {
    const view = round.playerView(human);
    const tiles = handLine(view.concealed, drawn).split(" ");
    io.write(`\n${describeTable(round, human)}\n`);
    io.write(
      `手牌: ${handToString(round.handOf(human))}${drawn ? `  ツモ: ${tileToString(drawn)}` : ""}\n`,
    );
    io.write(`      ${tiles.join(" ")}\n`);
    if (!view.riichi) {
      const tenpai = analyzeDiscards(round.handOf(human)).filter(
        (o) => o.shanten === 0 && o.acceptanceCount > 0,
      );
      if (tenpai.length > 0) {
        const list = tenpai
          .map(
            (o) => `${kindToString(o.discard)}切り→${o.acceptance.map(kindToString).join("")}待ち`,
          )
          .join("、");
        io.write(`聴牌になる打牌: ${list}\n`);
      }
    }
    const hints: string[] = [];
    if (round.canTsumo()) hints.push("t=ツモ和了");
    if (round.riichiDiscards().length > 0) {
      hints.push(`r <牌>=立直（${round.riichiDiscards().map(tileToString).join(" ")}）`);
    }
    if (round.canKyuushuKyuuhai()) hints.push("9=九種九牌");
    const input = await ask(io, `打牌${hints.length ? `（${hints.join("、")}）` : ""}> `);
    try {
      if (input === "t") {
        round.tsumo();
        return;
      }
      if (input === "9") {
        round.kyuushuKyuuhai();
        return;
      }
      if (input.startsWith("k ")) {
        const kind = parseTile(input.slice(2).trim()).kind;
        if (round.canAnkan(kind)) round.ankan(kind);
        else round.kakan(kind);
        return;
      }
      const riichi = input.startsWith("r ");
      const target = riichi ? input.slice(2).trim() : input;
      const tile = pickTile(target, view.concealed, drawn);
      round.discard(tile, { riichi });
      return;
    } catch (e) {
      io.write(`できません: ${e instanceof Error ? e.message : String(e)}\n`);
    }
  }
}

function pickTile(input: string, concealed: readonly Tile[], drawn: Tile | null): Tile {
  if (input === "") {
    const fallback = drawn ?? concealed[concealed.length - 1];
    if (!fallback) throw new Error("切る牌がありません");
    return fallback;
  }
  if (/^\d+$/.test(input)) {
    const ordered = handLine(concealed, drawn)
      .split(" ")
      .map((x) => x.split(":")[1] as string);
    const chosen = ordered[Number(input) - 1];
    if (!chosen) throw new Error(`番号は1〜${ordered.length}で指定してください`);
    return parseTile(chosen);
  }
  return parseTile(input);
}

type CallChoice = "ron" | "pon" | "chi" | "minkan";

async function resolveCalls(io: GameIO, round: Round, human: Seat): Promise<void> {
  const calls = round.availableCalls();
  const mine = calls.find((c) => c.seat === human);
  const kakan = round.phase === "afterKakan";
  let humanChoice: CallChoice | null = null;
  if (mine && (mine.ron || mine.pon || mine.minkan || mine.chi.length > 0)) {
    const source = round.lastDiscarded;
    const options: string[] = [];
    if (mine.ron) options.push("r=ロン");
    if (mine.pon) options.push("p=ポン");
    if (mine.chi.length > 0) options.push("c=チー");
    if (mine.minkan) options.push("k=カン");
    const what = kakan
      ? "加槓"
      : `P${(source?.seat ?? 0) + 1} の打牌 ${source ? tileToString(source.tile) : ""}`;
    const waits = getWaits(round.handOf(human)).map(kindToString).join(" ");
    io.write(
      `\n${what} に対して: ${options.join("、")}、Enter=見送り${waits ? `（待ち: ${waits}）` : ""}\n`,
    );
    const input = await ask(io, "> ");
    const map: Record<string, CallChoice> = { r: "ron", p: "pon", c: "chi", k: "minkan" };
    humanChoice = map[input] ?? null;
    if (humanChoice === "ron" && !mine.ron) humanChoice = null;
    if (humanChoice === "pon" && !mine.pon) humanChoice = null;
    if (humanChoice === "chi" && mine.chi.length === 0) humanChoice = null;
    if (humanChoice === "minkan" && !mine.minkan) humanChoice = null;
  }

  // ロンが最優先。ボットはロンできれば必ずロンする
  const ron = calls
    .filter((c) => (c.seat === human ? humanChoice === "ron" : c.ron))
    .map((c) => c.seat);
  if (ron.length > 0) {
    round.ron(ron);
    return;
  }
  if (!kakan) {
    if (humanChoice === "pon") {
      round.pon(human);
      return;
    }
    if (humanChoice === "minkan") {
      round.minkan(human);
      return;
    }
    // ボットは役牌だけポンする
    const discard = round.lastDiscarded;
    for (const c of calls) {
      if (c.seat === human || !c.pon || !discard) continue;
      const k = discard.tile.kind;
      if (
        isDragon(k) ||
        k === seatWindOf(c.seat, round.dealer, round.playerCount) ||
        k === round.roundWind
      ) {
        round.pon(c.seat);
        return;
      }
    }
    if (humanChoice === "chi" && mine) {
      let option = mine.chi[0];
      if (mine.chi.length > 1) {
        const labels = mine.chi.map((o, i) => `${i + 1}=${tilesToString([...o])}`).join("、");
        const input = await ask(io, `どの組み合わせでチーしますか（${labels}）> `);
        option = mine.chi[Number(input) - 1] ?? mine.chi[0];
      }
      round.chi(human, option);
      return;
    }
  }
  round.pass();
}
