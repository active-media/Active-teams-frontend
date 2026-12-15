import { useContext, useEffect, useMemo, useState } from "react";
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
import KpiGrid from "../features/reporting/components/KpiGrid";
import PeriodPicker from "../features/reporting/components/PeriodPicker";
import ReportEnvelopeView from "../features/reporting/components/ReportEnvelopeView";
import { ComingSoonState, ReportErrorState } from "../features/reporting/components/ReportStates";
import ReportLeaderSelect from "../features/reporting/components/ReportLeaderSelect";
import { normalizeRole } from "../utils/roleNormalizer";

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
  const [periodValue, setPeriodValue] = useState(() => ({
    period: searchParams.get("period") || DEFAULT_PERIOD,
    start_date: searchParams.get("start_date") || "",
    end_date: searchParams.get("end_date") || "",
    isCustom: searchParams.get("custom") === "true",
  }));
  const [gender, setGender] = useState(() => searchParams.get("gender") || "");
  const [genderByPersonId, setGenderByPersonId] = useState({});
  const leaderId = searchParams.get("leader_id") || "";
  const isSuper = Boolean(user?.is_supreme_admin) || normalizeRole(user?.role) === "superadmin";
  const canFilterByLeader = isSuper || normalizeRole(user?.role) === "admin";
  // Keep these as primitive values so a gender-only URL update does not create a
  // new params object and trigger another report fetch.
  const campusParam = searchParams.get("campus") || undefined;
  const organizationParam = searchParams.get("organization") || searchParams.get("org") || undefined;
  const params = useMemo(() => ({
    ...(periodValue.isCustom && periodValue.start_date && periodValue.end_date
      ? { start_date: periodValue.start_date, end_date: periodValue.end_date }
      : { period: periodValue.period }),
    campus: campusParam,
    organization: organizationParam || organization || undefined,
    leader_id: leaderId || undefined,
  }), [periodValue, campusParam, organizationParam, organization, leaderId]);

  const updateLeader = (nextLeaderId) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (nextLeaderId) next.set("leader_id", nextLeaderId);
      else next.delete("leader_id");
      return next;
    }, { replace: true });
  };

  // Mirror the selection into the URL so drill-down links (and the dashboard's links) keep it.
  useEffect(() => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      ["period", "start_date", "end_date", "custom", "gender"].forEach((key) => next.delete(key));
      if (periodValue.isCustom) {
        next.set("custom", "true");
        if (periodValue.start_date) next.set("start_date", periodValue.start_date);
        if (periodValue.end_date) next.set("end_date", periodValue.end_date);
      } else if (periodValue.period) {
        next.set("period", periodValue.period);
      }
      if (gender) next.set("gender", gender);
      return next;
    }, { replace: true });
  }, [periodValue, gender, setSearchParams]);

  useEffect(() => {
    let active = true;
    getCatalog(authFetch)
      .then((result) => { if (active) setCatalog(result); })
      .catch((requestError) => { if (active) setError(requestError); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authFetch]);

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
  const displayedEnvelope = useMemo(() => {
    if (reportType !== "twelve_tasks" || !gender || !canFilterByGender) return envelope;
    return filterTwelveTasksEnvelope(envelope, gender, genderByPersonId);
  }, [envelope, reportType, gender, genderByPersonId, canFilterByGender]);
  const exportUsesGenderFilter = reportType === "twelve_tasks"
    && Boolean(gender)
    && canFilterByGender
    && Boolean(displayedEnvelope);

  useEffect(() => {
    if (!reportType) return undefined;
    const selected = catalog.find((item) => item.report_type === reportType);
    if (selected && !selected.implemented) {
      setError({ status: 501, code: "not_implemented", reportType, message: `The ${reportType} report is not implemented.` });
      setLoading(false);
      return undefined;
    }
    if (periodValue.isCustom && (!periodValue.start_date || !periodValue.end_date)) return undefined;
    let active = true;
    setLoading(true);
    setError(null);
    getReport(authFetch, reportType, params)
      .then((result) => { if (active) setEnvelope(result); })
      .catch((requestError) => { if (active) setError(requestError); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authFetch, catalog, params, periodValue, reportType]);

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
              <Button sx={{ mt: 2, alignSelf: "flex-start" }} disabled={!item.implemented} onClick={() => navigate(`/reports/${item.report_type}?period=${DEFAULT_PERIOD}`)}>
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
        <PeriodPicker value={periodValue} onChange={(next) => setPeriodValue((previous) => ({ ...previous, ...next }))} resolvedLabel={envelope?.meta?.period?.label} />
        {canFilterByLeader && (
          <ReportLeaderSelect
            authFetch={authFetch}
            organization={params.organization}
            value={leaderId}
            onChange={updateLeader}
            requiresOrganization={isSuper}
          />
        )}
        {selectedReport?.report_type === "twelve_tasks" && (
          <Box sx={{ mt: 1 }}>
            <TextField
              select
              label="Gender"
              value={gender || ""}
              onChange={(e) => setGender(e.target.value)}
              size="small"
            >
              <MenuItem value="" select>
                <em>All</em>
              </MenuItem>
              <MenuItem value="Male">Male</MenuItem>
              <MenuItem value="Female">Female</MenuItem>
            </TextField>
          </Box>
        )}
      </Stack>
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
      {loading && <LinearProgress sx={{ mb: 1.5 }} />}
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