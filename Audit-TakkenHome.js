"use strict";

// ホーム（home.js）の道のりの判定と、本体の開始ボタンを使う契約を確認する。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const home = require("./home.js");

assert.equal(home.nodeOffset(0), 0);
assert.equal(home.nodeOffset(2), 70);
assert.equal(home.nodeOffset(6), -70);
assert.equal(home.nodeOffset(8), 0, "the zigzag repeats");
assert.deepEqual(home.splitRegionLabel("第1分冊 宅建業法（11単元・300問）"), { title: "第1分冊 宅建業法", note: "11単元・300問" });
assert.deepEqual(home.splitRegionLabel("税・その他"), { title: "税・その他", note: "" });

assert.equal(home.nodeState({ total: 4, contacted: 0 }), "new");
assert.equal(home.nodeState({ total: 4, contacted: 1 }), "started");
assert.equal(home.nodeState({ total: 4, contacted: 4 }), "read");
assert.equal(home.nodeState({ total: 4, contacted: 4, retained: 4 }), "retained");
assert.equal(home.nodeState({ total: 0, contacted: 0 }), "new", "an empty unit is never shown as finished");

const regions = [
  { units: [{ chapterIndex: 0, total: 2, contacted: 2 }, { chapterIndex: 1, total: 2, contacted: 1 }] },
  { units: [{ chapterIndex: 2, total: 2, contacted: 0, active: true }] }
];
assert.equal(home.currentUnitKey(regions), 2, "the unit being studied gets the marker");
regions[1].units[0].active = false;
assert.equal(home.currentUnitKey(regions), 1, "otherwise the first unfinished unit gets it");
assert.equal(home.currentUnitKey([]), -1);

assert.equal(home.quizRoute({}), true);
assert.equal(home.quizRoute({ routeAction: "unit" }), true);
assert.equal(home.quizRoute({ routeAction: "official" }), false);
assert.equal(home.quizRoute({ commandAction: "business-knock" }), false, "a knock opens its own lesson");

const source = fs.readFileSync("home.js", "utf8");
assert.match(source, /if \(root\.navigator\?\.webdriver\) return;/, "automation keeps the full study screen");
assert.match(source, /button\.click\(\);/, "today's lesson goes through the app's own start button");
assert.match(source, /root\.TAKKEN_QUEST_PROVIDER\?\.start\?\.\(chapter\)/, "a unit starts through the chapter list's own path");
assert.doesNotMatch(source, /localStorage|saveState|fetch\(|sendBeacon|innerHTML/, "home only reads and never saves or sends");
const css = fs.readFileSync("styles.css", "utf8");
assert.match(css, /html\.home-mode \.app-root > :not\(\.home\) \{ display: none !important; \}/);
assert.doesNotMatch(css, /#58cc02/i, "no borrowed brand green");
const index = fs.readFileSync("index.html", "utf8");
assert.ok(index.indexOf("home.js?v=") > index.indexOf("lesson.js?v=") && index.indexOf("home.js?v=") < index.indexOf("app.js?v="),
  "home.js loads after lesson.js and before app.js");
assert.match(fs.readFileSync("service-worker.js", "utf8"), /"home\.js"/, "home.js is cached for offline use");

console.log("Audit-TakkenHome: OK");
