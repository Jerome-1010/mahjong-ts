// ブラウザでボット3人と打つページの処理。ライブラリ本体（api）を引数で受け取るので、
// ブラウザでは dist/index.js、テストでは src/index.ts を渡せる。

const WIND_NAMES = ["東", "南", "西", "北"];

/**
 * 人1人とボット3人の対局を進める。画面を持たないので、テストからそのまま動かせる。
 * 人の番（打牌・鳴き）か局の終わりまでボットで進め、そこで止まる。
 */
export class BrowserGame {
  /**
   * @param {typeof import("../src/index.js")} api
   * @param {{ seed?: number, length?: "tonpuu" | "hanchan", level?: "basic" | "standard" | "strong", sanma?: boolean }} [options]
   */
  constructor(api, options = {}, restore = null) {
    this.api = api;
    this.human = 0;
    /** 保存や再開に使う、対局の設定（シードを含む）。 */
    this.options = {
      seed: options.seed ?? Date.now(),
      length: options.length ?? "tonpuu",
      level: options.level ?? "standard",
      sanma: options.sanma === true,
    };
    this.bot = { level: this.options.level };
    this.game = new api.Game({
      seed: this.options.seed,
      length: this.options.length,
      ...(this.options.sanma ? { rules: { players: 3 } } : {}),
    });
    /** @type {string[]} 局の結果の記録 */
    this.log = [];
    this.tally = { rounds: 0, wins: 0, dealIns: 0, riichi: 0, calls: 0, winPoints: 0 };
    if (restore) this.restore(restore);
    else this.run();
  }

  /**
   * 途中の対局を JSON にできる形で返す。シードと各局の操作の列だけを持ち、
   * 再開するときは同じシードで局を作り直して操作をやり直す。
   */
  toSave() {
    return {
      version: 1,
      options: this.options,
      rounds: this.game.roundRecords().map((r) => r.actions),
    };
  }

  /** 保存したものから対局を再開する。形が合わなければ例外を投げる。 */
  static fromSave(api, save) {
    if (!save || save.version !== 1 || !Array.isArray(save.rounds)) {
      throw new Error("保存された対局の形が正しくありません");
    }
    return new BrowserGame(api, save.options ?? {}, save.rounds);
  }

  restore(rounds) {
    rounds.forEach((actions, i) => {
      const round = this.round;
      for (const a of actions) round.apply(a);
      if (round.result) this.recordRound(round);
      if (i < rounds.length - 1) {
        if (!round.result) throw new Error("保存された対局の途中の局が終わっていません");
        this.game.advance();
      }
    });
    if (this.round.phase !== "ended") this.run();
  }

  /** この対局での自分の成績（局数、和了・放銃・立直・副露の回数と、和了の平均点）。 */
  stats() {
    const t = this.tally;
    return {
      rounds: t.rounds,
      wins: t.wins,
      dealIns: t.dealIns,
      riichi: t.riichi,
      calls: t.calls,
      averageWin: t.wins > 0 ? Math.round(t.winPoints / t.wins) : 0,
    };
  }

  /** 終わった局を成績と記録に加える。 */
  recordRound(round) {
    const human = this.human;
    const t = this.tally;
    const events = round.events;
    t.rounds++;
    t.riichi += events.filter((e) => e.type === "riichiAccepted" && e.seat === human).length;
    t.calls += events.filter((e) => e.type === "call" && e.seat === human).length;
    const result = round.result;
    if (result && (result.type === "ron" || result.type === "tsumo")) {
      for (const w of result.wins) {
        if (w.seat !== human) continue;
        t.wins++;
        t.winPoints += w.score.payment.handPoints;
      }
      if (result.type === "ron" && result.loser === human) t.dealIns++;
    }
    if (result) this.log.push(this.api.formatRoundResult(round.info, result));
  }

  get round() {
    return this.game.round;
  }

  /**
   * 今、人が何をする場面か。
   * - "discard": 打牌（ツモ和了・立直・槓なども）
   * - "call": 他家の打牌に対するロン・ポン・チー・カン
   * - "roundEnd": 局が終わった（次の局へ進む）
   * - "gameEnd": 終局
   */
  get mode() {
    if (this.game.isFinished) return "gameEnd";
    const round = this.round;
    if (round.phase === "ended") return "roundEnd";
    if (round.phase === "discard") return "discard";
    return "call";
  }

