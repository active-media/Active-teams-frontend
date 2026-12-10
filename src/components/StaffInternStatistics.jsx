import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Typography,
  Button,
  TextField,
  Chip,
  Alert,
  LinearProgress,
  Grid,
  MenuItem,
  Pagination,
  InputAdornment,
  Paper,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControlLabel,
  Radio,
  RadioGroup,
} from "@mui/material";
import { Search, Download } from "@mui/icons-material";
import { useTheme } from "@mui/material/styles";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import {
  canAccessStaffIntern,
  canManageStaffInternTargets,
  splitPeopleByClassification,
  buildTargetsByPerson,
  combineClassificationAndTargets,
  computeTargetVsActual,
  buildTargetExport,
  validateTargetPayload,
  toNonNegativeInt,
  SERVICES,
  SERVICE_LABELS,
  filterGlobalServiceEvents,
  getCurrentWeekDateRange,
  getServiceForDate,
  getWeekIdentifierForDate,
} from "../utils/staffIntern";

const targetKey = (pid, service) => `${pid}:${service}`;

const COLORS = {
  light: {
    surface: "#f8f9fa",
    card: "#ffffff",
    cardHover: "#f3f4f6",
    border: "#e5e7eb",
    fg: "#1a1a24",
    muted: "#6b7280",
    primary: "#6366f1",
    primaryFg: "#ffffff",
    primaryBorder: "#818cf8",
    teal: "#14b8a6",
    inputBg: "#f9fafb",
  },
  dark: {
    surface: "#111827",
    card: "#1e1e1e",
    cardHover: "#2d2d2d",
    border: "#374151",
    fg: "#f9fafb",
    muted: "#9ca3af",
    primary: "#6366f1",
    primaryFg: "#ffffff",
    primaryBorder: "#818cf8",
    teal: "#14b8a6",
    inputBg: "#1f2937",
  },
};

const SI_CSS = `
.si-root{--si-surface:var(--si-surface-val);--si-card:var(--si-card-val);--si-card-hover:var(--si-card-hover-val);--si-border:var(--si-border-val);--si-fg:var(--si-fg-val);--si-muted:var(--si-muted-val);--si-primary:var(--si-primary-val);--si-primary-fg:var(--si-primary-fg-val);--si-primary-border:var(--si-primary-border-val);--si-teal:var(--si-teal-val);--si-input-bg:var(--si-input-bg-val);color:var(--si-fg);box-sizing:border-box}
.si-root *{box-sizing:border-box}
.si-heading-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:16px}
.si-actions{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.si-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px}
.si-search{flex:1 1 260px;max-width:420px}
.si-list{display:flex;flex-direction:column;gap:12px}
.si-row{display:flex;align-items:center;gap:16px;border-radius:8px;border:1px solid var(--si-border);background:var(--si-card);padding:16px 20px;transition:background .15s}
.si-row:hover{background:var(--si-card-hover)}
.si-avatar{width:42px;height:42px;flex-shrink:0;border-radius:50%;background:var(--si-border);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:600;color:var(--si-fg);text-transform:uppercase}
.si-row-body{min-width:0;flex:1}
.si-row-name{font-size:15px;font-weight:600;color:var(--si-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.si-row-sub{margin-top:3px;font-size:13px;color:var(--si-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.si-row-actions{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}
.si-empty{border-radius:8px;border:1px solid var(--si-border);background:var(--si-card);padding:28px;text-align:center;font-size:14px;color:var(--si-muted)}
.si-marked-card{border-radius:8px;border:1px solid var(--si-border);background:var(--si-card);padding:18px}
.si-marked-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.si-name{font-size:15px;font-weight:600;color:var(--si-fg);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.si-pill{display:inline-flex;align-items:center;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:600;letter-spacing:.02em}
.si-pill--staff{background:rgba(99,102,241,.14);color:#6366f1;border:1px solid rgba(99,102,241,.35)}
.si-pill--intern{background:rgba(20,184,166,.14);color:#14b8a6;border:1px solid rgba(20,184,166,.35)}
.si-service-block{border:1px solid var(--si-border);border-radius:8px;padding:14px;background:var(--si-surface)}
.si-service-label{font-size:12px;font-weight:600;color:var(--si-muted);margin-bottom:10px;text-transform:uppercase;letter-spacing:.06em;display:flex;align-items:center;justify-content:space-between;gap:8px}
.si-service-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px}
.si-service-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;padding-top:12px;border-top:1px solid var(--si-border)}
.si-meta{font-size:13px;color:var(--si-muted)}
@media (max-width:768px){
  .si-row{flex-wrap:wrap}
  .si-row-actions{width:100%;margin-left:0;padding-top:10px;border-top:1px solid var(--si-border)}
  .si-service-fields{grid-template-columns:1fr}
}
`;

