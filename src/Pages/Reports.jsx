import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Box, Button, Card, Chip, LinearProgress, MenuItem, Stack, TextField, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DownloadIcon from "@mui/icons-material/Download";
import SaveIcon from "@mui/icons-material/Save";
import { AuthContext } from "../contexts/AuthContext";
import { API_BASE } from "../api/config";
import { exportReport, generateReport, getCatalog, getReport } from "../api/reportingApi";
import { DEFAULT_PERIOD, REPORT_EXPORT_FORMATS } from "../features/reporting/constants";
import { buildEnvelopeExport } from "../features/reporting/exporting";
import { buildGenderByPersonId, filterTwelveTasksEnvelope, getRowGender } from "../features/reporting/filters";
import PeriodPicker from "../features/reporting/components/PeriodPicker";
import ReportEnvelopeView from "../features/reporting/components/ReportEnvelopeView";
import { ComingSoonState, ReportErrorState } from "../features/reporting/components/ReportStates";
import { normalizeRole } from "../utils/roleNormalizer";
import { filterGlobalServiceEvents, getServiceForDate } from "../utils/staffIntern";

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const normalizeService = (value) => String(value || "").trim().toLowerCase();

function serviceTargetRowKey(row) {
  if (row?.id != null) return `id:${row.id}`;
  return [
    row?.leader_name || "",
    row?.week_identifier || "",
    normalizeService(row?.service),
  ].join("|");
}

function findTargetRowIndex(rows, row) {
  const key = serviceTargetRowKey(row);
  const direct = rows.findIndex((candidate) => serviceTargetRowKey(candidate) === key);
  if (direct >= 0) return direct;
  if (normalizeService(row?.service)) return -1;
  return rows.findIndex((candidate) => (
    (candidate?.leader_name || "") === (row?.leader_name || "") &&
    (candidate?.week_identifier || "") === (row?.week_identifier || "")
  ));
}

/** Combine the target rows with the actuals returned for each selected global service. */
function mergeServiceTargetEnvelopes(baseEnvelope, actualEnvelopes = []) {
  if (!baseEnvelope || !actualEnvelopes.length) return baseEnvelope;
  const baseTableIndex = (baseEnvelope.tables || []).findIndex((table) => table.key === "targets");
  if (baseTableIndex < 0) return baseEnvelope;

  const baseTable = baseEnvelope.tables[baseTableIndex];
  const rows = (baseTable.rows || []).map((row) => ({ ...row }));
  const actualByRow = new Map();

  for (const actualEnvelope of actualEnvelopes) {
    const actualTable = (actualEnvelope?.tables || []).find((table) => table.key === "targets");
    for (const actualRow of actualTable?.rows || []) {
      if (actualRow?.actual === undefined || actualRow?.actual === null) continue;
      const rowIndex = findTargetRowIndex(rows, actualRow);
      if (rowIndex < 0) continue;
      const value = Number(actualRow.actual);
      if (!Number.isFinite(value)) continue;
      actualByRow.set(rowIndex, (actualByRow.get(rowIndex) || 0) + value);
    }
  }

  for (const [rowIndex, actual] of actualByRow.entries()) {
    rows[rowIndex] = { ...rows[rowIndex], actual };
  }

  const tables = [...baseEnvelope.tables];
  tables[baseTableIndex] = { ...baseTable, rows };
  return { ...baseEnvelope, tables };
}

function getInitialPeriodState(reportType, searchParams) {
  const period = searchParams.get("period") || "";
  const startDate = searchParams.get("start_date") || "";
  const endDate = searchParams.get("end_date") || "";
  const isCustom = searchParams.get("custom") === "true";
  if (period || startDate || endDate || isCustom) {
    return {
      period: period || DEFAULT_PERIOD,
      start_date: startDate,
      end_date: endDate,
      isCustom,
    };
  }
  return {
    period: reportType === "service_target" ? "thisWeek" : DEFAULT_PERIOD,
    start_date: "",
    end_date: "",
    isCustom: false,
  };
}