  /** 人の番か局の終わりまで、ボットで進める。 */
  run() {
    const { api, human } = this;
    const round = this.round;
    for (let guard = 0; guard < 5000 && round.phase !== "ended"; guard++) {
      if (round.phase === "draw") {
        round.draw();
        continue;
      }
      if (round.phase === "discard") {
        if (round.currentSeat !== human) {
          api.botStep(round, this.bot);
          continue;
        }
        // 立直中は、和了・暗槓ができなければ自動でツモ切りする
        const view = round.playerView(human);
        const drawn = round.drawnTile;
        const canKan = drawn !== null && round.canAnkan(drawn.kind);
        if (view.riichi && !round.canTsumo() && !canKan && drawn) {
          round.discard(drawn);
          continue;
        }
        return;
      }
      // 鳴き・ロンの場面: 人にできることがあれば止まる
      const mine = round.availableCalls().find((c) => c.seat === human);
      if (mine && (mine.ron || mine.pon || mine.minkan || mine.chi.length > 0)) return;
      api.resolveCalls(round, (seat) =>
        seat === human ? null : api.botCallDecision(round, seat, this.bot),
      );
    }
    if (round.result) this.recordRound(round);
  }

  /** 人の打牌。`riichi` で立直を宣言する。 */
  discard(notation, riichi = false) {
    this.round.discard(notation, { riichi });
    this.run();
  }

  tsumo() {
    this.round.tsumo();
    this.run();
  }

  /** 暗槓か加槓（できる方）。 */
  kan(notation) {
    const kind = this.api.parseTile(notation).kind;
    if (this.round.canAnkan(kind)) this.round.ankan(kind);
    else this.round.kakan(kind);
    this.run();
  }

  kita() {
    this.round.kita();
    this.run();
  }

  kyuushuKyuuhai() {
    this.round.kyuushuKyuuhai();
    this.run();
  }

  /**
   * 他家の打牌に対する人の選択。
   * @param {"ron" | "pon" | "chi" | "minkan" | "pass"} choice
   * @param {number} [chiIndex] チーの組み合わせの番号（0から）
   */
  call(choice, chiIndex = 0) {
    const { api, human } = this;
    const round = this.round;
    const mine = round.availableCalls().find((c) => c.seat === human);
    api.resolveCalls(round, (seat) => {
      if (seat !== human) return api.botCallDecision(round, seat, this.bot);
      if (!mine || choice === "pass") return null;
      if (choice === "chi") {
        const tiles = mine.chi[chiIndex] ?? mine.chi[0];
        return tiles ? { type: "chi", tiles } : null;
      }
      return { type: choice };
    });
    this.run();
  }

  /** 次の局へ進む。終局していれば何もしない。 */
  nextRound() {
    if (this.mode !== "roundEnd") return;
    if (this.game.advance()) this.run();
  }

  /** 人の番にできること。 */
  actions() {
    const round = this.round;
    const human = this.human;
    if (this.mode === "discard") {
      const hand = round.handOf(human);
      const kans = new Set();
      for (const t of hand.concealed) {
        if (round.canAnkan(t.kind) || round.canKakan(t.kind))
          kans.add(this.api.kindToString(t.kind));
      }
      return {
        discards: round.legalDiscards().map((t) => this.api.tileToString(t)),
        riichi: round.riichiDiscards().map((t) => this.api.tileToString(t)),
        tsumo: round.canTsumo(),
        kans: [...kans],
        kita: round.canKita(),
        kyuushu: round.canKyuushuKyuuhai(),
      };
    }
    if (this.mode === "call") {
      const mine = round.availableCalls().find((c) => c.seat === human);
      return {
        ron: mine?.ron ?? false,
        pon: mine?.pon ?? false,
        minkan: mine?.minkan ?? false,
        chi: (mine?.chi ?? []).map((pair) => this.api.tilesToString([...pair])),
      };
    }
    return {};
  }

  /** 打牌の場面で、向聴数と受け入れがいちばん良い牌（ヒント）。それ以外の場面では null。 */
  hint() {
    if (this.mode !== "discard") return null;
    const round = this.round;
    const legal = new Set(round.legalDiscards().map((t) => t.kind));
    const best = this.api
      .analyzeDiscards(round.handOf(this.human))
      .find((o) => legal.has(o.discard));
    return best ? this.api.kindToString(best.discard) : null;
  }

