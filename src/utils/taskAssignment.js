const MISSING_LEADERS = new Set([
  "",
  "n/a",
  "na",
  "none",
  "null",
  "undefined",
  "unassigned",
  "not assigned",
  "not assigned yet",
  "no leader assigned",
]);

// The People screen is the source of truth for hierarchy. When several leader
// fields are present, tasks go to the person's direct leader first, then to the
// next level up. Older code used "highest available leader", which is why
// tasks were landing under the wrong person.
const LEADER_LEVEL_PRIORITY = [12, 1, 144, 1728];

const cleanString = (value) => String(value ?? "").trim();
const normalizeKey = (value) =>
  cleanString(value).replace(/\s+/g, " ").toLowerCase();

const isMissingLeader = (value) =>
  MISSING_LEADERS.has(normalizeKey(value));

export const taskPersonName = (person) =>
  cleanString(
    person?.fullName ||
      person?.FullName ||
      person?.full_name ||
      `${cleanString(person?.Name || person?.name)} ${cleanString(person?.Surname || person?.surname)}`.trim() ||
      person?.Email ||
      person?.email ||
      "",
  );

export const taskPersonEmail = (person) =>
  cleanString(
    person?.Email || person?.email || person?.mail || "",
  ).toLowerCase();

export const taskPersonId = (person) =>
  cleanString(
    person?.person_id ||
      person?.personId ||
      person?.PersonId ||
      person?._id ||
      person?.id ||
      "",
  );

const flatLeaderFields = [
  { level: 12, keys: ["leader12", "leaderAt12", "leader_at_12", "Leader @12", "Leader at 12"] },
  { level: 1, keys: ["leader1", "leaderAt1", "leader_at_1", "Leader @1", "Leader at 1"] },
  { level: 144, keys: ["leader144", "leaderAt144", "leader_at_144", "Leader @144", "Leader at 144"] },
  { level: 1728, keys: ["leader1728", "leaderAt1728", "leader_at_1728", "Leader @1728", "Leader at 1728"] },
];

export const findTaskPerson = (people, identity = {}) => {
  const list = Array.isArray(people) ? people : [];
  const id = taskPersonId(identity);
  const email = taskPersonEmail(identity);
  const name = normalizeKey(
    identity.name || identity.fullName || taskPersonName(identity),
  );

  // 1. Person ID is the most reliable identifier
  if (id) {
    const byId = list.find((person) => taskPersonId(person) === id);
    if (byId) return byId;
  }
  
  // 2. If we have both email and name, require BOTH to match
  // This prevents email collisions where multiple people share the same email
  if (email && name && name !== "unknown") {
    const byEmailAndName = list.find((person) => {
      const personEmail = taskPersonEmail(person);
      const personName = normalizeKey(taskPersonName(person));
      return personEmail === email && personName === name;
    });
    if (byEmailAndName) return byEmailAndName;
  }
  
  // 3. If we only have email (no name), try email-only match
  // But warn if multiple people share that email
  if (email && (!name || name === "unknown")) {
    const emailMatches = list.filter(
      (person) => taskPersonEmail(person) === email,
    );
    if (emailMatches.length === 1) {
      return emailMatches[0];
    }
    // Multiple people with same email - can't safely match
    // Return null to force caller to provide more info
    if (emailMatches.length > 1) {
      console.warn(
        `Multiple people share email ${email}. Cannot safely match. ` +
        `Names: ${emailMatches.map((p) => taskPersonName(p)).join(", ")}`
      );
      return null;
    }
  }
  
  // 4. Fall back to name-only match
  if (name && name !== "unknown") {
    const nameMatches = list.filter(
      (person) => normalizeKey(taskPersonName(person)) === name,
    );
    if (nameMatches.length === 1) {
      return nameMatches[0];
    }
    // Multiple people with same name - return first but warn
    if (nameMatches.length > 1) {
      console.warn(
        `Multiple people share name "${name}". Returning first match.`,
      );
      return nameMatches[0];
    }
  }
  
  return null;
};

/**
 * Find a person by email AND name, requiring exact match on both.
 * Use this when you need to be certain you have the right person
 * and want to avoid email collisions.
 */
export const findTaskPersonStrict = (people, identity = {}) => {
  const list = Array.isArray(people) ? people : [];
  const email = taskPersonEmail(identity);
  const name = normalizeKey(
    identity.name || identity.fullName || taskPersonName(identity),
  );

  if (!email && !name) return null;

  // Require both email and name to match
  if (email && name && name !== "unknown") {
    return (
      list.find((person) => {
        const personEmail = taskPersonEmail(person);
        const personName = normalizeKey(taskPersonName(person));
        return personEmail === email && personName === name;
      }) || null
    );
  }

  // If only one is provided, fall back to regular matching
  return findTaskPerson(list, identity);
};

