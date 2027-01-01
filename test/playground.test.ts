import { describe, expect, it } from "vitest";
// @ts-expect-error JavaScript のファイルなので型宣言がない
import { scoreFromForm, shantenFromForm } from "../playground/logic.js";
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
