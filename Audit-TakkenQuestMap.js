"use strict";

// 冒険マップと実績（quest-map.js）の判定と、主セーブに書かない契約を確認する。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const quest = require("./quest-map.js");

const unit = (total, contacted, retained = 0) => ({ total, contacted, retained, label: "u", chapterIndex: 0 });
assert.equal(quest.unitState(unit(4, 0)), "new");
assert.equal(quest.unitState(unit(4, 2)), "started");
assert.equal(quest.unitState(unit(4, 4)), "read");
assert.equal(quest.unitState(unit(4, 4, 4)), "retained");

const regions = [
  { label: "第1分冊（11単元）", units: [unit(4, 4, 4), unit(4, 4)] },
  { label: "第2分冊", units: [unit(4, 1), unit(4, 0)] },
  { label: "第3分冊 法令", units: [unit(2, 0)] },
  { label: "第3分冊 税", units: [unit(2, 0)] }
];
const summary = quest.summarize(regions, { answers: 120, chestsOpened: 3 }, { combo: 4, streak: 7, frozenDays: 1 });
assert.equal(summary.unitsTotal, 6);
assert.equal(summary.unitsContacted, 2);
assert.equal(summary.unitsRetained, 1);
assert.equal(summary.regionsTouched, 2);
assert.equal(summary.regionsCleared, 1);

const unlockedIds = quest.newlyUnlocked(summary, {}).map((item) => item.id);
for (const id of ["first", "answers-100", "streak-3", "streak-7", "freeze", "region-clear"]) {
  assert.ok(unlockedIds.includes(id), `${id} unlocks from the summary`);
}
for (const id of ["answers-500", "combo-10", "perfect", "streak-30", "chest-10", "regions-all", "units-all"]) {
  assert.ok(!unlockedIds.includes(id), `${id} stays locked`);
}
assert.deepEqual(quest.newlyUnlocked(summary, Object.fromEntries(unlockedIds.map((id) => [id, "2026-12-22"]))), [],
  "an achievement unlocks only once");
assert.equal(new Set(quest.ACHIEVEMENTS.map((item) => item.id)).size, quest.ACHIEVEMENTS.length, "achievement ids are unique");
assert.ok(quest.summarize([], {}, {}).unitsTotal === 0 && !quest.newlyUnlocked(quest.summarize([], {}, {}), {}).some((item) => item.id === "units-all"),
  "an empty map never unlocks full completion");
assert.equal(quest.STORAGE_KEY, "takken-battle-achievements-v1", "achievements live outside the main study save");

const app = fs.readFileSync("app.js", "utf8");
const provider = app.slice(app.indexOf("window.TAKKEN_QUEST_PROVIDER"), app.indexOf("window.TAKKEN_QUEST_PROVIDER") + 1600);
assert.match(provider, /start: \(chapterIndex\) => \{\s*if \(state\.officialExamSession \|\| !CHAPTERS\[chapterIndex\] \|\| \(isMockMode\(\) && !state\.mock\.finalized\)\) return false;\s*return selectChapter\(chapterIndex, \{ fromPath: true \}\) !== false;/,
  "map selection honors failed saves, protects active exams and allows finished exams");
assert.doesNotMatch(provider, /saveState\(|state\.[a-zA-Z]+ =/, "the map provider only reads the study state");
const resetBody = app.slice(app.indexOf("  function resetAll() {"), app.indexOf("  function toggleMarked() {"));
assert.ok(resetBody.indexOf("saveState({ replace: true") < resetBody.indexOf("TAKKEN_QUEST_MAP?.clearAchievements()"),
  "a full reset clears achievements after the main reset is saved");
const source = fs.readFileSync("quest-map.js", "utf8");
assert.match(source, /event\.key !== "Tab" \|\| !mapCard/, "keyboard focus stays inside the open map");
assert.match(source, /setBackgroundInert\(true\)/, "the study screen behind the map is made inert while it is open");
assert.match(source, /here\.getBoundingClientRect\(\)\.top - panel\.getBoundingClientRect\(\)\.top \+ panel\.scrollTop/,
  "the current unit is scrolled into view relative to the map panel, not its own row");
assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon/, "the map sends nothing anywhere");
const index = fs.readFileSync("index.html", "utf8");
assert.ok(index.indexOf("quest-map.js?v=") > 0 && index.indexOf("quest-map.js?v=") < index.indexOf("app.js?v="), "quest-map.js loads before app.js");
assert.match(index, /id="questMapButton"[^>]*aria-label="冒険マップと実績を開く"/, "the map button has a spoken label");
assert.match(fs.readFileSync("service-worker.js", "utf8"), /"quest-map\.js"/, "quest-map.js is cached for offline use");

console.log("Audit-TakkenQuestMap: OK");
