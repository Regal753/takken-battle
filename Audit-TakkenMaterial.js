"use strict";
const assert = require("node:assert/strict");
const hash = value => require("node:crypto").createHash("sha256").update(value).digest("hex");
global.window = {};
for (const part of ["blueprint", "question-core", "questions-business", "questions-rights",
  "questions-restrictions", "questions-tax-other"]) require("./exam-" + part + ".js");
const base = window.TAKKEN_EXAM_QUESTIONS;
const reviewed = require("./scripts/material-review-20270102.json");
const { studyQuestions } = window.TAKKEN_EXAM_Q;
const ids = Object.keys(base).sort();
const live = studyQuestions([]);
assert.equal(ids.length, 124);
assert.deepEqual(ids, Object.keys(reviewed).sort());
assert.deepEqual(studyQuestions(ids), base, "preserve previous indexes for prior attempts");
assert.deepEqual(studyQuestions([]), live, "repeatable for a fresh save");
const aliases = Array.from({ length: 4 }, () => new Set());
const changed = [];
let statements = 0;
for (const id of ids) {
  const q = base[id], shown = live[id], record = reviewed[id];
  const bits = q.choiceTruths.map(Number).join("");
  assert.equal(q.answer, record.answer, id);
  assert.equal(bits, record.truth, id);
  assert.equal(q.legalBaseline, "2026-04-01");
  assert.equal(q.materialReviewedAt, "2027-01-02");
  assert.ok(q.memoryRule.endsWith("。") && q.sourceLocator.length >= 4, id);
  assert.equal(hash([q.text, ...q.choiceFacts].join("\n")), record.sha256, id + " needs review after editing");
  assert.equal(record.runs.length, 4);
  record.runs.forEach(([code, permutation, result], n) => {
    assert.ok(/^\d{3}$/.test(code) && +code >= 1 && +code <= ids.length, id);
    aliases[n].add(code);
    assert.equal([...permutation].sort().join(""), "1234");
    assert.equal(result, [...permutation].map(p => bits[p - 1]).join(""), id + " API " + (n + 1));
  });
  for (const fact of q.choiceFacts) assert.doesNotMatch(fact, /常に|一切|必ず/, id);
  if (!q.choiceOriginIndexes) {
    assert.deepEqual(shown, q);
    assert.equal(shown.answer, shown.choiceTruths.filter(Boolean).length - 1);
  } else {
    if (shown.answer !== q.answer) changed.push(id);
    const target = !q.text.includes("誤っているものはどれか");
    assert.equal(shown.choiceTruths.filter(v => v === target).length, 1, id);
    assert.equal(shown.choiceTruths[shown.answer], target, id);
    assert.equal(shown.choices[shown.answer], q.choices[q.answer], id);
    assert.deepEqual(shown.choices, shown.choiceFacts);
    assert.deepEqual([...shown.choiceOriginIndexes].sort(), [0, 1, 2, 3]);
  }
  shown.choiceFacts.forEach((fact, i) => {
    const j = q.choiceFacts.indexOf(fact);
    assert.ok(j >= 0);
    for (const key of ["choiceTruths", "choiceOriginIndexes", "ruleChoiceReasons"]) {
      assert.equal(shown[key]?.[i], q[key]?.[j], id + " " + key);
    }
    const reason = shown.choiceExplanations[i];
    assert.equal(reason[0], shown.choiceOriginIndexes ? String(i + 1) : "アイウエ"[i]);
    assert.equal(reason[2], q.choiceTruths[j] ? "○" : "×");
    assert.equal(reason.slice(4), q.choiceExplanations[j].slice(4));
    statements++;
  });
}
for (const run of aliases) assert.equal(run.size, ids.length);
assert.equal(statements, 496);
assert.ok(changed.length >= 75);
const mixed = studyQuestions(changed.slice(0, 10));
for (const id of ids) assert.deepEqual(mixed[id], changed.slice(0, 10).includes(id) ? base[id] : live[id]);
for (const { ids: order } of window.TAKKEN_EXAM_BLUEPRINT.mockForms) {
  const answers = order.map(id => live[id].answer);
  assert.doesNotMatch(answers.join(""), /(\d)\1\1/);
  for (let i = 0; i < 4; i++) {
    const n = answers.filter(a => a === i).length;
    assert.ok(n >= 11 && n <= 14, "unbalanced mock positions");
  }
}
console.log({ textbook: ids.length, statements, blindPasses: aliases.length, changedSlots: changed.length });
