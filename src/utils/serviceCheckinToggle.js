export function getEntryId(entry) {
  return entry ? (entry.id || entry._id || entry.person_id || "") : "";
}

export function findPresentEntry(presentAttendees, gridId) {
  if (!gridId || !Array.isArray(presentAttendees)) return null;
  return presentAttendees.find((a) => getEntryId(a) === gridId) || null;
}

export function findNewPersonEntry(newPeople, person) {
  if (!person || !Array.isArray(newPeople)) return null;
  const id = person._id || person.id;
  const email = String(person.email || "").toLowerCase().trim();
  return (
    newPeople.find((np) => {
      const npId = getEntryId(np);
      if (id && npId === id) return true;
      if (email) {
        const npEmail = String(np.email || np.person_email || "").toLowerCase().trim();
        if (npEmail === email) return true;
      }
      return false;
    }) || null
  );
}

export function isNewOrFirstTimePerson(person) {
  if (!person) return false;
  if (person.isNew === true) return true;
  const stage = String(person.stage || person.Stage || "").toLowerCase().trim();
  return stage === "new" || stage.includes("first time");
}

export function saDateKey(input) {
  if (!input) return "";
  let ms;
  if (input instanceof Date) ms = input.getTime();
  else if (typeof input === "number") ms = input;
  else {
    let s = String(input);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += "T00:00:00+00:00";
    else if (!/Z$|[+-]\d{2}:\d{2}$/.test(s)) s += "Z";
    ms = new Date(s).getTime();
  }
  if (Number.isNaN(ms)) return "";
  return new Date(ms + 2 * 3600 * 1000).toISOString().slice(0, 10);
}

export function saTodayKey() {
  return saDateKey(new Date());
}

export function getPersonCreatedKey(person) {
  if (!person) return "";
  return saDateKey(
    person.DateCreated || person.created_at || person.createdAt || person.CreatedAt || ""
  );
}

export function isNewToday(person, todayKey) {
  const key = getPersonCreatedKey(person);
  if (!key) return false;
  return key === (todayKey || saTodayKey());
}

export function classifyToggleAdd(status, body = {}) {
  const msg = String(body.detail || body.message || body.error || "").toLowerCase();
  if (status >= 200 && status < 300) {
    return body.success === true ? "success" : "failure";
  }
  return msg.includes("already") ? "alreadyPresent" : "failure";
}

export function classifyToggleRemove(status, body = {}) {
  const msg = String(body.detail || body.message || body.error || "").toLowerCase();
  if (status >= 200 && status < 300) {
    return body.success === true ? "success" : "failure";
  }
  if (
    msg.includes("not found") ||
    msg.includes("not in") ||
    msg.includes("not checked in") ||
    msg.includes("no longer")
  ) {
    return "alreadyAbsent";
  }
  return "failure";
}

export function hasStatus(status) {
  return status !== "failure";
}

function firstValue(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return value;
    }
  }
  return "";
}

function findPersonForEntry(entry, peopleById) {
  if (!entry || !peopleById || typeof peopleById.get !== "function") return null;
  const keys = [
    entry.person_id,
    entry.mongo_person_id,
    entry.personId,
    entry._id,
    entry.id,
  ];
  for (const key of keys) {
    if (!key) continue;
    const match = peopleById.get(key);
    if (match) return match;
  }
  const email = String(entry.email || entry.Email || entry.person_email || "")
    .toLowerCase()
    .trim();
  if (!email) return null;
  if (peopleById.get(email)) return peopleById.get(email);
  for (const person of peopleById.values()) {
    if (String(person?.email || "").toLowerCase().trim() === email) return person;
  }
  return null;
}

function findNewPersonForEntry(entry, newPeople, newPeopleById) {
  if (!entry || !newPeopleById) return null;
  const keys = [
    entry.person_id,
    entry.mongo_person_id,
    entry.personId,
    entry._id,
    entry.id,
  ];
  for (const key of keys) {
    if (!key) continue;
    const match = newPeopleById.get(key);
    if (match) return match;
  }
  const email = String(entry.email || entry.Email || entry.person_email || "")
    .toLowerCase()
    .trim();
  if (!email) return null;
  if (newPeopleById.get(email)) return newPeopleById.get(email);
  for (const person of newPeople || []) {
    if (String(person?.email || "").toLowerCase().trim() === email) return person;
  }
  return null;
}

