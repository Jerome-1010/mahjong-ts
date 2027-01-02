import { isYaochu, MahjongError, parseTile, Round, type Tile } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { makeWall } from "./wall-helper.ts";

// 聴牌していない配牌（各牌の使用枚数が4枚を超えないように組んである）
const A = "147m258p369s1234z";
const B = "258m369p147s5671z";
const C = "369m147p258s2345z";
const D = "2468m2468p2468s7z";
/** 1m・4m 待ちの平和形 */
const T = "23m456678p234s55s";

/** 手番の人がツモって、ツモ牌をそのまま切る。 */
function drawAndDiscard(round: Round, options: { riichi?: boolean } = {}): Tile {
  const t = round.draw();
  if (!t) throw new Error("山がありません");
  round.discard(t, options);
  return t;
}

function playTsumogiriToEnd(round: Round): void {
  for (let i = 0; i < 1000 && round.phase !== "ended"; i++) {
    if (round.phase === "draw") round.draw();
    else if (round.phase === "discard") round.discard(round.drawnTile as Tile);
    else round.pass();
  }
}

describe("フリテン", () => {
  it("自分の待ち牌を捨てているとロンできない", () => {
    const round = new Round({ wall: makeWall({ hands: [A, T, B, C], draws: "9m4m9p9s1m" }) });
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 南家が 4m をツモ切り（ツモ和了を見送る）
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 親が 1m を切る
    expect(round.availableCalls().find((c) => c.seat === 1)?.ron).toBe(false);
  });

  it("見逃すと自分が次に打牌するまでロンできない（同巡内フリテン）", () => {
    const round = new Round({ wall: makeWall({ hands: [A, T, B, C], draws: "9m9p1m4m9s8m4m" }) });
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 西家が 1m
    expect(round.availableCalls().find((c) => c.seat === 1)?.ron).toBe(true);
    round.pass(); // 見逃す
    drawAndDiscard(round); // 北家が 4m
    expect(round.availableCalls().find((c) => c.seat === 1)?.ron).toBe(false);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 南家が打牌してフリテン解消
    round.pass();
    drawAndDiscard(round); // 西家が 4m
    expect(round.availableCalls().find((c) => c.seat === 1)?.ron).toBe(true);
  });
});

describe("立直", () => {
  it("ダブル立直・一発・裏ドラ、立直棒の供託", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, T, B, C], draws: "9m9p1m", dead: "5z6z7z1s2z4s" }),
    });
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round, { riichi: true });
    round.pass();
    expect(round.currentScores[1]).toBe(24000);
    expect(round.sticks).toBe(1);
    drawAndDiscard(round); // 西家が 1m
    const r = round.ron(1);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    const score = r.wins[0]?.score;
    expect(score?.yaku.map((y) => y.id)).toEqual(["doubleRiichi", "ippatsu", "pinfu"]);
    expect(score?.dora.uraDora).toBe(2);
    expect(score?.limitName).toBe("跳満");
    expect(r.deltas).toEqual([0, 13000, -12000, 0]);
    expect(round.currentScores).toEqual([25000, 37000, 13000, 25000]);
  });

  it("聴牌していないと立直できない", () => {
    const round = new Round({ wall: makeWall({ hands: [A, T, B, C], draws: "9m" }) });
    round.draw();
    expect(() => round.discard("9m", { riichi: true })).toThrow();
  });

  it("立直後はツモ切りしかできない", () => {
    const round = new Round({ wall: makeWall({ hands: [A, T, B, C], draws: "9m9p9s9m8p8m" }) });
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round, { riichi: true });
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    round.draw();
    expect(() => round.discard("2m")).toThrow();
    round.discard("8m");
  });
});

describe("鳴き", () => {
  it("チーと喰い替えの禁止", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, "456m147p258s1234z", B, C], draws: "3m" }),
    });
    drawAndDiscard(round); // 親が 3m
    const call = round.availableCalls().find((c) => c.seat === 1);
    expect(call?.chi).toHaveLength(1);
    round.chi(1, ["4m", "5m"]);
    expect(round.currentSeat).toBe(1);
    expect(() => round.discard("6m")).toThrow(); // 筋の喰い替え
    round.discard("1p");
    expect(round.playerView(0).discards[0]?.called).toBe(true);
    expect(round.playerView(1).melds[0]?.type).toBe("chi");
  });

  it("ポンすると手番が飛ぶ", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, T, "258m369p147s5566z", C], draws: "5z" }),
    });
    drawAndDiscard(round);
    expect(round.availableCalls().find((c) => c.seat === 2)?.pon).toBe(true);
    round.pon(2);
    round.discard("2m");
    round.pass();
    expect(round.currentSeat).toBe(3);
  });

  it("下家以外はチーできない", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, T, "45m258p369s12345z", C], draws: "3m" }),
    });
    drawAndDiscard(round);
    expect(round.availableCalls().find((c) => c.seat === 2)?.chi).toHaveLength(0);
    expect(() => round.chi(2)).toThrow();
  });
});