/**
 * Build lookup indexes from a people list so matching is O(1) instead of
 * scanning the whole directory for every task. Without this, rendering the
 * task list scans ~17k people per task and freezes the page.
 *
 * @param {Array} people
 * @returns {{byId: Map, byEmail: Map, byName: Map}}
 */
export const buildPersonIndex = (people = []) => {
  const list = Array.isArray(people) ? people : [];
  const byId = new Map();
  const byEmail = new Map();
  const byName = new Map();

  for (const person of list) {
    if (!person) continue;
    const id = taskPersonId(person);
    const email = taskPersonEmail(person);
    const name = normalizeKey(taskPersonName(person));

    if (id && !byId.has(id)) byId.set(id, person);
    if (email) {
      if (!byEmail.has(email)) byEmail.set(email, []);
      byEmail.get(email).push(person);
    }
    if (name && name !== "unknown") {
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(person);
    }
  }

  return { byId, byEmail, byName };
};

/** O(1) version of findTaskPerson that uses a prebuilt index. */
export const findTaskPersonInIndex = (index, identity = {}) => {
  if (!index) return null;
  const id = taskPersonId(identity);
  const email = taskPersonEmail(identity);
  const name = normalizeKey(
    identity.name || identity.fullName || taskPersonName(identity),
  );

  if (id && index.byId.has(id)) return index.byId.get(id);

  if (email && name && name !== "unknown") {
    const candidates = index.byEmail.get(email) || [];
    const match = candidates.find(
      (person) => normalizeKey(taskPersonName(person)) === name,
    );
    if (match) return match;
  }

  if (email && (!name || name === "unknown")) {
    const candidates = index.byEmail.get(email) || [];
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) return null; // ambiguous email — don't guess
  }

  if (name && name !== "unknown") {
    const candidates = index.byName.get(name) || [];
    if (candidates.length >= 1) return candidates[0];
  }

  return null;
};

/** Read the shared people caches used across the app without mutating them. */
export const getTaskPeopleDirectory = (extraSources = []) => {
  if (typeof window === "undefined") return [];

  const sources = [
    window.globalPeopleCache,
    window.dailyTasksPeopleCache,
    ...(Array.isArray(extraSources) ? extraSources : [extraSources]),
  ];
  const people = [];
  const seen = new Set();

  sources.forEach((source) => {
    const list = Array.isArray(source)
      ? source
      : Array.isArray(source?.data)
        ? source.data
        : Array.isArray(source?.people)
          ? source.people
          : Array.isArray(source?.cached_data)
            ? source.cached_data
            : [];

    list.forEach((person) => {
      if (!person) return;
      const key =
        taskPersonId(person) ||
        taskPersonEmail(person) ||
        normalizeKey(taskPersonName(person));
      if (!key || seen.has(key)) return;
      seen.add(key);
      people.push(person);
    });
  });

  return people;
};

/** Resolve the leader someone is actually under, using the People directory.
 *  Pass `index` (from buildPersonIndex) for O(1) leader-record lookups. */
export const resolveLeaderForTask = (person, people = [], index = null) => {
  if (!person) return null;

  const entries = [];

  if (Array.isArray(person.leaders)) {
    person.leaders.forEach((leader) => {
      const level = Number(
        leader?.level ??
          leader?.Level ??
          leader?.leader_level ??
          leader?.leaderLevel ??
          0,
      );
      const name = cleanString(
        leader?.name ||
          leader?.full_name ||
          leader?.leader_name ||
          leader?.leaderName ||
          "",
      );
      if (!isMissingLeader(name)) {
        entries.push({
          level,
          name,
          email: taskPersonEmail(leader),
          id: taskPersonId(leader),
        });
      }
    });
  }

  flatLeaderFields.forEach(({ level, keys }) => {
    const raw = keys
      .map((key) => person[key])
      .find((value) => !isMissingLeader(value));
    if (!isMissingLeader(raw)) {
      entries.push({ level, name: cleanString(raw), email: "", id: "" });
    }
  });

  if (entries.length === 0) return null;

  const priority = (level) => {
    const index = LEADER_LEVEL_PRIORITY.indexOf(level);
    return index === -1 ? LEADER_LEVEL_PRIORITY.length + 1 : index;
  };
  entries.sort(
    (left, right) =>
      priority(left.level) - priority(right.level) || right.level - left.level,
  );

  const leader = entries[0];
  const record = index
    ? findTaskPersonInIndex(index, leader)
    : findTaskPerson(people, leader);

  return {
    name: record ? taskPersonName(record) : leader.name,
    email: record ? taskPersonEmail(record) : leader.email || "",
    id: record ? taskPersonId(record) : leader.id || "",
    level: leader.level,
    record,
  };
};
