"use strict";

const assert = require("node:assert/strict");
const store = require("./save-store.js");

class MemoryStorage {
  constructor(entries = {}) {
    this.values = new Map(Object.entries(entries));
  }

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    this.values.set(String(key), String(value));
  }

  removeItem(key) {
    this.values.delete(String(key));
  }

  key(index) {
    return [...this.values.keys()][index] ?? null;
  }

  get length() {
    return this.values.size;
  }
}

class FailingStorage extends MemoryStorage {
  constructor(entries, failKey) {
    super(entries);
    this.failKey = failKey;
  }

  setItem(key, value) {
    if (key === this.failKey) throw new Error("quota");
    super.setItem(key, value);
  }
}

const id = "takken-battle-study-clean-v2-hard";
const legacyState = {
  stateSchemaVersion: 3,
  attempts: 33,
  correct: 28,
  totalXp: 4896,
  crystals: 1200,
  questionStats: {
    q1: { attempts: 3, correct: 2, wrong: 1 }
  },
  centralProgress: { answers: 162 }
};
const legacyRaw = JSON.stringify(legacyState);
const storage = new MemoryStorage({ [id]: legacyRaw });

const upgrade = store.load(storage, id, 4, 1000);
assert.equal(upgrade.source, "upgrade");
assert.deepEqual(upgrade.value, legacyState);
assert.equal(
  storage.getItem(`${id}-before-upgrade-v3-to-v4`),
  legacyRaw
);

const upgradedState = {
  ...upgrade.value,
  stateSchemaVersion: 4,
  missionLog: {
    "2026-07-30": { minutes: 90 }
  }
};
store.save(storage, id, upgradedState);
assert.equal(storage.getItem(`${id}${store.PREVIOUS_SUFFIX}`), legacyRaw);
assert.deepEqual(JSON.parse(storage.getItem(id)), upgradedState);

const newerState = {
  ...upgradedState,
  attempts: 34,
  correct: 29,
  totalXp: 4996
};
store.save(storage, id, newerState);
assert.deepEqual(
  JSON.parse(storage.getItem(`${id}${store.PREVIOUS_SUFFIX}`)),
  upgradedState
);

storage.setItem(id, "{broken");
const recovered = store.load(storage, id, 4, 2000);
assert.equal(recovered.source, "previous");
assert.equal(recovered.skipPreviousRotation, true);
assert.deepEqual(recovered.value, upgradedState);
assert.equal(storage.getItem(`${id}${store.CORRUPT_SUFFIX}2000`), "{broken");

store.save(storage, id, recovered.value, { skipPreviousRotation: true });
assert.deepEqual(JSON.parse(storage.getItem(id)), upgradedState);
assert.deepEqual(
  JSON.parse(storage.getItem(`${id}${store.PREVIOUS_SUFFIX}`)),
  upgradedState
);

store.save(storage, id, newerState);
const restored = store.restorePrevious(storage, id, 3000);
assert.deepEqual(restored.value, upgradedState);
assert.deepEqual(JSON.parse(storage.getItem(id)), upgradedState);
assert.deepEqual(
  JSON.parse(storage.getItem(`${id}${store.PREVIOUS_SUFFIX}`)),
  newerState
);
assert.deepEqual(
  JSON.parse(storage.getItem(`${id}${store.BEFORE_RESTORE_SUFFIX}3000`)),
  newerState
);

[4000, 5000, 6000, 7000].forEach((now) => {
  store.backupCurrent(
    storage,
    id,
    store.BEFORE_IMPORT_SUFFIX,
    now,
    JSON.stringify({ now })
  );
});
const importBackups = [...storage.values.keys()]
  .filter((key) => key.startsWith(`${id}${store.BEFORE_IMPORT_SUFFIX}`))
  .sort();
assert.deepEqual(importBackups, [
  `${id}${store.BEFORE_IMPORT_SUFFIX}5000`,
  `${id}${store.BEFORE_IMPORT_SUFFIX}6000`,
  `${id}${store.BEFORE_IMPORT_SUFFIX}7000`
]);
assert.equal(storage.getItem(`${id}-before-upgrade-v3-to-v4`), legacyRaw);

const failing = new FailingStorage({ [id]: legacyRaw }, id);
assert.throws(
  () => store.save(failing, id, upgradedState),
  /quota/
);
assert.equal(failing.getItem(id), legacyRaw);
assert.equal(failing.getItem(`${id}${store.PREVIOUS_SUFFIX}`), legacyRaw);

