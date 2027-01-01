"use strict";

const VERSION = "20270101-quest-subjects-a1fdbd7601d9";
const CACHE_NAME = `takken-battle-${VERSION}`;
const IMMUTABLE = [
  "styles.css", "reiwa-exam.css", "quest-home.css", "rules/rules.css", "exam-blueprint.js", "exam-question-core.js", "exam-questions-rights.js",
  "exam-questions-restrictions.js", "exam-questions-tax-other.js", "exam-questions-business.js", "current-law-source-ledger.js", "reiwa-exam-bank.js", "reiwa-question-view.js",
  "case-exam-rights.js", "case-exam-restrictions.js", "case-exam-tax-other.js", "case-exam-business.js", "case-exam-bank.js",
  "restrictions-supplement-bank.js", "restrictions-cases-city-land.js", "restrictions-cases-building-readjustment.js", "restrictions-cases-agriculture-fill.js", "restrictions-authored-bank.js", "tax-cases-v59.js", "tax-authored-bank.js", "subject-sprint-bank.js", "business-fullscore-supplement.js", "business-fullscore-bank.js",
  "business-hard-front.js", "business-hard-contracts.js", "business-hard-practice.js",
  "business-fresh-front.js", "business-fresh-contracts.js", "business-fresh-practice.js", "business-hard-bank.js",
  "guarantee-association-drill.js",
  "vocabulary-expansion-data.js", "vocabulary-bank.js", "reform-2026-bank.js", "reform-2026-queue.js",
  "practical-question-bank.js", "question-bank.js", "question-balance.js", "reward-system.js", "feel.js", "quest-map.js", "quest-home.js", "answer-check.js", "usage-counter.js",
  "official-exam-data.js", "official-law-baseline.js", "official-topic-map.js", "calculation-drill.js",
  "save-store.js", "save-transfer.js", "state-sync.js", "business-mastery.js", "business-knock.js",
  "exam-plan.js", "spaced-review.js", "rule-cards.js", "rule-transfer-questions.js", "business-pace.js", "exam-daily-coverage.js", "rights-transfer-bank.js", "pass-readiness.js", "exam-current-year-2026.js", "pwa-runtime.js", "usage-counts.js", "app.js",
  "manifest.webmanifest", "release-integrity.json", "assets/quest-icon-180.png", "assets/quest-icon-192.png", "assets/quest-icon-512.png",
  "assets/battle/grassland-route.webp", "assets/characters/contract-mimic.webp",
  "assets/characters/deadline-warden.webp", "assets/characters/law-citadel-boss.webp",
  "assets/characters/license-sentinel.webp", "assets/characters/notice-gargoyle.webp",
  "assets/characters/registry-sphinx.webp", "assets/characters/study-knight.webp",
  "assets/characters/vault-tortoise.webp",
  "assets/fonts/quest-serif.woff2", "assets/quest/hero.webp", "assets/quest/hero-wide.webp",
  "assets/quest/map-business.webp", "assets/quest/map-rights.webp", "assets/quest/map-restrictions.webp", "assets/quest/map-tax.webp"
].map((path) => new URL(`${path}?v=${VERSION}`, self.registration.scope).toString());
const IMMUTABLE_BY_PATH = new Map(IMMUTABLE.map((url) => [new URL(url).pathname, url]));
const SHELL = new URL("./", self.registration.scope).toString();
const RULES_PATH = new URL("rules/", self.registration.scope).pathname;
const RULE_PAGES = [
  "rules/", "rules/license/", "rules/nonconformity/", "rules/co-ownership/",
  "rules/building-ratios/", "rules/stamp-tax/"
].map((path) => new URL(`${path}index.html?v=${VERSION}`, self.registration.scope));
const RULE_PAGE_BY_PATH = new Map(RULE_PAGES.map((url) => [url.pathname.replace(/index\.html$/, ""), url.href]));

self.addEventListener("install", (event) => {
  const urls = [SHELL, ...IMMUTABLE, ...RULE_PAGES.map((url) => url.href)];
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(urls)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names
        .filter((name) => name.startsWith("takken-battle-") && name !== CACHE_NAME)
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  // The message is posted directly to registration.waiting. Do not couple
  // activation to the query string used by an older runtime: a legacy page can
  // discover this newer worker under its old registration URL.
  if (event.data?.type === "TAKKEN_SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    if (requestUrl.pathname === RULES_PATH.slice(0, -1) || requestUrl.pathname.startsWith(RULES_PATH)) {
      event.respondWith(fetch(event.request).catch(async () => {
        const path = requestUrl.pathname.replace(/\/index\.html$/, "/");
        const canonicalPath = path.endsWith("/") ? path : `${path}/`;
        const cachedUrl = RULE_PAGE_BY_PATH.get(canonicalPath);
        if (!cachedUrl) return Response.error();
        if (path !== canonicalPath) {
          // Keep document-relative links correct for offline directory aliases.
          requestUrl.pathname = canonicalPath;
          return Response.redirect(requestUrl.href, 302);
        }
        return (await caches.open(CACHE_NAME).then((cache) => cache.match(cachedUrl))) || Response.error();
      }));
      return;
    }
    event.respondWith(
      fetch(event.request).catch(() => caches.open(CACHE_NAME).then((cache) => cache.match(SHELL)))
    );
    return;
  }
  const cachedUrl = IMMUTABLE_BY_PATH.get(requestUrl.pathname);
  if (!cachedUrl) return;
  const requestedVersion = requestUrl.searchParams.get("v") || "";
  event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
    if (requestedVersion && requestedVersion !== VERSION) {
      try {
        return await fetch(event.request);
      } catch {
        return (await cache.match(cachedUrl)) || Response.error();
      }
    }
    return (await cache.match(cachedUrl)) || fetch(event.request);
  }));
});
