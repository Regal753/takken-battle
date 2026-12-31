"use strict";

const assert = require("node:assert/strict");
const review = require("./spaced-review.js");
const sync = require("./state-sync.js");
const { examDayKey: examDay } = require("./exam-plan.js");
const id = "b001";
const outcome = (record, day, clear = true, wrongStep = 0) => review.recordOutcome(record, {
  day, examDay, id, at: `${day}T02:00:00.000Z`, clear, wrongStep
});
const history = (clearDays, options = {}) => review.fromHistory({
  clearDays, today: "2027-06-01", examDay, id, ...options
});

let record = null;
for (const [day, interval, due] of [
  ["2027-01-01", 3, "2027-01-04"], ["2027-01-04", 7, "2027-01-11"],
  ["2027-01-11", 14, "2027-01-25"], ["2027-01-25", 30, "2027-02-24"],
  ["2027-02-24", 60, "2027-04-25"], ["2027-04-25", 60, "2027-06-24"]
]) {
  record = outcome(record, day);
  assert.equal(record.intervalDays, interval);
  assert.equal(review.dueDay(record, examDay, id), due);
}
assert.deepEqual(outcome(record, "2027-04-26"), { ...record, at: "2027-04-26T02:00:00.000Z" });
assert.equal(history(["2027-04-26"], { checkpoint: record }).intervalDays, 60);
assert.equal(review.isLongReview(record, "2027-06-23", examDay, id), false);
assert.equal(review.isLongReview(record, "2027-06-24", examDay, id), true);

const lapse = outcome(record, "2027-06-24", false, 25);
assert.equal(lapse.intervalDays, 1);
assert.equal(lapse.retryStep, 25);
assert.equal(review.dueDay(lapse, examDay, id), "2027-06-25");
assert.deepEqual(outcome(lapse, "2027-06-24"), lapse, "same-day correction leaves the next-day recall due");
assert.equal(outcome(lapse, "2027-06-25").intervalDays, 3);
assert.equal(outcome(record, "2027-06-24", false).retryStep, 0, "hesitation alone schedules only the next day");
assert.equal(review.dueDay(outcome(null, "2027-01-01", false, 1), examDay, id), "2027-01-02");

const near = { anchorDay: "2027-09-21", intervalDays: 60 };
const finalDue = new Set(Array.from({ length: 40 }, (_, index) => review.dueDay(near, examDay, `b${index}`)));
assert.equal(finalDue.size, 7);
assert.ok([...finalDue].every((day) => day >= "2027-09-27" && day <= "2027-10-03"));
assert.equal(review.dueDay({ ...near, anchorDay: "2027-10-01" }, examDay, id), "2027-10-08");
assert.equal(review.dueDay({ ...near, anchorDay: "2027-10-16" }, examDay, id), examDay);
assert.equal(review.dueDay({ ...near, anchorDay: examDay }, examDay, id), examDay);
assert.equal(history([examDay], { today: "2027-10-18" }), null);
assert.equal(review.isLongReview(near, [...finalDue][0], examDay, id), false, "shortened final-window reviews have not yet waited 30 days");

assert.deepEqual([4, 5, 14, 19, 30].map((due) => review.reviewSlots(due, 100, 10)), [4, 5, 6, 7, 8]);
assert.equal(review.reviewSlots(40, 0, 10), 10);
assert.equal(review.reviewSlots(40, 1, 10), 9);
assert.equal(review.reviewSlots(2, 4, 10), 6);

const legacy = history(["2027-01-01", "2027-01-02", "invalid", "2027-02-31", "2099-01-01"]);
assert.deepEqual(legacy, { anchorDay: "2027-01-01", intervalDays: 3 });
assert.deepEqual(history(["2027-01-01", "2027-01-02"], { failedDay: "2027-01-02" }),
  { anchorDay: "2027-01-02", intervalDays: 1 });
assert.equal(history(["2027-01-01"], { checkpoint: { at: "bad", anchorDay: "2027-05-01", intervalDays: 60 } }).anchorDay, "2027-01-01");

const original = { questionStats: { [id]: { attempts: 6, spacedReview: record } } };
const freshTab = { questionStats: { [id]: { attempts: 7, spacedReview: lapse } } };
const staleTab = { questionStats: { [id]: { attempts: 6, spacedReview: record }, b002: { attempts: 1 } } };
for (const candidates of [[freshTab, staleTab], [staleTab, freshTab]]) {
  const merged = sync.mergeStates(original, ...candidates);
  assert.deepEqual(merged.questionStats[id].spacedReview, lapse);
  assert.equal(merged.questionStats.b002.attempts, 1);
}
console.log(JSON.stringify({ status: "ok", groups: 7, stages: review.INTERVAL_DAYS, examDay, finalWindowSpread: finalDue.size }));