  /**
   * 人が聴牌していれば待ち牌と、捨て牌フリテンかどうか。
   * 打牌の場面では、打牌の前の手（ツモ牌を除いた13枚）で調べる。
   */
  tenpai() {
    const { api, human } = this;
    const round = this.round;
    const hand = round.handOf(human);
    const drawn = this.mode === "discard" && round.currentSeat === human ? round.drawnTile : null;
    let concealed = hand.concealed;
    if (drawn) {
      const i = concealed.findIndex((t) => t.kind === drawn.kind && t.red === drawn.red);
      concealed = concealed.filter((_, j) => j !== i);
    }
    if (concealed.length + hand.melds.length * 3 !== 13) return { waits: [], furiten: false };
    const result = api.checkFuriten({
      hand: { concealed, melds: hand.melds },
      discards: round.playerView(human).discards.map((d) => d.tile),
    });
    return { waits: result.waits.map((k) => api.kindToString(k)), furiten: result.furiten };
  }

  /** 画面に出す情報。 */
  view() {
    const { api, human } = this;
    const round = this.round;
    const seats = api.seatsOf(round.playerCount);
    return {
      title: `${api.roundName(round.info)} ${round.info.honba}本場`,
      dora: round.doraIndicators.map((t) => api.tileToString(t)),
      remaining: round.remainingTiles,
      sticks: round.sticks,
      players: seats.map((s) => {
        const v = round.playerView(s);
        const wind = WIND_NAMES[api.seatWindOf(s, round.dealer, round.playerCount) - 27];
        return {
          seat: s,
          name: s === human ? "あなた" : `P${s + 1}`,
          wind,
          score: v.score,
          riichi: v.riichi,
          kita: v.kita,
          melds: v.melds.map((m) => api.meldToString(m)),
          discards: v.discards.map((d) => ({
            tile: api.tileToString(d.tile),
            riichi: d.riichi,
            called: d.called,
          })),
        };
      }),
      hand: round.handOf(human).concealed.map((t) => api.tileToString(t)),
      drawn:
        round.currentSeat === human && round.drawnTile ? api.tileToString(round.drawnTile) : null,
      lastDiscard: round.lastDiscarded
        ? { seat: round.lastDiscarded.seat, tile: api.tileToString(round.lastDiscarded.tile) }
        : null,
      log: [...this.log],
      final: this.game.isFinished
        ? [...this.game.finalResult()]
            .sort((a, b) => a.rank - b.rank)
            .map(
              (f) =>
                `${f.rank}位 ${f.seat === human ? "あなた" : `P${f.seat + 1}`} ${f.points}点 (${f.score > 0 ? "+" : ""}${f.score.toFixed(1)})`,
            )
        : null,
    };
  }
}

/** 手牌を、ツモ牌を右端に分けて並べる。 */
function orderHand(hand, drawn) {
  const rest = [...hand];
  if (drawn) {
    const i = rest.indexOf(drawn);
    if (i >= 0) rest.splice(i, 1);
  }
  return { rest, drawn };
}

/**
 * ページの要素に対局を結び付ける。
 * @param {{ getElementById(id: string): any, createElement(tag: string): any }} doc
 * @param {typeof import("../src/index.js")} api
 * @param {ConstructorParameters<typeof BrowserGame>[1]} [options]
 */
const SAVE_KEY = "mahjong-ts:game";

