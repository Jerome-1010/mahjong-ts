import { type GameIO, playInteractive } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

/** 台本の入力を順に返し、尽きたら既定の入力を返す IO。 */
function scripted(inputs: string[], fallback: string | null = "") {
  const output: string[] = [];
  const io: GameIO = {
    write: (text) => {
      output.push(text);
    },
    read: async (prompt) => {
      output.push(prompt);
      return inputs.length > 0 ? (inputs.shift() as string) : fallback;
    },
  };
  return { io, text: () => output.join("") };
}

describe("対話モード", () => {
  it("Enter だけで（ツモ切りと見送りで）東風戦を最後まで進められる", async () => {
    const { io, text } = scripted([]);
    await playInteractive(io, { seed: 11, length: "tonpuu" });
    expect(text()).toContain("===== 終局 =====");
    expect(text()).toContain("（あなた）");
  });

  it("q で途中終了する", async () => {
    const { io, text } = scripted(["q"]);
    await playInteractive(io, { seed: 11 });
    expect(text()).toContain("対局を終了しました");
  });

  it("入力が尽きたら終了する", async () => {
    const { io, text } = scripted([""], null);
    await playInteractive(io, { seed: 11 });
    expect(text()).toContain("対局を終了しました");
  });

  it("不正な打牌は理由を表示して聞き直す", async () => {
    const { io, text } = scripted(["9z", "99", "t"], "q");
    await playInteractive(io, { seed: 11 });
    const out = text();
    expect(out).toContain("できません");
    expect(out).toContain("番号は1〜");
  });

  it("番号と牌の表記で打牌できる", async () => {
    const { io, text } = scripted(["1", "14"], "q");
    await playInteractive(io, { seed: 11 });
    const discards = text().match(/あなた\(東\) 25000点\n {2}捨て牌: (.+)/g) ?? [];
    expect(discards.length).toBeGreaterThan(1);
  });
});

describe("対話モードでの鳴きと和了", () => {
  it("声がかかるたびにロン・ポン・チーを選んでも最後まで進む", async () => {
    const output: string[] = [];
    let last = "";
    const counts = { ron: 0, pon: 0, chi: 0 };
    const io: GameIO = {
      write: (text) => {
        output.push(text);
        last = text;
      },
      read: async (prompt) => {
        output.push(prompt);
        if (prompt === "> ") {
          if (last.includes("r=ロン")) {
            counts.ron++;
            return "r";
          }
          if (last.includes("p=ポン")) {
            counts.pon++;
            return "p";
          }
          if (last.includes("c=チー")) {
            counts.chi++;
            return "c";
          }
          return "";
        }
        if (prompt.startsWith("どの組み合わせ")) return "1";
        if (prompt.includes("t=ツモ和了")) return "t";
        return "";
      },
    };
    for (const seed of [1, 2, 3, 4, 5]) {
      await playInteractive(io, { seed, length: "tonpuu" });
    }
    const text = output.join("");
    expect(text.match(/===== 終局 =====/g)).toHaveLength(5);
    expect(counts.pon + counts.chi).toBeGreaterThan(0);
  });
});