export function mergeFreshPersonData(entry, person, newPerson) {
  const source = entry || {};
  const fp = person || {};
  const np = newPerson || {};
  const resolvedId = firstValue(
    source.person_id,
    source.mongo_person_id,
    fp.person_id,
    fp._id,
    source.id,
    source._id,
  );
  const name = firstValue(fp.name, np.name, source.name);
  const surname = firstValue(fp.surname, np.surname, source.surname);
  const fullName =
    firstValue(source.full_name, np.full_name, fp.fullName) ||
    `${name} ${surname}`.trim();
  return {
    ...source,
    ...np,
    ...fp,
    name,
    surname,
    full_name: fullName,
    fullName,
    email: firstValue(fp.email, np.email, source.email, source.Email, source.person_email),
    phone: firstValue(fp.phone, np.phone, source.phone, source.Number, source.number),
    leader1: firstValue(
      fp.leader1,
      source.leader1,
      source.leader_at_1,
      source["Leader @1"],
      source["Leader at 1"],
    ),
    leader12: firstValue(
      fp.leader12,
      source.leader12,
      source.leader_at_12,
      source["Leader @12"],
      source["Leader at 12"],
    ),
    leader144: firstValue(
      fp.leader144,
      source.leader144,
      source.leader_at_144,
      source["Leader @144"],
      source["Leader at 144"],
    ),
    gender: firstValue(fp.gender, np.gender, source.gender, source.Gender),
    invitedBy: firstValue(
      fp.invitedBy,
      np.invitedBy,
      np.invited_by,
      source.invitedBy,
      source.invited_by,
      source.InvitedBy,
    ),
    id: resolvedId || source.id || source._id,
    _id: resolvedId || source._id || source.id,
  };
}

export function newPeopleFromPresent(presentAttendees, peopleById, newSet, todayKey, newPeople) {
  if (!Array.isArray(presentAttendees)) return [];
  const tk = todayKey || saTodayKey();
  const newPeopleList = Array.isArray(newPeople) ? newPeople : [];
  const newPeopleById = new Map();
  newPeopleList.forEach((person) => {
    [person?.person_id, person?.mongo_id, person?._id, person?.id].forEach((key) => {
      if (key) newPeopleById.set(key, person);
    });
    const email = String(person?.email || "").toLowerCase().trim();
    if (email) newPeopleById.set(email, person);
  });
  return presentAttendees
    .map((entry) =>
      mergeFreshPersonData(
        entry,
        findPersonForEntry(entry, peopleById),
        findNewPersonForEntry(entry, newPeopleList, newPeopleById),
      ),
    )
    .filter((p) => (newSet ? isNewInSet(p, newSet) : isNewToday(p, tk)));
}

const IDENTITY_KEYS = [
  "id",
  "_id",
  "person_id",
  "Person_id",
  "personId",
  "mongo_id",
  "mongo_person_id",
  "mongoId",
];

function identityIds(entry) {
  if (!entry) return [];
  return IDENTITY_KEYS.map((key) => entry[key]).filter(
    (value) => value !== undefined && value !== null && String(value).trim() !== "",
  );
}

export function newIdentitySet(entries) {
  const ids = new Set();
  const emails = new Set();
  (Array.isArray(entries) ? entries : []).forEach((e) => {
    identityIds(e).forEach((id) => ids.add(String(id)));
    const email = String(e.email || e.Email || e.person_email || "").toLowerCase().trim();
    if (email) emails.add(email);
  });
  return { ids, emails };
}

export function isNewInSet(person, newSet) {
  if (!person || !newSet) return false;
  const matchedById = identityIds(person).some((id) => newSet.ids.has(String(id)));
  if (matchedById) return true;
  const email = String(person.email || person.Email || person.person_email || "")
    .toLowerCase()
    .trim();
  return Boolean(email && newSet.emails.has(email));
}