export function mountGame(doc, api, options = {}) {
  const el = (id) => doc.getElementById(id);
  // 途中の対局をブラウザに保存して、次に開いたときに続きから打てるようにする
  const storage = (() => {
    if (options.storage !== undefined) return options.storage;
    try {
      return doc.defaultView?.localStorage ?? null;
    } catch {
      // file:// で開いたときなど、保存できない環境では保存しない
      return null;
    }
  })();
  const save = () => {
    if (!storage) return;
    try {
      if (game.mode === "gameEnd") storage.removeItem(SAVE_KEY);
      else storage.setItem(SAVE_KEY, JSON.stringify(game.toSave()));
    } catch {
      // 保存できなくても対局は続けられる
    }
  };
  const load = () => {
    try {
      const text = storage?.getItem(SAVE_KEY);
      return text ? BrowserGame.fromSave(api, JSON.parse(text)) : null;
    } catch {
      return null;
    }
  };
  // 設定欄（東風・半荘、ボットの強さ、ヒント）があればその値を使う
  const settings = () => {
    const length = el("length")?.value;
    const level = el("level")?.value;
    return {
      ...options,
      ...(length === "tonpuu" || length === "hanchan" ? { length } : {}),
      ...(level === "basic" || level === "standard" || level === "strong" ? { level } : {}),
    };
  };
  let game = load() ?? new BrowserGame(api, settings());
  let riichiMode = false;
  /** キーボードで選んでいる手牌の位置（-1 なら右端） */
  let selected = -1;
  const showHint = () => el("hint")?.checked === true;
  const glyph = (notation) => api.tileToUnicode(api.parseTile(notation));

  const button = (label, onClick, className = "") => {
    const b = doc.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (className) b.className = className;
    b.addEventListener("click", () => {
      onClick();
      render();
    });
    return b;
  };
  const text = (tag, value, className = "") => {
    const e = doc.createElement(tag);
    e.textContent = value;
    if (className) e.className = className;
    return e;
  };

  function render() {
    const v = game.view();
    const mode = game.mode;
    const actions = game.actions();
    el("status").textContent =
      `${v.title}　ドラ表示牌 ${v.dora.map(glyph).join("")}　残り${v.remaining}枚　供託${v.sticks}本`;
    const tenpai = game.tenpai();
    const waits = el("waits");
    if (waits) {
      waits.textContent =
        tenpai.waits.length > 0
          ? `聴牌: ${tenpai.waits.map(glyph).join("")} 待ち${tenpai.furiten ? "（フリテン: ロンできません）" : ""}`
          : "";
      waits.className = tenpai.furiten ? "furiten" : "";
    }
    const hint = showHint() ? game.hint() : null;

    const table = el("table");
    table.replaceChildren(
      ...v.players.map((p) => {
        const row = doc.createElement("div");
        row.className = p.seat === game.human ? "player me" : "player";
        row.appendChild(
          text(
            "div",
            `${p.name}（${p.wind}家）${p.score}点${p.riichi ? " 立直" : ""}${p.kita ? ` 北${p.kita}` : ""}${p.melds.length ? `　副露 ${p.melds.map(meldGlyphs).join(" ")}` : ""}`,
            "name",
          ),
        );
        const river = doc.createElement("div");
        river.className = "river";
        for (const d of p.discards) {
          river.appendChild(
            text(
              "span",
              glyph(d.tile),
              `${d.riichi ? "riichi " : ""}${d.called ? "called" : ""}`.trim(),
            ),
          );
        }
        row.appendChild(river);
        return row;
      }),
    );

    const hand = el("hand");
    const { rest, drawn } = orderHand(v.hand, v.drawn);
    const canDiscard =
      mode === "discard" ? new Set(riichiMode ? actions.riichi : actions.discards) : new Set();
    const tileButton = (n, extra = "") => {
      const isHint = hint !== null && api.parseTile(n).kind === api.parseTile(hint).kind;
      const b = button(
        glyph(n),
        () => {
          game.discard(n, riichiMode);
          riichiMode = false;
        },
        ["tile", extra, isHint ? "hint" : ""].filter(Boolean).join(" "),
      );
      b.title = n;
      b.disabled = !canDiscard.has(n);
      return b;
    };
    const tileButtons = [
      ...rest.map((n) => tileButton(n)),
      ...(drawn ? [tileButton(drawn, "drawn")] : []),
    ];
    const enabled = tileButtons.filter((b) => !b.disabled);
    if (selected >= enabled.length) selected = enabled.length - 1;
    const chosen = enabled.at(selected < 0 ? -1 : selected);
    if (chosen && mode === "discard") chosen.className = `${chosen.className} selected`;
    hand.replaceChildren(...tileButtons);

    const bar = el("actions");
    const items = [];
    if (mode === "discard") {
      if (actions.tsumo) items.push(button("ツモ", () => game.tsumo(), "primary"));
      if (actions.riichi.length > 0) {
        items.push(
          button(riichiMode ? "立直をやめる" : "立直", () => {
            riichiMode = !riichiMode;
          }),
        );
      }
      for (const k of actions.kans) items.push(button(`カン ${glyph(k)}`, () => game.kan(k)));
      if (actions.kita) items.push(button("北を抜く", () => game.kita()));
      if (actions.kyuushu) items.push(button("九種九牌", () => game.kyuushuKyuuhai()));
      items.push(
        text(
          "span",
          riichiMode
            ? "立直する牌を選んでください"
            : `切る牌をクリック${hint ? `（ヒント: ${glyph(hint)}）` : ""}`,
          "hint",
        ),
      );
    } else if (mode === "call") {
      const last = v.lastDiscard
        ? `${v.players[v.lastDiscard.seat]?.name} の ${glyph(v.lastDiscard.tile)}`
        : "";
      items.push(text("span", `${last} に対して`, "hint"));
      if (actions.ron) items.push(button("ロン", () => game.call("ron"), "primary"));
      if (actions.pon) items.push(button("ポン", () => game.call("pon")));
      if (actions.minkan) items.push(button("カン", () => game.call("minkan")));
      actions.chi.forEach((pair, i) => {
        items.push(button(`チー ${pair}`, () => game.call("chi", i)));
      });
      items.push(button("見送る", () => game.call("pass")));
    } else if (mode === "roundEnd") {
      items.push(button("次の局へ", () => game.nextRound(), "primary"));
    } else {
      items.push(
        button(
          "もう一度",
          () => {
            game = new BrowserGame(api, { ...settings(), seed: Date.now() });
          },
          "primary",
        ),
      );
    }
    bar.replaceChildren(...items);

    const log = el("log");
    const lines = [...v.log].reverse();
    if (v.final) lines.unshift(["終局", ...v.final].join("\n"));
    log.textContent = lines.join("\n\n");

    const stats = el("stats");
    if (stats) {
      const st = game.stats();
      stats.textContent =
        st.rounds === 0
          ? ""
          : `あなたの成績（${st.rounds}局）: 和了 ${st.wins}回${st.wins > 0 ? `（平均 ${st.averageWin}点）` : ""}・放銃 ${st.dealIns}回・立直 ${st.riichi}回・副露 ${st.calls}回`;
    }
    save();
  }

  el("newGame")?.addEventListener("click", () => {
    game = new BrowserGame(api, { ...settings(), seed: Date.now() });
    riichiMode = false;
    selected = -1;
    render();
  });

  // キーボード操作: ←→で牌を選び Enter で切る、1〜9 で左から n 番目を切る、
  // T=ツモ、R=立直、Esc=見送る、Enter=次の局へ
  doc.addEventListener?.("keydown", (e) => {
    const target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "SELECT")) return;
    const mode = game.mode;
    const actionButton = (label) =>
      [...(el("actions")?.querySelectorAll?.("button") ?? [])].find((b) =>
        b.textContent.startsWith(label),
      );
    const enabledTiles = () =>
      [...(el("hand")?.querySelectorAll?.("button") ?? [])].filter((b) => !b.disabled);
    let handled = true;
    if (mode === "discard") {
      const tiles = enabledTiles();
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const current = selected < 0 ? tiles.length - 1 : selected;
        const next = current + (e.key === "ArrowLeft" ? -1 : 1);
        selected = Math.max(0, Math.min(tiles.length - 1, next));
        render();
      } else if (e.key === "Enter" || e.key === " ") {
        tiles.at(selected < 0 ? -1 : selected)?.click();
        selected = -1;
      } else if (/^[1-9]$/.test(e.key)) {
        tiles[Number(e.key) - 1]?.click();
        selected = -1;
      } else if (e.key === "t" || e.key === "T") {
        actionButton("ツモ")?.click();
      } else if (e.key === "r" || e.key === "R") {
        actionButton("立直")?.click();
      } else handled = false;
    } else if (mode === "call") {
      if (e.key === "Escape") actionButton("見送る")?.click();
      else handled = false;
    } else if (mode === "roundEnd" && e.key === "Enter") {
      actionButton("次の局へ")?.click();
    } else handled = false;
    if (handled) e.preventDefault?.();
  });
  el("hint")?.addEventListener("change", () => render());

  /** 副露の表記（例: "[123m]"）を牌の絵にする。 */
  function meldGlyphs(notation) {
    try {
      return api
        .parseHand(notation)
        .melds.flatMap((m) => m.tiles)
        .map((t) => api.tileToUnicode(t))
        .join("");
    } catch {
      return notation;
    }
  }

  render();
  return {
    get game() {
      return game;
    },
    render,
  };
}
