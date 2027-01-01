(function (root, factory) {
  const commonJS = typeof module === "object" && module.exports;
  const api = factory(commonJS ? require("./exam-plan.js") : root.TAKKEN_EXAM_PLAN);
  if (commonJS) module.exports = api;
  root.TAKKEN_PASS_READINESS = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (examPlan) {
  "use strict";

  const { examDayKey: EXAM_DAY_KEY, firstPassDeadlineKey: FIRST_PASS_DEADLINE_KEY } = examPlan;
  const LAW_BASELINE_DAY_KEY = "2026-04-01";
  const DEFAULT_DAILY_MINUTES = 90;
  const FIRST_PASS_UNIT_MINUTES = 12;
  const FIRST_PASS_FIXED_DAILY_MINUTES = 30;
  const MIN_TIMED_MOCK_MINUTES = 30;
  const MIN_RETENTION_RATE = 2 / 3;
  // Evidence is intentionally short-lived: a three-attempt streak must fit in a
  // rolling 21 calendar-day window (inclusive, so a 20-day date difference).
  // This prevents an old score from masking a current weakness.
  const STABILITY_LATEST_MAX_AGE_DAYS = 14;
  const STABILITY_WINDOW_DAYS = 21;
  const MOCK_STABILITY_POLICY = Object.freeze({
    requiredForReadiness: false,
    requiredAttempts: 3,
    requiredDistinctForms: 2,
    minimumRepeatGapDays: 7,
    // These are practice diagnostics, not independent or calibrated exam
    // evidence. Keep the historical class readable without upgrading its value.
    // A single authored form must not create a mandatory multi-form gate.
    eligibleFormIds: Object.freeze(["reiwa-form-a", "reiwa-form-b", "reiwa-form-c", "case-form-2026-a"]),
    eligibleEvidenceClasses: Object.freeze(["recombined-practice", "authored-case-practice", "independent-current-law"])
  });
  const CURRENT_LAW_ATTEMPT_MAX_AGE_DAYS = 14;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
  const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
  const SUBJECTS = Object.freeze([
    Object.freeze({ key: "business", label: "宅建業法", target: 18, questions: 20, weeklyMinutes: 180 }),
    Object.freeze({ key: "rights", label: "権利関係", target: 9, questions: 14, weeklyMinutes: 195 }),
    Object.freeze({ key: "restrictions", label: "法令上の制限", target: 7, questions: 8, weeklyMinutes: 150 }),
    Object.freeze({ key: "tax", label: "税・価格", target: 2, questions: 3, weeklyMinutes: 45 }),
    Object.freeze({ key: "other", label: "免除科目等", target: 4, questions: 5, weeklyMinutes: 30 })
  ]);
  const EXAM_PROFILES = Object.freeze({
    general: Object.freeze({ key: "general", label: "一般受験（50問・120分）", questions: 50, minutes: 120, subjectKeys: ["business", "rights", "restrictions", "tax", "other"] }),
    fiveExempt: Object.freeze({ key: "fiveExempt", label: "登録講習修了者（45問・110分）", questions: 45, minutes: 110, subjectKeys: ["business", "rights", "restrictions", "tax"] })
  });
  const CURRENT_LAW_CLUSTERS = Object.freeze(["management-disclosure", "signage", "important-matters", "land-regulation"]);
  const TARGET_TOTAL = 40;
  const QUESTION_TOTAL = 50;

  function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }
  function nonNegativeInteger(value) { return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null; }
  function validDayKey(value) {
    if (typeof value !== "string") return "";
    const match = value.match(DATE_KEY); if (!match) return "";
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    if (year < 1000 || month < 1 || month > 12 || day < 1) return "";
    return day <= new Date(Date.UTC(year, month, 0)).getUTCDate() ? value : "";
  }
  const JST_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  // String day keys remain authoritative. Date inputs are normalized to the
  // examination timezone so travel or a browser timezone change cannot move a
  // Sunday mock or a retention day.
  function dayKey(value) {
    if (typeof value === "string") return validDayKey(value);
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    const parts = Object.fromEntries(
      JST_DATE_FORMATTER.formatToParts(date)
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, part.value])
    );
    return validDayKey(`${parts.year}-${parts.month}-${parts.day}`);
  }
  function ordinal(key) { const valid = validDayKey(key); if (!valid) return null; const p = valid.split("-").map(Number); return Math.trunc(Date.UTC(p[0], p[1] - 1, p[2]) / MS_PER_DAY); }
  function daysBetween(fromKey, toKey) { const from = ordinal(fromKey), to = ordinal(toKey); return from === null || to === null ? null : to - from; }
  function weekdayFor(key) { const value = ordinal(key); return value === null ? null : new Date(value * MS_PER_DAY).getUTCDay(); }
  function profileFor(value) { return EXAM_PROFILES[value] || EXAM_PROFILES.general; }
  function profileSubjects(profile) { return SUBJECTS.filter((subject) => profile.subjectKeys.includes(subject.key)); }
  function targetTotal(profile) { return profileSubjects(profile).reduce((sum, subject) => sum + subject.target, 0); }
  function ownObject(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
  function firstValue(input, keys) { for (const key of keys) if (own(input, key)) return input[key]; return undefined; }
  function normalizeSubject(subject, source) {
    const raw = ownObject(ownObject(source)[subject.key]);
    const totalRaw = firstValue(raw, ["total", "available", "questionCount"]), contactedRaw = firstValue(raw, ["contacted", "contact", "seen", "attempted"]), retainedRaw = firstValue(raw, ["retained", "correct", "durable"]);
    const total = totalRaw == null ? null : nonNegativeInteger(totalRaw), contacted = contactedRaw == null ? null : nonNegativeInteger(contactedRaw), retained = retainedRaw == null ? null : nonNegativeInteger(retainedRaw);
    const metricValid = (totalRaw == null || total !== null) && (contactedRaw == null || contacted !== null) && (retainedRaw == null || retained !== null) && (total === null || contacted === null || contacted <= total) && (contacted === null || retained === null || retained <= contacted);
    const measured = metricValid && contacted !== null && contacted > 0, contactComplete = measured && total !== null && contacted >= total;
    const retentionRate = measured && retained !== null ? retained / contacted : null, weak = measured && retentionRate !== null && retentionRate < MIN_RETENTION_RATE;
    return { ...subject, total, contacted, retained, metricValid, measured, contactComplete, retentionRate, weak, state: !metricValid ? "invalid" : !measured ? "unmeasured" : weak ? "weak" : !contactComplete ? "scanning" : "ready", remainingContact: total !== null && contacted !== null ? Math.max(0, total - contacted) : null };
  }
  function validIsoTimestamp(value) { return typeof value === "string" && ISO_TIMESTAMP.test(value) && Number.isFinite(Date.parse(value)) ? value : ""; }
  function normalizeTimedAttempt(entry, profile, options = {}) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const total = nonNegativeInteger(entry.total ?? entry.score), count = nonNegativeInteger(entry.questionCount ?? entry.questions), formId = typeof entry.formId === "string" && entry.formId.trim() ? entry.formId.trim() : "";
    const completedAt = validIsoTimestamp(entry.completedAt), date = validDayKey(entry.dayKey ?? entry.dateKey);
    const elapsedMinutes = Number(entry.elapsedMinutes ?? (Number(entry.elapsedMs) / 60000));
    // A legacy or imported score cannot prove present-law readiness unless the
    // producing form explicitly asserts the 2026 baseline.
    if (
      total === null || count !== profile.questions || total > count ||
      entry.timed !== true || (options.requireCurrentLaw !== false && entry.currentLaw !== true) || !formId || !completedAt || !date ||
      dayKey(new Date(completedAt)) !== date ||
      !Number.isFinite(elapsedMinutes) || elapsedMinutes < MIN_TIMED_MOCK_MINUTES || elapsedMinutes > profile.minutes
    ) return null;
    const rawSections = ownObject(entry.sections), scores = {}; let sum = 0;
    for (const subject of profileSubjects(profile)) {
      const value = nonNegativeInteger(rawSections[subject.key]);
      if (value === null || value > subject.questions) return null;
      scores[subject.key] = value; sum += value;
    }
    if (sum !== total) return null;
    const sectionTargetsMet = profileSubjects(profile).every((subject) => scores[subject.key] >= subject.target);
    const evidenceClass = typeof entry.evidenceClass === "string" && entry.evidenceClass.trim() ? entry.evidenceClass.trim() : "independent-current-law";
    return { total, count, timed: true, formId, evidenceClass, completedAt, completedAtMs: Date.parse(completedAt), dateKey: date, elapsedMinutes, sections: scores, sectionsMeasurable: true, sectionTargetsMet };
  }
  function stabilityFrom(history, profile, todayKey, policy = {}) {
    const raw = Array.isArray(history) ? history : [];
    const requiredAttempts = Number.isInteger(policy.requiredAttempts) && policy.requiredAttempts > 0 ? policy.requiredAttempts : 3;
    const requiredDistinctForms = Number.isInteger(policy.requiredDistinctForms) && policy.requiredDistinctForms > 0 ? policy.requiredDistinctForms : 3;
    const minimumRepeatGapDays = Number.isInteger(policy.minimumRepeatGapDays) && policy.minimumRepeatGapDays > 0 ? policy.minimumRepeatGapDays : 0;
    const eligibleFormIds = Array.isArray(policy.eligibleFormIds) && policy.eligibleFormIds.length ? new Set(policy.eligibleFormIds) : null;
    const eligibleEvidenceClasses = Array.isArray(policy.eligibleEvidenceClasses) && policy.eligibleEvidenceClasses.length ? new Set(policy.eligibleEvidenceClasses) : null;
    const validAttempts = raw.map((entry) => normalizeTimedAttempt(entry, profile, policy)).filter(Boolean).sort((a, b) => a.completedAtMs - b.completedAtMs);
    const attempts = validAttempts.filter((entry) => (!eligibleEvidenceClasses || eligibleEvidenceClasses.has(entry.evidenceClass)) && (!eligibleFormIds || eligibleFormIds.has(entry.formId)));
    const recent = attempts.slice(-requiredAttempts), ids = new Set(recent.map((entry) => entry.formId)), days = new Set(recent.map((entry) => entry.dateKey));
    const chronological = recent.length === requiredAttempts && recent.every((entry, index) => index === 0 || recent[index - 1].completedAtMs < entry.completedAtMs);
    const diverse = ids.size >= requiredDistinctForms && days.size === requiredAttempts;
    const previousByForm = new Map();
    let repeatSpacingSatisfied = true;
    for (const entry of recent) {
      const previous = previousByForm.get(entry.formId);
      if (previous) {
        const gap = daysBetween(previous.dateKey, entry.dateKey);
        if (gap === null || gap < minimumRepeatGapDays) repeatSpacingSatisfied = false;
      }
      previousByForm.set(entry.formId, entry);
    }
    const passedRecentCount = recent.filter((entry) => entry.total >= targetTotal(profile) && entry.sectionTargetsMet).length;
    const latest = recent[recent.length - 1], earliest = recent[0];
    const latestAgeDays = latest ? daysBetween(latest.dateKey, todayKey) : null;
    const latestRecentEnough = latestAgeDays !== null && latestAgeDays >= 0 && latestAgeDays <= STABILITY_LATEST_MAX_AGE_DAYS;
    const windowSpanDays = earliest && latest ? daysBetween(earliest.dateKey, latest.dateKey) : null;
    const withinRollingWindow = windowSpanDays !== null && windowSpanDays >= 0 && windowSpanDays < STABILITY_WINDOW_DAYS;
    const stable = recent.length === requiredAttempts && chronological && diverse && repeatSpacingSatisfied && passedRecentCount === requiredAttempts && latestRecentEnough && withinRollingWindow;
    return { suppliedCount: raw.length, validTimedCount: attempts.length, validTimed50Count: profile.questions === 50 ? attempts.length : 0, eligibleTimedCount: attempts.length, excludedTimedCount: validAttempts.length - attempts.length, recent, requiredAttempts, requiredDistinctForms, minimumRepeatGapDays, eligibleFormIds: eligibleFormIds ? [...eligibleFormIds] : [], eligibleEvidenceClasses: eligibleEvidenceClasses ? [...eligibleEvidenceClasses] : [], passedRecentCount, distinctFormCount: ids.size, distinctDayCount: days.size, chronological, repeatSpacingSatisfied, latestDayKey: latest ? latest.dateKey : "", latestAgeDays, latestMaxAgeDays: STABILITY_LATEST_MAX_AGE_DAYS, latestRecentEnough, windowSpanDays, rollingWindowDays: STABILITY_WINDOW_DAYS, withinRollingWindow, stable, status: attempts.length < requiredAttempts ? "unmeasured" : stable ? "stable" : "unstable" };
  }
  function normalizeGateAttempt(entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const completedAt = validIsoTimestamp(entry.completedAt), dateKey = validDayKey(entry.dayKey ?? entry.dateKey), correct = entry.correct === true;
    const rawClusters = Array.isArray(entry.clusters) ? entry.clusters : [];
    const clusters = [...new Set(rawClusters.filter((value) => CURRENT_LAW_CLUSTERS.includes(value)))];
    if (!completedAt || !dateKey || dayKey(new Date(completedAt)) !== dateKey || !correct || !clusters.length) return null;
    return { completedAt, completedAtMs: Date.parse(completedAt), dateKey, clusters };
  }
  function currentLawGateFrom(input, todayKey) {
    const raw = ownObject(input), attempts = (Array.isArray(raw.attempts) ? raw.attempts : []).map(normalizeGateAttempt).filter(Boolean).sort((a, b) => a.completedAtMs - b.completedAtMs);
    const recent = attempts.slice(-2), coverage = new Set(recent.flatMap((attempt) => attempt.clusters));
    const latest = recent[recent.length - 1], ageDays = latest ? daysBetween(latest.dateKey, todayKey) : null;
    const attemptAgeDays = recent.map((attempt) => daysBetween(attempt.dateKey, todayKey));
    const recentEnough = attemptAgeDays.length === 2 && attemptAgeDays.every((ageDays) => ageDays !== null && ageDays >= 0 && ageDays <= CURRENT_LAW_ATTEMPT_MAX_AGE_DAYS);
    const consecutive = recent.length === 2 && recent[0].completedAtMs < recent[1].completedAtMs && recent[0].dateKey !== recent[1].dateKey;
    const covered = CURRENT_LAW_CLUSTERS.every((cluster) => coverage.has(cluster));
    const passed = consecutive && covered && recentEnough;
    return { suppliedCount: Array.isArray(raw.attempts) ? raw.attempts.length : 0, validAttemptCount: attempts.length, requiredAttempts: 2, recent, requiredClusters: [...CURRENT_LAW_CLUSTERS], coveredClusters: [...coverage], latestDayKey: latest ? latest.dateKey : "", ageDays, attemptAgeDays, maxAttemptAgeDays: CURRENT_LAW_ATTEMPT_MAX_AGE_DAYS, recentEnough, consecutive, covered, passed, status: attempts.length < 2 ? "unmeasured" : passed ? "passed" : "failed" };
  }
  function median(values) { const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2); return sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null; }
  function capacityFrom(history, todayKey) {
    const raw = Array.isArray(history) ? history : [], seen = new Map();
    raw.forEach((entry) => { if (!entry || typeof entry !== "object") return; const key = validDayKey(entry.dayKey ?? entry.dateKey), minutes = nonNegativeInteger(entry.minutes); if (key && minutes !== null) seen.set(key, minutes); });
    const start = ordinal(todayKey) - 6, values = [...seen.entries()].filter(([key]) => ordinal(key) >= start && ordinal(key) <= ordinal(todayKey)).map(([, minutes]) => minutes);
    const observedDays = values.length, medianMinutes = median(values), verified = observedDays >= 4 && medianMinutes !== null && medianMinutes >= 75;
    return { suppliedCount: raw.length, windowDays: 7, observedDays, requiredObservedDays: 4, minutes: values, medianMinutes, minimumMedianMinutes: 75, verified, status: observedDays < 4 ? "unverified" : medianMinutes < 75 ? "below-minimum" : "verified" };
  }
  function currentYearFreshnessFrom(input) {
    if (input === true) return { passed: true, status: "current" };
    const raw = ownObject(input);
    const passed = raw.current === true && raw.failClosed === false;
    return {
      passed,
      status: passed ? "current" : typeof raw.status === "string" && raw.status ? raw.status : "unverified"
    };
  }
  // RETIO/公式過去問は当時法の採点なので、現行法ゲートには混ぜない。
  // ただし初見の読解・設問処理が内部問題の暗記でないことを示す転移証拠としては必須にする。
  function officialTransferFrom(input, todayKey) {
    // This is deliberately a derived, historical-law record supplied by the
    // official-exam module.  It must never be interpreted as current-law proof.
    const raw = ownObject(input), rows = Array.isArray(raw.latestThreeInitial) ? raw.latestThreeInitial : [];
    const attempts = rows.map((entry) => {
      const examId = typeof entry?.examId === "string" ? entry.examId.trim() : "";
      const dateKey = validDayKey(entry?.dayKey);
      const score50 = Number(entry?.score50);
      return examId && dateKey && Number.isFinite(score50) && score50 >= 0 && score50 <= 50 ? { examId, dateKey, score50 } : null;
    }).filter(Boolean).sort((left, right) => left.dateKey.localeCompare(right.dateKey));
    const latest = attempts.at(-1), latestAgeDays = latest ? daysBetween(latest.dateKey, todayKey) : null;
    const futureDated = attempts.some((entry) => {
      const ageDays = daysBetween(entry.dateKey, todayKey);
      return ageDays === null || ageDays < 0;
    });
    const mean = attempts.length ? attempts.reduce((sum, entry) => sum + entry.score50, 0) / attempts.length : 0;
    const minimum = attempts.length ? Math.min(...attempts.map((entry) => entry.score50)) : 0;
    const distinctExamCount = new Set(attempts.map((entry) => entry.examId)).size;
    const distinctDayCount = new Set(attempts.map((entry) => entry.dateKey)).size;
    const initialCount = nonNegativeInteger(raw.initialCount) || 0;
    const complete = initialCount >= 3 && rows.length === 3 && attempts.length === 3 && distinctExamCount === 3 && distinctDayCount === 3 && !futureDated;
    const historicalPassed = complete && mean >= 40 && minimum >= 37;
    const latestRecentEnough = latestAgeDays !== null && latestAgeDays >= 0 && latestAgeDays <= STABILITY_LATEST_MAX_AGE_DAYS;
    const windowSpanDays = attempts.length === 3 ? daysBetween(attempts[0].dateKey, latest.dateKey) : null;
    const withinRollingWindow = windowSpanDays !== null && windowSpanDays >= 0 && windowSpanDays < STABILITY_WINDOW_DAYS;
    // A 43/40/37 average is not three performances at the user's 40-point goal.
    // Preserve the historical evidence; freshness changes only its current use.
    const allAtTarget = complete && minimum >= TARGET_TOTAL;
    const passed = allAtTarget && latestRecentEnough && withinRollingWindow;
    const label = !complete ? "測定中" : passed ? "直近3回40点以上" : allAtTarget ? "40点以上・再確認待ち" : historicalPassed ? "平均40・下振れあり" : "目標40まで復習";
    return { suppliedCount: rows.length, validAttemptCount: attempts.length, initialCount, latestThreeInitial: attempts, distinctExamCount, distinctDayCount, mean, minimum, latestDayKey: latest ? latest.dateKey : "", latestAgeDays, futureDated, complete, historicalPassed, allAtTarget, latestRecentEnough, windowSpanDays, withinRollingWindow, label, passed, status: attempts.length === 0 ? "unmeasured" : passed ? "passed" : allAtTarget ? "stale" : "failed" };
  }
  function firstPassPlanFrom(input, todayKey, dailyMinutes) {
    const raw = ownObject(input), totalUnits = nonNegativeInteger(raw.totalUnits), completedUnits = nonNegativeInteger(raw.completedUnits);
    const minutesPerUnit = nonNegativeInteger(raw.minutesPerUnit) || FIRST_PASS_UNIT_MINUTES;
    const deadlineDelta = daysBetween(todayKey, FIRST_PASS_DEADLINE_KEY);
    const daysRemainingInclusive = deadlineDelta !== null && deadlineDelta >= 0 ? deadlineDelta + 1 : 0;
    const valid = totalUnits !== null && completedUnits !== null && completedUnits <= totalUnits;
    const remainingUnits = valid ? totalUnits - completedUnits : null;
    const minimumMinutesRemaining = remainingUnits === null ? null : remainingUnits * minutesPerUnit;
    const requiredUnitsPerDay = remainingUnits !== null && daysRemainingInclusive > 0 ? Math.ceil(remainingUnits / daysRemainingInclusive) : null;
    const requiredMinutesPerDay = requiredUnitsPerDay !== null
      ? requiredUnitsPerDay * minutesPerUnit + (remainingUnits > 0 ? FIRST_PASS_FIXED_DAILY_MINUTES : 0)
      : null;
    const deadlinePassedWithWork = valid && daysRemainingInclusive === 0 && remainingUnits > 0;
    const feasible = valid && (remainingUnits === 0 || (daysRemainingInclusive > 0 && requiredMinutesPerDay <= dailyMinutes));
    return { valid, totalUnits, completedUnits, remainingUnits, minutesPerUnit, fixedDailyMinutes: FIRST_PASS_FIXED_DAILY_MINUTES, minimumMinutesRemaining, daysRemainingInclusive, requiredUnitsPerDay, requiredMinutesPerDay, deadlinePassedWithWork, feasible, status: !valid ? "unverified" : remainingUnits === 0 ? "complete" : deadlinePassedWithWork ? "deadline-passed" : feasible ? "feasible" : "infeasible" };
  }
  function rotatingTheme(todayKey) { const weekday = weekdayFor(todayKey); const lookup = [{ key: "mock", label: "本試験形式", mode: "mock" }, { key: "tax-other", label: "税・価格・免除科目等", mode: "drill" }, { key: "restrictions", label: "法令上の制限", mode: "drill" }, { key: "rights", label: "権利関係", mode: "drill" }, { key: "tax-other", label: "税・価格・免除科目等", mode: "drill" }, { key: "restrictions", label: "法令上の制限", mode: "drill" }, { key: "rights", label: "権利関係", mode: "drill" }]; return weekday === null ? null : lookup[weekday]; }
  function finalStretchFrom(todayKey) {
    const daysToExam = daysBetween(todayKey, EXAM_DAY_KEY);
    const active = todayKey > FIRST_PASS_DEADLINE_KEY && daysToExam > 0;
    const phase = !active ? "foundation" : todayKey <= examPlan.coverageEndDayKey ? "coverage" : daysToExam > 7 ? "repair" : "final-week";
    const label = { foundation: "基礎一周", coverage: "全科目の未接触を回収", repair: "測定して弱点を補修", "final-week": "誤答・数字・例外を最終確認" }[phase];
    const note = phase === "coverage"
      ? "9/15までに法令・税・その他の未接触を一周。問題から入り、分からなかった箇所だけ教科書へ戻ります。"
      : phase === "repair"
        ? "週1回は公式未見を本番時間で測定。誤答は理由を確認し、翌日以降に答えを隠して解き直します。"
        : phase === "final-week"
          ? "新しい教材を増やさず、残る誤答・数字・例外と受験票を確認。前日は軽い復習と持ち物・移動の準備を優先します。"
          : "基礎を一周し、科目ごとの未接触を減らします。";
    return { active, phase, label, note, daysToExam };
  }
  function buildDailyPlan(todayKey, minutes, profile, officialTransfer, textbookFirstPass, officialInitialAvailable) {
    const theme = rotatingTheme(todayKey); if (!theme) return null;
    const finalStretch = finalStretchFrom(todayKey);
    if (theme.mode === "mock") {
      const full = { key: "full-mock", label: `本試験${profile.questions}問・${profile.minutes}分（今日はこれだけ）`, minutes: profile.minutes, primary: true };
      if (!finalStretch.active && (!textbookFirstPass?.valid || textbookFirstPass.remainingUnits > 0)) return { availableMinutes: minutes, weekday: weekdayFor(todayKey), mode: "required-full-mock", requiredMeasurement: "internal-mock", businessKnock: null, theme: { ...theme, minutes: profile.minutes, requiredTimedMinutes: profile.minutes, fitsAvailableMinutes: minutes >= profile.minutes }, choices: [full], review: null, note: "全45単元の高速一周前、または進捗未確認です。短縮復習は選べません。事例実戦Aで不足論点を診断してください。内部演習の得点は合格証拠には使わず、公式未見問題の測定と区別します。" };
      if (!officialTransfer?.passed && officialInitialAvailable !== false) return { availableMinutes: minutes, weekday: weekdayFor(todayKey), mode: "required-full-mock", requiredMeasurement: "official-transfer", businessKnock: null, theme: { ...theme, minutes: profile.minutes, requiredTimedMinutes: profile.minutes, fitsAvailableMinutes: minutes >= profile.minutes }, choices: [full], review: null, note: "公式初見・転移証拠が未達のため、短縮復習は選べません。公式過去問の時間計測を先に完了してください。" };
      return { availableMinutes: minutes, weekday: weekdayFor(todayKey), mode: "choice", businessKnock: null, theme: { ...theme, minutes: profile.minutes, requiredTimedMinutes: profile.minutes, fitsAvailableMinutes: minutes >= profile.minutes }, choices: [full, { key: "short-review", label: "短縮75〜90分（宅建業法20＋弱点8＋誤答回収）", minutes: Math.min(90, Math.max(75, minutes)), primary: false }], review: null, note: "日曜は本試験形式か短縮復習のどちらか一方を選ぶ。両方を必須にしない。" };
    }
    const businessMinutes = Math.min(30, Math.floor(minutes / 3)), reviewMinutes = Math.max(10, Math.min(15, Math.floor(minutes / 6)));
    return { availableMinutes: minutes, weekday: weekdayFor(todayKey), mode: "standard", requiredMeasurement: "", businessKnock: { count: 20, minutes: businessMinutes, label: "宅建業法ノック20" }, theme: { ...theme, minutes: Math.max(0, minutes - businessMinutes - reviewMinutes), requiredTimedMinutes: 0, fitsAvailableMinutes: true }, review: { minutes: reviewMinutes, label: "誤答・保留の即日回収" }, note: "宅建業法ノック20を固定し、曜日テーマは未測定→弱点→保留の順で出題。" };
  }
  function invalidResult(reason, todayKey, dailyAvailableMinutes, profile) { return { valid: false, reason, status: "invalid", onTrack: false, urgent: false, behind: false, todayKey: todayKey || "", dailyAvailableMinutes: dailyAvailableMinutes === null ? null : dailyAvailableMinutes, examDayKey: EXAM_DAY_KEY, lawBaselineDayKey: LAW_BASELINE_DAY_KEY, firstPassDeadlineKey: FIRST_PASS_DEADLINE_KEY, examProfile: profile, targets: { total: targetTotal(profile), questions: profile.questions, subjects: profileSubjects(profile).map((subject) => ({ ...subject })) } }; }
  function calculatePassReadiness(options = {}) {
    const profile = profileFor(options.examProfile), todayKey = validDayKey(options.todayKey ?? options.today), dailyAvailableMinutes = options.dailyAvailableMinutes == null ? DEFAULT_DAILY_MINUTES : nonNegativeInteger(options.dailyAvailableMinutes);
    if (!todayKey) return invalidResult("invalid-today", "", dailyAvailableMinutes, profile);
    if (dailyAvailableMinutes === null || dailyAvailableMinutes === 0) return invalidResult("invalid-daily-available-minutes", todayKey, dailyAvailableMinutes, profile);
    if (todayKey >= EXAM_DAY_KEY) return invalidResult("exam-window-closed", todayKey, dailyAvailableMinutes, profile);
    const activeSubjects = profileSubjects(profile), subjects = activeSubjects.map((subject) => normalizeSubject(subject, options.subjects)), invalidSubjects = subjects.filter((subject) => !subject.metricValid), unmeasuredSubjects = subjects.filter((subject) => subject.state === "unmeasured"), weakSubjects = subjects.filter((subject) => subject.weak);
    const knownRemainingContact = subjects.reduce((sum, subject) => sum + (subject.remainingContact ?? 0), 0), contactUnknown = subjects.some((subject) => subject.remainingContact === null), deadlineDelta = daysBetween(todayKey, FIRST_PASS_DEADLINE_KEY), firstPassWindowOpen = deadlineDelta !== null && deadlineDelta >= 0, firstPassDaysInclusive = firstPassWindowOpen ? deadlineDelta + 1 : 0, requiredContactsPerDay = !contactUnknown && firstPassDaysInclusive > 0 ? Math.ceil(knownRemainingContact / firstPassDaysInclusive) : null;
    const mockHistory = stabilityFrom(options.mockHistory, profile, todayKey, MOCK_STABILITY_POLICY), officialHistory = stabilityFrom(options.officialHistory, profile, todayKey), officialTransfer = officialTransferFrom(options.officialTransferHistory, todayKey, profile), currentLawGate = currentLawGateFrom(options.currentLawGate, todayKey), capacity = capacityFrom(options.studyMinutesHistory, todayKey), currentYearFreshness = currentYearFreshnessFrom(options.currentYearFreshness), textbookFirstPass = firstPassPlanFrom(options.textbookFirstPass, todayKey, dailyAvailableMinutes);
    const timed50 = { mock: { ...mockHistory, requiredForReadiness: false, evidenceUse: "practice-diagnostics" }, official: officialHistory, officialTransfer, baseStable: officialTransfer.passed, currentLawGatePassed: currentLawGate.passed, stable: currentLawGate.passed && officialTransfer.passed, status: currentLawGate.passed && officialTransfer.passed ? "stable" : currentLawGate.status === "unmeasured" || officialTransfer.status === "unmeasured" ? "unmeasured" : "unstable" };
    const deadlinePassedWithWork = !firstPassWindowOpen && (!contactUnknown ? knownRemainingContact > 0 : unmeasuredSubjects.length > 0);
    const behind = dailyAvailableMinutes < 75 || deadlinePassedWithWork || textbookFirstPass.deadlinePassedWithWork || textbookFirstPass.status === "infeasible" || capacity.status === "below-minimum";
    const readinessBlocked = !timed50.stable || !capacity.verified || !currentYearFreshness.passed || !textbookFirstPass.valid;
    const urgent = behind || readinessBlocked || (firstPassWindowOpen && knownRemainingContact > 0 && firstPassDaysInclusive <= 7) || weakSubjects.length > 0;
    const status = invalidSubjects.length ? "invalid" : unmeasuredSubjects.length ? "unmeasured" : behind ? "behind" : urgent ? "urgent" : "on-track";
    const reason = invalidSubjects.length ? "invalid-subject-metric" : deadlinePassedWithWork || textbookFirstPass.deadlinePassedWithWork ? "first-pass-deadline-passed" : textbookFirstPass.status === "infeasible" ? "first-pass-plan-infeasible" : !textbookFirstPass.valid ? "first-pass-plan-unverified" : dailyAvailableMinutes < 75 ? "daily-time-below-minimum" : capacity.status === "below-minimum" ? "observed-capacity-below-minimum" : unmeasuredSubjects.length ? "subject-unmeasured" : weakSubjects.length ? "weak-retention" : !officialTransfer.passed ? "official-transfer-unverified" : !currentLawGate.passed ? "current-law-gate-unverified" : !capacity.verified ? "observed-capacity-unverified" : !currentYearFreshness.passed ? "current-year-freshness-unverified" : "within-plan";
    return { valid: !invalidSubjects.length, reason, status, onTrack: status === "on-track", urgent, behind, todayKey, dailyAvailableMinutes, examDayKey: EXAM_DAY_KEY, lawBaselineDayKey: LAW_BASELINE_DAY_KEY, firstPassDeadlineKey: FIRST_PASS_DEADLINE_KEY, examProfile: profile, daysToExam: daysBetween(todayKey, EXAM_DAY_KEY), firstPass: { deadlineKey: FIRST_PASS_DEADLINE_KEY, daysRemainingInclusive: firstPassDaysInclusive, knownRemainingContact, contactUnknown, requiredContactsPerDay, deadlinePassedWithWork, textbook: textbookFirstPass }, targets: { total: targetTotal(profile), questions: profile.questions, subjects: activeSubjects.map((subject) => ({ ...subject })) }, subjects, unmeasuredSubjectKeys: unmeasuredSubjects.map((subject) => subject.key), weakSubjectKeys: weakSubjects.map((subject) => subject.key), timed50, currentLawGate, capacity, currentYearFreshness, finalStretch: finalStretchFrom(todayKey), dailyPlan: buildDailyPlan(todayKey, dailyAvailableMinutes, profile, officialTransfer, textbookFirstPass, options.officialInitialAvailable), mockCadence: { startKey: todayKey <= FIRST_PASS_DEADLINE_KEY ? FIRST_PASS_DEADLINE_KEY : todayKey, frequency: "weekly", day: "Sunday", requiredMinutes: profile.minutes, stabilityRule: `合格準備の判定は、公式未見3試験回を別3日で時間測定し、50問換算で各40点以上が必要。直近の受験から14日以内、3回の受験日は21暦日以内の範囲で確認する。これは学習目標の判定で、公式の合格基準ではない。改正確認2回は各14日以内、当年資料の鮮度、学習時間、基礎一周も別に確認する。事例実戦A、再構成演習A/B/C、旧A/B/Cは弱点診断用で、得点や再演回数を合格証拠には算入しない。過年度の公式得点は当時法での転移証拠であり、現行法得点への換算や合格保証はしない。` } };
  }
  return { EXAM_DAY_KEY, LAW_BASELINE_DAY_KEY, FIRST_PASS_DEADLINE_KEY, DEFAULT_DAILY_MINUTES, FIRST_PASS_UNIT_MINUTES, FIRST_PASS_FIXED_DAILY_MINUTES, MIN_TIMED_MOCK_MINUTES, MIN_RETENTION_RATE, STABILITY_LATEST_MAX_AGE_DAYS, STABILITY_WINDOW_DAYS, CURRENT_LAW_ATTEMPT_MAX_AGE_DAYS, MOCK_STABILITY_POLICY, SUBJECTS, EXAM_PROFILES, CURRENT_LAW_CLUSTERS, TARGET_TOTAL, QUESTION_TOTAL, validDayKey, dayKey, daysBetween, assessOfficialTransfer: officialTransferFrom, calculatePassReadiness };
});
