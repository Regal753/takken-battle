"use strict";

(() => {
  const INTERVAL_DAYS = Object.freeze([1, 3, 7, 14, 30, 60]);
  const FINAL_WINDOW_DAYS = 21;
  const FINAL_MAX_INTERVAL_DAYS = 7;
  const RETRY_GAP = 3;
  const LONG_REVIEW_DAYS = 30;
  const NORMAL_REVIEW_SLOTS = 4;
  const MIN_NEW_SLOTS = 2;
  const BACKLOG_STEP = 5;
  const DAY_MS = 86400000;

  function validDay(key) {
    return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
      Number.isFinite(Date.parse(key)) && new Date(key).toISOString().slice(0, 10) === key;
  }

  function addDays(key, days) {
    return new Date(Date.parse(key) + days * DAY_MS).toISOString().slice(0, 10);
  }

  function dueDay(record, examDay, id) {
    if (!record || record.anchorDay >= examDay) return record?.anchorDay === examDay ? examDay : "";
    const finalStart = addDays(examDay, 1 - FINAL_WINDOW_DAYS);
    const inFinalWindow = record.anchorDay >= finalStart;
    const interval = inFinalWindow
      ? Math.min(FINAL_MAX_INTERVAL_DAYS, record.intervalDays)
      : record.intervalDays;
    // Spread the first final-window recall over its first week.
    const offset = [...id].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 0);
    const finalCap = inFinalWindow ? examDay : addDays(finalStart, offset % FINAL_MAX_INTERVAL_DAYS);
    return [addDays(record.anchorDay, interval), finalCap, examDay].sort()[0];
  }

  function advance(record, day, examDay, id) {
    if (!record) return { anchorDay: day, intervalDays: INTERVAL_DAYS[1] };
    if (day <= record.anchorDay || day < dueDay(record, examDay, id)) return record;
    const index = INTERVAL_DAYS.indexOf(record.intervalDays);
    return { anchorDay: day, intervalDays: INTERVAL_DAYS[Math.min(index + 1, INTERVAL_DAYS.length - 1)] };
  }

  function fromHistory({ clearDays, failedDay, checkpoint, today, examDay, id }) {
    if (today > examDay) return null;
    const validCheckpoint = validDay(checkpoint?.anchorDay) && checkpoint.anchorDay <= today &&
      INTERVAL_DAYS.includes(checkpoint.intervalDays) && Number.isFinite(Date.parse(checkpoint.at));
    const failure = validDay(failedDay) && failedDay <= today ? failedDay : "";
    let record = validCheckpoint ? checkpoint : null;
    if (failure && (!record || failure > record.anchorDay ||
        (failure === record.anchorDay && record.intervalDays !== 1))) {
      record = { anchorDay: failure, intervalDays: 1 };
    }
    const days = [...new Set(clearDays)].filter((day) => validDay(day) && day <= today).sort();
    for (const day of days) {
      if (day <= failure || (record && day <= record.anchorDay)) continue;
      record = advance(record, day, examDay, id);
    }
    return record;
  }

  function recordOutcome(record, { day, examDay, id, at, clear, wrongStep }) {
    const next = clear ? advance(record, day, examDay, id) : { anchorDay: day, intervalDays: 1 };
    const retryStep = record?.anchorDay === day ? record.retryStep : undefined;
    return {
      anchorDay: next.anchorDay,
      intervalDays: next.intervalDays,
      at,
      retryStep: retryStep || wrongStep || 0
    };
  }

  function isLongReview(record, day, examDay, id) {
    return record?.intervalDays >= LONG_REVIEW_DAYS &&
      day >= dueDay(record, examDay, id) && day >= addDays(record.anchorDay, LONG_REVIEW_DAYS);
  }

  function reviewSlots(dueCount, newCount, target) {
    if (!newCount) return target;
    const backlogLimit = NORMAL_REVIEW_SLOTS + Math.ceil(Math.max(0, dueCount - NORMAL_REVIEW_SLOTS) / BACKLOG_STEP);
    return Math.min(target - Math.min(newCount, MIN_NEW_SLOTS),
      Math.max(target - newCount, backlogLimit));
  }

  const api = { INTERVAL_DAYS, FINAL_WINDOW_DAYS, FINAL_MAX_INTERVAL_DAYS, RETRY_GAP,
    LONG_REVIEW_DAYS, NORMAL_REVIEW_SLOTS, MIN_NEW_SLOTS, BACKLOG_STEP,
    dueDay, fromHistory, recordOutcome, isLongReview, reviewSlots };
  if (typeof module === "object" && module.exports) module.exports = api;
  else globalThis.TAKKEN_SPACED_REVIEW = Object.freeze(api);
})();