export default function Reports() {
const { authFetch, user } = useContext(AuthContext);
const { reportType } = useParams();
const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [catalog, setCatalog] = useState([]);
  const [envelope, setEnvelope] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState("");
  const [saving, setSaving] = useState(false);
  const [organization, setOrganization] = useState(
    searchParams.get("organization") || searchParams.get("org") || user?.Organization || user?.organization || "",
  );
  const [periodValue, setPeriodValue] = useState(() => getInitialPeriodState(reportType, searchParams));
  const [gender, setGender] = useState(() => searchParams.get("gender") || "");
  const isAdminLike = Boolean(user?.is_supreme_admin) || ["admin", "superadmin", "super_admin", "supremeadmin"].includes(normalizeRole(user?.role));
  const [scopeView, setScopeView] = useState(() => {
    const q = (searchParams.get("view") || "").toLowerCase();
    if (q === "all" || q === "personal") return q;
    return isAdminLike ? "all" : "personal";
  });
  const [genderByPersonId, setGenderByPersonId] = useState({});
  const [selectedSessionId, setSelectedSessionId] = useState(
    () => searchParams.get("session_id") || "",
  );
  const [globalServiceEvents, setGlobalServiceEvents] = useState([]);
  const [globalEventsLoading, setGlobalEventsLoading] = useState(false);
  const [globalEventsError, setGlobalEventsError] = useState(null);
  const [globalEventsRange, setGlobalEventsRange] = useState(null);
  const [serviceTargetEnvelope, setServiceTargetEnvelope] = useState(null);
  const [serviceTargetActualsLoading, setServiceTargetActualsLoading] = useState(false);
  const [serviceTargetActualsError, setServiceTargetActualsError] = useState(null);
  const globalEventsRequest = useRef(0);
  const serviceTargetActualsRequest = useRef(0);
  const selectedSessionIdRef = useRef(selectedSessionId);
  selectedSessionIdRef.current = selectedSessionId;
  const isSuper = Boolean(user?.is_supreme_admin) || normalizeRole(user?.role) === "superadmin";
  const isServiceTarget = reportType === "service_target";
  const selectedGlobalEvent = globalServiceEvents.find(
    (event) => event.session_id === selectedSessionId,
  );
  // Keep these as primitive values so a gender-only URL update does not create a
  // new params object and trigger another report fetch. Gender filtering for
  // Twelve Tasks happens locally from the initially fetched envelope.
  const campusParam = searchParams.get("campus") || undefined;
  const organizationParam = searchParams.get("organization") || searchParams.get("org") || undefined;
  const params = useMemo(() => ({
    ...(periodValue.isCustom && periodValue.start_date && periodValue.end_date
      ? { start_date: periodValue.start_date, end_date: periodValue.end_date }
      : { period: periodValue.period }),
    campus: campusParam,
    organization: organizationParam || organization || undefined,
  }), [periodValue, campusParam, organizationParam, organization]);

  const reportStart = envelope?.meta?.period?.start || "";
  const reportEnd = envelope?.meta?.period?.end || "";

  // Mirror the selection into the URL so drill-down links (and the dashboard's links) keep it.
  useEffect(() => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      ["period", "start_date", "end_date", "custom", "gender", "session_id", "actuals_service", "view"].forEach((key) => next.delete(key));
      if (periodValue.isCustom) {
        next.set("custom", "true");
        if (periodValue.start_date) next.set("start_date", periodValue.start_date);
        if (periodValue.end_date) next.set("end_date", periodValue.end_date);
      } else if (periodValue.period) {
        next.set("period", periodValue.period);
      }
      if (gender) next.set("gender", gender);
      if (isServiceTarget && selectedSessionId) next.set("session_id", selectedSessionId);
      if (isAdminLike && scopeView) next.set("view", scopeView);
      return next;
    }, { replace: true });
  }, [periodValue, gender, isServiceTarget, selectedSessionId, isAdminLike, scopeView, setSearchParams]);

  useEffect(() => {
    let active = true;
    getCatalog(authFetch)
      .then((result) => { if (active) setCatalog(result); })
      .catch((requestError) => { if (active) setError(requestError); })
      .finally(() => { if (active && !reportType) setLoading(false); });
    return () => { active = false; };
  }, [authFetch, reportType]);

  // Twelve Tasks rows are keyed by person_id but do not carry gender. Load the
  // people directory once per report request and filter locally afterwards.
  useEffect(() => {
    if (reportType !== "twelve_tasks") return undefined;
    let active = true;
    let timeoutId;

    const loadGenderDirectory = async () => {
      for (let attempt = 0; attempt < 30 && active; attempt += 1) {
        const response = await authFetch(`${API_BASE}/cache/people`);
        if (!active || !response?.ok) return;
        const data = await response.json();
        if (!active || !data?.success) return;
        if (data.cached_data?.length) {
          setGenderByPersonId(buildGenderByPersonId(data.cached_data));
        }
        if (data.is_complete !== false) return;
        await new Promise((resolve) => { timeoutId = setTimeout(resolve, 2000); });
      }
    };

    loadGenderDirectory().catch(() => {});
    return () => {
      active = false;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [authFetch, params, reportType]);

  const twelveTaskRows = useMemo(
    () => envelope?.tables?.find((table) => table.key === "twelve_tasks")?.rows || [],
    [envelope],
  );
  const canFilterByGender = useMemo(
    () => twelveTaskRows.some((row) => Boolean(getRowGender(row, genderByPersonId))),
    [twelveTaskRows, genderByPersonId],
  );
  const sourceEnvelope = isServiceTarget && serviceTargetEnvelope ? serviceTargetEnvelope : envelope;
  const displayedEnvelope = useMemo(() => {
    if (reportType !== "twelve_tasks" || !gender || !canFilterByGender) return sourceEnvelope;
    return filterTwelveTasksEnvelope(sourceEnvelope, gender, genderByPersonId);
  }, [sourceEnvelope, reportType, gender, genderByPersonId, canFilterByGender]);
  const exportUsesGenderFilter = reportType === "twelve_tasks"
    && Boolean(gender)
    && canFilterByGender
    && Boolean(displayedEnvelope);

  useEffect(() => {
    if (!reportType) return undefined;
    if (periodValue.isCustom && (!periodValue.start_date || !periodValue.end_date)) {
      setLoading(false);
      setEnvelope(null);
      setError({ message: "Choose both a start date and an end date to run this report." });
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError(null);
    getReport(authFetch, reportType, params)
      .then((result) => { if (active) setEnvelope(result); })
      .catch((requestError) => {
        if (active) {
          setError(requestError);
          setEnvelope(null);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authFetch, params, periodValue.end_date, periodValue.isCustom, periodValue.start_date, reportType]);

  useEffect(() => {
    const requestId = globalEventsRequest.current + 1;
    globalEventsRequest.current = requestId;
    if (!isServiceTarget || !reportStart || !reportEnd) {
      setGlobalServiceEvents([]);
      setGlobalEventsRange(null);
      setGlobalEventsLoading(false);
      setGlobalEventsError(null);
      return undefined;
    }

    let active = true;
    setGlobalServiceEvents([]);
    setGlobalEventsRange(null);
    setGlobalEventsLoading(true);
    setGlobalEventsError(null);
    const query = new URLSearchParams({
      start_date: reportStart,
      end_date: reportEnd,
      is_global: "true",
      limit: "500",
    });
    authFetch(`${API_BASE}/events/eventsdata?${query.toString()}`)
      .then(async (response) => {
        if (!response.ok) {
          let message = "Failed to load global services";
          try {
            const data = await response.json();
            message = data.detail || message;
          } catch { /* ignore */ }
          throw new Error(message);
        }
        return response.json();
      })
      .then((data) => {
        if (!active || globalEventsRequest.current !== requestId) return;
        const events = filterGlobalServiceEvents(data.events || [], reportStart, reportEnd);
        setGlobalServiceEvents(events);
        setGlobalEventsRange({ start: reportStart, end: reportEnd });
        if (
          selectedSessionIdRef.current &&
          !events.some((event) => event.session_id === selectedSessionIdRef.current)
        ) {
          setSelectedSessionId("");
        }
      })
      .catch((requestError) => {
        if (!active || globalEventsRequest.current !== requestId) return;
        setGlobalServiceEvents([]);
        setGlobalEventsRange(null);
        setGlobalEventsError(requestError.message || "Failed to load global services");
        setSelectedSessionId("");
      })
      .finally(() => {
        if (active && globalEventsRequest.current === requestId) {
          setGlobalEventsLoading(false);
        }
      });

    return () => { active = false; };
  }, [authFetch, isServiceTarget, reportStart, reportEnd]);

  useEffect(() => {
    const requestId = serviceTargetActualsRequest.current + 1;
    serviceTargetActualsRequest.current = requestId;

    if (!isServiceTarget) {
      setServiceTargetEnvelope(null);
      setServiceTargetActualsLoading(false);
      setServiceTargetActualsError(null);
      return undefined;
    }

    const eventsMatchReport = Boolean(
      globalEventsRange &&
      reportStart &&
      reportEnd &&
      globalEventsRange.start === reportStart &&
      globalEventsRange.end === reportEnd,
    );
    if (!envelope || loading || globalEventsLoading || !eventsMatchReport) {
      setServiceTargetEnvelope(null);
      setServiceTargetActualsLoading(false);
      setServiceTargetActualsError(null);
      return undefined;
    }

    const events = selectedGlobalEvent ? [selectedGlobalEvent] : globalServiceEvents;
    const serviceEvents = events
      .map((event) => ({
        event,
        service: getServiceForDate(event.date || event.session_date),
      }))
      .filter(({ event, service }) => Boolean(event?.session_id && service));
    if (!serviceEvents.length) {
      setServiceTargetEnvelope(null);
      setServiceTargetActualsLoading(false);
      setServiceTargetActualsError(null);
      return undefined;
    }

    let active = true;
    setServiceTargetEnvelope(null);
    setServiceTargetActualsLoading(true);
    setServiceTargetActualsError(null);
    Promise.all(serviceEvents.map(({ event, service }) => (
      getReport(authFetch, "service_target", {
        ...params,
        session_id: event.session_id,
        actuals_service: service,
      })
    )))
      .then((results) => {
        if (!active || serviceTargetActualsRequest.current !== requestId) return;
        setServiceTargetEnvelope(mergeServiceTargetEnvelopes(envelope, results));
      })
      .catch((requestError) => {
        if (!active || serviceTargetActualsRequest.current !== requestId) return;
        setServiceTargetEnvelope(null);
        setServiceTargetActualsError(
          requestError?.message || "Failed to load service actuals",
        );
      })
      .finally(() => {
        if (active && serviceTargetActualsRequest.current === requestId) {
          setServiceTargetActualsLoading(false);
        }
      });

    return () => { active = false; };
  }, [
    authFetch,
    envelope,
    globalEventsLoading,
    globalEventsRange,
    globalServiceEvents,
    isServiceTarget,
    loading,
    params,
    reportEnd,
    reportStart,
    selectedGlobalEvent,
  ]);

  const runExport = async (format) => {
    setExporting(format);
    setError(null);
    try {
      const result = exportUsesGenderFilter
        ? buildEnvelopeExport(displayedEnvelope, reportType, format, params)
        : await exportReport(authFetch, reportType, format, params);
      saveBlob(result.blob, result.filename);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setExporting("");
    }
  };

  const handleGenerate = async () => {
    if (isSuper && !organization.trim()) {
      setError({ status: 422, code: "http_422", message: "Enter an organization to save report history." });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await generateReport(authFetch, reportType, { ...params, ...(isSuper ? { organization: organization.trim() } : {}) });
      navigate("/reporting/history");
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSaving(false);
    }
  };

  const selectedReport = catalog.find((item) => item.report_type === reportType);
  const twelveTasksFilteredEmpty = Boolean(gender)
    && twelveTaskRows.length > 0
    && displayedEnvelope?.tables?.some((table) => table.key === "twelve_tasks" && table.rows.length === 0);
  const backTo = location.state?.from || "/reports";
  const isDashboardBack = location.state?.from === "/reporting/dashboard";
  if (!reportType) {
    return (
      <Box sx={{ px: { xs: 2, md: 4 }, py: 3, maxWidth: 1440, mx: "auto" }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
          <Box><Typography variant="h4" component="h1" fontWeight={800}>Reports</Typography><Typography color="text.secondary" sx={{ mt: 0.5 }}>Choose a report to view its current envelope.</Typography></Box>
          <Button href="/reporting/history" variant="outlined">Report history</Button>
        </Stack>
        {loading && <LinearProgress sx={{ mb: 2 }} />}
        {error && <ReportErrorState error={error} />}
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(3,minmax(0,1fr))" }, gap: 1.5 }}>
          {catalog.map((item) => (
            <Card key={item.report_type} variant="outlined" sx={{ p: 2.25, borderRadius: 1, display: "flex", flexDirection: "column", minHeight: 174 }}>
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                <Typography component="h2" fontWeight={700}>{item.title}</Typography>
                {!item.implemented && <Chip size="small" label="Coming soon" variant="outlined" />}
              </Stack>
              <Typography color="text.secondary" variant="body2" sx={{ mt: 1, flexGrow: 1 }}>{item.description}</Typography>
              <Button sx={{ mt: 2, alignSelf: "flex-start" }} disabled={!item.implemented} onClick={() => navigate(`/reports/${item.report_type}?period=${item.report_type === "service_target" ? "thisWeek" : DEFAULT_PERIOD}`)}>
                {item.implemented ? "Open report" : "Coming soon"}
              </Button>
            </Card>
          ))}
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ px: { xs: 2, md: 4 }, py: 3, maxWidth: 1440, mx: "auto" }}>
      <Stack direction={{ xs: "column", md: "row" }} alignItems={{ xs: "stretch", md: "center" }} justifyContent="space-between" spacing={1.5} sx={{ mb: 2 }}>
        <Box>
          <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(backTo)} sx={{ mb: 0.75 }}>
            {isDashboardBack ? "Back to dashboard" : "All reports"}
          </Button>
          <Typography variant="h4" component="h1" fontWeight={800}>{selectedReport?.title || reportType.replaceAll("_", " ")}</Typography>
          {envelope?.meta?.period?.label && <Typography variant="body2" color="text.secondary">{envelope.meta.period.label}</Typography>}
        </Box>
        {selectedReport?.implemented && (
          <Stack direction="row" spacing={1}>
            {REPORT_EXPORT_FORMATS.map((format) => <Button key={format} variant="outlined" startIcon={<DownloadIcon />} disabled={Boolean(exporting)} onClick={() => runExport(format)}>{exporting === format ? "Preparing…" : format.toUpperCase()}</Button>)}
            <Button variant="contained" startIcon={<SaveIcon />} disabled={saving} onClick={handleGenerate}>{saving ? "Saving…" : "Generate and save"}</Button>
          </Stack>
        )}
      </Stack>

      <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} sx={{ mb: 2 }}>
        <PeriodPicker
          value={periodValue}
          onChange={(next) => {
            setSelectedSessionId("");
            setPeriodValue((previous) => ({ ...previous, ...next }));
          }}
          resolvedLabel={envelope?.meta?.period?.label}
        />
        {isAdminLike && (
          <TextField
            select
            size="small"
            label="Report view"
            value={scopeView}
            onChange={(event) => setScopeView(event.target.value)}
            sx={{ minWidth: 220 }}
            helperText={scopeView === "personal" ? "Shows your report + disciples under you" : "Shows whole organisation"}
          >
            <MenuItem value="all">All (organisation)</MenuItem>
            <MenuItem value="personal">My report & disciples</MenuItem>
          </TextField>
        )}
        {isServiceTarget && (
          <TextField
            select
            size="small"
            label="Global service"
            value={selectedSessionId}
            onChange={(event) => setSelectedSessionId(event.target.value)}
            disabled={globalEventsLoading || globalServiceEvents.length === 0}
            sx={{ minWidth: 280 }}
            inputProps={{ "data-testid": "service-target-global-event" }}
          >
            <MenuItem value="">
              {globalEventsLoading ? "Loading services..." : "All global services"}
            </MenuItem>
            {globalServiceEvents.map((event) => {
              const date = event.date || event.session_date;
              const service = getServiceForDate(date);
              return (
                <MenuItem key={event.session_id} value={event.session_id}>
                  {`${date} - ${service === "friday" ? "Friday Service" : "Sunday Service"} - ${event.eventName || "Global event"}`}
                </MenuItem>
              );
            })}
          </TextField>
        )}
        {selectedReport?.report_type === "twelve_tasks" && (
          <Box sx={{  }}>
            <TextField
              select
              label="Gender"
              value={gender || "all"}
              onChange={(e) => setGender(e.target.value)}
              sx={{ width: 160 }}
              size="small"
            >
              <MenuItem value="all" select>
                <em>All</em>
              </MenuItem>
              <MenuItem value="Male">Male</MenuItem>
              <MenuItem value="Female">Female</MenuItem>
            </TextField>
          </Box>
        )}
      </Stack>
      {isServiceTarget && globalEventsError && (
        <Alert severity="error" sx={{ mb: 2 }} data-testid="service-target-events-error">
          {globalEventsError}
        </Alert>
      )}
      {isServiceTarget && !globalEventsLoading && !globalEventsError && reportStart && globalServiceEvents.length === 0 && (
        <Alert severity="info" sx={{ mb: 2 }} data-testid="service-target-events-empty">
          No Friday or Sunday global services were found in this report period.
        </Alert>
      )}
      {isServiceTarget && serviceTargetActualsError && (
        <Alert severity="error" sx={{ mb: 2 }} data-testid="service-target-actuals-error">
          {serviceTargetActualsError}
        </Alert>
      )}
      {isSuper && selectedReport?.implemented && <TextField
        size="small"
        label="Organization"
        value={organization}
        onChange={(event) => {
          const value = event.target.value;
          setOrganization(value);
          setSearchParams((current) => {
            const next = new URLSearchParams(current);
            next.delete("org");
            if (value) next.set("organization", value);
            else next.delete("organization");
            return next;
          }, { replace: true });
        }}
        sx={{ mb: 2, minWidth: 320 }}
      />}
      {(loading || (isServiceTarget && serviceTargetActualsLoading)) && <LinearProgress sx={{ mb: 1.5 }} />}
      {error?.status === 501 && error?.code === "not_implemented" ? <ComingSoonState message={error.message} /> : error && <ReportErrorState error={error} onRetry={() => setError(null)} />}
      {displayedEnvelope && (
        displayedEnvelope.tables?.some((t) => t.key === "twelve_tasks" && t.rows.length === 0) ? (
          <Alert
            severity="info"
            action={twelveTasksFilteredEmpty
              ? <Button color="inherit" onClick={() => setGender("")}>Clear filter</Button>
              : <Button component={RouterLink} to="/admin" color="inherit">Open Admin</Button>}
          >
            {twelveTasksFilteredEmpty
              ? `No tracked people match the ${gender} gender filter.`
              : ["thisWeek", "previousWeek"].includes(displayedEnvelope.meta?.period?.token)
                ? `No tasks set for ${displayedEnvelope.meta.period.label.toLowerCase()}.`
                : "No tasks set for this period."}
          </Alert>
        ) : <ReportEnvelopeView envelope={displayedEnvelope} />
      )}
      {!envelope && !loading && !error && <Alert severity="info">Choose a valid report from the catalog.</Alert>}
    </Box>
  );
}