const futureState = {
  stateSchemaVersion: 11,
  attempts: 91,
  futureOnly: { retained: true }
};
const futureRaw = JSON.stringify(futureState);
const futureStorage = new MemoryStorage({ [id]: futureRaw });
const future = store.load(futureStorage, id, 10, 8000);
assert.equal(future.source, "future");
assert.equal(future.writeBlocked, true);
assert.equal(future.isError, true);
assert.deepEqual(future.value, futureState);
assert.equal(futureStorage.getItem(id), futureRaw);
assert.throws(
  () => store.save(futureStorage, id, { ...futureState, stateSchemaVersion: 10 }),
  /新しい保存形式v11/
);
assert.equal(futureStorage.getItem(id), futureRaw);
assert.equal(futureStorage.getItem(`${id}${store.PREVIOUS_SUFFIX}`), null);

const corruptFuturePrimary = "{broken-future-primary";
const corruptFutureStorage = new MemoryStorage({
  [id]: corruptFuturePrimary,
  [`${id}${store.PREVIOUS_SUFFIX}`]: futureRaw
});
const recoveredFuture = store.load(corruptFutureStorage, id, 10, 9000);
assert.equal(recoveredFuture.source, "future-previous");
assert.equal(recoveredFuture.writeBlocked, true);
assert.equal(recoveredFuture.isError, true);
assert.equal(recoveredFuture.skipPreviousRotation, true);
assert.deepEqual(recoveredFuture.value, futureState);
assert.match(recoveredFuture.notice, /直前セーブは新しい保存形式v11/);
assert.equal(corruptFutureStorage.getItem(id), corruptFuturePrimary);
assert.equal(corruptFutureStorage.getItem(`${id}${store.PREVIOUS_SUFFIX}`), futureRaw);

// 読み込みを同一時刻に繰り返した場合も、復元する世代を選択できる。
const multiple = new MemoryStorage({ [id]: legacyRaw });
const prefix = id + store.BEFORE_IMPORT_SUFFIX;
for (const n of [1, 2, 3]) store.backupCurrent(multiple, id, store.BEFORE_IMPORT_SUFFIX, 1000, JSON.stringify({ n }));
assert.deepEqual(store.backupKeys(multiple, id, store.BEFORE_IMPORT_SUFFIX),
  [prefix + 1002, prefix + 1001, prefix + 1000]);
const set = multiple.setItem.bind(multiple);
multiple.setItem = (key, raw) => {
  if (key === id && multiple.getItem(prefix + 1000)) throw new DOMException("full", "QuotaExceededError");
  set(key, raw);
};
store.save(multiple, id, upgradedState);
assert.equal(multiple.getItem(prefix + 1000), null);
assert.equal(multiple.getItem(prefix + 1001), '{"n":2}');
assert.equal(multiple.getItem(prefix + 1002), '{"n":3}');
assert.deepEqual(JSON.parse(multiple.getItem(id)), upgradedState);

const snapshot = Object.fromEntries(multiple.values);
multiple.setItem = (key, raw) => {
  if (key === id) throw new DOMException("still full", "QuotaExceededError");
  set(key, raw);
};
for (const backupSuffix of [store.BEFORE_IMPORT_SUFFIX, store.BEFORE_RESTORE_SUFFIX]) {
  assert.throws(() => store.save(multiple, id, newerState, { backupSuffix, previousHistory: { feel: {} } }),
    /still full/);
  assert.deepEqual(Object.fromEntries(multiple.values), snapshot, "失敗した読み込みと復元は既存バックアップを維持する");
}
assert.equal(
  corruptFutureStorage.getItem(`${id}${store.CORRUPT_SUFFIX}9000`),
  corruptFuturePrimary
);
assert.throws(
  () => store.save(corruptFutureStorage, id, { ...futureState, stateSchemaVersion: 10 }),
  /直前セーブの新しい保存形式v11/
);
assert.equal(corruptFutureStorage.getItem(id), corruptFuturePrimary);
assert.equal(corruptFutureStorage.getItem(`${id}${store.PREVIOUS_SUFFIX}`), futureRaw);

console.log(JSON.stringify({
  status: "ok",
  schemaUpgradeBackup: true,
  corruptRecovery: true,
  previousRestore: true,
  backupRetention: importBackups.length,
  failedWriteKeepsPrimary: true,
  futureSchemaReadOnly: true,
  corruptPrimaryFuturePreviousReadOnly: true,
  preservedAttempts: restored.value.attempts,
  preservedCentralAnswers: restored.value.centralProgress.answers
}));