function OverviewStat({ label, value, caption }) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, boxShadow: 1, height: "100%" }}>
      <Typography variant="h5" fontWeight={600}>{value}</Typography>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      {caption && <Typography variant="caption" color="text.secondary">{caption}</Typography>}
    </Paper>
  );
}

/**
 * Staff & Intern Statistics.
 *
 * Only `admin` and `leader@12` may view/edit. Lists all people, lets the user
 * classify each as Staff or Intern (stored on the People document) and set a
 * per-week Friday/Sunday service target + actual (stored in the backend
 * `service_targets` table). Actuals can be refreshed from a selected global
 * service session. Each service target is automatically marked
 * met/not-met and locked once the service day has passed; admins / leader@12
 * can close or reopen it. Current targets and actuals can be downloaded as XLSX.
 */
export default function StaffInternStatistics({ authFetch, currentUser, backendUrl }) {
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [targetError, setTargetError] = useState(null);
  const [marked, setMarked] = useState({});
  const [targetsByPerson, setTargetsByPerson] = useState({});
  const [week, setWeek] = useState("");
  const [services, setServices] = useState({});
  const [eventRange, setEventRange] = useState(getCurrentWeekDateRange);
  const [globalServiceEvents, setGlobalServiceEvents] = useState([]);
  const [globalEventsLoading, setGlobalEventsLoading] = useState(false);
  const [globalEventsError, setGlobalEventsError] = useState(null);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [savingTarget, setSavingTarget] = useState({});
  const [closeDialog, setCloseDialog] = useState(null);
  const [closeMetChoice, setCloseMetChoice] = useState(true);
  const [resettingTarget, setResettingTarget] = useState({});
  const globalEventsRequest = useRef(0);

  const authorized = canAccessStaffIntern(currentUser);
  const canManageTargets = canManageStaffInternTargets(currentUser);
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === "dark";
  const colors = isDarkMode ? COLORS.dark : COLORS.light;
  const ROWS_PER_PAGE = 25;

  const fetchPeopleList = useCallback(async () => {
    // Load only Users (app accounts), not the whole People table.
    const res = await authFetch(`${backendUrl}/staff-intern/people`);
    if (!res.ok) {
      let detail = "Failed to fetch users";
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch {
        /* ignore */
      }
      throw new Error(detail);
    }
    const data = await res.json();
    return data?.people || [];
  }, [authFetch, backendUrl]);

  const loadTargets = useCallback(async (selectedEvent = null) => {
    try {
      const params = new URLSearchParams();
      if (selectedEvent) {
        const eventDate = selectedEvent.date || selectedEvent.session_date;
        const actualsService = getServiceForDate(eventDate);
        const weekIdentifier = getWeekIdentifierForDate(eventDate);
        if (!actualsService || !weekIdentifier) {
          throw new Error("The selected event is not a Friday or Sunday service.");
        }
        params.set("week", weekIdentifier);
        params.set("session_id", selectedEvent.session_id);
        params.set("actuals_service", actualsService);
      }
      const query = params.toString();
      const res = await authFetch(
        `${backendUrl}/staff-intern/targets${query ? `?${query}` : ""}`,
      );
      if (!res.ok) {
        let detail = "Failed to load staff/intern targets";
        try {
          const response = await res.json();
          detail = response.detail || detail;
        } catch { /* ignore */ }
        throw new Error(detail);
      }
      const data = await res.json();
      setWeek(data.week_identifier || "");
      setServices(data.services || {});
      setTargetsByPerson(buildTargetsByPerson(data.targets || []));
      setTargetError(null);
    } catch (err) {
      setTargetError(err.message || "Failed to load staff/intern targets");
    }
  }, [authFetch, backendUrl]);

  const loadGlobalServiceEvents = useCallback(async () => {
    const requestId = globalEventsRequest.current + 1;
    globalEventsRequest.current = requestId;
    if (!authorized) {
      setGlobalEventsLoading(false);
      return;
    }
    const { start, end } = eventRange;
    if (!start || !end || end < start) {
      setGlobalServiceEvents([]);
      setGlobalEventsError(
        start && end ? "The end date must be on or after the start date." : null,
      );
      setGlobalEventsLoading(false);
      return;
    }

    setGlobalEventsLoading(true);
    setGlobalEventsError(null);
    try {
      const params = new URLSearchParams({
        start_date: start,
        end_date: end,
        is_global: "true",
        limit: "500",
      });
      const res = await authFetch(
        `${backendUrl}/events/eventsdata?${params.toString()}`,
      );
      if (!res.ok) {
        let detail = "Failed to load global services";
        try {
          const response = await res.json();
          detail = response.detail || detail;
        } catch { /* ignore */ }
        throw new Error(detail);
      }
      const data = await res.json();
      if (globalEventsRequest.current !== requestId) return;
      setGlobalServiceEvents(
        filterGlobalServiceEvents(data.events || [], start, end),
      );
    } catch (err) {
      if (globalEventsRequest.current !== requestId) return;
      setGlobalServiceEvents([]);
      setGlobalEventsError(err.message || "Failed to load global services");
    } finally {
      if (globalEventsRequest.current === requestId) {
        setGlobalEventsLoading(false);
      }
    }
  }, [authFetch, authorized, backendUrl, eventRange]);

  const fetchAll = useCallback(async () => {
    if (!authorized) return;
    try {
      setLoading(true);
      setError(null);
      // Load people and targets in parallel (independent requests).
      const [list] = await Promise.all([fetchPeopleList(), loadTargets()]);
      const initial = {};
      (list || []).forEach((p) => {
        const pid = p._id || p.id;
        if (pid && p.staffStatus && p.staffStatus !== "none") {
          initial[pid] = { type: p.staffStatus, saving: false };
        }
      });
      setMarked(initial);
      setPeople(list || []);
    } catch (err) {
      setError(err.message || "Failed to load people");
    } finally {
      setLoading(false);
    }
  }, [authorized, fetchPeopleList, loadTargets]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    loadGlobalServiceEvents();
  }, [loadGlobalServiceEvents]);

  const handleEventRangeChange = (field, value) => {
    setEventRange((previous) => ({ ...previous, [field]: value }));
    if (selectedSessionId) {
      setSelectedSessionId("");
      loadTargets();
    }
  };

  const handleGlobalServiceChange = (sessionId) => {
    setSelectedSessionId(sessionId);
    const selectedEvent = globalServiceEvents.find(
      (event) => event.session_id === sessionId,
    );
    loadTargets(selectedEvent || null);
  };

  const mergeTarget = useCallback((pid, service, row) => {
    if (!row) return;
    setTargetsByPerson((prev) => ({
      ...prev,
      [pid]: {
        ...(prev[pid] || {}),
        [service]: {
          id: row.id ?? null,
          target: toNonNegativeInt(row.target),
          actual: toNonNegativeInt(row.actual),
          met: Boolean(row.met),
          closed: Boolean(row.closed),
          closedAt: row.closed_at ?? null,
          closedBy: row.closed_by ?? null,
        },
      },
    }));
  }, []);

  // ── classification ────────────────────────────────────────────────────────
  const persistClassification = useCallback(
    async (pid, type) => {
      if (!pid) return;
      setMarked((m) => ({ ...m, [pid]: { type, saving: true } }));
      try {
        const res = await authFetch(`${backendUrl}/people/${pid}/staff-intern`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ staffStatus: type }),
        });
        if (!res.ok) {
          let detail = "Failed to save";
          try { detail = (await res.json()).detail || detail; } catch { /* ignore */ }
          throw new Error(detail);
        }
        setMarked((m) => ({ ...m, [pid]: { type, saving: false } }));
      } catch (err) {
        toast.error(err.message || "Failed to save classification");
        setMarked((m) => {
          const c = { ...m };
          if (type === "none") delete c[pid];
          else c[pid] = { type, saving: false };
          return c;
        });
      }
    },
    [authFetch, backendUrl],
  );

  const mark = useCallback((pid, type) => persistClassification(pid, type), [persistClassification]);
  const unmark = useCallback((pid) => persistClassification(pid, "none"), [persistClassification]);

  // ── targets ───────────────────────────────────────────────────────────────
  const setTargetField = (pid, service, field, value) =>
    setTargetsByPerson((prev) => {
      const cur = prev[pid]?.[service] || { target: 0, actual: 0, met: false, closed: false };
      return {
        ...prev,
        [pid]: { ...(prev[pid] || {}), [service]: { ...cur, [field]: toNonNegativeInt(value) } },
      };
    });

  const saveTarget = useCallback(
    async (pid, service) => {
      const entry = targetsByPerson[pid]?.[service] || { target: 0, actual: 0 };
      const payload = { service, target: entry.target, actual: entry.actual, week_identifier: week || undefined };
      const { valid, errors } = validateTargetPayload(payload);
      if (!valid) {
        toast.error(errors[0] || "Targets and actuals must be non-negative whole numbers");
        return;
      }
      const key = targetKey(pid, service);
      setSavingTarget((s) => ({ ...s, [key]: true }));
      try {
        const res = await authFetch(`${backendUrl}/staff-intern/targets/${pid}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.status === 409) {
          toast.error("This target is closed. Reopen it before editing.");
          return;
        }
        if (!res.ok) {
          let detail = "Failed to save target";
          try { detail = (await res.json()).detail || detail; } catch { /* ignore */ }
          throw new Error(detail);
        }
        const data = await res.json();
        mergeTarget(pid, service, data.target);
        toast.success("Saved");
      } catch (err) {
        toast.error(err.message || "Failed to save target");
      } finally {
        setSavingTarget((s) => ({ ...s, [key]: false }));
      }
    },
    [authFetch, backendUrl, targetsByPerson, week, mergeTarget],
  );

  const closeTarget = useCallback(
    async (pid, service, met) => {
      try {
        const res = await authFetch(`${backendUrl}/staff-intern/targets/${pid}/close`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ service, week_identifier: week || undefined, met }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Failed to close");
        const data = await res.json();
        mergeTarget(pid, service, data.target);
        toast.success("Target closed");
      } catch (err) {
        toast.error(err.message || "Failed to close target");
      }
    },
    [authFetch, backendUrl, week, mergeTarget],
  );

  const openCloseDialog = useCallback(
    (pid, service) => {
      const entry = targetsByPerson[pid]?.[service] || { target: 0, actual: 0 };
      const computed = toNonNegativeInt(entry.actual) >= toNonNegativeInt(entry.target);
      setCloseMetChoice(computed);
      setCloseDialog({ pid, service });
    },
    [targetsByPerson],
  );

  const confirmClose = useCallback(async () => {
    if (!closeDialog) return;
    const { pid, service } = closeDialog;
    setCloseDialog(null);
    await closeTarget(pid, service, closeMetChoice);
  }, [closeDialog, closeMetChoice, closeTarget]);

  const resetTarget = useCallback(
    async (pid, service) => {
      const key = targetKey(pid, service);
      setResettingTarget((s) => ({ ...s, [key]: true }));
      try {
        const params = new URLSearchParams({ service });
        if (week) params.set("week_identifier", week);
        const res = await authFetch(
          `${backendUrl}/staff-intern/targets/${pid}?${params.toString()}`,
          { method: "DELETE" },
        );
        if (!res.ok) {
          let detail = "Failed to reset target";
          try { detail = (await res.json()).detail || detail; } catch { /* ignore */ }
          throw new Error(detail);
        }
        setTargetsByPerson((prev) => {
          const next = { ...prev };
          const person = { ...(next[pid] || {}) };
          delete person[service];
          next[pid] = person;
          return next;
        });
        toast.success("Target reset");
      } catch (err) {
        toast.error(err.message || "Failed to reset target");
      } finally {
        setResettingTarget((s) => ({ ...s, [key]: false }));
      }
    },
    [authFetch, backendUrl, week],
  );


  const reopenTarget = useCallback(
    async (pid, service) => {
      try {
        const res = await authFetch(`${backendUrl}/staff-intern/targets/${pid}/reopen`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ service, week_identifier: week || undefined }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Failed to reopen");
        const data = await res.json();
        mergeTarget(pid, service, data.target);
        toast.success("Target reopened");
      } catch (err) {
        toast.error(err.message || "Failed to reopen target");
      }
    },
    [authFetch, backendUrl, week, mergeTarget],
  );

  // ── derived ───────────────────────────────────────────────────────────────
  const entries = useMemo(
    () => combineClassificationAndTargets(marked, targetsByPerson),
    [marked, targetsByPerson],
  );
  const { unmarked, staff, intern } = useMemo(
    () => splitPeopleByClassification(people, marked),
    [people, marked],
  );
  const totals = useMemo(() => computeTargetVsActual(entries), [entries]);
  const markedCount = Object.keys(entries).length;

  const peopleById = useMemo(
    () => Object.fromEntries(people.map((p) => [p._id || p.id, p])),
    [people],
  );

  const searchTerm = search.trim().toLowerCase();
  const filteredUnmarked = useMemo(() => {
    if (!searchTerm) return unmarked;
    return unmarked.filter((p) => {
      const haystack = [p.Name || p.name, p.Surname || p.surname, p.Email || p.email]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(searchTerm);
    });
  }, [unmarked, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredUnmarked.length / ROWS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * ROWS_PER_PAGE;
  const pagedUnmarked = filteredUnmarked.slice(pageStart, pageStart + ROWS_PER_PAGE);
  const handleDownload = useCallback(() => {
    try {
      const { summary, detail } = buildTargetExport(entries, peopleById, services, week);
      if (summary.length === 0 && detail.length === 0) {
        toast.info("No target data to download yet.");
        return;
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), "Summary");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail), "Detail");
      XLSX.writeFile(wb, `staff-intern-${week || "current-week"}.xlsx`);
      toast.success("Downloaded staff & intern targets");
    } catch (err) {
      toast.error(err.message || "Failed to build Excel file");
    }
  }, [entries, peopleById, services, week]);

  if (!authorized) return null;

   const filterFieldSx = {
  "& .MuiOutlinedInput-root": {
    height: 50,
    boxSizing: "border-box",
  },
  "& .MuiOutlinedInput-input": {
    boxSizing: "border-box",
    height: "100%",
    padding: "0 14px",
    display: "flex",
    alignItems: "center",
  },
  "& .MuiSelect-select": {
    minHeight: "unset",
    height: "100%",
    display: "flex",
    alignItems: "center",
    padding: "0 32px 0 14px",
  },
};

  return (
    <Box
      className="si-root"
      data-testid="staff-intern-section"
      style={{
        "--si-surface-val": colors.surface,
        "--si-card-val": colors.card,
        "--si-card-hover-val": colors.cardHover,
        "--si-border-val": colors.border,
        "--si-fg-val": colors.fg,
        "--si-muted-val": colors.muted,
        "--si-primary-val": colors.primary,
        "--si-primary-fg-val": colors.primaryFg,
        "--si-primary-border-val": colors.primaryBorder,
        "--si-teal-val": colors.teal,
        "--si-input-bg-val": colors.inputBg,
      }}
    >
      <style>{SI_CSS}</style>

      <div className="si-heading-row">
        <Typography variant="h6" component="h2" fontWeight={600}>
          Staff &amp; Intern Statistics
        </Typography>
        <div className="si-actions">
          {week && (
            <Chip size="small" label={`Week ${week}`} data-testid="staff-intern-week" />
          )}
          <Button
            type="button"
            size="small"
            variant="outlined"
            startIcon={<Download />}
            onClick={handleDownload}
            disabled={loading}
            data-testid="download-xlsx"
            sx={{ textTransform: "none" }}
          >
            Download XLSX
          </Button>
        </div>
      </div>

  

<Box
  display="flex"
  alignItems="center"
  gap={1}
  flexWrap="wrap"
  mb={2}
  data-testid="staff-intern-global-service-filter"
>
  <TextField
    type="date"
    label="Services from"
    InputLabelProps={{ shrink: true }}
    value={eventRange.start}
    onChange={(e) => handleEventRangeChange("start", e.target.value)}
    inputProps={{ "data-testid": "global-service-start" }}
    sx={filterFieldSx}
  />
  <TextField
    type="date"
    label="Services to"
    InputLabelProps={{ shrink: true }}
    value={eventRange.end}
    onChange={(e) => handleEventRangeChange("end", e.target.value)}
    inputProps={{ "data-testid": "global-service-end" }}
    sx={filterFieldSx}
  />
  <TextField
    select
    label="Global service"
    value={selectedSessionId}
    onChange={(e) => handleGlobalServiceChange(e.target.value)}
    disabled={globalEventsLoading || globalServiceEvents.length === 0}
    inputProps={{ "data-testid": "global-service-select" }}
    sx={{ ...filterFieldSx, minWidth: 260 }}
  >
   <MenuItem value="">
      {globalEventsLoading ? "Loading services..." : "Select a service"}
    </MenuItem>
    {globalServiceEvents.map((event) => {
      const date = event.date || event.session_date;
      const service = getServiceForDate(date);
      return (
        <MenuItem key={event.session_id} value={event.session_id}>
          {`${date} - ${SERVICE_LABELS[service]} - ${event.eventName || "Global event"}`}
        </MenuItem>
      );
    })}
  </TextField>
</Box>

      {globalEventsLoading && <LinearProgress sx={{ mb: 2 }} />}
      {globalEventsError && (
        <Alert severity="error" sx={{ mb: 2 }} data-testid="global-service-error">
          {globalEventsError}
        </Alert>
      )}
      {!globalEventsLoading && !globalEventsError && globalServiceEvents.length === 0 && (
        <Alert severity="info" sx={{ mb: 2 }} data-testid="global-service-empty">
          No Friday or Sunday global services were found in this date range.
        </Alert>
      )}

      {/* Upcoming services */}
      {Object.keys(services).length > 0 && (
        <div className="si-actions" style={{ marginBottom: 20 }} data-testid="staff-intern-services">
          {Object.entries(services).map(([key, s]) => (
            <Chip
              key={key}
              size="small"
              color={s.passed ? "default" : "primary"}
              variant={s.passed ? "outlined" : "filled"}
              label={`${s.label || key}: ${s.date}${s.event?.event_name ? ` — ${s.event.event_name}` : ""}${s.passed ? " (closed)" : " (upcoming)"}`}
            />
          ))}
        </div>
      )}

      {/* {loading && <LinearProgress sx={{ mb: 2 }} />} */}
      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button size="small" onClick={fetchAll}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      {targetError && (
        <Alert severity="error" sx={{ mb: 2 }} data-testid="staff-intern-target-error">
          {targetError}
        </Alert>
      )}
      
      {!loading && people.length === 0 && !error ? (
        <div className="si-empty" data-testid="staff-intern-empty">
          No people found.
        </div>
      ) : (
        <Box>
          <Grid container spacing={1.5} mb={2.5}>
            <Grid item xs={6} sm={3}>
              <OverviewStat label="Unmarked" value={unmarked.length} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <OverviewStat label="Staff" value={staff.length} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <OverviewStat label="Interns" value={intern.length} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <OverviewStat
                label="Weekly Actual / Target"
                value={`${totals.friday.actual + totals.sunday.actual} / ${totals.friday.target + totals.sunday.target}`}
              />
            </Grid>
          </Grid>
{/* ── Marked Staff / Intern group ── */}
          <div className="si-toolbar">
            <Typography variant="subtitle1" component="h3" fontWeight={600}>
              Staff &amp; Intern Group ({markedCount} — {staff.length} staff, {intern.length} intern)
            </Typography>
          </div>
          {markedCount === 0 ? (
            <div className="si-empty" style={{ marginBottom: 28 }}>
              No one marked yet. Use “Mark as Staff” or “Mark as Intern” above.
            </div>
          ) : (
            <div className="si-list" style={{ marginBottom: 28 }}>
              {[...staff, ...intern].map((p) => {
                const pid = p._id || p.id;
                const m = marked[pid];
                const displayName =
                  [p.Name || p.name, p.Surname || p.surname].filter(Boolean).join(" ") ||
                  "Unknown";
                return (
                  <div className="si-marked-card" key={pid} data-testid={`marked-${pid}`}>
                    <div className="si-marked-top">
                      <div className="si-name">
                        <span
                          className="si-avatar"
                          style={{ width: 32, height: 32, fontSize: 13 }}
                        >
                          {displayName.charAt(0)}
                        </span>
                        {displayName}
                        <span className={`si-pill si-pill--${m.type}`}>
                          {m.type === "staff" ? "Staff" : "Intern"}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="small"
                        variant="outlined"
                        color="error"
                        onClick={() => unmark(pid)}
                        sx={{ textTransform: "none" }}
                      >
                        Unmark
                      </Button>
                    </div>
                    <Grid container spacing={1.5}>
                      {SERVICES.map((service) => {
                        const s = targetsByPerson[pid]?.[service] || {
                          target: 0,
                          actual: 0,
                          met: false,
                          closed: false,
                        };
                        const saving = savingTarget[targetKey(pid, service)];
                        const resetting = resettingTarget[targetKey(pid, service)];
                        const targetSaved = Boolean(s.id);
                        const targetValue = toNonNegativeInt(s.target);
                        const actualValue = toNonNegativeInt(s.actual);
                        // Once a target has been saved only admins / super admins may edit it.
                        const editable = canManageTargets || !targetSaved;
                        const targetLocked = s.closed || !editable;
                        const actualLocked = s.closed || !editable || !targetSaved || targetValue <= 0;
                        return (
                          <Grid item xs={12} md={6} key={service}>
                            <div className="si-service-block">
                              <div className="si-service-label">
                                <span>{SERVICE_LABELS[service]}</span>
                                {/* {s.closed && (
                                  <Chip
                                    size="small"
                                    color={s.met ? "success" : "error"}
                                    label={s.met ? "Met" : "Not met"}
                                    data-testid={`met-${pid}-${service}`}
                                  />
                                )} */}
                              </div>
                              <div className="si-service-fields">
                                <TextField
                                  size="small"
                                  label="Target"
                                  type="number"
                                  value={s.target}
                                  disabled={targetLocked}
                                  helperText={
                                    targetSaved && !canManageTargets
                                      ? "Only admins can edit a saved target"
                                      : targetSaved
                                        ? "Target saved"
                                        : " "
                                  }
                                  inputProps={{ min: 0, step: 1 }}
                                  onChange={(e) =>
                                    setTargetField(pid, service, "target", e.target.value)
                                  }
                                  data-testid={`target-${pid}-${service}`}
                                />
                                <TextField
                                  size="small"
                                  label="Actual"
                                  type="number"
                                  value={s.actual}
                                  disabled={actualLocked}
                                  helperText={
                                    !s.closed && !targetSaved
                                      ? "Save the target first"
                                      : !s.closed && !canManageTargets
                                        ? "Only admins can edit a saved target"
                                        : " "
                                  }
                                  inputProps={{ min: 0, step: 1 }}
                                  onChange={(e) =>
                                    setTargetField(pid, service, "actual", e.target.value)
                                  }
                                  data-testid={`actual-${pid}-${service}`}
                                />
                              </div>
                              <div className="si-service-actions">
                                {!s.closed ? (
                                  <>
                                    <Button
                                      type="button"
                                      size="small"
                                      variant="contained"
                                      disabled={
                                        saving || targetValue <= 0 || (targetSaved && !canManageTargets)
                                      }
                                      onClick={() => saveTarget(pid, service)}
                                      data-testid={`save-${pid}-${service}`}
                                      sx={{ textTransform: "none" }}
                                    >
                                      {saving ? "Saving…" : "Save"}
                                    </Button>
                                    <Button
                                      type="button"
                                      size="small"
                                      variant="outlined"
                                      disabled={
                                        resetting || !canManageTargets || (!targetSaved && targetValue <= 0)
                                      }
                                      onClick={() => resetTarget(pid, service)}
                                      data-testid={`reset-${pid}-${service}`}
                                      sx={{ textTransform: "none" }}
                                    >
                                      {resetting ? "Resetting…" : "Reset"}
                                    </Button>
                                    <Button
                                      type="button"
                                      size="small"
                                      variant="outlined"
                                      disabled={!targetSaved || !canManageTargets}
                                      onClick={() => openCloseDialog(pid, service)}
                                      data-testid={`close-${pid}-${service}`}
                                      sx={{ textTransform: "none" }}
                                    >
                                      Close
                                    </Button>
                                  </>
                                ) : (
                                  <></>
                                  // <Button
                                  //   type="button"
                                  //   size="small"
                                  //   variant="outlined"
                                  //   disabled={!canManageTargets}
                                  //   onClick={() => reopenTarget(pid, service)}
                                  //   data-testid={`reopen-${pid}-${service}`}
                                  //   sx={{ textTransform: "none" }}
                                  // >
                                  //   Reopen
                                  // </Button>
                                )}
                                <span className="si-meta" style={{ marginLeft: "auto" }}>
                                  {actualValue} / {targetValue}
                                </span>
                              </div>
                            </div>
                          </Grid>
                        );
                      })}
                    </Grid>
                  </div>
                );
              })}
            </div>
          )}
          {/* ── Unmarked people (main list) ── */}
          <div className="si-toolbar">
            <Typography variant="subtitle1" component="h3" fontWeight={600}>
              People ({unmarked.length} unmarked)
            </Typography>
          </div>
          <TextField
            size="small"
            fullWidth
            placeholder="Search by name or email"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="si-search"
            sx={{ mb: 2, maxWidth: 420 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            }}
          />

          <div className="si-list" style={{ marginBottom: 28 }}>
            {pagedUnmarked.map((p) => {
              const pid = p._id || p.id;
              const displayName =
                [p.Name || p.name, p.Surname || p.surname].filter(Boolean).join(" ") ||
                "Unknown";
              return (
                <div className="si-row" key={pid} data-testid={`unmarked-${pid}`}>
                  <div className="si-avatar">{displayName.charAt(0)}</div>
                  <div className="si-row-body">
                    <div className="si-row-name">{displayName}</div>
                    <div className="si-row-sub">{p.Email || p.email || "—"}</div>
                  </div>
                  <div className="si-row-actions">
                    <Button
                      type="button"
                      size="small"
                      variant="contained"
                      onClick={() => mark(pid, "staff")}
                      sx={{ textTransform: "none" }}
                    >
                      Mark as Staff
                    </Button>
                    <Button
                      type="button"
                      size="small"
                      variant="outlined"
                      color="secondary"
                      onClick={() => mark(pid, "intern")}
                      sx={{ textTransform: "none" }}
                    >
                      Mark as Intern
                    </Button>
                  </div>
                </div>
              );
            })}
            {unmarked.length === 0 && (
              <div className="si-empty">Everyone has been classified as Staff or Intern.</div>
            )}
            {unmarked.length > 0 && filteredUnmarked.length === 0 && (
              <div className="si-empty">No people match “{search}”.</div>
            )}
          </div>
          {filteredUnmarked.length > ROWS_PER_PAGE && (
            <Box display="flex" justifyContent="center" mb={3}>
              <Pagination
                size="small"
                count={totalPages}
                page={currentPage}
                onChange={(_, value) => setPage(value)}
              />
            </Box>
          )}

        </Box>
      )}

      {/* ── Close target dialog (choose Met / Not met) ── */}
      <Dialog
        open={Boolean(closeDialog)}
        onClose={() => setCloseDialog(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Close target</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" mb={1.5}>
            {closeDialog
              ? `${SERVICE_LABELS[closeDialog.service] || closeDialog.service} — was the target met?`
              : ""}
          </Typography>
          <RadioGroup
            value={closeMetChoice ? "met" : "not-met"}
            onChange={(e) => setCloseMetChoice(e.target.value === "met")}
          >
            <FormControlLabel value="met" control={<Radio />} label="Target Met" />
            <FormControlLabel value="not-met" control={<Radio />} label="Not Met" />
          </RadioGroup>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCloseDialog(null)}>Cancel</Button>
          <Button variant="contained" onClick={confirmClose}>
            Close target
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