describe("槓", () => {
  it("暗槓すると嶺上牌をツモり、槓ドラがめくれる", () => {
    const round = new Round({
      wall: makeWall({ hands: ["1111m25p369s2345z", B, C, D], draws: "8p", dead: "9m" }),
    });
    round.draw();
    round.ankan("1m");
    expect(round.drawnTile).toEqual(parseTile("9m"));
    expect(round.doraIndicators).toHaveLength(2);
    expect(round.remainingTiles).toBe(122 - 52 - 1 - 1);
    expect(round.playerView(0).melds[0]?.type).toBe("ankan");
  });

  it("加槓に対する槍槓", () => {
    const dealer = "55m147p258s12347z";
    const waiting = "46m234p678p345s88s"; // 5m 嵌張待ち・断幺九
    const round = new Round({
      wall: makeWall({
        hands: [dealer, "369m369p147s1256z", "28m258p369s34567z", waiting],
        draws: "9m5m9p9s1m0m",
      }),
    });
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 南家が 5m
    round.pon(0);
    round.discard("1z");
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 北家が打牌して同巡内フリテン解消
    round.pass();
    round.draw(); // 親が 5m をツモ
    round.kakan("5m");
    expect(round.phase).toBe("afterKakan");
    expect(round.availableCalls().find((c) => c.seat === 3)?.ron).toBe(true);
    const r = round.ron(3);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    expect(r.wins[0]?.score.yaku.map((y) => y.id)).toEqual(["chankan", "tanyao"]);
    // 加槓された牌が赤5mなので赤ドラ1（嵌張で40符3翻）
    expect(r.wins[0]?.score.dora.redFives).toBe(1);
    expect(r.deltas).toEqual([-5200, 0, 0, 5200]);
  });
});

describe("ダブロン", () => {
  const hands = ["258m369p147s2346z", T, "56m234p345p678s22s", C] as [
    string,
    string,
    string,
    string,
  ];

  it("本場と供託は放銃者の下家が受け取る", () => {
    const round = new Round({ wall: makeWall({ hands, draws: "4m" }), honba: 1, riichiSticks: 1 });
    drawAndDiscard(round);
    const r = round.ron([2, 1]);
    expect(r.deltas).toEqual([-4300, 3300, 2000, 0]);
    expect(r.next).toMatchObject({ dealer: 1, honba: 0, riichiSticks: 0 });
  });

  it("ダブロンなしのルールでは頭ハネ", () => {
    const round = new Round({
      wall: makeWall({ hands, draws: "4m" }),
      rules: { allowMultipleRon: false },
    });
    drawAndDiscard(round);
    const r = round.ron([2, 1]);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    expect(r.wins.map((w) => w.seat)).toEqual([1]);
  });
});

