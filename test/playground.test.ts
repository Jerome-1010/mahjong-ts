import {
  addTile,
  mount,
  PALETTE,
  previewHand,
  removeLastTile,
  scoreFromForm,
  shantenFromForm,
  // @ts-expect-error JavaScript のファイルなので型宣言がない
} from "../playground/logic.js";
import * as api from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

const base = {
  hand: "34m567p22s340678s",
  win: "2m",
  tsumo: true,
  riichi: true,
  ippatsu: false,
  seat: "2z",
  round: "1z",
  dora: "1m",
  ura: "",
  honba: 0,
  sanma: false,
  kita: 0,
};

describe("ブラウザの点数計算ページ", () => {
  it("初期値の手で跳満を表示する", () => {
    const r = scoreFromForm(api, base);
    expect(r.ok).toBe(true);
    expect(r.text).toContain("跳満 3000-6000");
    expect(r.text).toContain("Yaku (English): Riichi, Menzen Tsumo, Tanyao, Pinfu");
  });

  it("入力が不正ならエラーを返す", () => {
    const r = scoreFromForm(api, { ...base, hand: "12x" });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/^エラー/);
  });

  it("三人麻雀と抜き北", () => {
    const r = scoreFromForm(api, {
      ...base,
      hand: "123p456p789s99m33z",
      win: "3z",
      sanma: true,
      kita: 1,
      dora: "",
    });
    expect(r.text).toContain("抜きドラ 1翻");
  });

  it("向聴数を表示する", () => {
    expect(shantenFromForm(api, "123m456p789s1z2z3z4z")).toContain("向聴");
    expect(shantenFromForm(api, "12x")).toMatch(/^エラー/);
  });
});

/** ブラウザの代わりに、ページが使う最小限の要素を用意する。 */
function fakePage(values: Record<string, string | boolean>) {
  const listeners: Record<string, (e: { preventDefault(): void }) => void> = {};
  const elements: Record<string, { value: string; checked?: boolean }> = {};
  for (const [name, v] of Object.entries(values)) {
    elements[name] = typeof v === "boolean" ? { value: "on", checked: v } : { value: v };
  }
  const form = {
    elements,
    addEventListener: (type: string, fn: (e: { preventDefault(): void }) => void) => {
      listeners[type] = fn;
    },
  };
  const result = { textContent: "", className: "" };
  const shanten = { textContent: "" };
  const preview = { textContent: "" };
  type FakeButton = { textContent: string; title: string; click: () => void };
  const buttons: FakeButton[] = [];
  const palette = { appendChild: (b: FakeButton) => buttons.push(b) };
  const makeButton = () => {
    const b = {
      textContent: "",
      title: "",
      type: "",
      className: "",
      click: () => {},
      addEventListener: (_: string, fn: () => void) => {
        b.click = fn;
      },
    };
    return b;
  };
  const backspace = makeButton();
  const clear = makeButton();
  const byId: Record<string, unknown> = {
    form,
    result,
    shanten,
    preview,
    palette,
    backspace,
    clear,
  };
  return {
    doc: { getElementById: (id: string) => byId[id], createElement: makeButton },
    elements,
    listeners,
    result,
    shanten,
    preview,
    buttons,
    backspace,
    clear,
  };
}

describe("ページ全体の動き（ブラウザなし）", () => {
  const initial = {
    hand: "34m567p22s340678s",
    win: "2m",
    tsumo: true,
    riichi: true,
    ippatsu: false,
    seat: "2z",
    round: "1z",
    dora: "1m",
    ura: "",
    honba: "0",
    sanma: false,
    kita: "0",
  };

  it("開いた時点で初期値の結果を表示する", () => {
    const page = fakePage(initial);
    mount(page.doc, api);
    expect(page.result.textContent).toContain("跳満 3000-6000");
    expect(page.result.className).toBe("");
    expect(page.shanten.textContent).toContain("聴牌");
  });

  it("入力を変えると結果が更新され、送信しても画面は移らない", () => {
    const page = fakePage(initial);
    mount(page.doc, api);
    (page.elements.hand as { value: string }).value = "12x";
    page.listeners.input?.({ preventDefault() {} });
    expect(page.result.className).toBe("error");
    let prevented = false;
    page.listeners.submit?.({
      preventDefault() {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
  });

  it("index.html は mount を呼び、必要な要素をすべて持つ", async () => {
    const { readFileSync } = await import("node:fs");
    const html = readFileSync(new URL("../playground/index.html", import.meta.url), "utf8");
    expect(html).toContain("mount(document, api)");
    for (const id of ["form", "result", "shanten"]) expect(html).toContain(`id="${id}"`);
    for (const name of Object.keys(initial)) expect(html).toContain(`name="${name}"`);
  });
});

describe("牌をクリックして入力する", () => {
  it("手牌に足すと並べ直し、和了牌は置き換え、ドラ表示牌は足す", () => {
    expect(addTile(api, "123m", "hand", "5p")).toBe("123m5p");
    expect(addTile(api, "5p [111z]", "hand", "1m")).toBe("1m5p [111z]");
    expect(addTile(api, "2m", "win", "3s")).toBe("3s");
    expect(addTile(api, "1m", "dora", "0p")).toBe("1m0p");
    expect(addTile(api, "12x", "hand", "1m")).toBe("12x1m");
  });

  it("最後の1枚を消し、手牌を牌の絵で表す", () => {
    expect(removeLastTile(api, "123m5p")).toBe("123m");
    expect(previewHand(api, "12m")).toBe("🀇🀈");
    expect(previewHand(api, "12x")).toBe("");
  });

  it("ページの牌のボタンで手牌を作ると、絵と結果が更新される", () => {
    const page = fakePage({
      hand: "",
      win: "2m",
      tsumo: true,
      riichi: true,
      ippatsu: false,
      seat: "2z",
      round: "1z",
      dora: "",
      ura: "",
      honba: "0",
      sanma: false,
      kita: "0",
      target: "hand",
    });
    mount(page.doc, api);
    expect(page.buttons).toHaveLength(PALETTE.length);
    const press = (n: string) => page.buttons.find((b) => b.title === n)?.click();
    for (const n of ["3m", "4m", "5p", "6p", "7p", "2s", "2s", "3s", "4s", "0s", "6s", "7s", "8s"])
      press(n);
    expect(page.elements.hand?.value).toBe("34m567p22340678s");
    expect(page.preview.textContent.length).toBeGreaterThan(0);
    expect(page.result.textContent).toContain("門前清自摸和");
    page.backspace.click();
    expect(page.elements.hand?.value).toBe("34m567p2234067s");
    page.clear.click();
    expect(page.elements.hand?.value).toBe("");
  });
});
