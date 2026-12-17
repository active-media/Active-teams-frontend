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

  if (id) {
    const byId = list.find((person) => taskPersonId(person) === id);
    if (byId) return byId;
  }
  if (email) {
    const byEmail = list.find((person) => taskPersonEmail(person) === email);
    if (byEmail) return byEmail;
  }
  if (name && name !== "unknown") {
    return (
      list.find((person) => normalizeKey(taskPersonName(person)) === name) ||
      null
    );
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

/** Resolve the leader someone is actually under, using the People directory. */
export const resolveLeaderForTask = (person, people = []) => {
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
  const record = findTaskPerson(people, leader);

  return {
    name: record ? taskPersonName(record) : leader.name,
    email: record ? taskPersonEmail(record) : leader.email || "",
    id: record ? taskPersonId(record) : leader.id || "",
    level: leader.level,
    record,
  };
};