describe("流局", () => {
  it("九種九牌", () => {
    const round = new Round({
      wall: makeWall({ hands: ["19m19p19s12345z23m", A, B, C], draws: "8p" }),
    });
    round.draw();
    expect(round.canKyuushuKyuuhai()).toBe(true);
    const r = round.kyuushuKyuuhai();
    expect(r).toMatchObject({ type: "abortiveDraw", reason: "kyuushuKyuuhai" });
    expect(r.next).toMatchObject({ dealer: 0, honba: 1 });
  });

  it("四風連打", () => {
    const round = new Round({
      wall: makeWall({
        hands: ["147m258p369s2345z", "258m369p147s2346z", "369m147p258s3456z", D],
        draws: "1z1z1z1z",
      }),
    });
    for (let i = 0; i < 3; i++) {
      drawAndDiscard(round);
      round.pass();
    }
    drawAndDiscard(round);
    round.pass();
    expect(round.result).toMatchObject({ type: "abortiveDraw", reason: "suufonRenda" });
  });

  it("荒牌流局のノーテン罰符", () => {
    const round = new Round({
      wall: makeWall({
        hands: [A, T, B, C],
        // 南家が和了しないよう、1m・4m を山の末尾の王牌側に寄せる
        filler: (rest) => [
          ...rest.filter((t) => t.kind !== 0 && t.kind !== 3),
          ...rest.filter((t) => t.kind === 0 || t.kind === 3),
        ],
      }),
      rules: { nagashiMangan: false },
    });
    playTsumogiriToEnd(round);
    const r = round.result;
    if (r?.type !== "exhaustiveDraw") throw new Error("流局になっていません");
    expect(r.tenpai).toEqual([false, true, false, false]);
    expect(r.deltas).toEqual([-1000, 3000, -1000, -1000]);
    expect(r.next).toMatchObject({ dealer: 1, honba: 1 });
  });

  it("流し満貫", () => {
    const round = new Round({
      wall: makeWall({
        hands: [A, B, C, D],
        filler: (rest) => {
          const y = rest.filter((t) => isYaochu(t.kind));
          const n = rest.filter((t) => !isYaochu(t.kind));
          const out: Tile[] = [];
          for (let i = 0; i < 70; i++) {
            out.push((i % 4 === 0 ? y.shift() : (n.shift() ?? y.shift())) as Tile);
          }
          return [...out, ...y, ...n];
        },
      }),
    });
    playTsumogiriToEnd(round);
    const r = round.result;
    if (r?.type !== "exhaustiveDraw") throw new Error("流局になっていません");
    expect(r.nagashiMangan).toEqual([0]);
    expect(r.deltas).toEqual([12000, -4000, -4000, -4000]);
  });

  it("海底摸月", () => {
    const round = new Round({
      wall: makeWall({
        hands: [A, T, B, C],
        filler: (rest) => {
          const others = rest.filter((t) => t.kind !== 0 && t.kind !== 3);
          const winning = rest.filter((t) => t.kind === 0 || t.kind === 3);
          // 最後のツモ（南家の18枚目）に 1m を置く
          return [
            ...others.slice(0, 69),
            winning[0] as Tile,
            ...others.slice(69),
            ...winning.slice(1),
          ];
        },
      }),
    });
    while (!(round.phase === "discard" && round.remainingTiles === 0)) {
      if (round.phase === "draw") round.draw();
      else if (round.phase === "discard") round.discard(round.drawnTile as Tile);
      else round.pass();
    }
    expect(round.currentSeat).toBe(1);
    const r = round.tsumo();
    if (r.type !== "tsumo") throw new Error("ツモになっていません");
    expect(r.wins[0]?.score.yaku.map((y) => y.id)).toContain("haitei");
  });
});

describe("合法手の一覧", () => {
  it("立直できる打牌と、立直後に切れる牌", () => {
    const round = new Round({ wall: makeWall({ hands: [A, T, B, C], draws: "9m9p9s9m8p" }) });
    drawAndDiscard(round);
    round.pass();
    round.draw(); // 南家が 9p をツモ
    // 9p を切っても 6p を切っても（456p 789p になる）聴牌
    expect(round.riichiDiscards().map((t) => t.kind)).toEqual([
      parseTile("6p").kind,
      parseTile("9p").kind,
    ]);
    round.discard("9p", { riichi: true });
    round.pass();
    for (let i = 0; i < 3; i++) {
      drawAndDiscard(round);
      round.pass();
    }
    round.draw();
    expect(round.legalDiscards()).toHaveLength(1);
  });

  it("チーの後は喰い替えになる牌を除く", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, "456m147p258s1234z", B, C], draws: "3m" }),
    });
    drawAndDiscard(round);
    round.chi(1, ["4m", "5m"]);
    const kinds = round.legalDiscards().map((t) => t.kind);
    expect(kinds).not.toContain(parseTile("6m").kind);
    expect(kinds).toContain(parseTile("1p").kind);
  });
});

describe("包", () => {
  it("3つ目の三元牌をポンさせた人は大三元の包になる（ロンは放銃者と折半）", () => {
    const round = new Round({
      wall: makeWall({
        hands: [A, "55z66z77z123m456p1s", D, C],
        draws: "5z6z9m7z9p1p3m",
      }),
    });
    drawAndDiscard(round); // 親が 5z
    round.pon(1);
    round.discard("1s");
    round.pass();
    drawAndDiscard(round); // 西家が 6z
    round.pon(1);
    round.discard("1m");
    round.pass();
    drawAndDiscard(round); // 西家
    round.pass();
    drawAndDiscard(round); // 北家が 7z
    round.pon(1);
    round.discard("2m");
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 親が 3m
    const r = round.ron(1);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    expect(r.wins[0]?.pao).toBe(3);
    expect(r.wins[0]?.score.yaku.map((y) => y.id)).toEqual(["daisangen"]);
    expect(r.deltas).toEqual([-16000, 32000, 0, -16000]);
  });
});

