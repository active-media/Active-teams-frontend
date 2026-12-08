import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  buildGenderByPersonId,
  filterTwelveTasksEnvelope,
  getRowGender,
} from "../src/features/reporting/filters.js";
import { buildEnvelopeExport } from "../src/features/reporting/exporting.js";

const envelope = {
  meta: {
    report_type: "twelve_tasks",
    period: { start: "2025-02-01", end: "2025-02-28", label: "February 2025", token: "2025-02" },
  },
  kpis: [
    { key: "completed_tasks", value: 9 },
    { key: "tracked_people", value: 3 },
  ],
  tables: [{
    key: "twelve_tasks",
    title: "Twelve Tasks",
    columns: [
      { key: "name", label: "Name", format: null },
      { key: "last_week", label: "Last Week", format: "number" },
      { key: "target", label: "Target", format: "number" },
      { key: "this_week", label: "This Week", format: "number" },
    ],
    rows: [
      { person_id: "p1", name: "Alex", last_week: 1, target: 2, this_week: 3 },
      { person_id: "p2", name: "Bailey", last_week: 2, target: 2, this_week: 5 },
      { person_id: "p3", name: "Casey", last_week: 0, target: 1, this_week: 1 },
    ],
  }],
  series: [],
};

describe("buildGenderByPersonId", () => {
  test("maps person ids and normalises raw people fields", () => {
    const map = buildGenderByPersonId([
      { person_id: "p1", Gender: "Male" },
      { _id: "p2", gender: "female" },
      { id: "p3" },
    ]);
    assert.deepEqual(map, { p1: "Male", p2: "female" });
  });
});

describe("getRowGender", () => {
  test("prefers a gender on the row", () => {
    assert.equal(getRowGender({ gender: "Female", person_id: "p1" }, { p1: "Male" }), "Female");
  });

  test("falls back to the person directory", () => {
    assert.equal(getRowGender({ person_id: "p1" }, { p1: "Male" }), "Male");
  });
});

describe("filterTwelveTasksEnvelope", () => {
  test("returns the original envelope when no gender is selected", () => {
    assert.equal(filterTwelveTasksEnvelope(envelope, ""), envelope);
  });

  test("filters rows locally and recomputes the twelve-tasks KPIs", () => {
    const filtered = filterTwelveTasksEnvelope(envelope, "Male", { p1: "Male", p2: "Female", p3: "male" });
    assert.deepEqual(filtered.tables[0].rows.map((row) => row.person_id), ["p1", "p3"]);
    assert.equal(filtered.kpis.find((kpi) => kpi.key === "tracked_people").value, 2);
    assert.equal(filtered.kpis.find((kpi) => kpi.key === "completed_tasks").value, 4);
    assert.equal(filtered.tables[0].rows.length, 2);
    // The source envelope is not mutated.
    assert.equal(envelope.tables[0].rows.length, 3);
  });

  test("matches common gender spellings", () => {
    const filtered = filterTwelveTasksEnvelope(envelope, "Female", { p1: "M", p2: "F", p3: "male" });
    assert.deepEqual(filtered.tables[0].rows.map((row) => row.person_id), ["p2"]);
  });
});

describe("buildEnvelopeExport", () => {
  test("exports only the filtered rows with a server-style filename", async () => {
    const filtered = filterTwelveTasksEnvelope(envelope, "Female", { p1: "M", p2: "F", p3: "male" });
    const { blob, filename } = buildEnvelopeExport(filtered, "twelve_tasks", "csv");

    assert.equal(filename, "twelve_tasks_2025-02-01_2025-02-28.csv");
    const text = await blob.text();
    assert.match(text, /Bailey/);
    assert.doesNotMatch(text, /Alex/);
    assert.doesNotMatch(text, /Casey/);
  });

  test("builds an xlsx workbook for the filtered rows", async () => {
    const filtered = filterTwelveTasksEnvelope(envelope, "Male", { p1: "M", p2: "F", p3: "male" });
    const { blob, filename } = buildEnvelopeExport(filtered, "twelve_tasks", "xlsx");

    assert.equal(filename, "twelve_tasks_2025-02-01_2025-02-28.xlsx");
    assert.ok(blob.size > 0);
  });
});
