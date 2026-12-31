"use strict";

// 閲覧カウンター（usage-counter.js）が、決めたものだけを、本番のページからだけ送ることを確認する。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const usage = require("./usage-counter.js");

assert.equal(usage.endpointFor(""), "", "no site code means nothing is sent");
assert.equal(usage.endpointFor("Bad Code"), "", "only a plain lowercase site code is accepted");
assert.equal(usage.endpointFor("takken-quest"), "https://takken-quest.goatcounter.com/count");

assert.equal(usage.pagePath({ pathname: "/takken-battle/", search: "?review=x", hash: "#savegz=SECRET" }), "/takken-battle/",
  "the save transfer token in the hash and the query never leave the device");
assert.equal(usage.referrerOrigin("https://www.google.com/search?q=宅建"), "https://www.google.com", "only the referrer's origin is kept");
assert.equal(usage.referrerOrigin("javascript:alert(1)"), "");

const url = new URL(usage.countUrl("https://takken-quest.goatcounter.com/count", { path: "study-day", event: true }));
assert.equal(url.searchParams.get("p"), "study-day");
assert.equal(url.searchParams.get("e"), "true");
assert.deepEqual([...url.searchParams.keys()].sort(), ["e", "p", "rnd"], "events carry no other data");

const base = { code: "takken-quest", hostname: "regal753.github.io", webdriver: false, doNotTrack: null, search: "" };
assert.equal(usage.allowed(base), true);
assert.equal(usage.allowed({ ...base, code: "" }), false);
assert.equal(usage.allowed({ ...base, hostname: "127.0.0.1" }), false, "local runs and tests are not counted");
assert.equal(usage.allowed({ ...base, webdriver: true }), false, "automated browsers are not counted");
assert.equal(usage.allowed({ ...base, doNotTrack: "1" }), false, "Do Not Track is respected");
assert.equal(usage.allowed({ ...base, search: "?review=abc" }), false, "review URLs are not counted");
assert.equal(usage.allowed({ ...base, search: "?sandbox=abc" }), false, "sandbox URLs are not counted");
assert.equal(usage.allowed({ ...base, search: "?sandbox" }), false, "bare sandbox flag is not counted");
assert.equal(usage.allowed({ ...base, search: "?review" }), false, "bare review flag is not counted");
assert.equal(usage.allowed({ ...base, search: "?x=1&%72eview=1" }), false, "encoded review name is not counted");
assert.equal(usage.allowed({ ...base, search: "?ref=reviews" }), true, "unrelated parameters still count");
assert.equal(usage.allowed({ ...base, globalPrivacyControl: true }), false, "Global Privacy Control is respected");
assert.equal(usage.GOATCOUNTER_CODE, "takken-quest", "the counter sends to the owner's GoatCounter site");
assert.deepEqual([...usage.EVENTS], ["study-day", "quest-complete", "streak-3", "streak-7", "streak-30", "streak-100"]);

const source = fs.readFileSync("usage-counter.js", "utf8");
assert.doesNotMatch(source, /localStorage\.getItem\([^)]*study|questionStats|JSON\.stringify\(state/, "no study data is read for sending");
assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon/, "only an image request is used");
const index = fs.readFileSync("index.html", "utf8");
const csp = index.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
const code = usage.GOATCOUNTER_CODE;
if (code) {
  assert.match(csp, new RegExp(`img-src [^;]*https://${code}\\.goatcounter\\.com`), "a set site code needs the matching CSP img-src host");
} else {
  assert.doesNotMatch(csp, /goatcounter/, "while the site code is empty, the CSP allows no counter host");
}
assert.match(csp, /script-src 'self';/, "no third-party script is loaded");
assert.match(fs.readFileSync("service-worker.js", "utf8"), /"usage-counter\.js"/, "usage-counter.js is cached for offline use");

console.log("Audit-TakkenUsageCounter: OK");
