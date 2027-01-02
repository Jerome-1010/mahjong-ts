import * as api from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

// 公開している名前が意図せず増減していないかを確かめる。
// 名前を追加・削除したときは、この一覧と CHANGELOG.md を更新する。
const EXPECTED = `
CHUN DEFAULT_RULES DRAGONS EAST GAME_PRESETS Game HAKU HATSU LIMIT_NAMES MAN_1 MahjongError NORTH PIN_1 Round
RULE_PRESETS SEATS SOUTH SOU_1 TILE_KIND_COUNT WEST WINDS YAKU_NAMES YAKU_NAMES_EN YAOCHU_KINDS addTile allTiles analyzeDiscards
basePoints botCallDecision botStep calculateFu calculatePayment calculateScore calculateShanten checkFuriten chiOptions
chiitoitsuShanten completeHand concealedCounts countDora countRedFives countsToKinds createRandom
createTileSet dangerMap decomposeConcealed detectYaku doraFromIndicator effectiveTileCount finalScores
findAgariForms findTile formatRoundResult gameDefaults formatScore formatShanten getWaits handToString interpretForm
isAgari isChiitoitsu isDragon isGameOver isHonor isKan isKokushi isMenzen isNumber isOpenMeld isSimple
isStandardAgari isTenpai isTerminal isValidKind isWind isYaochu kindToString kokushiShanten kuikaeKinds
makeKind makeMeld meldKind meldToString nextRound nextSeat numberOf parseHand parseTile parseTiles
playInteractive playRoundWithBots removeOne removeTile resolveCalls resolveRules roundName sameTile seatsOf seatWindOf
settleExhaustiveDraw settleNagashiMangan settleWin shanten shantenOfTiles shuffle sortTiles
standardShanten suitOf tile tileName tileToString tileToUnicode tilesToString toCounts totalHan
totalYakuman uniqueTiles validateHand visibleCounts zeroDeltas
`
  .trim()
  .split(/\s+/);

describe("公開API", () => {
  it("公開している名前の一覧が変わっていない", () => {
    expect(Object.keys(api).sort()).toEqual([...EXPECTED].sort());
  });
});
