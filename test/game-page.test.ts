// @ts-expect-error JavaScript のファイルなので型宣言がない
import { BrowserGame, mountGame } from "../playground/game.js";
import * as api from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

type Game = {
  mode: string;
  round: api.Round;
  human: number;
  log: string[];
  actions(): {
    discards?: string[];
    riichi?: string[];
    tsumo?: boolean;
    ron?: boolean;
    chi?: string[];
    pon?: boolean;
  };
  view(): { final: string[] | null; hand: string[]; players: { score: number }[] };
  discard(n: string, riichi?: boolean): void;
  tsumo(): void;
  call(choice: string, i?: number): void;
  nextRound(): void;
  game: api.Game;
};

/** 和了できれば和了し、立直できれば立直し、あとはいちばん右の牌を切って鳴かない人。 */
function playSimply(g: Game, options: { riichi?: boolean; pon?: boolean } = {}) {
  let calls = 0;
  let riichi = 0;
  for (let i = 0; i < 3000 && g.mode !== "gameEnd"; i++) {
    const a = g.actions();
    if (g.mode === "discard") {
      if (a.tsumo) g.tsumo();
      else if (options.riichi && a.riichi && a.riichi.length > 0) {
        riichi++;
        g.discard(a.riichi[a.riichi.length - 1] as string, true);
      } else g.discard((a.discards as string[])[(a.discards as string[]).length - 1] as string);
    } else if (g.mode === "call") {
      calls++;
      if (a.ron) g.call("ron");
      else if (options.pon && a.pon) g.call("pon");
      else g.call("pass");
    } else if (g.mode === "roundEnd") {
      g.nextRound();
    }
  }
  return { calls, riichi };
}

describe("ブラウザの対局（画面なし）", () => {
  it("人が打つ東風戦を最後まで進められ、点数の合計が保たれる", () => {
    for (let seed = 1; seed <= 5; seed++) {
      const g: Game = new BrowserGame(api, { seed, length: "tonpuu" });
      expect(g.mode).toBe("discard");
      playSimply(g);
      expect(g.mode).toBe("gameEnd");
      expect(g.log.length).toBeGreaterThan(0);
      const final = g.view().final;
      expect(final).toHaveLength(4);
      expect(g.game.currentScores.reduce((a, b) => a + b, 0)).toBe(100000);
    }
  });

  it("鳴き・ロンの場面で止まり、立直すると以後は自動でツモ切りする", () => {
    let calls = 0;
    let riichi = 0;
    for (let seed = 10; seed <= 20; seed++) {
      const g: Game = new BrowserGame(api, { seed, length: "tonpuu", level: "strong" });
      const r = playSimply(g, { riichi: true, pon: true });
      calls += r.calls;
      riichi += r.riichi;
      expect(g.mode).toBe("gameEnd");
    }
    expect(calls).toBeGreaterThan(0);
    expect(riichi).toBeGreaterThan(0);
  });

  it("成績を数え、保存したものから同じ局面を再開できる", () => {
    const g: Game = new BrowserGame(api, { seed: 4, length: "tonpuu" });
    playSimply(g, { riichi: true, pon: true });
    const st = (
      g as unknown as { stats(): { rounds: number; wins: number; dealIns: number } }
    ).stats();
    expect(st.rounds).toBe(g.game.history.length);
    expect(st.wins + st.dealIns).toBeLessThanOrEqual(st.rounds);

    const h: Game = new BrowserGame(api, { seed: 9, length: "tonpuu" });
    for (let i = 0; i < 40 && h.mode !== "gameEnd"; i++) {
      const a = h.actions();
      if (h.mode === "discard") h.discard((a.discards as string[])[0] as string);
      else if (h.mode === "call") h.call("pass");
      else h.nextRound();
    }
    const saved = JSON.parse(JSON.stringify((h as unknown as { toSave(): unknown }).toSave()));
    const restored: Game = BrowserGame.fromSave(api, saved);
    expect(JSON.stringify(restored.view())).toBe(JSON.stringify(h.view()));
    expect(() => BrowserGame.fromSave(api, { version: 2 })).toThrow();
  });

  it("三人麻雀でも最後まで打てる", () => {
    const g: Game = new BrowserGame(api, { seed: 3, length: "tonpuu", sanma: true });
    for (let i = 0; i < 3000 && g.mode !== "gameEnd"; i++) {
      const a = g.actions() as { discards?: string[]; kita?: boolean; tsumo?: boolean };
      if (g.mode === "discard") {
        if (a.tsumo) g.tsumo();
        else if (a.kita) (g as unknown as { kita(): void }).kita();
        else g.discard((a.discards as string[])[0] as string);
      } else if (g.mode === "call") g.call("pass");
      else g.nextRound();
    }
    expect(g.mode).toBe("gameEnd");
    expect(g.view().final).toHaveLength(3);
  });
});

/** ページが使う最小限の要素。 */
class FakeElement {
  children: FakeElement[] = [];
  textContent = "";
  className = "";
  title = "";
  type = "";
  disabled = false;
  private listeners: Record<string, () => void> = {};
  readonly tag: string;
  constructor(tag: string) {
    this.tag = tag;
  }
  appendChild(child: FakeElement) {
    this.children.push(child);
    return child;
  }
  replaceChildren(...children: FakeElement[]) {
    this.children = children;
  }
  addEventListener(type: string, fn: () => void) {
    this.listeners[type] = fn;
  }
  click() {
    if (!this.disabled) this.listeners.click?.();
  }
  /** 子孫をすべてたどる。 */
  all(): FakeElement[] {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  get text(): string {
    return this.textContent + this.children.map((c) => c.text).join("");
  }
}

describe("ブラウザの対局ページ（画面なし）", () => {
  it("ボタンをクリックして東風戦を最後まで打てる", () => {
    const ids: Record<string, FakeElement> = {};
    for (const id of ["status", "table", "hand", "actions", "log"])
      ids[id] = new FakeElement("div");
    const doc = {
      getElementById: (id: string) => ids[id],
      createElement: (tag: string) => new FakeElement(tag),
    };
    const page = mountGame(doc, api, { seed: 7, length: "tonpuu" });
    expect(ids.status?.textContent).toContain("東1局");
    expect(ids.table?.children).toHaveLength(4);
    expect(ids.hand?.children.length).toBeGreaterThanOrEqual(13);
    const buttons = () => ids.actions?.all().filter((e) => e.tag === "button") ?? [];
    const find = (label: string) => buttons().find((b) => b.textContent.startsWith(label));
    let clicks = 0;
    for (; clicks < 5000 && page.game.mode !== "gameEnd"; clicks++) {
      const mode = page.game.mode;
      if (mode === "discard") {
        const tsumo = find("ツモ");
        if (tsumo) tsumo.click();
        else
          ids.hand?.children
            .filter((b) => !b.disabled)
            .at(-1)
            ?.click();
      } else if (mode === "call") {
        (find("ロン") ?? find("見送る"))?.click();
      } else {
        find("次の局へ")?.click();
      }
    }
    expect(page.game.mode).toBe("gameEnd");
    expect(ids.log?.textContent).toContain("終局");
    expect(find("もう一度")).toBeDefined();
    find("もう一度")?.click();
    expect(page.game.mode).not.toBe("gameEnd");
  });

  it("game.html は mountGame を呼び、必要な要素をすべて持つ", async () => {
    const { readFileSync } = await import("node:fs");
    const html = readFileSync(new URL("../playground/game.html", import.meta.url), "utf8");
    expect(html).toContain("mountGame(document, api");
    for (const id of ["status", "table", "hand", "actions", "log"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });
});
