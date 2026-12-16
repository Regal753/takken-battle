import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { TextDecoder } from "node:util";
import { generateRulePages, loadRuleData, SITE_URL } from "./scripts/generate-rule-pages.mjs";
import integrity from "./scripts/release-integrity.cjs";

const site = resolve(process.argv[2] || integrity.ROOT);
const read = (path) => new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(resolve(site, path)))
  .replace(/\r\n/g, "\n");
const data = loadRuleData();
const generated = generateRulePages(data);
const titles = new Set();
const descriptions = new Set();
const pageUrls = [SITE_URL];
const { cards, questions } = data;
assert.equal(cards.length, 5);
assert.match(read("index.html"), /<a href="\.\/rules\/">宅建試験の論点一覧<\/a>/, "missing crawlable link from the app");
assert.ok(read("rules/rules.css").length > 0, "missing topic stylesheet");
const actualPages = readdirSync(resolve(site, "rules"), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
  .map((entry) => relative(site, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
assert.deepEqual(actualPages.sort(), [...generated.keys()].filter((path) => path.endsWith(".html")).sort(),
  "unexpected or missing static rule page");

for (const [path, expected] of generated) {
  if (path === "sitemap.xml") continue;
  const html = read(path);
  const card = cards.find(({ id }) => path === `rules/${id}/index.html`);
  const field = (pattern, label) => {
    const value = html.match(pattern)?.[1];
    assert.ok(value?.trim(), `${path}: missing or empty ${label}`);
    return value;
  };
  assert.match(html, /<html lang="ja">/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<h1>[^<]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
  assert.doesNotMatch(html, /\?{3,}|\uFFFD|\bnoindex\b/u, `${path}: encoding or indexing issue`);
  const title = field(/<title>([^<]+)<\/title>/, "title");
  const description = field(/<meta name="description" content="([^"]+)">/, "description");
  assert.ok(!titles.has(title) && !descriptions.has(description), `${path}: title and description must be unique`);
  titles.add(title);
  descriptions.add(description);
  const url = new URL(field(/<link rel="canonical" href="([^"]+)">/, "canonical")).href;
  assert.equal(url, new URL(path.replace(/index\.html$/, ""), SITE_URL).href);
  assert.equal(field(/<meta property="og:url" content="([^"]+)">/, "OGP URL"), url);
  pageUrls.push(url);
  const schema = JSON.parse(field(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/, "JSON-LD"));
  assert.equal(schema["@context"], "https://schema.org");
  const [resource, breadcrumb] = schema["@graph"];
  assert.equal(resource["@type"], "LearningResource");
  assert.equal(resource.url, url);
  assert.equal(resource.inLanguage, "ja");
  assert.equal(resource.isAccessibleForFree, true);
  assert.match(resource.dateModified, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(html.includes(`<time datetime="${resource.dateModified}">${resource.dateModified}</time>`));
  assert.ok(resource.headline && title === `${field(/<h1>([^<]+)<\/h1>/, "H1")} | 宅建クエスト`);
  assert.equal(breadcrumb["@type"], "BreadcrumbList");
  const crumbs = breadcrumb.itemListElement;
  assert.deepEqual(crumbs.map(({ position }) => position), card ? [1, 2, 3] : [1, 2]);
  assert.deepEqual(crumbs.map(({ item }) => item), card ? [SITE_URL, `${SITE_URL}rules/`, url] : [SITE_URL, url]);

  const sources = (card ? [card] : cards).flatMap(({ sources }) => Object.values(sources));
  const officialUrls = [...new Set(sources.map(({ url }) => url))];
  assert.deepEqual(resource.citation, officialUrls, `${path}: structured citations must match the source data`);
  const externalLinks = [...html.matchAll(/<a href="(https?:\/\/[^"]+)"/g)].map((match) => match[1].replaceAll("&amp;", "&"));
  assert.deepEqual(externalLinks, card ? sources.map(({ url }) => url) : [], `${path}: official source links`);
  for (const source of officialUrls) assert.equal(new URL(source).protocol, "https:");

  if (card) {
    assert.equal(resource.headline, card.title);
    assert.ok(html.includes(`法令基準日 <time datetime="${card.legalBaseline}">${card.legalBaseline}</time>`));
    for (const [id, heading] of [
      ["requirements", "要件"], ["effects", "効果"], ["numbers", "数値・期限"], ["exceptions", "例外"],
      ["steps", "解く順番"], ["traps", "ひっかけの型"], ["reversals", "結論が逆になる条件"],
      ["practice", "条件を変えたオリジナル類題"], ["sources", "公式出典"],
    ]) assert.match(html, new RegExp(`<h[23] id="${id}">${heading}</h[23]>`), `${path}: missing section ${id}`);
    assert.match(html, /<h2 id="steps">解く順番<\/h2>\s*<ol>/);
    assert.match(field(/<p class="answer">([^<]+)/, "direct answer").trim(), /^(?:[^。]+。){2,3}$/u);
    const practiceIds = [...html.matchAll(/<section class="question" id="([^"]+)">/g)].map((match) => match[1]);
    assert.deepEqual(practiceIds, questions.filter(({ ruleId }) => ruleId === card.id).slice(0, 3).map(({ id }) => id));
    assert.ok(practiceIds.length >= 2 && practiceIds.length <= 3);
    assert.equal([...html.matchAll(/<details>\s*<summary>正解・解説<\/summary>\s*<p><strong>正解 /g)].length, practiceIds.length);
    for (const [id, { locator }] of Object.entries(card.sources)) {
      assert.ok(locator && html.includes(`id="source-${id}"`) && html.includes(locator), `${path}: missing source locator ${id}`);
    }
    if (card.id === "license") assert.match(html, /<table>[\s\S]*<th scope="row">自ら行う<\/th>[\s\S]*<\/table>/);
    if (card.id === "stamp-tax") assert.match(html, /<p class="law-note">[^<]*令和9年3月31日[^<]*延長は未確認/);
  } else {
    for (const { id } of cards) assert.ok(html.includes(`<a href="./${id}/">`), `hub is missing ${id}`);
  }
  assert.match(html, /<a class="app-link" href="(?:\.\.\/){1,2}">宅建クエストで演習する<\/a>/);
  assert.ok(html === expected, `${path} differs from the current data or template. Run node scripts/generate-rule-pages.mjs`);
}

const sitemap = read("sitemap.xml");
assert.deepEqual([...sitemap.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map((match) => match[1]), pageUrls);
assert.ok(sitemap === generated.get("sitemap.xml"), "sitemap.xml differs from the generated sitemap");
console.log(`Audit-TakkenRulePages: OK (${titles.size} HTML pages, ${pageUrls.length} sitemap URLs)`);
