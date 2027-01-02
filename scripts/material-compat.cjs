"use strict";
const assert = require("node:assert/strict");
const hash = value => require("node:crypto").createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Only the textbook-derived items have new copy. The other items still need
// the original full-text fingerprints, including the tax 041 correction.
function snapshot(sprint, fixture, digest) {
  const records = [], text = [], original = [], ids = new Set();
  for (const [id, old] of Object.entries(fixture.questions)) {
    const q = sprint.QUESTIONS_BY_ID[id];
    assert.ok(q, id);
    if (!/^[lrtob]\d{3}$/.test(q.sourceQuestionId)) continue;
    ids.add(id);
    original.push([id, old.canonical, ...old.presented]);
    const layouts = [q, ...fixture.keys.map(key => sprint.presentQuestion(q, key))];
    records.push(layouts.map(item => [
      item.id, item.sourceQuestionId, item.format, item.answer, item.presentationOrder,
      item.sourceFacts.map(f => [f.key, f.truth])
    ]));
    text.push([id, ...layouts.map(digest)]);
  }
  return { ids, count: ids.size, grading: hash(records), oldCopy: hash(original), copy: hash(text) };
}
// The grading and oldCopy hashes were independently measured at 37aa53aa.
// Include all three historical presentation keys for each of the two fixtures.
const expected = {
  "fixture": {
    "count": 80,
    "grading": "56ca98f6642b8000a2f80346d0f7b1795d7f9d70df7479025e06afb636382444",
    "oldCopy": "0b744a679f77f2ee41a0c7c114d39c59927f4891c2814069d9e788031508ce65",
    "copy": "445b4ea7e57f0c2ff652eb5af024cbc31d59899d132a1a8bc3dda67e03581029"
  },
  "legacy": {
    "count": 80,
    "grading": "276d49dd190e84d3f9ed0090d91f0ed0606554ee3c2eed7f146b43d9f388f93b",
    "oldCopy": "20d4688044b7dccce8acb00e118d461b08592716e6267f83a8fcc6e0ec14eb15",
    "copy": "f076db4c469877df4d5ae683309e556ff0de835c1847190b46df5ba02f90cd13"
  }
};
module.exports = (sprint, fixture, digest, version) => {
  const { ids, ...actual } = snapshot(sprint, fixture, digest);
  assert.deepEqual(actual, expected[version], "textbook sprint answer, order and copy contract");
  return ids;
};
