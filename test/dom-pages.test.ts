/**
 * ブラウザと同じ DOM（jsdom）でページを組み立て、本物の要素・フォーム・クリックで動かす。
 * 見た目（レイアウト）は確かめられないが、DOM の使い方の誤りはここで見つかる。
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
// @ts-expect-error JavaScript のファイルなので型宣言がない
import { mountGame } from "../playground/game.js";
// @ts-expect-error JavaScript のファイルなので型宣言がない
import { mount } from "../playground/logic.js";
import * as api from "../src/index.js";

/** ページの HTML を読み、モジュールの script を除いて DOM にする。 */
function load(file: string, url = "http://localhost/"): Document {
  const html = readFileSync(new URL(`../playground/${file}`, import.meta.url), "utf8").replace(
    /<script type="module">[\s\S]*?<\/script>/,
    "",
  );
  return new JSDOM(html, { url }).window.document;
}

describe("点数計算のページ（jsdom）", () => {
  it("本物のフォームから読み取り、牌のボタンとラジオボタンで入力できる", () => {
    const doc = load("index.html");
    mount(doc, api);
    const result = doc.getElementById("result") as HTMLElement;
    expect(result.textContent).toContain("跳満 3000-6000");
    const form = doc.getElementById("form") as HTMLFormElement;
    const hand = form.elements.namedItem("hand") as HTMLInputElement;
    const palette = doc.getElementById("palette") as HTMLElement;
    expect(palette.querySelectorAll("button")).toHaveLength(37);
    (doc.getElementById("clear") as HTMLButtonElement).click();
    expect(hand.value).toBe("");
    const press = (n: string) =>
      (palette.querySelector(`button[title="${n}"]`) as HTMLButtonElement).click();
    for (const n of ["1m", "2m", "3m", "4p", "5p", "6p", "7s", "8s", "9s", "1z", "1z", "1z", "2z"])
      press(n);
    expect(hand.value).toBe("123m456p789s1112z");
    // ラジオボタンで和了牌に切り替える
    (form.querySelector('input[name="target"][value="win"]') as HTMLInputElement).checked = true;
    press("2z");
    expect((form.elements.namedItem("win") as HTMLInputElement).value).toBe("2z");
    expect(result.textContent).toContain("Yaku (English)");
    expect((doc.getElementById("preview") as HTMLElement).textContent?.length).toBeGreaterThan(0);
  });
});

