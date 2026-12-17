export const getSpecialTaskLabel = (task) => {
  const sourceDisplay = String(task?.source_display || "").trim();
  return sourceDisplay && sourceDisplay.toLowerCase() !== "manual"
    ? sourceDisplay
    : "";
};

export const mergeTaskResults = (...taskGroups) => {
  const merged = new Map();
  let unkeyedTaskCount = 0;

  taskGroups.flat().forEach((task) => {
    const taskId = task?._id || task?.id || task?.task_id;
    const key = taskId ? String(taskId) : `unkeyed-${unkeyedTaskCount++}`;
    const existing = merged.get(key);

    merged.set(
      key,
      existing
        ? {
            ...existing,
            // Empty values from one endpoint must not erase identity fields
            // supplied by the other (e.g. assignee email or id).
            ...Object.fromEntries(
              Object.entries(task).filter(
                ([, value]) => value !== "" && value !== null && value !== undefined,
              ),
            ),
            source_display:
              getSpecialTaskLabel(task) ||
              getSpecialTaskLabel(existing) ||
              task.source_display ||
              existing.source_display,
          }
        : task,
    );
  });

  return Array.from(merged.values()).sort(
    (left, right) =>
      new Date(right.followup_date || right.date || 0) -
      new Date(left.followup_date || left.date || 0),
  );
};
