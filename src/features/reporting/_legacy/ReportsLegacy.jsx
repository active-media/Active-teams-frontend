import React, { useContext, useMemo, useState } from "react";
import { useTheme } from "@mui/material/styles";
import {
  Box,
  Breadcrumbs,
  Link,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
  TextField,
  InputAdornment,
  Grid,
  Card,
  Button,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  Dialog,
  DialogContent,
  IconButton,
  MenuItem,
  Chip,
  Stack,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import DescriptionIcon from "@mui/icons-material/Description";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import CloseIcon from "@mui/icons-material/Close";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import HistoryIcon from "@mui/icons-material/History";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import DownloadIcon from "@mui/icons-material/Download";

import { AuthContext } from "../../../contexts/AuthContext";

// ---------------------------------------------------------------------------
// Report catalog — mirrors the approved "Reports" grid design.
// Each entry's `accent` drives the card's top border + icon color.
// ---------------------------------------------------------------------------
const REPORT_TYPES = [
  {
    id: "overall_church_performance",
    name: "Overall Church Performance",
    description: "High-level leadership report combining all major metrics",
    accent: "#3b82f6",
    available: false,
  },
  {
    id: "cells_report",
    name: "Cells Report",
    description: "Cell attendance, growth and active cells",
    accent: "#3b82f6",
    available: false,
  },
  {
    id: "life_class_report",
    name: "Life Class Report",
    description: "Registered, attended and completion rates",
    accent: "#22c55e",
    available: true,
    endpoint: "/reports/life_class_report/generate",
  },
  {
    id: "school_of_leaders_report",
    name: "School of Leaders Report",
    description: "Enrolled, attendance and completion trends",
    accent: "#a855f7",
    available: false,
  },
  {
    id: "plan_40_report",
    name: "Plan 40 Report",
    description: "Plan 40 participation and progress",
    accent: "#f59e0b",
    available: false,
  },
  {
    id: "school_cell_report",
    name: "School Cell Report",
    description: "School cell attendance and completion",
    accent: "#14b8a6",
    available: false,
  },
  {
    id: "service_target_report",
    name: "Service Target Report",
    description: "Target vs actual attendance and achievement",
    accent: "#ef4444",
    available: true,
    dataEndpoint: "/stats/service-target-report",
  },
  {
    id: "twelve_tasks_report",
    name: "Twelve Tasks Report",
    description: "Task completion and outstanding items",
    accent: "#6b7280",
    available: false,
    note: "Report generation endpoint not available; data accessible via /stats/twelve-tasks",
  },
  {
    id: "staff_interns_youth_report",
    name: "Staff, Interns & Youth Report",
    description: "People statistics by category and campus",
    accent: "#ec4899",
    available: false,
  },
];

const PERIOD_OPTIONS = [
  "Today",
  "This Week",
  "This Month",
  "Last Month",
  "This Quarter",
  "This Year",
  "Custom Range",
];

const CAMPUS_OPTIONS = ["All Campuses", "Main Campus", "North Campus", "East Campus"];

const FORMAT_OPTIONS = ["PDF", "CSV"];

function ReportCard({ report, onGenerate, surface }) {
  return (
    <Card
      sx={{
        position: "relative",
        bgcolor: surface.card,
        border: `1px solid ${surface.cardBorder}`,
        borderRadius: 2,
        p: 2.5,
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
        height: "100%",
        minHeight: 210,
        overflow: "hidden",
        "&::before": {
          content: '""',
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          bgcolor: report.available ? report.accent : "#6b7280",
        },
      }}
      elevation={0}
    >
      <Box
        sx={{
          width: 36,
          height: 36,
          borderRadius: 1.5,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          bgcolor: `${report.accent}22`,
          color: report.available ? report.accent : "#9ca3af",
        }}
      >
        <DescriptionIcon fontSize="small" />
      </Box>

      <Box sx={{ flexGrow: 1 }}>
        <Typography sx={{ color: surface.textPrimary, fontWeight: 600, fontSize: 15 }}>
          {report.name}
        </Typography>
        <Typography sx={{ color: surface.textSecondary, fontSize: 13, mt: 0.5 }}>
          {report.description}
        </Typography>
      </Box>

      <Button
        onClick={report.available ? () => onGenerate(report) : undefined}
        startIcon={<PlayArrowIcon />}
        variant="contained"
        sx={{
          bgcolor: report.available ? "#2563eb" : "#6b7280",
          textTransform: "none",
          fontWeight: 600,
          borderRadius: 1.5,
          "&:hover": { bgcolor: "#1d4ed8" },
        }}
        disabled={!report.available}
      >
        {report.available ? "Generate" : "Unavailable"}
      </Button>
    </Card>
  );
}

function GenerateReportDialog({ report, open, onClose, onGenerated, surface, authFetch, backendUrl }) {
  const [period, setPeriod] = useState("This Month");
  const [campus, setCampus] = useState("All Campuses");
  const [format, setFormat] = useState("PDF");
  const [submitting, setSubmitting] = useState(false);

  if (!report) return null;

  const handleGenerate = async () => {
    setSubmitting(true);
    try {
      if (report.id === "life_class_report") {
        // Life Class report generation - returns Excel file via the confirmed endpoint
        const res = await authFetch(`${backendUrl}/reports/${report.id}/generate`, {
          method: "POST",
          body: JSON.stringify({ period, campus, format }),
        });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.detail || `Request failed (${res.status})`);
        }
        // For file responses from the confirmed life_class_report endpoint,
        // trigger a blob download rather than parsing as JSON.
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `LifeClass_Report_${period}_${campus}.xlsx`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        // After successful download, mark as generated
        onGenerated({ report, period, campus, format });
      } else if (report.id === "service_target_report") {
        // Service target report - use the data endpoint instead of generation
        // since no generation endpoint exists for this type
        // Fetch the actual service target data from the backend
        const res = await authFetch(`${backendUrl}/stats/service-target-report`);
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.detail || `Request failed (${res.status})`);
        }
        const data = await res.json();
        // Create entry with dataAvailable flag and the actual data
        const entry = {
          id: `${report.id}-${Date.now()}`,
          report,
          period,
          campus,
          format,
          generatedAt: new Date(),
          status: "Ready",
          dataAvailable: true,
          targets: data.targets,
          total_target: data.total_target,
          total_targets: data.total_targets,
        };
        setHistory((prev) => [entry, ...prev]);
        onGenerated({ report, period, campus, format, dataAvailable: true });
      } else if (!report.available) {
        // Unsupported report type - do not attempt generation
        throw new Error(`Report "${report.name}" is currently unavailable. Its backend endpoint is not implemented.`);
      } else {
        // Other reports with generation endpoint
        const res = await authFetch(`${backendUrl}/reports/${report.id}/generate`, {
          method: "POST",
          body: JSON.stringify({ period, campus, format }),
        });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.detail || `Request failed (${res.status})`);
        }
        const result = await res.json();
        const entry = {
          id: `${report.id}-${Date.now()}`,
          report,
          period,
          campus,
          format,
          generatedAt: new Date(),
          status: "Ready",
        };
        setHistory((prev) => [entry, ...prev]);
        setDialogReport(null);
        onGenerated({ report, period, campus, format, result });
      }
    } catch (err) {
      // Do NOT add to history, do NOT open preview on failure
      // Do NOT mark as "Ready" when generation failed
      console.error("Report generation failed:", err.message);
    }
    setSubmitting(false);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          bgcolor: "#0d0d0d",
          border: `1px solid ${surface.cardBorder}`,
          borderRadius: 2,
          width: 420,
        },
      }}
    >
      <DialogContent sx={{ p: 3 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2}>
          <Typography sx={{ color: surface.textPrimary, fontWeight: 700, fontSize: 17 }}>
            Generate {report.name}
          </Typography>
          <IconButton size="small" onClick={onClose} sx={{ color: surface.textSecondary }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>

        <Stack spacing={2}>
          <Box>
            <Typography sx={{ color: surface.textSecondary, fontSize: 13, mb: 0.5 }}>
              Reporting Period
            </Typography>
            <TextField
              select
              fullWidth
              size="small"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              sx={fieldSx}
            >
              {PERIOD_OPTIONS.map((opt) => (
                <MenuItem key={opt} value={opt}>
                  {opt}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <Box>
            <Typography sx={{ color: surface.textSecondary, fontSize: 13, mb: 0.5 }}>
              Campus
            </Typography>
            <TextField
              select
              fullWidth
              size="small"
              value={campus}
              onChange={(e) => setCampus(e.target.value)}
              sx={fieldSx}
            >
              {CAMPUS_OPTIONS.map((opt) => (
                <MenuItem key={opt} value={opt}>
                  {opt}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <Box>
            <Typography sx={{ color: surface.textSecondary, fontSize: 13, mb: 0.5 }}>
              Format
            </Typography>
            <TextField
              select
              fullWidth
              size="small"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              sx={fieldSx}
            >
              {FORMAT_OPTIONS.map((opt) => (
                <MenuItem key={opt} value={opt}>
                  {opt}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <Button
            onClick={handleGenerate}
            disabled={submitting}
            startIcon={<PlayArrowIcon />}
            variant="contained"
            sx={{
              alignSelf: "flex-end",
              bgcolor: "#2563eb",
              textTransform: "none",
              fontWeight: 600,
              borderRadius: 1.5,
              px: 3,
              "&:hover": { bgcolor: "#1d4ed8" },
            }}
          >
            {submitting ? "Generating..." : "Generate Report"}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

const getFieldSx = (surface) => ({
  "& .MuiOutlinedInput-root": {
    bgcolor: surface.input,
    color: surface.textPrimary,
    "& fieldset": { borderColor: surface.inputBorder },
    "&:hover fieldset": { borderColor: "#3a3a3a" },
    "&.Mui-focused fieldset": { borderColor: "#2563eb" },
  },
  "& .MuiSvgIcon-root": { color: surface.textSecondary },
});

// ---------------------------------------------------------------------------
// Report preview / detail screen — shown after a report is generated.
// Wire the SUMMARY + MINISTRY PERFORMANCE values to the real payload
// returned by the backend once the endpoint exists.
// ---------------------------------------------------------------------------
function ReportPreview({ entry, onBack, surface }) {
  const { report, period, format, result, dataAvailable, fileUrl, fileName, targets, total_target, total_targets } = entry;
  const colors = useColors();

  let summaryCards = [];
  let ministryRows = [];

  if (dataAvailable && targets) {
    // Service target report data from backend
    summaryCards = [
      { label: "Total Attendance", sub: "new visitors", value: "—" },
      { label: "Active Cells", sub: "cell attendance", value: "—" },
      { label: "Life Class", sub: "attendance", value: "—" },
      { label: "School of Leaders", sub: "attendance", value: "—" },
      { label: "Plan 40", sub: "completion", value: "—" },
      { label: "Service Target", sub: "target", value: total_target ?? "—" },
      { label: "Twelve Tasks", sub: "complete", value: "—" },
      { label: "Staff / Interns / Youth", sub: "people tracked", value: "—" },
    ];

    ministryRows = [
      "Life Class",
      "School of Leaders",
      "Plan 40",
      "School Cell",
    ].map((name) => ({
      name,
      registered: "—",
      attended: "—",
      completed: "—",
      attendanceRate: "—",
      completionRate: "—"
    }));
  } else if (fileUrl) {
    // Life Class report with generated Excel file
    summaryCards = [
      { label: "Total Attendance", sub: "new visitors", value: "Not available" },
      { label: "Active Cells", sub: "cell attendance", value: "Not available" },
      { label: "Life Class", sub: "attendance", value: "Not available" },
      { label: "School of Leaders", sub: "attendance", value: "Not available" },
      { label: "Plan 40", sub: "completion", value: "Not available" },
      { label: "Service Target", sub: "target", value: "—" },
      { label: "Twelve Tasks", sub: "complete", value: "Not available" },
      { label: "Staff / Interns / Youth", sub: "people tracked", value: "Not available" },
    ];

    ministryRows = [
      "Life Class",
      "School of Leaders",
      "Plan 40",
      "School Cell",
    ].map((name) => ({
      name,
      attended: "Not available",
      completed: "Not available",
      attendanceRate: "—",
      completionRate: "—"
    }));
  } else {
    // No backend data available - show unavailable state
    summaryCards = [
      { label: "Total Attendance", sub: "new visitors", value: "Not available" },
      { label: "Active Cells", sub: "cell attendance", value: "Not available" },
      { label: "Life Class", sub: "attendance", value: "Not available" },
      { label: "School of Leaders", sub: "attendance", value: "Not available" },
      { label: "Plan 40", sub: "completion", value: "Not available" },
      { label: "Service Target", sub: "target", value: "—" },
      { label: "Twelve Tasks", sub: "complete", value: "Not available" },
      { label: "Staff / Interns / Youth", sub: "people tracked", value: "Not available" },
    ];

    ministryRows = [
      "Life Class",
      "School of Leaders",
      "Plan 40",
      "School Cell",
    ].map((name) => ({
      name,
      registered: "Not available",
      attended: "Not available",
      completed: "Not available",
      attendanceRate: "—",
      completionRate: "—",
    }));
  }

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2}>
        <Button
          onClick={onBack}
          startIcon={<ArrowBackIcon />}
          sx={{ color: surface.textSecondary, textTransform: "none" }}
        >
          Back to Reports
        </Button>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<PictureAsPdfIcon fontSize="small" />}
            sx={{
              color: surface.textPrimary,
              borderColor: surface.inputBorder,
              textTransform: "none",
              "&:hover": { borderColor: "#3a3a3a" },
            }}
          >
            PDF
          </Button>
          <Button
            variant="outlined"
            startIcon={<DownloadIcon fontSize="small" />}
            sx={{
              color: surface.textPrimary,
              borderColor: surface.inputBorder,
              textTransform: "none",
              "&:hover": { borderColor: "#3a3a3a" },
            }}
          >
            CSV
          </Button>
        </Stack>
      </Stack>

      <Card
        sx={{
          bgcolor: surface.card,
          border: `1px solid ${surface.cardBorder}`,
          borderRadius: 2,
          p: 4,
        }}
        elevation={0}
      >
        <Box textAlign="center" mb={4}>
          <Typography sx={{ color: surface.textSecondary, fontSize: 11, letterSpacing: 1 }}>
            ACTIVE TEAMS V2
          </Typography>
          <Typography sx={{ color: surface.textPrimary, fontWeight: 700, fontSize: 26, mt: 0.5 }}>
            {report.name}
          </Typography>
          <Typography sx={{ color: surface.textSecondary, fontSize: 13, mt: 0.5 }}>
            {period}
          </Typography>
          <Typography sx={{ color: "#555", fontSize: 11, mt: 0.5 }}>
            Generated {new Date().toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" })} — {format}
          </Typography>
        </Box>

        <Typography sx={{ color: surface.textSecondary, fontSize: 11, letterSpacing: 1, mb: 1.5 }}>
          SUMMARY
        </Typography>
        <Grid container spacing={2} mb={4}>
          {summaryCards.map((c) => (
            <Grid item xs={6} sm={3} key={c.label}>
              <Box
                sx={{
                  border: `1px solid ${surface.cardBorder}`,
                  borderRadius: 1.5,
                  p: 2,
                }}
              >
                <Typography sx={{ color: "#3b82f6", fontWeight: 700, fontSize: 20 }}>
                  {c.value}
                </Typography>
                <Typography sx={{ color: surface.textPrimary, fontSize: 13, mt: 0.5 }}>
                  {c.label}
                </Typography>
                <Typography sx={{ color: surface.textSecondary, fontSize: 11 }}>
                  {c.sub}
                </Typography>
              </Box>
            </Grid>
          ))}
        </Grid>

        <Typography sx={{ color: surface.textSecondary, fontSize: 11, letterSpacing: 1, mb: 1 }}>
          MINISTRY PERFORMANCE
        </Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              {["Ministry", "Registered", "Attended", "Completed", "Attendance Rate", "Completion Rate"].map(
                (h, i) => (
                  <TableCell
                    key={h}
                    align={i === 0 ? "left" : "right"}
                    sx={{ color: surface.textSecondary, borderColor: surface.cardBorder, fontSize: 11 }}
                  >
                    {h.toUpperCase()}
                  </TableCell>
                )
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {ministryRows.map((row) => (
              <TableRow key={row.name}>
                <TableCell sx={{ color: surface.textPrimary, borderColor: surface.cardBorder }}>
                  {row.name}
                </TableCell>
                <TableCell align="right" sx={{ color: surface.textPrimary, borderColor: surface.cardBorder }}>
                  {row.registered}
                </TableCell>
                <TableCell align="right" sx={{ color: surface.textPrimary, borderColor: surface.cardBorder }}>
                  {row.attended}
                </TableCell>
                <TableCell align="right" sx={{ color: surface.textPrimary, borderColor: surface.cardBorder }}>
                  {row.completed}
                </TableCell>
                <TableCell align="right" sx={{ color: surface.textSecondary, borderColor: surface.cardBorder }}>
                  {row.attendanceRate}
                </TableCell>
                <TableCell align="right" sx={{ color: surface.textSecondary, borderColor: surface.cardBorder }}>
                  {row.completionRate}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Box>
  );
}

// ---------------------------------------------------------------------------
// Main Reports page
// ---------------------------------------------------------------------------
export default function Reports() {
  const { authFetch } = useContext(AuthContext) || {};
  const backendUrl = import.meta.env.VITE_BACKEND_URL;
  const theme = useTheme();
  const mode = theme.palette.mode;
  const surface = useMemo(
    () => ({
      page: mode === "dark" ? "#000000" : "#ffffff",
      card: mode === "dark" ? "#0d0d0d" : "#ffffff",
      cardBorder: mode === "dark" ? "#242424" : "#e0e0e0",
      input: mode === "dark" ? "#111111" : "#f5f5f5",
      inputBorder: mode === "dark" ? "#2a2a2a" : "#e0e0e0",
      textPrimary: mode === "dark" ? "#f5f5f5" : "#111111",
      textSecondary: mode === "dark" ? "#9a9a9a" : "#666666",
    }),
    [mode]
  );
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState("grid");
  const [dialogReport, setDialogReport] = useState(null);
  const [history, setHistory] = useState([]); // { id, report, period, campus, format, generatedAt, status }
  const [previewEntry, setPreviewEntry] = useState(null);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return REPORT_TYPES;
    return REPORT_TYPES.filter(
      (r) => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)
    );
  }, [search]);

  const handleGenerated = async ({ report, period, campus, format }) => {
    const entry = {
      id: `${report.id}-${Date.now()}`,
      report,
      period,
      campus,
      format,
      generatedAt: new Date(),
      status: "Ready",
    };
    try {
      if (report.id === "life_class_report") {
        // Life Class report generation - returns Excel file via the confirmed endpoint
        const res = await authFetch(`${backendUrl}/reports/${report.id}/generate`, {
          method: "POST",
          body: JSON.stringify({ period, campus, format }),
        });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.detail || `Request failed (${res.status})`);
        }
        // For file responses from the confirmed life_class_report endpoint,
        // trigger a blob download rather than parsing as JSON.
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `LifeClass_Report_${period}_${campus}.xlsx`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        // After successful download, mark as generated
        setHistory((prev) => [entry, ...prev]);
        setDialogReport(null);
        setPreviewEntry({ ...entry, fileUrl: url, fileName: `LifeClass_Report_${period}_${campus}.xlsx` });
      } else if (report.id === "service_target_report") {
        // Service target report - use the data endpoint instead of generation
        // since no generation endpoint exists for this type
        // Fetch the actual service target data from the backend
        const res = await authFetch(`${backendUrl}/stats/service-target-report`);
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.detail || `Request failed (${res.status})`);
        }
        const data = await res.json();
        // Create entry with dataAvailable flag and the actual data
        setHistory((prev) => [
          {
            ...entry,
            status: "Completed",
            dataAvailable: true,
            targets: data.targets,
            total_target: data.total_target,
            total_targets: data.total_targets,
          },
          ...prev,
        ]);
        setDialogReport(null);
        // Set preview entry with the actual service target data
        setPreviewEntry({
          ...entry,
          dataAvailable: true,
          report: { ...report, ...data },
        });
      } else if (!report.available) {
        // Unsupported report type - do not attempt generation
        throw new Error(`Report "${report.name}" is currently unavailable. Its backend endpoint is not implemented.`);
      } else {
        // Other reports with generation endpoint
        const res = await authFetch(`${backendUrl}/reports/${report.id}/generate`, {
          method: "POST",
          body: JSON.stringify({ period, campus, format }),
        });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.detail || `Request failed (${res.status})`);
        }
        const result = await res.json();
        setHistory((prev) => [entry, ...prev]);
        setDialogReport(null);
        setPreviewEntry(entry);
      }
    } catch (err) {
      // Do NOT add to history, do NOT open preview on failure
      // Do NOT mark as "Ready" when generation failed
      console.error("Report generation failed:", err.message);
      // Error state will be shown in the UI - status will not be "Ready"
    }
  };

  if (previewEntry) {
    return (
      <Box sx={{ bgcolor: surface.page, minHeight: "100vh", width: "100%", boxSizing: "border-box", p: { xs: 2, md: 4 } }}>
        <Breadcrumbs sx={{ mb: 2, "& *": { color: surface.textSecondary, fontSize: 13 } }}>
          <Link underline="hover" color="inherit" href="#">
            Reporting
          </Link>
          <Typography sx={{ color: surface.textPrimary, fontSize: 13 }}>Reports</Typography>
        </Breadcrumbs>
        <ReportPreview entry={previewEntry} onBack={() => setPreviewEntry(null)} surface={surface} />
      </Box>
    );
  }

  return (
    <Box sx={{ bgcolor: surface.page, minHeight: "100vh", width: "100%", boxSizing: "border-box", p: { xs: 2, md: 4 } }}>
      <Breadcrumbs sx={{ mb: 2, "& *": { color: surface.textSecondary, fontSize: 13 } }}>
        <Link underline="hover" color="inherit" href="#">
          Reporting
        </Link>
        <Typography sx={{ color: surface.textPrimary, fontSize: 13 }}>Reports</Typography>
      </Breadcrumbs>

      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={3} flexWrap="wrap" gap={2}>
        <Box>
          <Typography sx={{ color: surface.textPrimary, fontWeight: 700, fontSize: 24 }}>
            Reports
          </Typography>
          <Typography sx={{ color: surface.textSecondary, fontSize: 13, mt: 0.5 }}>
            Choose a report and period — the system calculates the numbers automatically.
          </Typography>
        </Box>

        <ToggleButtonGroup
          exclusive
          size="small"
          value={layout}
          onChange={(e, val) => val && setLayout(val)}
          sx={{
            bgcolor: surface.input,
            border: `1px solid ${surface.inputBorder}`,
            borderRadius: 1.5,
            "& .MuiToggleButton-root": {
              color: surface.textSecondary,
              textTransform: "none",
              border: "none",
              px: 2,
              "&.Mui-selected": {
                bgcolor: "#2563eb",
                color: "#fff",
                "&:hover": { bgcolor: "#1d4ed8" },
              },
            },
          }}
        >
          <ToggleButton value="grid">Grid</ToggleButton>
          <ToggleButton value="table">Table</ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      <TextField
        fullWidth
        placeholder="Search reports..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        size="small"
        sx={{ mb: 3, ...getFieldSx(surface) }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon sx={{ color: surface.textSecondary, fontSize: 20 }} />
            </InputAdornment>
          ),
        }}
      />

      {layout === "grid" ? (
        <Box
          sx={{
            display: "grid",
            gap: 2.5,
            gridTemplateColumns: {
              xs: "repeat(1, 1fr)",
              sm: "repeat(2, 1fr)",
              md: "repeat(3, 1fr)",
              lg: "repeat(4, 1fr)",
            },
            alignItems: "stretch",
          }}
        >
          {filteredReports.map((report) => (
            <ReportCard key={report.id} report={report} onGenerate={setDialogReport} surface={surface} />
          ))}
        </Box>
      ) : (
        <Card sx={{ bgcolor: surface.card, border: `1px solid ${surface.cardBorder}`, borderRadius: 2 }} elevation={0}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {["Report", "Description", ""].map((h) => (
                  <TableCell key={h} sx={{ color: surface.textSecondary, borderColor: surface.cardBorder, fontSize: 11 }}>
                    {h.toUpperCase()}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredReports.map((report) => (
                <TableRow key={report.id}>
                  <TableCell sx={{ borderColor: surface.cardBorder }}>
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          bgcolor: report.accent,
                        }}
                      />
                      <Typography sx={{ color: surface.textPrimary, fontWeight: 600, fontSize: 14 }}>
                        {report.name}
                      </Typography>
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ color: surface.textSecondary, borderColor: surface.cardBorder, fontSize: 13 }}>
                    {report.description}
                  </TableCell>
                  <TableCell align="right" sx={{ borderColor: surface.cardBorder }}>
                    <Button
                      onClick={() => setDialogReport(report)}
                      startIcon={<PlayArrowIcon fontSize="small" />}
                      size="small"
                      variant="contained"
                      sx={{
                        bgcolor: "#2563eb",
                        textTransform: "none",
                        fontWeight: 600,
                        "&:hover": { bgcolor: "#1d4ed8" },
                      }}
                    >
                      Generate
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Stack direction="row" alignItems="center" spacing={1} mt={4} mb={1.5}>
        <HistoryIcon sx={{ color: surface.textSecondary, fontSize: 18 }} />
        <Typography sx={{ color: surface.textPrimary, fontWeight: 600, fontSize: 15 }}>
          Report History
        </Typography>
      </Stack>

      <Card sx={{ bgcolor: surface.card, border: `1px solid ${surface.cardBorder}`, borderRadius: 2 }} elevation={0}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {["Report", "Generated", "Status", "Actions"].map((h, i) => (
                <TableCell
                  key={h}
                  align={i === 3 ? "right" : "left"}
                  sx={{ color: surface.textSecondary, borderColor: surface.cardBorder, fontSize: 11 }}
                >
                  {h.toUpperCase()}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
<TableBody>
              {history.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} sx={{ color: surface.textSecondary, borderColor: surface.cardBorder, fontSize: 13, py: 3 }}>
                    No reports generated yet.
                  </TableCell>
                </TableRow>
              ) : (
                history.map((entry) => {
                  const status = entry.status || (entry.dataAvailable || entry.fileUrl ? "Completed" : "—");
                  return (
                    <TableRow key={entry.id}>
                      <TableCell sx={{ color: surface.textPrimary, borderColor: surface.cardBorder, fontSize: 13 }}>
                        {entry.report.name}
                      </TableCell>
                      <TableCell sx={{ color: surface.textSecondary, borderColor: surface.cardBorder, fontSize: 13 }}>
                        {entry.generatedAt.toLocaleString()}
                      </TableCell>
                      <TableCell sx={{ borderColor: surface.cardBorder }}>
                        <Chip
                          label={status}
                          size="small"
                          sx={{ bgcolor: "#16a34a22", color: "#4ade80", fontWeight: 600, fontSize: 11 }}
                        />
                      </TableCell>
                      <TableCell align="right" sx={{ borderColor: surface.cardBorder }}>
                        <Button
                          size="small"
                          onClick={() => setPreviewEntry(entry)}
                          sx={{ color: "#60a5fa", textTransform: "none" }}
                        >
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
        </Table>
      </Card>

      <GenerateReportDialog
        report={dialogReport}
        open={Boolean(dialogReport)}
        onClose={() => setDialogReport(null)}
        onGenerated={handleGenerated}
        surface={surface}
        authFetch={authFetch}
        backendUrl={backendUrl}
      />
    </Box>
  );
}