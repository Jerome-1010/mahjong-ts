import { describe, expect, it } from "vitest";
// @ts-expect-error JavaScript のファイルなので型宣言がない
import { mount, scoreFromForm, shantenFromForm } from "../playground/logic.js";
import * as api from "../src/index.js";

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
  const byId: Record<string, unknown> = { form, result, shanten };
  return {
    doc: { getElementById: (id: string) => byId[id] },
    elements,
    listeners,
    result,
    shanten,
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
