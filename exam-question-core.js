"use strict";

// 全分野コア問題の共通ビルダー。問題本文はすべてオリジナル。
(() => {
  const blueprint = window.TAKKEN_EXAM_BLUEPRINT;
  if (!blueprint) throw new Error("exam-blueprint.js must be loaded first");

  const questions = {};
  const subject = { b: "business", r: "rights", l: "restrictions", o: "other", t: "tax" };
  const defaultSource = { business: "business", rights: "civil" };
  const kana = ["ア", "イ", "ウ", "エ"];

  // 解説は各設問の notes で、本文と同じ原稿順に保持する。
  // 復習・派生問題の保存済み番号に影響するため、ここでは基準順を変えない。
  function sourceFor(sourceKey) {
    const source = blueprint.sources[sourceKey];
    if (!source) throw new Error(`Unknown source: ${sourceKey}`);
    return source;
  }

  function add(input) {
    const {
      id,
      sectionId = subject[id[0]],
      tag,
      sourceKey = defaultSource[sectionId],
      ask = "correct",
      prompt,
      choices,
      truths,
      notes,
      explain,
      trap,
      memoryRule = explain,
      ruleIds,
      application,
      ruleReversalIndex = 0,
      ruleChoiceNotes,
      level = "本試験標準",
      verifiedAt = "2026-07-26",
      sourceLabelOverride = "",
      sourceUrlOverride = "",
      sourceLocator = ""
    } = input;
    if (questions[id]) throw new Error(`Duplicate question id: ${id}`);
    if (!Array.isArray(choices) || choices.length !== 4) throw new Error(`${id}: choices must be 4`);
    if (!Array.isArray(truths) || truths.length !== 4) throw new Error(`${id}: truths must be 4`);
    if (!Array.isArray(notes) || notes.length !== 4) throw new Error(`${id}: notes must be 4`);
    const candidates = truths
      .map((truth, index) => ({ truth: Boolean(truth), index }))
      .filter((item) => ask === "incorrect" ? !item.truth : item.truth);
    if (candidates.length !== 1) {
      throw new Error(`${id}: ${ask} question must have exactly one answer`);
    }
    const numericId = Number.parseInt(String(id).slice(1), 10) || 1;
    const targetAnswer = (numericId - 1) % 4;
    const shift = (candidates[0].index - targetAnswer + 4) % 4;
    const originIndexes = [0, 1, 2, 3].map((_, index) => (index + shift) % 4);
    const balancedChoices = originIndexes.map((index) => choices[index]);
    const balancedTruths = originIndexes.map((index) => Boolean(truths[index]));
    const balancedNotes = originIndexes.map((index) => notes[index]);
    const source = sourceFor(sourceKey);
    questions[id] = {
      id,
      sectionId,
      tag,
      format: "単一選択",
      text: `${prompt}\n次の記述のうち、${ask === "incorrect" ? "誤っている" : "正しい"}ものはどれか。`,
      choices: balancedChoices,
      answer: targetAnswer,
      explain,
      trap,
      choiceExplanations: balancedChoices.map((_, index) =>
        `${index + 1} ${balancedTruths[index] ? "○" : "×"} ${balancedNotes[index]}`
      ),
      choiceOriginIndexes: originIndexes,
      choiceFacts: balancedChoices,
      choiceTruths: balancedTruths,
      memoryRule,
      // Normal-study feedback can add an application without changing the
      // canonical text or reasons used by already-saved sprint variants.
      ...(ruleIds ? { ruleIds, application, ruleReversalIndex,
        ruleChoiceReasons: originIndexes.map((index) => ruleChoiceNotes?.[index] || null) } : {}),
      ...(input.reasoningChecks ? { reasoningChecks: Object.freeze(input.reasoningChecks.map(check => Object.freeze({ ...check }))) } : {}),
      sourceRef: sourceLabelOverride || source.label,
      sourceLocator: sourceLocator || `${source.label}｜論点「${tag}」`,
      sourceUrl: sourceUrlOverride || source.url,
      ...(input.sourceUrls ? { sourceUrls: [...input.sourceUrls] } : {}),
      legalBaseline: blueprint.legalBaseline,
      verifiedAt,
      materialReviewedAt: "2027-01-02",
      level,
      qualityVersion: 2
    };
  }

  function addCount(input) {
    const {
      id,
      sectionId = subject[id[0]],
      tag,
      sourceKey = defaultSource[sectionId],
      prompt,
      statements,
      truths,
      notes,
      explain,
      trap,
      memoryRule = explain,
      level = "本試験標準",
      verifiedAt = "2026-07-26",
      sourceLabelOverride = "",
      sourceUrlOverride = "",
      sourceLocator = ""
    } = input;
    if (questions[id]) throw new Error(`Duplicate question id: ${id}`);
    if (!Array.isArray(statements) || statements.length !== 4) {
      throw new Error(`${id}: statements must be 4`);
    }
    if (!Array.isArray(truths) || truths.length !== 4) throw new Error(`${id}: truths must be 4`);
    if (!Array.isArray(notes) || notes.length !== 4) throw new Error(`${id}: notes must be 4`);
    const correctCount = truths.filter(Boolean).length;
    if (correctCount < 1 || correctCount > 4) throw new Error(`${id}: invalid correct count`);
    const source = sourceFor(sourceKey);
    questions[id] = {
      id,
      sectionId,
      tag,
      format: "個数問題",
      text: `${prompt}\n${statements.map((statement, index) => `${kana[index]} ${statement}`).join("\n")}`,
      choices: ["一つ", "二つ", "三つ", "四つ"],
      answer: correctCount - 1,
      explain,
      trap,
      choiceExplanations: statements.map((_, index) =>
        `${kana[index]} ${truths[index] ? "○" : "×"} ${notes[index]}`
      ),
      choiceFacts: statements,
      choiceTruths: truths.map(Boolean),
      memoryRule,
      sourceRef: sourceLabelOverride || source.label,
      sourceLocator: sourceLocator || `${source.label}｜論点「${tag}」`,
      sourceUrl: sourceUrlOverride || source.url,
      ...(input.sourceUrls ? { sourceUrls: [...input.sourceUrls] } : {}),
      legalBaseline: blueprint.legalBaseline,
      verifiedAt,
      materialReviewedAt: "2027-01-02",
      level,
      qualityVersion: 2
    };
  }

  window.TAKKEN_EXAM_QUESTIONS = questions;
  // 通常学習の表示順。分野・模試での偏りと3連続を検査する。
  // 既存の解答、派生演習の参照番号、個数問題のア～エは動かさない。
  const slots = {"b0": "0112332311330300120221312123302012020020", "b1": "3221", "r0": "0123230230220331321131223003", "r1": "0212011032301311", "l0": "3002112211223100", "l1": "30", "o0": "0201003133", "o1": "21", "t0": "311200"};
  function studyQuestions(locked) {
    const result = { ...questions };
    for (const [id, q] of Object.entries(questions)) {
      if (!q.choiceOriginIndexes || locked.includes(id)) continue;
      const answer = Number(slots[id.slice(0, 2)]?.[Number(id.slice(2)) - 1]);
      if (!Number.isInteger(answer) || answer === q.answer) continue;
      const rotate = list => list.map((_, i) => list[(i + q.answer - answer + 4) % 4]);
      const choices = rotate(q.choices);
      result[id] = { ...q, answer, choices, choiceFacts: choices,
        choiceTruths: rotate(q.choiceTruths),
        choiceOriginIndexes: rotate(q.choiceOriginIndexes),
        choiceExplanations: rotate(q.choiceExplanations).map((s, i) => (i + 1) + s.slice(1)),
        ...(q.ruleChoiceReasons ? { ruleChoiceReasons: rotate(q.ruleChoiceReasons) } : {})
      };
    }
    return result;
  }
  window.TAKKEN_EXAM_Q = { add, addCount, studyQuestions };
})();
