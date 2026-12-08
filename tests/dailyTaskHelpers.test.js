import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  getSpecialTaskLabel,
  mergeTaskResults,
} from "../src/utils/dailyTaskHelpers.js";

describe("special task labels", () => {
  test("uses source_display except for blank or Manual values", () => {
    assert.equal(getSpecialTaskLabel({ source_display: "Service" }), "Service");
    assert.equal(getSpecialTaskLabel({ source_display: "Cell" }), "Cell");
    assert.equal(getSpecialTaskLabel({ source_display: " Manual " }), "");
    assert.equal(getSpecialTaskLabel({ source_display: "" }), "");
  });
});

describe("mergeTaskResults", () => {
  test("deduplicates task IDs and retains the special-task source label", () => {
    const tasks = mergeTaskResults(
      [{ _id: "task-1", name: "Regular task", source_display: "Manual" }],
      [{ _id: "task-1", name: "Special task", source_display: "Service" }],
    );

    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].name, "Special task");
    assert.equal(getSpecialTaskLabel(tasks[0]), "Service");
  });

  test("keeps unique tasks from both endpoints in due-date order", () => {
    const tasks = mergeTaskResults(
      [{ _id: "later", followup_date: "2026-12-10T09:00:00Z" }],
      [{ _id: "earlier", followup_date: "2026-12-09T09:00:00Z" }],
    );

    assert.deepEqual(tasks.map((task) => task._id), ["later", "earlier"]);
  });
});
