"use strict";

const assert = require("node:assert/strict");
const { mergeStates } = require("./state-sync.js");
global.window = {};
require("./exam-blueprint.js");
require("./exam-question-core.js");

// Check authored notes before the question builder reorders or drops them.
const { add } = window.TAKKEN_EXAM_Q;
window.TAKKEN_EXAM_Q.add = (question) => {
  for (const [index, note] of Object.entries(question.ruleChoiceNotes ?? {})) {
    const label = `${question.id}.ruleChoiceNotes[${index}]`;
    nonempty(note, label);
    checkTextEncoding(note, label);
    assert.match(note, /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
      `${label}: Japanese text required`);
  }
  return add(question);
};

for (const file of ["exam-questions-rights", "exam-questions-restrictions",
  "exam-questions-tax-other", "exam-questions-business", "rule-cards", "rule-transfer-questions"]) require(`./${file}.js`);

const { TAKKEN_EXAM_BLUEPRINT: blueprint, TAKKEN_EXAM_QUESTIONS: normal,
  TAKKEN_RULE_CARDS: cards, TAKKEN_RULE_TRANSFERS: transfers } = window;
const expected = {
  license: ["b001", "b101"],
  nonconformity: ["b031", "r011"],
  "co-ownership": ["r015", "r115"],
  "building-ratios": ["l007"],
  "stamp-tax": ["t005"]
};
const allowedHosts = new Set(["laws.e-gov.go.jp", "www.pref.osaka.lg.jp", "www.thr.mlit.go.jp", "www.moj.go.jp", "www.nta.go.jp"]);
const ids = new Set(Object.keys(normal));
const usedSources = new Set();
const units = Object.values(blueprint.textbookRanges).flatMap(({ chapters }) => chapters);
const baseline = "2026-04-01";
let factCount = 0;

function nonempty(text, label) {
  assert.ok(typeof text === "string" && text.trim(), `${label}: text required`);
}

function checkTextEncoding(value, label) {
  if (typeof value === "string") {
    assert.doesNotMatch(value, /\?{3,}|\uFFFD/u, `${label}: corrupted text`);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) checkTextEncoding(child, `${label}.${key}`);
  }
}

function cite(source, label) {
  nonempty(source?.label, label);
  nonempty(source?.locator, label);
  const url = new URL(source.url);
  assert.equal(url.protocol, "https:", label);
  assert.ok(allowedHosts.has(url.hostname), `${label}: official URL required`);
  usedSources.add(source.url);
}

function uniqueId(id) {
  assert.ok(!ids.has(id), `id collision: ${id}`);
  ids.add(id);
}

assert.deepEqual(Object.keys(cards), Object.keys(expected));
assert.equal(Object.keys(normal).length, 124);
for (const card of Object.values(cards)) {
  checkTextEncoding(card, `rule card ${card.id}`);
  uniqueId(card.id);
  assert.deepEqual(card.questionIds, expected[card.id]);
  nonempty(card.title, card.id);
  assert.equal(card.legalBaseline, baseline);
  assert.match(card.verifiedAt, /^\d{4}-\d\d-\d\d$/);
  assert.equal(card.examYear, 2027);
  assert.match(card.reviewStatus, /2027-.*(?:pending|required)/);
  assert.match(card.examYearNote, /2027年度.*要確認/);
  assert.deepEqual(card.unitIds, [...new Set(card.unitIds)]);
  const cardUnits = card.unitIds.map((id) => units.find((unit) => unit.id === id));
  for (const unit of cardUnits) assert.ok(unit?.ids.some((id) => card.questionIds.includes(id)), `${card.id}: linked textbook unit`);
  for (const id of card.questionIds) {
    const question = normal[id];
    assert.deepEqual(question.ruleIds, [card.id]);
    assert.equal(question.legalBaseline, baseline);
    assert.ok(cardUnits.some((unit) => unit.ids.includes(id)), `${id}: unit mapping`);
    assert.ok(card.reversalConditions[question.ruleReversalIndex], `${id}: condition reversal`);
    for (const field of ["explain", "application", "trap", "memoryRule"]) nonempty(question[field], `${id} ${field}`);
    assert.equal(question.choiceExplanations.length, 4);
    assert.ok(question.choiceExplanations.every((reason) => /[○×]\s+\S/.test(reason)), `${id}: four reasons`);
    cite({ label: question.sourceRef, locator: question.sourceLocator, url: question.sourceUrl }, id);
    assert.ok(Object.values(card.sources).some((source) => source.url === question.sourceUrl ||
      (new URL(source.url).hostname === "laws.e-gov.go.jp" &&
        new URL(source.url).pathname.startsWith(`${new URL(question.sourceUrl).pathname}/`))), `${id}: source in rule card`);
  }
  for (const field of ["what", "requirements", "effects", "numbers", "exceptions", "decisionSteps", "trapPatterns", "reversalConditions"]) {
    const facts = field === "what" ? [card[field]] : card[field];
    assert.ok(facts.length >= (field === "decisionSteps" ? 3 : 1), `${card.id}: ${field}`);
    for (const fact of facts) {
      nonempty(fact.text, `${card.id} ${field}`);
      assert.ok(fact.sourceIds.length > 0, `${card.id}: no citation for ${fact.text}`);
      for (const sourceId of fact.sourceIds) cite(card.sources[sourceId], `${card.id} ${field}`);
      factCount += 1;
    }
  }
  assert.ok(transfers.filter((item) => item.ruleId === card.id).length >= 3, `${card.id}: at least three transfer questions`);
}

assert.match(cards["stamp-tax"].examYearNote, /令和9年3月31日.*2027年度.*要確認/);
const prompts = new Set(Object.values(normal).map((question) => question.text));
for (const question of transfers) {
  checkTextEncoding(question, `transfer ${question.id}`);
  uniqueId(question.id);
  assert.match(question.id, /^wh-[a-z]+-\d{2,}$/, "transfer id must match the v20 save format");
  const card = cards[question.ruleId];
  assert.ok(card, `${question.id}: card required`);
  assert.equal(question.contentOrigin, "original");
  assert.equal(question.legalBaseline, baseline);
  assert.equal(question.verifiedAt, card.verifiedAt);
  nonempty(question.text, question.id);
  assert.ok(!prompts.has(question.text), `${question.id}: repeated prompt`);
  prompts.add(question.text);
  assert.match(question.changedFact, /\S.* → .*\S/);
  assert.equal(question.choices.length, 4);
  assert.equal(new Set(question.choices).size, 4);
  assert.equal(question.choiceExplanations.length, 4);
  question.choices.forEach((choice, i) => {
    nonempty(choice, question.id);
    nonempty(question.choiceExplanations[i], question.id);
  });
  assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4);
  assert.ok(question.sources.length > 0, `${question.id}: no sources`);
  question.sources.forEach((source) => cite(source, question.id));
}

const first = { selected: 0, firstAnsweredAt: "2026-12-13T03:00:00.000Z" };
const later = { selected: 1, firstAnsweredAt: "2026-12-13T03:01:00.000Z" };
const merged = mergeStates({}, { ruleTransferFirstAnswers: { "wh-license-01": later } },
  { ruleTransferFirstAnswers: { "wh-license-01": first, "wh-license-02": later } });
assert.deepEqual(merged.ruleTransferFirstAnswers, { "wh-license-01": first, "wh-license-02": later });

console.log(JSON.stringify({ status: "ok", cards: Object.keys(cards).length, citedCardFacts: factCount,
  linkedQuestions: Object.values(expected).flat().length, transfers: transfers.length,
  officialUrls: usedSources.size, baseline, firstAnswerMerge: true }));
