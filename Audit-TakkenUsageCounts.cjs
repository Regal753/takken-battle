"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const tracker = readFileSync(join(__dirname, "usage-counts.js"), "utf8");
const index = readFileSync(join(__dirname, "index.html"), "utf8");
const site = "00000000-0000-4000-8000-000000000001";
function boot({
  href = "https://regal753.github.io/takken-battle/?utm_source=not-sent",
  calls = [], storage = new Map(), website = site, navigator = {},
  privateMode = false, fetchFails = false, storageFails = false
} = {}) {
  const window = {
    location: new URL(href), navigator,
    document: { querySelector: (selector) => ({
      content: selector.includes("runtime") ? (privateMode ? "local" : "public-static") : website
    }) },
    get sessionStorage() {
      if (storageFails) throw new Error("storage blocked");
      return { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) };
    },
    fetch(url, options) {
      calls.push({ url, options });
      return fetchFails ? Promise.reject(new Error("offline")) : Promise.resolve({ ok: true });
    }
  };
  vm.runInNewContext(tracker, { window, URLSearchParams });
  return { api: window.TAKKEN_USAGE_COUNTS, calls, storage };
}

const tab = boot();
tab.api.open();
tab.api.open();
tab.api.firstAnswer();
tab.api.firstAnswer();
const reload = boot(tab);
reload.api.open();
reload.api.firstAnswer();
assert.equal(tab.calls.length, 2);
tab.calls.forEach(({ url, options }, index) => {
  assert.equal(url, "https://gateway.umami.is/api/send");
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.deepEqual(JSON.parse(options.body), {
    type: "event", payload: {
      website: site, hostname: "regal753.github.io", url: "/takken-battle/",
      name: ["app_open", "first_answer"][index]
    }
  });
});
for (const opts of [
  { website: "" }, { website: "not-a-site-id" }, { privateMode: true },
  { href: "https://localhost/takken-battle/" },
  { href: "https://regal753.github.io/other/" },
  { href: "https://regal753.github.io/takken-battle/#save=private-marker" },
  { href: "https://regal753.github.io/takken-battle/#savegz=private-marker" },
  { href: "https://regal753.github.io/takken-battle/?review=test" },
  { href: "https://regal753.github.io/takken-battle/?sandbox=test" },
  { navigator: { globalPrivacyControl: true } },
  { navigator: { doNotTrack: "1" } }
]) assert.equal(boot(opts).api, undefined, JSON.stringify(opts));
const offline = boot({ fetchFails: true });
offline.api.open();
offline.api.firstAnswer();
assert.equal(offline.calls.length, 2);
const noStorage = boot({ storageFails: true });
noStorage.api.open();
noStorage.api.firstAnswer();
assert.equal(noStorage.calls.length, 0);
assert.ok(index.indexOf("usage-counts.js?v=") < index.indexOf("app.js?v="));
const configuredSite = index.match(/name="takken-usage-site" content="([^"]*)"/)?.[1];
assert.notEqual(configuredSite, undefined);
if (configuredSite) assert.match(configuredSite, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
assert.ok(index.includes(configuredSite
  ? "connect-src 'self' https://gateway.umami.is;"
  : "connect-src 'self';"));
console.log("Audit-TakkenUsageCounts: OK");