describe("国士無双の暗槓槍槓", () => {
  const hands = [
    "1111m257p36s2345z",
    "99m19p19s1234567z",
    "22468m2468p2468s",
    "35677m3577p3577s",
  ] as [string, string, string, string];

  it("国士無双なら暗槓を槍槓できる", () => {
    const round = new Round({ wall: makeWall({ hands, draws: "8p" }) });
    round.draw();
    round.ankan("1m");
    expect(round.phase).toBe("afterKakan");
    expect(round.availableCalls().find((c) => c.seat === 1)?.ron).toBe(true);
    const r = round.ron(1);
    expect(r.deltas).toEqual([-32000, 32000, 0, 0]);
  });

  it("ルールで認めなければそのまま嶺上牌をツモる", () => {
    const round = new Round({
      wall: makeWall({ hands, draws: "8p" }),
      rules: { kokushiAnkanChankan: false },
    });
    round.draw();
    round.ankan("1m");
    expect(round.phase).toBe("discard");
  });

  it("国士無双でない手は暗槓を槍槓できない", () => {
    const round = new Round({
      wall: makeWall({
        hands: ["1111m257p36s2345z", "23m456678p234s55s", hands[2], hands[3]],
        draws: "8p",
      }),
    });
    round.draw();
    round.ankan("1m");
    expect(round.phase).toBe("discard");
  });
});

describe("コードレビューで見つかった境界条件", () => {
  it("鳴いた直後は槓もツモ和了もできない", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, T, "258m369p147s5556z", D], draws: "5z" }),
    });
    drawAndDiscard(round);
    round.pon(2);
    expect(round.canKakan(parseTile("5z").kind)).toBe(false);
    expect(round.canAnkan(parseTile("5z").kind)).toBe(false);
    expect(round.canTsumo()).toBe(false);
    expect(() => round.tsumo()).toThrow(MahjongError);
    expect(() => round.kakan("5z")).toThrow(MahjongError);
  });

  it("立直の一発中に加槓を槍槓すると一発がつく", () => {
    const round = new Round({
      wall: makeWall({
        hands: [
          "55m147p258s12347z",
          "369m369p147s1256z",
          "28m258p369s34567z",
          "46m234p678p345s88s",
        ],
        draws: "9m5m9p9s1m0m",
      }),
    });
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 南家が 5m
    round.pon(0);
    round.discard("1z");
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round, { riichi: true }); // 北家が立直
    round.pass();
    round.draw(); // 親が赤5mをツモ
    round.kakan("5m");
    const r = round.ron(3);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    expect(r.wins[0]?.score.yaku.map((y) => y.id)).toEqual([
      "riichi",
      "ippatsu",
      "chankan",
      "tanyao",
    ]);
    expect(r.deltas).toEqual([-8000, 0, 0, 9000]);
  });

  it("三家和を流局にするルールでも、ロンできない人を指定すれば例外", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, T, B, C], draws: "9m9p1m" }),
      rules: { sanchahouIsDraw: true },
    });
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round);
    round.pass();
    drawAndDiscard(round); // 西家が 1m（南家だけがロンできる）
    expect(() => round.ron([1, 3, 0])).toThrow(MahjongError);
    expect(round.phase).toBe("afterDiscard");
  });
});

