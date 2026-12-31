"use strict";

(() => {
  // Provisional planning target until the 2027 exam schedule is announced.
  const examDayKey = "2027-10-17";
  const year = examDayKey.slice(0, 4);
  const plan = Object.freeze({
    year,
    examDayKey,
    firstPassDeadlineKey: `${year}-08-31`,
    coverageEndDayKey: `${year}-09-15`,
    repairStartDayKey: `${year}-10-01`
  });
  if (typeof module === "object" && module.exports) module.exports = plan;
  else globalThis.TAKKEN_EXAM_PLAN = plan;
})();
