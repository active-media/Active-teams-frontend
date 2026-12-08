const FEMALE_VALUES = new Set(["f", "female", "woman", "lady", "girl"]);
const MALE_VALUES = new Set(["m", "male", "man", "gentleman", "boy"]);

function normalizeGender(value) {
  const gender = String(value ?? "").trim().toLowerCase();
  if (!gender) return "";
  if (FEMALE_VALUES.has(gender)) return "female";
  if (MALE_VALUES.has(gender)) return "male";
  return gender;
}

function personIdOf(person) {
  const id = person?.person_id
    ?? person?.personId
    ?? person?.PersonId
    ?? person?._id
    ?? person?.id;
  return id == null ? "" : String(id);
}

/** Gender for a report row: prefer a gender on the row itself, then the person directory. */
export function getRowGender(row, genderByPersonId = {}) {
  const direct = row?.gender
    ?? row?.Gender
    ?? row?.sex
    ?? row?.Sex
    ?? row?.person?.gender
    ?? row?.person?.Gender;
  if (direct) return direct;

  const personId = personIdOf(row);
  return personId ? genderByPersonId[personId] || "" : "";
}

/** Map person_id/_id -> gender from the people cache. */
export function buildGenderByPersonId(people = []) {
  const genderByPersonId = {};
  for (const person of people) {
    if (!person) continue;
    const personId = personIdOf(person);
    const gender = person.gender ?? person.Gender ?? person.sex ?? person.Sex;
    if (personId && gender) genderByPersonId[personId] = gender;
  }
  return genderByPersonId;
}

/**
 * Filter an already-fetched Twelve Tasks envelope locally. Does not call the API.
 * Rows with no resolvable gender are excluded once a filter is selected.
 */
export function filterTwelveTasksEnvelope(envelope, gender, genderByPersonId = {}) {
  if (!envelope || !gender) return envelope;
  const target = normalizeGender(gender);
  if (!target) return envelope;

  let filteredRows = [];
  const tables = (envelope.tables || []).map((table) => {
    if (table.key !== "twelve_tasks") return table;
    filteredRows = (table.rows || []).filter(
      (row) => normalizeGender(getRowGender(row, genderByPersonId)) === target,
    );
    return { ...table, rows: filteredRows };
  });

  const kpis = (envelope.kpis || []).map((kpi) => {
    if (kpi.key === "tracked_people") {
      return { ...kpi, value: filteredRows.length };
    }
    if (kpi.key === "completed_tasks") {
      return {
        ...kpi,
        value: filteredRows.reduce((total, row) => total + (Number(row.this_week) || 0), 0),
      };
    }
    return kpi;
  });

  return { ...envelope, kpis, tables };
}
