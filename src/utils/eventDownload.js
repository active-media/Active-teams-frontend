/**
 * Shared event-data loader for attendance exports.
 *
 * The Events list rows are summaries. Historically the download buttons
 * fetched `/events/:id` and tried to export from that response, but that
 * endpoint does not reliably include the attendee roster, so both downloads
 * silently produced no rows. Capture Attendance works because it loads the
 * roster from `/events/:id/persistent-attendees`. This helper merges that same
 * roster into the full event before the rows are normalized.
 */
export const fetchEventWithAttendees = async (
  authFetch,
  backendUrl,
  event,
) => {
  if (!event) return event;

  const rawId = event.event_id || event._id || event.id;
  if (!rawId) return event;

  const eventId = String(rawId).includes("_")
    ? String(rawId).split("_")[0]
    : String(rawId);

  let fullEvent = event;
  try {
    const res = await authFetch(`${backendUrl}/events/${encodeURIComponent(eventId)}`);
    if (res && res.ok) {
      fullEvent = (await res.json()) || event;
    }
  } catch (err) {
    console.error("Failed to fetch full event:", err);
  }

  try {
    const params = new URLSearchParams({
      event_name:
        fullEvent.eventName ||
        fullEvent.event_name ||
        fullEvent["Event Name"] ||
        event.eventName ||
        "",
      session_id: fullEvent.session_id || event.session_id || "",
      event_leader:
        fullEvent.eventLeaderName ||
        fullEvent.eventLeader ||
        fullEvent.Leader ||
        "",
      leader_at_12: fullEvent.leader12 || fullEvent["Leader @12"] || "",
      event_type:
        fullEvent.eventType || fullEvent.event_type || event.eventType || "",
    });

    const rosterRes = await authFetch(
      `${backendUrl}/events/${encodeURIComponent(eventId)}/persistent-attendees?${params.toString()}`,
    );
    if (rosterRes && rosterRes.ok) {
      const roster = await rosterRes.json();
      if (roster && typeof roster === "object") {
        const dateKey = fullEvent.date || event.date;
        const attendance = { ...(fullEvent.attendance || {}) };
        const attendees = Array.isArray(roster.attendees) ? roster.attendees : [];

        if (dateKey) {
          attendance[dateKey] = {
            ...(attendance[dateKey] || {}),
            attendees,
          };
        }

        fullEvent = {
          ...fullEvent,
          persistent_attendees:
            roster.persistent_attendees || fullEvent.persistent_attendees || [],
          attendees,
          attendance,
        };
      }
    }
  } catch (err) {
    console.error("Failed to fetch event attendee roster:", err);
  }

  return fullEvent;
};