describe("対局のページ（jsdom）", () => {
  it("本物のボタンのクリックだけで東風戦を最後まで打てる", () => {
    const doc = load("game.html");
    const page = mountGame(doc, api, { seed: 11, length: "tonpuu" });
    const byId = (id: string) => doc.getElementById(id) as HTMLElement;
    expect(byId("status").textContent).toContain("東1局");
    const actionButtons = () => [...byId("actions").querySelectorAll("button")];
    const find = (label: string) => actionButtons().find((b) => b.textContent?.startsWith(label));
    for (let i = 0; i < 5000 && page.game.mode !== "gameEnd"; i++) {
      const mode = page.game.mode;
      if (mode === "discard") {
        const tsumo = find("ツモ");
        if (tsumo) tsumo.click();
        else {
          const tiles = [...byId("hand").querySelectorAll("button")].filter((b) => !b.disabled);
          (tiles.at(-1) as HTMLButtonElement).click();
        }
      } else if (mode === "call") {
        (find("ロン") ?? (find("見送る") as HTMLButtonElement)).click();
      } else {
        (find("次の局へ") as HTMLButtonElement).click();
      }
    }
    expect(page.game.mode).toBe("gameEnd");
    expect(byId("log").textContent).toContain("終局");
  });

  it("切れない牌のボタンは押せない", () => {
    const doc = load("game.html");
    const page = mountGame(doc, api, { seed: 2, length: "tonpuu" });
    expect(page.game.mode).toBe("discard");
    const hand = doc.getElementById("hand") as HTMLElement;
    const before = page.game.round.actions.length;
    const disabled = [...hand.querySelectorAll("button")].filter((b) => b.disabled);
    for (const b of disabled) b.click();
    expect(page.game.round.actions.length).toBe(before);
  });

  it("設定欄で長さとボットの強さを選んで新しい対局を始め、ヒントと待ち牌を表示する", () => {
    const doc = load("game.html");
    const page = mountGame(doc, api, { seed: 5 });
    const byId = (id: string) => doc.getElementById(id) as HTMLElement;
    (byId("length") as HTMLSelectElement).value = "hanchan";
    (byId("level") as HTMLSelectElement).value = "strong";
    byId("newGame").click();
    expect(page.game.game.length).toBe("hanchan");
    expect(page.game.bot.level).toBe("strong");

    const hint = byId("hint") as HTMLInputElement;
    hint.checked = true;
    hint.dispatchEvent(new doc.defaultView!.Event("change"));
    expect(page.game.mode).toBe("discard");
    expect(byId("hand").querySelector("button.hint")).not.toBeNull();
    expect(byId("actions").textContent).toContain("ヒント");

    // ヒントどおりに切り続けると、いつか聴牌して待ち牌が表示される
    let sawWaits = false;
    for (let i = 0; i < 3000 && page.game.mode !== "gameEnd" && !sawWaits; i++) {
      const buttons = [...byId("actions").querySelectorAll("button")];
      const mode = page.game.mode;
      if (mode === "discard") {
        (byId("hand").querySelector("button.hint") as HTMLButtonElement).click();
      } else if (mode === "call") {
        (buttons.find((b) => b.textContent === "見送る") as HTMLButtonElement).click();
      } else {
        (buttons.find((b) => b.textContent === "次の局へ") as HTMLButtonElement).click();
      }
      if (byId("waits").textContent?.includes("待ち")) sawWaits = true;
    }
    expect(sawWaits).toBe(true);
  });

  it("途中の対局を保存し、ページを開き直すと続きから打てる", () => {
    const url = "http://localhost/";
    const dom = new JSDOM(
      readFileSync(new URL("../playground/game.html", import.meta.url), "utf8").replace(
        /<script type="module">[\s\S]*?<\/script>/,
        "",
      ),
      { url },
    );
    const doc = dom.window.document;
    const page = mountGame(doc, api, { seed: 21 });
    const hand = () => [...doc.querySelectorAll("#hand button")] as HTMLButtonElement[];
    for (let i = 0; i < 3; i++) {
      if (page.game.mode !== "discard") break;
      (
        hand()
          .filter((b) => !b.disabled)
          .at(-1) as HTMLButtonElement
      ).click();
    }
    const saved = dom.window.localStorage.getItem("mahjong-ts:game");
    expect(saved).not.toBeNull();
    const before = JSON.stringify(page.game.view());
    // 同じ保存場所で開き直す
    const again = mountGame(doc, api, { storage: dom.window.localStorage });
    expect(JSON.stringify(again.game.view())).toBe(before);
    expect(again.game.mode).toBe(page.game.mode);
  });

  it("キーボードで牌を選んで切り、T・Esc・Enter で操作できる", () => {
    const doc = load("game.html");
    const page = mountGame(doc, api, { seed: 8, storage: null });
    const win = doc.defaultView as Window & typeof globalThis;
    const key = (k: string) => doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: k }));
    expect(page.game.mode).toBe("discard");
    key("ArrowLeft");
    expect(doc.querySelector("#hand button.selected")).not.toBeNull();
    const before = page.game.round.actions.length;
    key("Enter");
    expect(page.game.round.actions.length).toBeGreaterThan(before);
    for (let i = 0; i < 5000 && page.game.mode !== "gameEnd"; i++) {
      const mode = page.game.mode;
      if (mode === "discard")
        key(doc.querySelector("#actions button")?.textContent === "ツモ" ? "t" : "1");
      else if (mode === "call") key("Escape");
      else key("Enter");
    }
    expect(page.game.mode).toBe("gameEnd");
    expect(doc.getElementById("stats")?.textContent).toContain("あなたの成績");
  });
});