describe("途中流局と槓ドラのタイミング", () => {
  it("四家立直", () => {
    const round = new Round({
      wall: makeWall({
        hands: [
          "23m456p678p234s55s",
          "56m345p678s22s789s",
          "78p123m456s11p999s",
          "34s111z222z789m99m",
        ],
        draws: "7z7z7z6z",
      }),
    });
    for (let i = 0; i < 4; i++) {
      drawAndDiscard(round, { riichi: true });
      round.pass();
    }
    expect(round.result).toMatchObject({ type: "abortiveDraw", reason: "suuchaRiichi" });
    // 立直棒4本は供託に残り、次の局に持ち越す
    expect(round.result?.next.riichiSticks).toBe(4);
    expect(round.currentScores).toEqual([24000, 24000, 24000, 24000]);
  });

  it("四槓散了（2人で4つ目の槓）", () => {
    const round = new Round({
      wall: makeWall({
        hands: ["1111m2222m3579p1s", "3333s4444s1357z9m", "56789m456p2689s2z", "5678m678p5678s24z"],
        draws: "3z5z",
        dead: "6z6z7z7z",
      }),
    });
    round.draw();
    round.ankan("1m");
    round.ankan("2m");
    round.discard(round.drawnTile as Tile);
    round.pass();
    round.draw();
    round.ankan("3s");
    round.ankan("4s");
    expect(round.doraIndicators).toHaveLength(5);
    round.discard(round.drawnTile as Tile);
    round.pass();
    expect(round.result).toMatchObject({ type: "abortiveDraw", reason: "suukaikan" });
  });

  it("大明槓の槓ドラは打牌の後にめくる", () => {
    const round = new Round({
      wall: makeWall({ hands: [A, T, "258m369p147s5556z", D], draws: "5z" }),
    });
    drawAndDiscard(round);
    round.minkan(2);
    expect(round.doraIndicators).toHaveLength(1);
    round.discard(round.drawnTile as Tile);
    expect(round.doraIndicators).toHaveLength(2);
    expect(round.events.filter((e) => e.type === "dora")).toHaveLength(1);
  });
});

describe("三家和", () => {
  const hands = ["258m369p147s2346z", T, "56m234p345p678s22s", "4m123p789p456s111z"] as [
    string,
    string,
    string,
    string,
  ];

  it("既定（雀魂）では三家和は3人とも和了", () => {
    const round = new Round({ wall: makeWall({ hands, draws: "4m" }) });
    drawAndDiscard(round);
    expect(round.availableCalls().filter((c) => c.ron)).toHaveLength(3);
    const r = round.ron([1, 2, 3]);
    if (r.type !== "ron") throw new Error("ロンのはず");
    expect(r.wins.map((w) => w.seat)).toEqual([1, 2, 3]);
  });

  it("天鳳のルールでは三家和は途中流局", () => {
    const round = new Round({
      wall: makeWall({ hands, draws: "4m" }),
      rules: { preset: "tenhou" },
    });
    drawAndDiscard(round);
    const r = round.ron([1, 2, 3]);
    expect(r).toMatchObject({ type: "abortiveDraw", reason: "sanchahou" });
  });

  it("途中流局を採用しない設定・頭ハネのルールでは流局にしない", () => {
    const off = new Round({
      wall: makeWall({ hands, draws: "4m" }),
      rules: { abortiveDraws: false },
    });
    drawAndDiscard(off);
    expect(off.ron([1, 2, 3]).type).toBe("ron");
    const listed = new Round({
      wall: makeWall({ hands, draws: "4m" }),
      rules: { disabledAbortiveDraws: ["sanchahou"] },
    });
    drawAndDiscard(listed);
    expect(listed.ron([1, 2, 3]).type).toBe("ron");
    const atama = new Round({
      wall: makeWall({ hands, draws: "4m" }),
      rules: { allowMultipleRon: false },
    });
    drawAndDiscard(atama);
    const r = atama.ron([1, 2, 3]);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    expect(r.wins.map((w) => w.seat)).toEqual([1]);
  });

  it("流局にしないルールでは3人とも和了", () => {
    const round = new Round({
      wall: makeWall({ hands, draws: "4m" }),
      rules: { sanchahouIsDraw: false },
    });
    drawAndDiscard(round);
    const r = round.ron([1, 2, 3]);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    expect(r.wins).toHaveLength(3);
  });
});

describe("途中流局を個別に外す", () => {
  it("九種九牌を採用しない", () => {
    const round = new Round({
      wall: makeWall({ hands: ["19m19p19s12345z23m", A, B, C], draws: "8p" }),
      rules: { disabledAbortiveDraws: ["kyuushuKyuuhai"] },
    });
    round.draw();
    expect(round.canKyuushuKyuuhai()).toBe(false);
    expect(() => round.kyuushuKyuuhai()).toThrow();
  });

  it("四風連打を採用しない", () => {
    const round = new Round({
      wall: makeWall({
        hands: ["147m258p369s2345z", "258m369p147s2346z", "369m147p258s3456z", D],
        draws: "1z1z1z1z",
      }),
      rules: { disabledAbortiveDraws: ["suufonRenda"] },
    });
    for (let i = 0; i < 4; i++) {
      drawAndDiscard(round);
      round.pass();
    }
    expect(round.phase).toBe("draw");
  });
});
