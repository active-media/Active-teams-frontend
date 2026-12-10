import React, {
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import {
  Box,
  Grid,
  Typography,
  Card,
  CardContent,
  LinearProgress,
  Chip,
  IconButton,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  Avatar,
  useTheme,
  useMediaQuery,
  Skeleton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Paper,
  Checkbox,
  FormControlLabel,
  Stack,
  Divider,
  Tooltip,
  Tabs,
  Tab,
  Popover,
  List,
  ListItemButton,
  InputAdornment,
  Container,
  CircularProgress,
} from "@mui/material";
import Collapse from "@mui/material/Collapse";
import ExpandMore from "@mui/icons-material/ExpandMore";
import People from "@mui/icons-material/People";
import Task from "@mui/icons-material/Task";
import Warning from "@mui/icons-material/Warning";
import Refresh from "@mui/icons-material/Refresh";
import Add from "@mui/icons-material/Add";
import Close from "@mui/icons-material/Close";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Save from "@mui/icons-material/Save";
import Event from "@mui/icons-material/Event";
import Download from "@mui/icons-material/Download";
import Search from "@mui/icons-material/Search";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import Check from "@mui/icons-material/Check";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import { AuthContext } from "../contexts/AuthContext";
import CreateEvents from "./CreateEvents";
import StaffInternStatistics from "../components/StaffInternStatistics";
import { canAccessStaffIntern } from "../utils/staffIntern";
import {
  getCellStatus,
  isCellOverdue,
  filterCells,
  computeCellFilterCounts,
  extractCellPeople,
  getCellLeader12,
} from "../utils/cellFilterLogic";

const toSATime = (d) => {
  if (!d) return null;
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return null;
    return new Date(
      date.toLocaleString("en-US", { timeZone: "Africa/Johannesburg" }),
    );
  } catch {
    return null;
  }
};
const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";

const getCellPeriodRange = (periodType) => {
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(new Date())
    .reduce((parts, part) => {
      if (part.type !== "literal") parts[part.type] = Number(part.value);
      return parts;
    }, {});
  const today = new Date(
    Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day),
  );
  const todayDate = new Date(today);
  const mondayOffset = (today.getUTCDay() + 6) % 7;
  let end = new Date(today);

  switch (periodType) {
    case "thisWeek":
      today.setUTCDate(today.getUTCDate() - mondayOffset);
      end = new Date(today);
      end.setUTCDate(end.getUTCDate() + 6);
      break;
    case "thisMonth":
      today.setUTCDate(1);
      end = new Date(today);
      end.setUTCMonth(end.getUTCMonth() + 1, 0);
      break;
    case "previousWeek":
      today.setUTCDate(today.getUTCDate() - mondayOffset - 7);
      end = new Date(today);
      end.setUTCDate(end.getUTCDate() + 6);
      break;
    case "previousMonth":
      today.setUTCMonth(today.getUTCMonth() - 1, 1);
      end = new Date(today);
      end.setUTCMonth(end.getUTCMonth() + 1, 0);
      break;
    default:
      break;
  }

  return {
    start: today.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
    today: todayDate.toISOString().slice(0, 10),
  };
};


const isTaskCompleted = (task) => {
  const status = task?.status?.toLowerCase?.() || "";
  return !!(
    task?.is_completed ||
    ["completed", "done", "closed", "finished"].includes(status)
  );
};

const isConsolidationTask = (task) =>
  !!(
    task?.is_consolidation_task ||
    task?.taskType?.toLowerCase?.() === "consolidation"
  );

// Add this memoized component OUTSIDE StatsDashboard
const normalizePersonSearch = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const taskMatchesPerson = (task, search, scope, people, userId, teamLeaderId) => {
  const assignedFor = normalizePersonSearch(task.assignedfor);
  const person = people.find(
    (candidate) =>
      normalizePersonSearch(candidate.email) === assignedFor ||
      normalizePersonSearch(candidate.fullName) === assignedFor,
  );
  const normalizedSearch = normalizePersonSearch(search);
  const exactPerson = normalizedSearch
    ? people.find(
        (candidate) =>
          normalizePersonSearch(candidate.fullName) === normalizedSearch ||
          normalizePersonSearch(candidate.email) === normalizedSearch,
      )
    : null;
  const matchesSearch =
    !search ||
    (exactPerson
      ? person?.value === exactPerson.value
      : normalizePersonSearch(
          `${task.assignedfor} ${person?.fullName} ${person?.email}`,
        ).includes(normalizedSearch));
  const selectedLeaderId = scope === "mine" ? userId : teamLeaderId;
  const matchesScope =
    scope === "all" ||
    (!!selectedLeaderId &&
      [person?.leader12, person?.leader144, person?.leader1728]
        .filter(Boolean)
        .some((leaderId) => String(leaderId) === String(selectedLeaderId)));

  return matchesSearch && matchesScope;
};

const peopleFilterItemSx = (theme) => ({
  minHeight: 32,
  px: 1,
  gap: 0.9,
  borderRadius: 0.75,
  color: "inherit",
  "&:hover": {
    bgcolor: theme.palette.mode === "dark" ? "#22232c" : "action.hover",
  },
  "&.Mui-selected": {
    bgcolor: theme.palette.mode === "dark" ? "#20212a" : "action.selected",
  },
  "&.Mui-selected:hover": {
    bgcolor: theme.palette.mode === "dark" ? "#282a34" : "action.hover",
  },
});

const peopleFilterSectionSx = (theme) => ({
  px: 1.1,
  pt: 1.25,
  pb: 0.45,
  color: theme.palette.mode === "dark" ? "#747886" : "text.secondary",
  fontSize: "0.55rem",
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
});

const peopleFilterAvatarSx = (index) => ({
  width: 18,
  height: 18,
  fontSize: "0.58rem",
  fontWeight: 700,
  bgcolor: ["#9b5cf6", "#ff7a18", "#3986f6", "#d845e8", "#f0a300", "#10b981", "#ef4444"][index % 7],
});

const DiscipleshipRollup = React.memo(({ sections }) => {
  const sectionColors = ["#12a5b5", "#7c5cf6", "#f59e0b"];

  return (
    <Stack spacing={1.5}>
      {sections.map((section, sectionIndex) => {
        const totals = section.rows.reduce(
          (acc, row) => ({
            total: acc.total + row.total,
            completed: acc.completed + row.completed,
            incomplete: acc.incomplete + row.incomplete,
          }),
          { total: 0, completed: 0, incomplete: 0 },
        );
        return (
          <Paper
            key={section.key}
            variant="outlined"
            sx={{ p: 1.5, borderRadius: 2, borderColor: "divider" }}
          >
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
              <Box
                sx={{
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  bgcolor: sectionColors[sectionIndex % sectionColors.length],
                }}
              />
              <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>
                {section.title}
              </Typography>
              <Chip
                size="small"
                label={`${totals.completed}/${totals.total} completed`}
                sx={{ height: 22, fontSize: "0.62rem", fontWeight: 600 }}
              />
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.25 }}>
              {section.description}
            </Typography>

            {section.rows.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 1.5, textAlign: "center" }}>
                No people found in this part of your discipleship tree.
              </Typography>
            ) : (
              <Stack spacing={0.8}>
                {section.rows.map((row) => {
                  const rate = row.total ? Math.round((row.completed / row.total) * 100) : 0;
                  return (
                    <Box
                      key={row.key}
                      sx={{
                        p: 1.1,
                        borderRadius: 1.5,
                        border: "1px solid",
                        borderColor: "divider",
                        bgcolor: (theme) =>
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.02)" : "rgba(18,165,181,0.03)",
                      }}
                    >
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <Avatar
                          sx={{
                            width: 27,
                            height: 27,
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            bgcolor: sectionColors[sectionIndex % sectionColors.length],
                          }}
                        >
                          {(row.fullName || "?").charAt(0).toUpperCase()}
                        </Avatar>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
                            {row.fullName || "Unnamed person"}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                            {row.email || "No email on record"}
                          </Typography>
                        </Box>
                        <Chip
                          size="small"
                          label={`${row.completed} done`}
                          color={row.completed > 0 ? "success" : "default"}
                          variant={row.completed > 0 ? "filled" : "outlined"}
                          sx={{ height: 21, fontSize: "0.6rem" }}
                        />
                        <Chip
                          size="small"
                          label={`${row.incomplete} open`}
                          color={row.incomplete > 0 ? "warning" : "default"}
                          variant={row.incomplete > 0 ? "filled" : "outlined"}
                          sx={{ height: 21, fontSize: "0.6rem" }}
                        />
                      </Stack>
                      <Tooltip title={`${rate}% of ${row.total} tasks completed in this period`}>
                        <LinearProgress
                          variant="determinate"
                          value={rate}
                          sx={{
                            mt: 0.9,
                            height: 5,
                            borderRadius: 3,
                            bgcolor: "action.hover",
                            "& .MuiLinearProgress-bar": {
                              borderRadius: 3,
                              bgcolor: sectionColors[sectionIndex % sectionColors.length],
                            },
                          }}
                        />
                      </Tooltip>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Paper>
        );
      })}
    </Stack>
  );
});

const TaskGroupRow = React.memo(
  ({ group, isExpanded, onToggle, formatDate }) => {
    const { user, Tasks:tasks, totalCount, completedCount, incompleteCount } = group;
    const key = user.email || user.fullName;

    return (
      <Box
        sx={{
          backgroundColor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          boxShadow: 1,
          overflow: "hidden",
          transition: "all 0.2s",
          "&:hover": { boxShadow: 2 },
        }}
      >
        <Box
          sx={{
            p: 1.5,
            cursor: "pointer",
            backgroundColor: incompleteCount > 0 ? "error.50" : "transparent",
            "&:hover": { backgroundColor: "action.hover" },
          }}
          onClick={() => onToggle(key)}
        >
          <Box
            display="flex"
            alignItems="center"
            justifyContent="space-between"
          >
            <Box display="flex" alignItems="center" gap={1.5}>
              <Avatar
                sx={{
                  bgcolor: "primary.main",
                  width: 40,
                  height: 40,
                  fontSize: "1rem",
                  fontWeight: "bold",
                }}
              >
                {user.fullName?.charAt(0)?.toUpperCase?.() || "?"}
              </Avatar>
              <Box>
                <Typography variant="body2" fontWeight="medium">
                  {user.fullName}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {totalCount} task{totalCount !== 1 ? "s" : ""} captured •{" "}
                  {completedCount} completed • {incompleteCount} remaining
                  {incompleteCount === 0 && totalCount > 0 && " — ALL DONE! ✓"}
                </Typography>
              </Box>
            </Box>
            <IconButton size="small" sx={{ p: 0.5 }}>
              <ExpandMore
                sx={{
                  transition: "transform 0.2s ease",
                  transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                }}
              />
            </IconButton>
          </Box>
        </Box>

        <Collapse in={isExpanded} timeout="auto" unmountOnExit>
          <Box sx={{ px: 1.5, pb: 1.5, pt: 1, backgroundColor: "grey.50" }}>
            <Divider sx={{ mb: 1.5 }} />
            {tasks.length === 0 ? (
              <Typography
                color="text.secondary"
                fontStyle="italic"
                variant="caption"
              >
                No tasks assigned
              </Typography>
            ) : (
              <Stack spacing={1}>
                {tasks.map((task) => (
                  <Box
                    key={task._id}
                    sx={{
                      p: 1.5,
                      borderRadius: 1.5,
                      backgroundColor: "background.paper",
                      border: "1px solid",
                      borderColor: "divider",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <Box>
                      <Typography variant="caption" fontWeight="medium">
                        {task.name || "Unknown"}
                      </Typography>
                      {task.contacted_person?.name && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: "block", fontSize: "0.7rem" }}
                        >
                          Contacted: {task.contacted_person.name}
                        </Typography>
                      )}
                      {task.type && task.type.length < 30 && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{
                            display: "block",
                            fontSize: "0.7rem",
                            textTransform: "capitalize",
                          }}
                        >
                          {task.type}
                        </Typography>
                      )}
                      {task.followup_date && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{
                            display: "block",
                            mt: 0.25,
                            fontSize: "0.7rem",
                          }}
                        >
                          Due: {formatDate(task.followup_date)}
                        </Typography>
                      )}
                    </Box>
                    <Chip
                      label={task.status || "Pending"}
                      size="small"
                      color={
                        ["completed", "done"].includes(
                          task.status?.toLowerCase?.(),
                        )
                          ? "success"
                          : task.status?.toLowerCase?.() === "overdue"
                            ? "error"
                            : "warning"
                      }
                      sx={{ fontSize: "0.7rem", height: 22 }}
                    />
                  </Box>
                ))}
              </Stack>
            )}
          </Box>
        </Collapse>
      </Box>
    );
  },
);

const StatsDashboard = () => {
  const theme = useTheme();
  const isXsDown = useMediaQuery(theme.breakpoints.down("xs"));
  const isSmDown = useMediaQuery(theme.breakpoints.down("sm"));
  const isMdDown = useMediaQuery(theme.breakpoints.down("md"));
  const isLgDown = useMediaQuery(theme.breakpoints.down("lg"));

  const getResponsiveValue = (values) => {
    if (isXsDown) return values.xs;
    if (isSmDown) return values.sm;
    if (isMdDown) return values.md;
    if (isLgDown) return values.lg;
    return values.xl;
  };

  const [stats, setStats] = useState({
    overview: null,
    events: [],
    overdueCells: [],
    allTasks: [],
    allUsers: [],
    groupedTasks: [],
    loading: false,
    error: null,
    dateRange: { start: "", end: "" },
  });

  const [period, setPeriod] = useState("today");
  // Used only when period === "custom": explicit start/end (YYYY-MM-DD) on
  // the South-Africa calendar. Defaults to the last 30 days.
  const [customRange, setCustomRange] = useState(() => {
    const now = Date.now();
    const fmtSA = (ms) =>
      new Date(ms).toLocaleDateString("en-CA", {
        timeZone: "Africa/Johannesburg",
      });
    return { start: fmtSA(now - 30 * 86400000), end: fmtSA(now) };
  });
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(() => {
    return new Date().toLocaleDateString("en-CA", {
      timeZone: "Africa/Johannesburg",
    });
  });

  useEffect(() => {
    const todayStr = new Date().toLocaleDateString("en-CA", {
      timeZone: "Africa/Johannesburg",
    });

    try {
      const selDate = new Date(selectedDate);
      const sameMonth =
        selDate.getFullYear() === currentMonth.getFullYear() &&
        selDate.getMonth() === currentMonth.getMonth();

      if (!selectedDate || !sameMonth || selDate < new Date("2020-01-01")) {
        setSelectedDate(todayStr);
      }
    } catch {
      setSelectedDate(todayStr);
    }
  }, [currentMonth]);

  const [createEventModalOpen, setCreateEventModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [cellFilter, setCellFilter] = useState("overdue");
  const [selectedCellPerson, setSelectedCellPerson] = useState("all");
  const [taskFilter, setTaskFilter] = useState("all");
  const [taskView, setTaskView] = useState("people");
  const [taskPersonSearch, setTaskPersonSearch] = useState("");
  const [taskPeopleScope, setTaskPeopleScope] = useState("all");
  const [selectedTeamLeader, setSelectedTeamLeader] = useState(null);
  const [peopleFilterAnchor, setPeopleFilterAnchor] = useState(null);
  const taskListRef = useRef(null);
  const [expandedUsers, setExpandedUsers] = useState([]);
  const [newEventData, setNewEventData] = useState({
    eventName: "",
    eventTypeName: "",
    date: "",
    eventLeaderName: "",
    eventLeaderEmail: "",
    location: "",
    time: "19:00",
    description: "",
    isRecurring: false,
  });
  const [eventTypes, setEventTypes] = useState([]);
  const [, setEventTypesLoading] = useState(true);
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [viewMoreModalOpen, setViewMoreModalOpen] = useState(false);
  const [cells, setCells] = useState([]);
  const [isDownloading, setIsDownloading] = useState(false);
  const [cellsLoading, setCellsLoading] = useState(false);
  const [cellsError, setCellsError] = useState(null);
  const { authFetch, user } = useContext(AuthContext);
  // The Staff & Intern Statistics tab is only available to admins, super admins,
  // leader@12 and leader@1. Everyone else must never land on (or stay on) it.
  const canViewStaffIntern = canAccessStaffIntern(user);
  useEffect(() => {
    if (activeTab === 3 && !canViewStaffIntern) {
      setActiveTab(0);
    }
  }, [activeTab, canViewStaffIntern]);
  const statsLockRef = useRef(false);
  const cellsLockRef = useRef(false);
  // Set when a fetch is requested while another one is in flight; the fetch
  // re-runs once the lock is released so filter changes are never dropped.
  const statsPendingRefreshRef = useRef(false);
  const cellsPendingRefreshRef = useRef(false);

  const canStartFetch = (lockRef, forceRefresh) => {
    if (lockRef.current && !forceRefresh) return false;
    lockRef.current = true;
    return true;
  };

  const releaseFetchLock = (lockRef) => {
    lockRef.current = false;
  };

  const periodOptions = [
    { value: "today", label: "Today" },
    { value: "thisWeek", label: "This Week" },
    { value: "thisMonth", label: "This Month" },
    { value: "previousWeek", label: "Previous Week" },
    { value: "previousMonth", label: "Previous Month" },
    { value: "custom", label: "Custom Range" },
  ];

  // Extract hierarchy information from user profile (similar to Events.jsx)
  const currentUserLeaderAt1 = useMemo(() => {
    if (!user) return "";
    return (
      user.leaderAt1 ||
      user.leader_at_1 ||
      user.leaderAt1Identifier ||
      user.leaderAt1Name ||
      ""
    );
  }, [user]);

  const currentUserRole = useMemo(() => {
    if (!user) return "";
    return user.role?.toLowerCase() || "";
  }, [user]);

  // Whether the user leads OTHER LEADERS, so the "those under you" view applies.
  // A plain leader@1 only runs their own cells; leaders at 12+ have downline
  // leaders. The backend re-derives the authoritative scope from the JWT.
  const hasDownline = useMemo(() => {
    if (!user) return false;
    if (
      [
        "admin",
        "super_admin",
        "supreme_admin",
        "leaderat12",
        "leaderat144",
        "leaderat1728",
      ].includes(currentUserRole)
    ) {
      return true;
    }
    return !!(
      user.is_leader_at_12 ||
      user.isLeaderAt12 ||
      user.is_leader_at_144 ||
      user.isLeaderAt144
    );
  }, [user, currentUserRole]);

  const isAdmin = useMemo(() => currentUserRole === "admin", [currentUserRole]);

  // Build hierarchy params for API calls (similar to Events.jsx)
  const buildHierarchyParams = useCallback(() => {
    const params = new URLSearchParams();
    
    // Admin sees everything
    if (isAdmin) {
      params.set("leader_at_12_view", "true");
      params.set("include_subordinate_cells", "true");
      params.set("show_all_authorized", "true");
      
      if (currentUserLeaderAt1) {
        params.set("leader_at_1_identifier", currentUserLeaderAt1);
      }
    } 
    // Users with downline (leaders at any level) can see their downline
    else if (hasDownline) {
      params.set("leader_at_12_view", "true");
      params.set("include_subordinate_cells", "true");
      params.set("show_all_authorized", "true");
      
      if (currentUserLeaderAt1) {
        params.set("leader_at_1_identifier", currentUserLeaderAt1);
      }
    }
    // Everyone else sees only their personal data
    else {
      params.set("show_personal_cells", "true");
      params.set("personal", "true");
    }
    
    return params.toString();
  }, [isAdmin, hasDownline, currentUserLeaderAt1]);

  const fetchCalendarEvents = useCallback(async () => {
    setCalendarLoading(true);

    try {
      const monthStart = new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth(),
        1,
      );
      const monthEnd = new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth() + 1,
        0,
      );
      const toDateParam = (date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      const url = `${BACKEND_URL}/stats/calendar-events?start_date=${toDateParam(monthStart)}&end_date=${toDateParam(monthEnd)}`;
      const res = await authFetch(url);
      if (!res.ok) {
        const errorBody = await res.text().catch(() => "No body");
        throw new Error(`Calendar fetch failed: ${res.status} - ${errorBody}`);
      }

      const data = await res.json();
      const events = data.events || data.data || [];
      setCalendarEvents(events);
    } catch (err) {
      console.error("Stats calendar fetch failed:", err);
    } finally {
      setCalendarLoading(false);
    }
  }, [authFetch, currentMonth]);

  const fetchOverdueCells = useCallback(
    async (forceRefresh = false) => {
      /** Uses the CELLS lock only — does not block STATS. */
      if (!canStartFetch(cellsLockRef, forceRefresh)) {
        // A fetch is already in flight; queue one more so this request
        // (e.g. a period change) is not silently dropped.
        cellsPendingRefreshRef.current = true;
        return;
      }

      setCellsLoading(true);
      setCellsError(null);

      try {
        // Derive the visible window from the selected period using
        // South-Africa-time boundaries. "Today" looks back one week so
        // recent overdue cells are still visible on the default view.
        const range = getCellPeriodRange(period);
        const startDate =
          period === "custom"
            ? customRange.start
            : period === "today"
              ? new Date(
                  Date.parse(`${range.today}T00:00:00Z`) - 6 * 86400000,
                )
                  .toISOString()
                  .slice(0, 10)
              : range.start;
        const endDate = period === "custom" ? customRange.end : range.end;

        const limit = 100;
        const hierarchyParams = buildHierarchyParams();
        const fetchPage = async (page) => {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 100000);
          try {
            const url = `${BACKEND_URL}/events/cells?all_events=true&event_type=Cells&page=${page}&limit=${limit}&start_date=${startDate}&end_date=${endDate}${hierarchyParams ? `&${hierarchyParams}` : ""}`;
            const res = await authFetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            if (!res.ok) {
              const errText = await res.text().catch(() => "No error details");
              throw new Error(`Cells page ${page} failed: ${res.status} – ${errText}`);
            }
            return await res.json();
          } catch (err) {
            clearTimeout(timeoutId);
            if (err?.name === "AbortError") return { __timeout: true, events: [] };
            throw err;
          }
        };

        const first = await fetchPage(1);
        let allEvents = first?.events || first?.cells || first?.data || first?.results || [];
        const totalPages = Number(first?.pagination?.total_pages || first?.total_pages || 1);

        if (totalPages > 1) {
          const CONCURRENCY = 4;
          for (let start = 2; start <= totalPages; start += CONCURRENCY) {
            const pages = [];
            for (let p = start; p < start + CONCURRENCY && p <= totalPages; p += 1) pages.push(p);
            const batch = await Promise.all(pages.map((p) => fetchPage(p)));
            batch.forEach((json) => {
              if (json?.__timeout) return;
              const pageEvents = json?.events || json?.cells || json?.data || json?.results || [];
              allEvents = allEvents.concat(pageEvents);
            });
          }
        }

        setCells(Array.isArray(allEvents) ? allEvents : []);
      } catch (err) {
        console.error("Stats cells fetch failed:", err);
        setCellsError(err.message || "Failed to load overdue cells");
        toast.error("Could not load overdue cells");
      } finally {
        setCellsLoading(false);
        releaseFetchLock(cellsLockRef);
        if (cellsPendingRefreshRef.current) {
          cellsPendingRefreshRef.current = false;
          fetchOverdueCells(false);
        }
      }
    },
    [authFetch, period, customRange, buildHierarchyParams],
  );
  const isOverdue = useCallback((cell) => {
    return isCellOverdue(cell);
  }, []);

  const fetchStats = useCallback(
    async (forceRefresh = false) => {
      if (!canStartFetch(statsLockRef, forceRefresh)) {
        // Queue one refresh so a period/filter change made mid-fetch is
        // applied as soon as the in-flight request completes.
        statsPendingRefreshRef.current = true;
        return;
      }

      setStats((prev) => ({ ...prev, loading: true, error: null }));

      try {
        const hierarchyParams = buildHierarchyParams();
        const periodQuery =
          period === "custom"
            ? `period=custom&start_date=${customRange.start}&end_date=${customRange.end}`
            : `period=${period}`;
        const url = `${BACKEND_URL}/stats/dashboard-comprehensive?${periodQuery}${hierarchyParams ? `&${hierarchyParams}` : ""}`;

        const response = await authFetch(url);

        if (!response.ok) {
          const errorText = await response.text();
          if (response.status === 401)
            throw new Error("Authentication required");
          throw new Error(
            `HTTP ${response.status}: ${errorText || response.statusText}`,
          );
        }

        const data = await response.json();
        console.log('DATA',data)

        setStats({
          overview: data.overview,
          events: data.events || [],
          overdueCells: data.overdueCells || data.overdue_cells || [],
          allTasks: data.allTasks || [],
          allUsers: data.allUsers || [],
          groupedTasks: (data.groupedTasks || []).map((group) => ({
            ...group,
            tasks: Array.isArray(group.tasks)
              ? group.tasks
              : Array.isArray(group.Tasks)
                ? group.Tasks
                : [],
          })),
          dateRange: data.date_range || { start: "", end: "" },
          loading: false,
          error: null,
        });
      } catch (err) {
        console.error("Fetch stats error:", err);
        setStats((prev) => ({ ...prev, loading: false, error: err.message }));
      } finally {
        releaseFetchLock(statsLockRef);
        if (statsPendingRefreshRef.current) {
          statsPendingRefreshRef.current = false;
          fetchStats(false);
        }
      }
    },
    [period, customRange, authFetch, buildHierarchyParams],
  );

  const handlePeriodChange = (e) => {
    setPeriod(e.target.value);
  };

  const handleCustomStartChange = (e) => {
    const value = e.target.value;
    if (!value) return;
    setCustomRange((prev) => ({
      start: value,
      end: value > prev.end ? value : prev.end, // keep start <= end
    }));
  };

  const handleCustomEndChange = (e) => {
    const value = e.target.value;
    if (!value) return;
    setCustomRange((prev) => ({
      start: value < prev.start ? value : prev.start, // keep start <= end
      end: value,
    }));
  };

  // Rendered next to both Period selects while period === "custom".
  const customRangeFields = (
    <>
      <TextField
        type="date"
        size="small"
        label="Start"
        value={customRange.start}
        onChange={handleCustomStartChange}
        InputLabelProps={{ shrink: true }}
        inputProps={{ max: customRange.end }}
        sx={{ width: 158 }}
      />
      <TextField
        type="date"
        size="small"
        label="End"
        value={customRange.end}
        onChange={handleCustomEndChange}
        InputLabelProps={{ shrink: true }}
        inputProps={{ min: customRange.start }}
        sx={{ width: 158 }}
      />
    </>
  );

  /**
   * CHANGE:
   * When the period changes, fetch stats and cells.
   * They won’t block each other because they use different locks.
   */
  useEffect(() => {
    fetchOverdueCells(false);
    fetchStats(false);
  }, [period, fetchOverdueCells, fetchStats]);

  const cellPeople = useMemo(
    () => extractCellPeople(cells),
    [cells],
  );

  const filteredCells = useMemo(() => {
    return filterCells(cells, {
      cellFilter,
      selectedCellPerson,
      isOverdueFn: isOverdue,
    });
  }, [cells, cellFilter, selectedCellPerson, isOverdue]);

  const overdueCellCount = useMemo(
    () => cells.filter((cell) => isOverdue(cell)).length,
    [cells, isOverdue],
  );

  const cellFilterCounts = useMemo(() => {
    return computeCellFilterCounts(cells, {
      selectedCellPerson,
      isOverdueFn: isOverdue,
    });
  }, [cells, selectedCellPerson, isOverdue]);

  const taskPeople = useMemo(
    () => {
      const peopleByValue = new Map();
      [...stats.allUsers, ...stats.groupedTasks.map((group) => group.user)]
        .filter(Boolean)
        .forEach((person) => {
          const fullName = person.fullName || [person.name, person.surname].filter(Boolean).join(" ");
          const value = person.email || person._id || fullName;
          if (fullName && value) {
            peopleByValue.set(value, {
              ...peopleByValue.get(value),
              ...person,
              fullName,
              value,
            });
          }
        });
      return [...peopleByValue.values()].sort((a, b) =>
        a.fullName.localeCompare(b.fullName),
      );
    },
    [stats.allUsers, stats.groupedTasks],
  );

  const taskPeopleLeaders = useMemo(() => {
    const membersByLeader = new Map();
    taskPeople.forEach((person) => {
      [person.leader12, person.leader144, person.leader1728]
        .filter(Boolean)
        .forEach((leaderId) => {
          const key = String(leaderId);
          membersByLeader.set(key, (membersByLeader.get(key) || 0) + 1);
        });
    });
    return taskPeople
      .map((person) => ({
        ...person,
        teamSize: membersByLeader.get(String(person._id)) || 0,
      }))
      .filter((person) => person.teamSize > 0)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [taskPeople]);

  const matchingTaskPeople = useMemo(() => {
    const query = normalizePersonSearch(taskPersonSearch);
    if (!query) return taskPeople;
    const rankMatch = (person) => {
      const fullName = normalizePersonSearch(person.fullName);
      const email = normalizePersonSearch(person.email);
      if (fullName === query || email === query) return 0;
      if (fullName.startsWith(query) || email.startsWith(query)) return 1;
      return 2;
    };
    return taskPeople
      .filter((person) =>
        normalizePersonSearch(`${person.fullName} ${person.email}`).includes(query),
      )
      .sort((a, b) => rankMatch(a) - rankMatch(b) || a.fullName.localeCompare(b.fullName));
  }, [taskPeople, taskPersonSearch]);

  const matchingTaskLeaders = useMemo(() => {
    const matchingValues = new Set(matchingTaskPeople.map((person) => person.value));
    return taskPeopleLeaders.filter((leader) => matchingValues.has(leader.value));
  }, [matchingTaskPeople, taskPeopleLeaders]);

  useEffect(() => {
    taskListRef.current?.scrollTo({ top: 0 });
  }, [taskPersonSearch, taskPeopleScope, selectedTeamLeader, taskFilter]);

  const filteredTasks = useMemo(() => {
    return stats.allTasks.filter((task) => {
      const isCompleted = isTaskCompleted(task);
      const isConsolidation = isConsolidationTask(task);
      const matchesFilter =
        taskFilter === "all" ||
        (taskFilter === "completed" && isCompleted) ||
        (taskFilter === "pending" && !isCompleted) ||
        (taskFilter === "incomplete" && !isCompleted) ||
        (taskFilter === "consolidation" && isConsolidation);
      const matchesPerson = taskMatchesPerson(
        task,
        taskPersonSearch,
        taskPeopleScope,
        taskPeople,
        user?._id || user?.id,
        selectedTeamLeader?._id,
      );

      return matchesFilter && matchesPerson;
    });
  }, [stats.allTasks, taskFilter, taskPersonSearch, taskPeopleScope, taskPeople, user, selectedTeamLeader]);

  const visibleGroupedTasks = useMemo(() => {
    const visibleIds = new Set(filteredTasks.map((task) => task._id));

    return stats.groupedTasks
      .map((group) => {
        const tasks = (group.tasks || group.Tasks || []).filter((task) =>
          visibleIds.has(task._id),
        );
        // Recompute the header counts from the FILTERED tasks so the row
        // never claims "3 captured" while only 1 filtered task is shown.
        const completedCount = tasks.filter(isTaskCompleted).length;
        return {
          ...group,
          tasks,
          totalCount: tasks.length,
          completedCount,
          incompleteCount: tasks.length - completedCount,
        };
      })
      .filter((group) => group.tasks.length > 0);
  }, [stats.groupedTasks, filteredTasks]);

  const taskFilterCounts = useMemo(() => {
    const count = (filter) =>
      stats.allTasks.filter((task) => {
        const isCompleted = isTaskCompleted(task);
        const isConsolidation = isConsolidationTask(task);
        return (
          (filter === "all" ||
            (filter === "completed" && isCompleted) ||
            (filter !== "completed" && filter !== "consolidation" && !isCompleted) ||
            (filter === "consolidation" && isConsolidation)) &&
          taskMatchesPerson(
            task,
            taskPersonSearch,
            taskPeopleScope,
            taskPeople,
            user?._id || user?.id,
            selectedTeamLeader?._id,
          )
        );
      }).length;

    return {
      all: count("all"),
      pending: count("pending"),
      completed: count("completed"),
      incomplete: count("incomplete"),
      consolidation: count("consolidation"),
    };
  }, [stats.allTasks, taskPersonSearch, taskPeopleScope, taskPeople, user, selectedTeamLeader]);

  const discipleshipSections = useMemo(() => {
    const keyOf = (value) => String(value || "").trim().toLowerCase();
    const personKeys = (person) =>
      [person?._id, person?.id, person?.email, person?.fullName]
        .filter(Boolean)
        .map(keyOf);

    const root =
      taskPeople.find((person) => keyOf(person.email) === keyOf(user?.email)) ||
      taskPeople.find(
        (person) =>
          keyOf(person._id) === keyOf(user?._id || user?.id),
      ) ||
      null;

    const rootKeys = new Set(personKeys(root));
    const direct = root
      ? taskPeople.filter(
          (person) =>
            person !== root &&
            keyOf(person.leader12) &&
            rootKeys.has(keyOf(person.leader12)),
        )
      : [];
    const directKeys = new Set(direct.flatMap(personKeys));
    const subDisciples = root
      ? taskPeople.filter(
          (person) =>
            person !== root &&
            !direct.includes(person) &&
            (
              rootKeys.has(keyOf(person.leader144)) ||
              rootKeys.has(keyOf(person.leader1728)) ||
              directKeys.has(keyOf(person.leader12))
            ),
        )
      : [];

    const rowFor = (person) => {
      const keys = new Set(personKeys(person));
      const personTasks = filteredTasks.filter((task) =>
        keys.has(keyOf(task.assignedfor)),
      );
      const completed = personTasks.filter(isTaskCompleted).length;
      const fullName =
        person.fullName ||
        [person.name, person.surname].filter(Boolean).join(" ") ||
        person.email ||
        "Unnamed person";
      return {
        key: person.email || person._id || fullName,
        fullName,
        email: person.email || "",
        total: personTasks.length,
        completed,
        incomplete: personTasks.length - completed,
      };
    };

    const fallbackSelf = {
      _id: user?._id || user?.id,
      email: user?.email,
      fullName: [user?.name, user?.surname].filter(Boolean).join(" "),
    };
    const self = root || fallbackSelf;
    const sortRows = (rows) =>
      [...rows].sort((a, b) => a.fullName.localeCompare(b.fullName));

    return [
      {
        key: "self",
        title: "My Tasks",
        description: "Your own task completion for the selected period.",
        rows: self?.email || self?.fullName ? [rowFor(self)] : [],
      },
      {
        key: "direct",
        title: "Direct Disciples",
        description: "People whose leader@12 is you.",
        rows: sortRows(direct.map(rowFor)),
      },
      {
        key: "sub",
        title: "Sub-disciples",
        description: "People under your direct disciples (leader@144 / leader@1728).",
        rows: sortRows(subDisciples.map(rowFor)),
      },
    ];
  }, [taskPeople, filteredTasks, user]);

  const getPeriodDisplayText = (periodType) => {
    switch (periodType) {
      case "today":
        return "Today";
      case "thisWeek":
        return "This Week";
      case "thisMonth":
        return "This Month";
      case "previousWeek":
        return "Previous Week";
      case "previousMonth":
        return "Previous Month";
      case "custom":
        return `Custom: ${customRange.start} – ${customRange.end}`;
      default:
        return periodType;
    }
  };

  const formatDateForExcel = (dateStr) => {
    if (!dateStr) return "";
    try {
      const date = toSATime(dateStr);
      if (!date) return dateStr;

      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      const hours = String(date.getHours()).padStart(2, "0");
      const minutes = String(date.getMinutes()).padStart(2, "0");

      return `${year}-${month}-${day} ${hours}:${minutes}`;
    } catch (e) {
      console.warn("Date formatting error:", e, "for date:", dateStr);
      return dateStr;
    }
  };

  const downloadTasksExcel = () => {
    if (filteredTasks.length === 0) {
      toast.info("No tasks data to export for the selected filters.");
      return;
    }

    const rows = filteredTasks.map((task) => ({
      "Task ID": task._id || "",
      "Task Name": task.name || task.taskType || "Untitled Task",
      "Task Type": task.type || task.taskType || "",
      "Contact Person": task.contacted_person?.name || "",
      "Assigned To": task.assignedfor || "",
      "Due Date": task.followup_date
        ? formatDateForExcel(task.followup_date)
        : "",
      Status: task.status || "pending",
    }));

    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, "Tasks");
    const workbookOutput = XLSX.write(workbook, {
      bookType: "xlsx",
      type: "array",
      bookSST: false,
    });
    const blob = new Blob([workbookOutput], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `tasks_${period}_${new Date().toISOString().split("T")[0]}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} tasks to Excel`);
  };

  const downloadCellsExcel = () => {
    if (filteredCells.length === 0) {
      toast.info("No cells data to export for the selected filters.");
      return;
    }

    const rows = filteredCells.map((cell) => ({
      "Cell ID": cell._id || "",
      "Cell Name": cell.eventName || "Unnamed Cell",
      Date: cell.date ? formatDateForExcel(cell.date) : "",
      Day: cell.day || "",
      Leader: cell.eventLeaderName || "",
      "Leader @12": getCellLeader12(cell),
      Location: cell.location || "",
      Status: cell.status || cell.Status || "incomplete",
      "Did Not Meet": cell.did_not_meet ? "Yes" : "No",
      "Attendee Count": cell.attendee_count ?? cell.attendees?.length ?? 0,
    }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(rows),
      "Cells",
    );
    XLSX.writeFile(
      workbook,
      `cells_${period}_${cellFilter}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
    toast.success(`Exported ${rows.length} cells to Excel`);
  };

  const downloadCalendarExcel = () => {
    if (calendarEvents.length === 0) {
      toast.info("No events to export for this month.");
      return;
    }

    const rows = calendarEvents.map((event) => ({
      "Event ID": event._id || "",
      "Event Name": event.eventName || "Unnamed Event",
      Date: event.date ? formatDateForExcel(event.date) : "",
      Day: event.day || "",
      Time: event.time || "",
      Location: event.location || "",
      "Event Type": event.eventTypeName || "",
      Leader: event.eventLeaderName || "",
    }));

    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, "Calendar Events");
    const month = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, "0")}`;
    const today = new Date().toISOString().split("T")[0];
    XLSX.writeFile(workbook, `calendar_events_${month}_${today}.xlsx`);
    toast.success(`Exported ${rows.length} events to Excel`);
  };
  const handleDownloadCalendar = useCallback(() => {
    if (isDownloading) return;

    try {
      setIsDownloading(true);

      if (!calendarEvents || calendarEvents.length === 0) {
        toast.warning("No calendar data available to download.");
        return;
      }

      const today = new Date().toISOString().split("T")[0];

      const dataToExport = calendarEvents.map((event) => ({
        "Event ID":     event._id || "",
        "Event Name":   event.eventName || "Unnamed Event",
        "Event Type":   event.eventTypeName || "",
        Date:           event.date ? formatDateForExcel(event.date) : "",
        Time:           event.time || "",
        Location:       event.location || "",
        "Event Leader": event.eventLeaderName || "",
        "Leader Email": event.eventLeaderEmail || "",
        Status:         event.status || event.Status || "incomplete",
        "Is Recurring": event.isRecurring ? "Yes" : "No",
        Description:    event.description || "",
        "Created At":   event.created_at ? formatDateForExcel(event.created_at) : "",
        "Updated At":   event.updated_at ? formatDateForExcel(event.updated_at) : "",
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(dataToExport);
      XLSX.utils.book_append_sheet(wb, ws, "Calendar");

      const fileName = `calendar_events_${today}.xlsx`;
      const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array", bookSST: false });
      const blob = new Blob([wbout], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = fileName;
      link.style.display = "none";
      document.body.appendChild(link);
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }, 200);

      toast.success(`Downloaded ${dataToExport.length} calendar events`);

    } catch (error) {
      console.error("Calendar download error:", error);
      toast.error("Failed to download calendar: " + error.message);
    } finally {
      setIsDownloading(false);
    }
  }, [calendarEvents, formatDateForExcel, isDownloading]);

  useEffect(() => {
    fetchCalendarEvents();
  }, [fetchCalendarEvents]);

  useEffect(() => {
    const fetchEventTypes = async () => {
      try {
        const res = await authFetch(`${BACKEND_URL}/event-types`);
        if (!res.ok) throw new Error("Failed to load event types");

        const data = await res.json();
        const types = data.eventTypes || data.data || data || [];
        setEventTypes(types);
      } catch (err) {
        console.error("Failed to load event types:", err);
        setEventTypes([
          { name: "CELLS" },
          { name: "GLOBAL" },
          { name: "SERVICE" },
          { name: "MEETING" },
          { name: "TRAINING" },
          { name: "OUTREACH" },
        ]);
      } finally {
        setEventTypesLoading(false);
      }
    };

    fetchEventTypes();
  }, [authFetch]);

  useEffect(() => {
    const handleTaskUpdate = () => {
      fetchStats(true);
      fetchOverdueCells(true);
    };

    window.addEventListener("taskUpdated", handleTaskUpdate);

    return () => {
      window.removeEventListener("taskUpdated", handleTaskUpdate);
    };
  }, [fetchStats, fetchOverdueCells]);

  const toggleExpand = useCallback((key) => {
    setExpandedUsers((prev) =>
      prev.includes(key) ? prev.filter((e) => e !== key) : [...prev, key],
    );
  }, []);

  const formatDate = useCallback((d) => {
    if (!d) return "Not set";
    try {
      const date = toSATime(d);
      if (!date) return "Not set";
      return date.toLocaleDateString("en-ZA", {
        timeZone: "Africa/Johannesburg",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "Not set";
    }
  }, []);

  const formatLocalDisplayDate = useCallback((d) => {
    if (!d) return "Not set";
    try {
      const date = toSATime(d);
      if (!date) return "Not set";
      return date.toLocaleDateString("en-ZA", {
        timeZone: "Africa/Johannesburg",
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "Not set";
    }
  }, []);

  const getEventsForDate = useCallback(
    (date) => {
      return calendarEvents.filter((e) => {
        if (!e.date) return false;

        const eventDate = new Date(e.date);
        const eventYear = eventDate.getFullYear();
        const eventMonth = String(eventDate.getMonth() + 1).padStart(2, "0");
        const eventDay = String(eventDate.getDate()).padStart(2, "0");
        const eventDateStr = `${eventYear}-${eventMonth}-${eventDay}`;

        return eventDateStr === date;
      });
    },
    [calendarEvents],
  );

  const globalEvent = eventTypes?.find(
    (et) => et.name?.toLowerCase() === "global events",
  );

  const filteredEventTypes = eventTypes?.filter((et) => !et.isTicketed);

  const handleCloseCreateEventModal = useCallback((shouldRefresh = false) => {
  setCreateEventModalOpen(false);

  if (shouldRefresh) {
    toast.success("Event created successfully!");

    fetchStats(true);
    fetchOverdueCells(true);
    fetchCalendarEvents();
  }
}, [fetchStats, fetchOverdueCells, fetchCalendarEvents]);

  const handleCreateEvent = useCallback(() => {
    setNewEventData((prev) => ({
      ...prev,
      date: selectedDate,
      eventTypeName: globalEvent?.name || "Global Events",
    }));

    setCreateEventModalOpen(true);
  }, [selectedDate, globalEvent]);

  const EnhancedCalendar = useMemo(() => {
    const eventCounts = {};
    calendarEvents.forEach((e) => {
      if (e.date) {
        const d = new Date(e.date).toISOString().split("T")[0];
        eventCounts[d] = (eventCounts[d] || 0) + 1;
      }
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = new Date().toLocaleDateString("en-CA", {
      timeZone: "Africa/Johannesburg",
    });

    const goToPreviousMonth = () =>
      setCurrentMonth((prev) => {
        const m = new Date(prev);
        m.setMonth(m.getMonth() - 1);
        return m;
      });

    const goToNextMonth = () =>
      setCurrentMonth((prev) => {
        const m = new Date(prev);
        m.setMonth(m.getMonth() + 1);
        return m;
      });

    const goToToday = () => {
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const todayStr = now.toISOString().split("T")[0];
      setCurrentMonth(now);
      setSelectedDate(todayStr);
    };

    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    const startWeekday = firstDayOfMonth.getDay();
    const daysInMonth = lastDayOfMonth.getDate();

    const days = [];
    for (let i = 0; i < startWeekday; i++) days.push(null);

    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(year, month, day);
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

      days.push({
        day,
        date: dateStr,
        dateObj,
        eventCount: eventCounts[dateStr] || 0,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
      });
    }

    while (days.length % 7 !== 0) days.push(null);

    return (
      <Box sx={{ width: "100%" }}>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            mb: 2,
          }}
        >
          <Typography variant="h6" fontWeight="medium">
            {currentMonth.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            })}
          </Typography>

          <Box sx={{ display: "flex", gap: 1 }}>
            <IconButton size="small" onClick={goToPreviousMonth}>
              <ChevronLeft fontSize="small" />
            </IconButton>

            <Button
              variant="outlined"
              size="small"
              onClick={goToToday}
              sx={{ minWidth: 80 }}
            >
              Today
            </Button>

            <IconButton size="small" onClick={goToNextMonth}>
              <ChevronRight fontSize="small" />
            </IconButton>
          </Box>
        </Box>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 0.5,
            mb: 1,
          }}
        >
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
            <Box
              key={day}
              sx={{
                py: 1,
                textAlign: "center",
                fontSize: "0.8rem",
                fontWeight: "medium",
                color: i === 0 || i === 6 ? "text.secondary" : "text.primary",
                bgcolor: i === 0 || i === 6 ? "action.hover" : "transparent",
                borderRadius: 1,
              }}
            >
              {isSmDown ? day[0] : day}
            </Box>
          ))}
        </Box>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 0.5,
          }}
        >
          {days.map((d, i) => {
            if (!d) {
              return (
                <Box
                  key={`empty-${i}`}
                  sx={{ height: 54, minHeight: 54 }}
                />
              );
            }

            return (
              <Box
                key={d.date}
                onClick={() => {
                  setSelectedDate(d.date);
                  window.scrollTo(0, 0);
                }}
                sx={{
                  height: 54,
                  minHeight: 54,
                  borderRadius: 2,
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  bgcolor: d.isSelected
                    ? "primary.main"
                    : d.isToday
                      ? "primary.50"
                      : "background.paper",
                  color: d.isSelected ? "white" : "text.primary",
                  border:
                    d.isToday && !d.isSelected ? "2px solid" : "1px solid",
                  borderColor:
                    d.isToday && !d.isSelected ? "primary.main" : "divider",
                  transition: "all 0.18s ease",
                  "&:hover": {
                    bgcolor: d.isSelected ? "primary.dark" : "action.hover",
                    transform: "scale(1.04)",
                    boxShadow: 2,
                    zIndex: 1,
                  },
                }}
              >
                <Typography
                  variant="body2"
                  fontWeight={d.isToday || d.isSelected ? "bold" : "medium"}
                >
                  {d.day}
                </Typography>

                {d.eventCount > 0 && (
                  <Box
                    sx={{
                      mt: 0.5,
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      bgcolor: d.isSelected ? "white" : "primary.main",
                    }}
                  />
                )}
              </Box>
            );
          })}
        </Box>
      </Box>
    );
  }, [calendarEvents, currentMonth, selectedDate, isSmDown]);

  const StatCard = React.memo(
    ({ title, value, subtitle, icon, color = "primary" }) => (
      <Paper
        variant="outlined"
        sx={{
          p: getResponsiveValue({ xs: 0.75, sm: 1, md: 1, lg: 1.25, xl: 1.25 }),
          textAlign: "left",
          boxShadow: 1,
          height: "100%",
          borderTop: `3px solid ${theme.palette[color].main}`,
          transition: "all 0.2s",
          "&:hover": { boxShadow: 3, transform: "translateY(-1px)" },
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          spacing={1}
          mb={0.25}
          sx={{ width: "100%" }}
        >
          <Avatar
            sx={{
              bgcolor: `${color}.main`,
              flexShrink: 0,
              width: getResponsiveValue({
                xs: 28,
                sm: 32,
                md: 32,
                lg: 36,
                xl: 36,
              }),
              height: getResponsiveValue({
                xs: 28,
                sm: 32,
                md: 32,
                lg: 36,
                xl: 36,
              }),
            }}
          >
            {icon}
          </Avatar>
          <Typography
            variant={getResponsiveValue({
              xs: "h6",
              sm: "h6",
              md: "h5",
              lg: "h5",
              xl: "h5",
            })}
            fontWeight={600}
            color={`${color}.main`}
            sx={{ flex: 1, textAlign: "right" }}
          >
            {value}
          </Typography>
        </Stack>
        <Typography
          variant={getResponsiveValue({
            xs: "caption",
            sm: "body2",
            md: "body2",
            lg: "body2",
            xl: "body2",
          })}
          color="text.secondary"
          noWrap
          sx={{ display: "block" }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="caption" color="text.secondary">
            {subtitle}
          </Typography>
        )}
      </Paper>
    ),
  );

  const SkeletonLoader = () => (
    <Container
      maxWidth="xl"
      sx={{
        p: getResponsiveValue({ xs: 1, sm: 1.5, md: 2, lg: 2, xl: 2 }),
        mt: 8,
      }}
    >
      <Box display="flex" justifyContent="flex-end" mb={2}>
        <Skeleton variant="circular" width={32} height={32} />
      </Box>

      <Grid
        container
        spacing={getResponsiveValue({ xs: 1, sm: 1.5, md: 2, lg: 2, xl: 2 })}
        mb={3}
      >
        {[...Array(3)].map((_, i) => (
          <Grid item xs={12} sm={6} md={4} key={i}>
            <Paper
              variant="outlined"
              sx={{
                p: 2,
                height: "100%",
                borderTop: "3px solid",
                borderColor: "divider",
              }}
            >
              <Box
                display="flex"
                alignItems="center"
                justifyContent="center"
                gap={1}
                mb={1}
              >
                <Skeleton variant="circular" width={32} height={32} />
                <Skeleton width={40} height={40} />
              </Box>
              <Skeleton width="80%" height={20} sx={{ mx: "auto" }} />
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Paper variant="outlined" sx={{ mb: 1.5, p: 0.5 }}>
        <Box display="flex">
          {["Overdue Cells", "Tasks", "Calendar"].map((_tab, i) => (
            <Box key={i} sx={{ flex: 1, p: 1, textAlign: "center" }}>
              <Skeleton width="100%" height={24} />
            </Box>
          ))}
        </Box>
      </Paper>

      <Paper
        sx={{
          p: 2,
          height: getResponsiveValue({
            xs: "auto",
            sm: "calc(100vh - 320px)",
            md: "calc(100vh - 320px)",
            lg: "calc(100vh - 320px)",
            xl: "calc(100vh - 320px)",
          }),
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Skeleton height={24} width={200} sx={{ mb: 2 }} />
        <Stack spacing={1.5}>
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} height={64} sx={{ borderRadius: "12px" }} />
          ))}
        </Stack>
      </Paper>
    </Container>
  );

  if (stats.loading && !stats.overview) {
    return <SkeletonLoader />;
  }

  if (stats.error && !stats.overview) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          p: 3,
        }}
      >
        <Alert
          severity="error"
          action={<Button onClick={() => fetchStats(true)}>Retry</Button>}
        >
          {stats.error}
        </Alert>
      </Box>
    );
  }

  const eventsOnSelectedDate = getEventsForDate(selectedDate);

  return (
    <Container
      maxWidth="xl"
      sx={{
        p: getResponsiveValue({ xs: 1, sm: 1.5, md: 2, lg: 2.5, xl: 3 }),
        mt: { xs: 1, md: 1.5 },
      }}
    >
      {/* Header */}
      <Box
        display="flex"
        justifyContent="space-between"
        alignItems={isXsDown ? "flex-start" : "center"}
        mb={1}
        flexDirection={isXsDown ? "column" : "row"}
        gap={1}
      >
        <Box>
          <Typography variant="h5" fontWeight="medium">
            Stats Dashboard
          </Typography>
          {stats.dateRange.start && stats.dateRange.end && (
            <Typography variant="body2" color="text.secondary">
              {formatDate(stats.dateRange.start)} –{" "}
              {formatDate(stats.dateRange.end)}
            </Typography>
          )}
        </Box>

      </Box>

      {(stats.loading || cellsLoading) && <LinearProgress sx={{ mb: 1 }} />}

      {/* Stat Cards */}
      <Grid container spacing={1} mb={1}>
        <Grid item xs={6} sm={3} md={2.5}>
          <StatCard
            title="Overdue Cells"
            color="warning"
            subtitle={getPeriodDisplayText(period)}
            value={overdueCellCount}
            icon={<Warning />}
          />
        </Grid>
        <Grid item xs={6} sm={3} md={2.5}>
          <StatCard
            title="Tasks Due"
            subtitle={getPeriodDisplayText(period)}
            color="secondary"
            value={stats.overview?.tasks_due_in_period || 0}
            icon={<Task />}
          />
        </Grid>
      </Grid>

      {/* Tabs */}
      <Paper variant="outlined" sx={{ mb: 1 }}>
        <Tabs
          variant={isSmDown ? "scrollable" : "standard"}
          centered
          value={activeTab}
          onChange={(_, v) => setActiveTab(v)}
        >
          <Tab label={`CELLS (${cells.length})`} />
          <Tab label={`TASKS (${stats.allTasks.length})`} />
          <Tab label={`CALENDAR (${calendarEvents.length} EVENTS)`} />
          {canViewStaffIntern && <Tab label="Staff & Intern Statistics" />}
        </Tabs>
      </Paper>

      {/* Tab Content */}
      <Box sx={{ minHeight: "0px" }}>
        {/* OVERDUE CELLS TAB */}
        {activeTab === 0 && (
          <Paper
            sx={{
              p: { xs: 1, sm: 1.5, md: 2 },
              height: "calc(100vh - 300px)",
              display: "flex",
              flexDirection: "column",
              borderRadius: 2,
              boxShadow: 1,
            }}
          >
            <Box mb={1.5}>
              <Box>
                <Typography variant="h6" component="div" fontWeight={600}>
                  Cells
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {getPeriodDisplayText(period)} • {filteredCells.length} found
                </Typography>
              </Box>
            </Box>

            <Box
              display="flex"
              justifyContent="flex-start"
              gap={1.5}
              alignItems="center"
              flexWrap="wrap"
              mb={0.75}
            >
                <FormControl size="small" sx={{ minWidth: { xs: 130, sm: 150 } }}>
                  <InputLabel id="overdue-period-label">Period</InputLabel>
                  <Select
                    labelId="overdue-period-label"
                    value={period}
                    label="Period"
                    onChange={handlePeriodChange}
                  >
                    {periodOptions.map((option) => (
                      <MenuItem key={option.value} value={option.value}>
                        {option.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                {period === "custom" && customRangeFields}
                <FormControl size="small" sx={{ minWidth: { xs: 150, sm: 180 } }}>
                  <InputLabel id="cell-person-label">All People</InputLabel>
                  <Select
                    labelId="cell-person-label"
                    value={selectedCellPerson}
                    label="All People"
                    onChange={(event) => setSelectedCellPerson(event.target.value)}
                  >
                    <MenuItem value="all">All People</MenuItem>
                    {cellPeople.map((person) => (
                      <MenuItem key={person} value={person}>
                        {person}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<Download />}
                  onClick={downloadCellsExcel}
                  disabled={filteredCells.length === 0}
                  sx={{ textTransform: "none", height: 40 }}
                >
                  Export Excel
                </Button>
                <Tooltip title="Refresh cells">
                  <span>
                    <IconButton
                      aria-label="Refresh cells"
                      onClick={() => fetchOverdueCells(true)}
                      disabled={cellsLoading}
                      size="small"
                      sx={{ ml: { xs: 0, md: 1 }, width: 38, height: 38 }}
                    >
                      <Refresh />
                    </IconButton>
                  </span>
                </Tooltip>
              <Tabs
                value={cellFilter}
                onChange={(_, value) => setCellFilter(value)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{
                  minWidth: 0,
                  flex: "1 1 420px",
                  minHeight: 36,
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  "& .MuiTabs-flexContainer": { justifyContent: "flex-start" },
                  "& .MuiTab-root": {
                    minHeight: 36,
                    minWidth: "auto",
                    px: { xs: 0.75, sm: 1 },
                    py: 0.5,
                    fontSize: "0.7rem",
                    fontWeight: 500,
                    textTransform: "uppercase",
                    color: "text.secondary",
                    "&.Mui-selected": {
                      color: "text.primary",
                      fontWeight: 600,
                    },
                  },
                  "& .MuiTabs-indicator": {
                    backgroundColor: "primary.main",
                    height: 3,
                  },
                }}
              >
                <Tab value="overdue" label={`OVERDUE (${cellFilterCounts.overdue})`} />
                <Tab value="incomplete" label={`INCOMPLETE (${cellFilterCounts.incomplete})`} />
                <Tab value="completed" label={`COMPLETED (${cellFilterCounts.completed})`} />
                <Tab value="did_not_meet" label={`DID NOT MEET (${cellFilterCounts.didNotMeet})`} />
                <Tab value="all" label={`ALL (${cellFilterCounts.all})`} />
              </Tabs>
            </Box>

            {cellsLoading ? (
              <Box
                sx={{
                  flexGrow: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <CircularProgress color="warning" size={60} thickness={4} />
              </Box>
            ) : cellsError ? (
              <Alert
                severity="error"
                sx={{ my: 3 }}
                action={
                  <Button
                    color="error"
                    size="small"
                    onClick={() => fetchOverdueCells(true)}
                    startIcon={<Refresh />}
                  >
                    Retry
                  </Button>
                }
              >
                {cellsError}
              </Alert>
            ) : filteredCells.length === 0 ? (
              <Box
                sx={{
                  px: 3,
                  textAlign: "center",
                  color: "text.secondary",
                  justifyContent: "center",
                  alignItems: "center",
                  flexGrow: 1,
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                <Warning
                  sx={{
                    fontSize: 90,
                    opacity: 0.25,
                    mb: 3,
                    color: "warning.main",
                  }}
                />
                <Typography variant="h6" gutterBottom>
                  No cells found
                </Typography>
                <Typography variant="body1" sx={{ maxWidth: 480 }}>
                  No cells match the selected period, person, and status.
                </Typography>
              </Box>
            ) : (
              <Box sx={{ flexGrow: 1, overflowY: "auto", pr: 1 }}>
                <Stack spacing={2}>
                  {filteredCells.map((cell) => (
                    <Card
                      key={cell._id}
                      variant="outlined"
                      sx={{
                        transition: "all 0.18s ease",
                        borderLeft: isOverdue(cell)
                          ? "4px solid #dc3545"
                          : "1px solid",
                        borderLeftColor: isOverdue(cell)
                          ? "#dc3545"
                          : "divider",
                        bgcolor: isOverdue(cell)
                          ? "error.50"
                          : "background.paper",
                        "&:hover": {
                          boxShadow: 4,
                          transform: "translateY(-2px)",
                        },
                      }}
                    >
                      <CardContent sx={{ py: 2, px: 2.5 }}>
                        <Box
                          display="flex"
                          justifyContent="space-between"
                          alignItems="flex-start"
                          gap={2}
                        >
                          <Box flex={1}>
                            <Typography variant="subtitle1" fontWeight={600}>
                              {cell.eventName || "Unnamed Cell"}
                            </Typography>
                            <Stack
                              direction="row"
                              spacing={2}
                              mt={0.5}
                              alignItems="center"
                              flexWrap="wrap"
                            >
                              {cell.date && (
                                <Box
                                  sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 1,
                                  }}
                                >
                                  <Typography
                                    variant="body2"
                                    color="text.secondary"
                                  >
                                    <Event
                                      fontSize="small"
                                      sx={{ verticalAlign: "middle", mr: 0.5 }}
                                    />
                                    {formatDate(cell.date)}
                                  </Typography>
                                  {isOverdue(cell) && (
                                    <Chip
                                      label="OVERDUE"
                                      size="small"
                                      color="error"
                                      variant="outlined"
                                      sx={{
                                        height: 20,
                                        fontSize: "0.68rem",
                                        fontWeight: "bold",
                                        borderWidth: 1.5,
                                      }}
                                    />
                                  )}
                                </Box>
                              )}
                              {cell.eventLeaderName && (
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  <People
                                    fontSize="small"
                                    sx={{ verticalAlign: "middle", mr: 0.5 }}
                                  />
                                  Leader: {cell.eventLeaderName}
                                </Typography>
                              )}
                              {getCellLeader12(cell) && (
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  Leader @12: {getCellLeader12(cell)}
                                </Typography>
                              )}
                            </Stack>
                            {cell.description && (
                              <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{ mt: 1.5, lineHeight: 1.5 }}
                              >
                                {cell.description}
                              </Typography>
                            )}
                          </Box>
                          <Box textAlign="right">
                            {isOverdue(cell) ? (
                              <Box
                                sx={{
                                  bgcolor: "#dc35451a",
                                  color: "#dc3545",
                                  border: "1px solid #dc3545",
                                  borderRadius: 1,
                                  px: 2,
                                  py: 0.75,
                                  fontSize: "0.875rem",
                                  fontWeight: "bold",
                                  whiteSpace: "nowrap",
                                  display: "inline-block",
                                }}
                              >
                                OVERDUE
                              </Box>
                            ) : (
                              <Chip
                                label={(cell.Status || "incomplete")
                                  .replace("_", " ")
                                  .toUpperCase()}
                                size="small"
                                color={
                                  cell.Status?.toLowerCase() === "complete"
                                    ? "success"
                                    : cell.Status?.toLowerCase() ===
                                        "did_not_meet"
                                      ? "error"
                                      : "default"
                                }
                                sx={{ minWidth: 110, fontWeight: 600 }}
                              />
                            )}
                            {(cell.attendee_count ?? cell.attendees?.length ?? 0) > 0 && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                display="block"
                                mt={1}
                              >
                                {cell.attendee_count ?? cell.attendees.length} attendee
                                {(cell.attendee_count ?? cell.attendees.length) !== 1 ? "s" : ""}
                              </Typography>
                            )}
                          </Box>
                        </Box>
                      </CardContent>
                    </Card>
                  ))}
                </Stack>
              </Box>
            )}
          </Paper>
        )}

        {/* TASKS TAB */}
        {activeTab === 1 && (
          <Paper
            sx={{
              p: getResponsiveValue({ xs: 1, sm: 1.5, md: 2, lg: 2, xl: 2 }),
              height: "calc(100vh - 300px)",
              display: "flex",
              flexDirection: "column",
              borderRadius: 2,
              boxShadow: 1,
            }}
          >
            {/* Filters, status tabs, and actions */}
            <Box
              sx={{
                display: "flex",
                justifyContent: "flex-start",
                alignItems: "center",
                mb: 0.75,
                flexWrap: "wrap",
                gap: 1.5,
              }}
            >
              <FormControl size="small" sx={{ minWidth: 140 }}>
                <Select
                  value={period}
                  displayEmpty
                  renderValue={(value) => (
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                      <Event sx={{ fontSize: 15, color: "text.secondary" }} />
                      <span>Period: {periodOptions.find((option) => option.value === value)?.label}</span>
                    </Box>
                  )}
                  onChange={handlePeriodChange}
                  disabled={stats.loading}
                  sx={{
                    height: 38,
                    borderRadius: 1.5,
                    fontSize: "0.78rem",
                    bgcolor: theme.palette.mode === "dark" ? "#15161c" : "background.paper",
                    "& .MuiOutlinedInput-notchedOutline": {
                      borderColor: theme.palette.mode === "dark" ? "#292b35" : "divider",
                    },
                  }}
                >
                  {periodOptions.map((opt) => (
                    <MenuItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {period === "custom" && customRangeFields}

              <Button
                size="small"
                onClick={(event) => setPeopleFilterAnchor(event.currentTarget)}
                endIcon={<KeyboardArrowDown sx={{ fontSize: 17 }} />}
                aria-haspopup="true"
                aria-expanded={Boolean(peopleFilterAnchor)}
                sx={{
                  height: 38,
                  minWidth: 148,
                  justifyContent: "space-between",
                  px: 1.4,
                  color: "text.primary",
                  border: "1px solid",
                  borderColor: theme.palette.mode === "dark" ? "#292b35" : "divider",
                  borderRadius: 1.5,
                  bgcolor: theme.palette.mode === "dark" ? "#15161c" : "background.paper",
                  fontSize: "0.78rem",
                  fontWeight: 500,
                  textTransform: "none",
                  "&:hover": {
                    bgcolor: theme.palette.mode === "dark" ? "#20212a" : "action.hover",
                    borderColor: theme.palette.mode === "dark" ? "#3b3e4b" : "text.secondary",
                  },
                }}
              >
                {taskPeopleScope === "mine"
                  ? "My People"
                  : taskPeopleScope === "team"
                    ? selectedTeamLeader?.fullName || "My People"
                    : taskPersonSearch || "All People"}
              </Button>
              <Popover
                open={Boolean(peopleFilterAnchor)}
                anchorEl={peopleFilterAnchor}
                onClose={() => setPeopleFilterAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                transformOrigin={{ vertical: "top", horizontal: "left" }}
                PaperProps={{
                  sx: {
                    mt: 0.75,
                    width: 252,
                    maxHeight: 380,
                    overflow: "hidden",
                    color: theme.palette.mode === "dark" ? "#f4f5f8" : "text.primary",
                    bgcolor: theme.palette.mode === "dark" ? "#191a22" : "background.paper",
                    border: "1px solid",
                    borderColor: theme.palette.mode === "dark" ? "#292b35" : "divider",
                    borderRadius: 1.5,
                    boxShadow: "0 12px 32px rgba(0,0,0,0.28)",
                  },
                }}
              >
                <Box sx={{ px: 1.25, pt: 1, pb: 0.5 }}>
                  <TextField
                    fullWidth
                    size="small"
                    value={taskPersonSearch}
                    onChange={(event) => setTaskPersonSearch(event.target.value)}
                    placeholder="Search people"
                    aria-label="Search people"
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <Search sx={{ fontSize: 17, color: "#12a5b5" }} />
                        </InputAdornment>
                      ),
                    }}
                    sx={{
                      "& .MuiOutlinedInput-root": {
                        height: 32,
                        color: "inherit",
                        fontSize: "0.72rem",
                        bgcolor: theme.palette.mode === "dark" ? "#15161c" : "action.hover",
                        "& fieldset": { borderColor: "transparent" },
                        "&:hover fieldset": { borderColor: "#343744" },
                        "&.Mui-focused fieldset": { borderColor: "#12a5b5" },
                      },
                    }}
                  />
                </Box>
                <Box sx={{ maxHeight: 325, overflowY: "auto", px: 0.75, pb: 0.75 }}>
                  <List dense disablePadding>
                    <ListItemButton
                      selected={taskPeopleScope === "all" && !taskPersonSearch}
                      onClick={() => {
                        setTaskPeopleScope("all");
                        setSelectedTeamLeader(null);
                        setTaskPersonSearch("");
                        setPeopleFilterAnchor(null);
                      }}
                      sx={peopleFilterItemSx(theme)}
                    >
                      <Typography variant="caption" sx={{ flex: 1, fontWeight: 600 }}>
                        All People
                      </Typography>
                      {taskPeopleScope === "all" && !taskPersonSearch && <Check sx={{ fontSize: 15, color: "#12a5b5" }} />}
                    </ListItemButton>
                    {matchingTaskLeaders.length > 0 && (
                      <>
                        <Typography sx={peopleFilterSectionSx(theme)}>
                          Leaders (includes their team)
                        </Typography>
                        {matchingTaskLeaders.map((leader, index) => (
                          <ListItemButton
                            key={`leader-${leader.value}`}
                            selected={taskPeopleScope === "team" && selectedTeamLeader?.value === leader.value}
                            onClick={() => {
                              setTaskPeopleScope("team");
                              setSelectedTeamLeader(leader);
                              setTaskPersonSearch("");
                              setPeopleFilterAnchor(null);
                            }}
                            sx={peopleFilterItemSx(theme)}
                          >
                            <Avatar sx={peopleFilterAvatarSx(index)}>{leader.fullName.charAt(0).toUpperCase()}</Avatar>
                            <Typography variant="caption" noWrap sx={{ flex: 1, fontSize: "0.7rem" }}>
                              {leader.fullName}
                            </Typography>
                            <Typography variant="caption" sx={{ color: "text.disabled", fontSize: "0.62rem" }}>
                              +{leader.teamSize} people
                            </Typography>
                          </ListItemButton>
                        ))}
                      </>
                    )}

                    {matchingTaskPeople.length > 0 && (
                      <>
                        <Typography sx={peopleFilterSectionSx(theme)}>
                          Individual Members
                        </Typography>
                        {matchingTaskPeople.map((person, index) => (
                          <ListItemButton
                            key={`person-${person.value}`}
                            onClick={() => {
                              setTaskPeopleScope("all");
                              setSelectedTeamLeader(null);
                              setTaskPersonSearch(person.fullName);
                              setPeopleFilterAnchor(null);
                            }}
                            sx={peopleFilterItemSx(theme)}
                          >
                            <Avatar sx={peopleFilterAvatarSx(index + matchingTaskLeaders.length)}>
                              {person.fullName.charAt(0).toUpperCase()}
                            </Avatar>
                            <Typography variant="caption" noWrap sx={{ flex: 1, fontSize: "0.7rem" }}>
                              {person.fullName}
                            </Typography>
                          </ListItemButton>
                        ))}
                      </>
                    )}

                    {!matchingTaskPeople.length && taskPersonSearch && (
                      <Typography sx={{ px: 1.5, py: 2, color: "text.secondary", fontSize: "0.7rem" }}>
                        No matching people
                      </Typography>
                    )}
                  </List>
                </Box>
              </Popover>

              <Button
                size="small"
                variant={taskView === "discipleship" ? "contained" : "outlined"}
                startIcon={<People />}
                onClick={() =>
                  setTaskView((current) =>
                    current === "discipleship" ? "people" : "discipleship",
                  )
                }
                sx={{ textTransform: "none", height: 40, whiteSpace: "nowrap" }}
              >
                {taskView === "discipleship" ? "All People" : "Discipleship"}
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<Download />}
                onClick={downloadTasksExcel}
                disabled={filteredTasks.length === 0}
                sx={{ textTransform: "none", height: 40 }}
              >
                Export Excel
              </Button>
              <Tooltip title="Refresh tasks">
                <span>
                  <IconButton
                    aria-label="Refresh tasks"
                    onClick={() => fetchStats(true)}
                    disabled={stats.loading}
                    size="small"
                    sx={{ ml: { xs: 0, md: 1 }, width: 38, height: 38 }}
                  >
                    <Refresh />
                  </IconButton>
                </span>
              </Tooltip>

              <Tabs
                value={taskFilter}
                onChange={(_, value) => setTaskFilter(value)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{
                  minWidth: 0,
                  flex: "1 1 420px",
                  minHeight: 36,
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  "& .MuiTabs-flexContainer": { justifyContent: "flex-start" },
                  "& .MuiTab-root": {
                    minHeight: 36,
                    minWidth: "auto",
                    px: { xs: 0.75, sm: 1 },
                    py: 0.5,
                    fontSize: "0.7rem",
                    fontWeight: 500,
                    textTransform: "uppercase",
                    color: "text.secondary",
                    "&.Mui-selected": {
                      color: "text.primary",
                      fontWeight: 600,
                    },
                  },
                  "& .MuiTabs-indicator": {
                    backgroundColor: "primary.main",
                    height: 3,
                  },
                }}
              >
                <Tab value="all" label={`ALL CONTACTS (${taskFilterCounts.all})`} />
                <Tab value="pending" label={`PENDING (${taskFilterCounts.pending})`} />
                <Tab value="completed" label={`COMPLETED (${taskFilterCounts.completed})`} />
                <Tab value="incomplete" label={`INCOMPLETE (${taskFilterCounts.incomplete})`} />
                <Tab value="consolidation" label={`CONSOLIDATION (${taskFilterCounts.consolidation})`} />
              </Tabs>
            </Box>

            {/* Task List Content */}
            <Box
              ref={taskListRef}
              sx={{
                flexGrow: 1,
                overflow: "auto",
                pr: 1,
                "&::-webkit-scrollbar": { width: "6px" },
                "&::-webkit-scrollbar-track": {
                  background: "#f1f1f1",
                  borderRadius: "3px",
                },
                "&::-webkit-scrollbar-thumb": {
                  background: "#888",
                  borderRadius: "3px",
                },
                "&::-webkit-scrollbar-thumb:hover": { background: "#555" },
              }}
            >
              {taskView === "discipleship" ? (
                <DiscipleshipRollup sections={discipleshipSections} />
              ) : visibleGroupedTasks.length === 0 && !stats.loading ? (
                <Box
                  sx={{
                    textAlign: "center",
                    py: 6,
                    color: "text.secondary",
                    border: "2px dashed",
                    borderColor: "divider",
                    borderRadius: 1.5,
                  }}
                >
                  <Task sx={{ fontSize: 48, opacity: 0.3, mb: 1.5 }} />
                  <Typography variant="body1">No tasks found</Typography>
                  <Typography variant="caption" sx={{ fontSize: "0.75rem" }}>
                    No tasks found for the selected filters.
                  </Typography>
                </Box>
              ) : (
                <Stack spacing={1.5}>
                  {visibleGroupedTasks.map((group) => {
                    const key = group.user?.email || group.user?.fullName || "unknown";
                    return (
                      <TaskGroupRow
                        key={key}
                        group={group}
                        isExpanded={expandedUsers.includes(key)}
                        onToggle={toggleExpand}
                        formatDate={formatDate}
                      />
                    );
                  })}
                </Stack>
              )}
            </Box>
          </Paper>
        )}

        {/* CALENDAR TAB */}
        {activeTab === 2 && (
          <>
            <Paper
              sx={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                borderRadius: 2,
                boxShadow: 1,
                minHeight: { xs: "auto", md: "500px" },
              }}
            >
              <Box
                sx={{
                  p: { xs: 2, md: 2.5 },
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  flexShrink: 0,
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 2,
                  }}
                >
                  <Typography variant="subtitle1" fontWeight="medium">
                    Event Calendar ({calendarEvents.length} events total)
                  </Typography>
                <Box display="flex" gap={1}>
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<Download />}
                    onClick={downloadCalendarExcel}
                    disabled={calendarEvents.length === 0}
                    sx={{ textTransform: "none" }}
                  >
                    Export Excel
                  </Button>
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<Add />}
                    onClick={handleCreateEvent}
                  >
                    Create Event
                  </Button>
                </Box>
              </Box>
              </Box>

              <Box
                sx={{
                  flex: 1,
                  display: "flex",
                  flexDirection: { xs: "column", md: "row" },
                  gap: 0,
                  overflow: "hidden",
                }}
              >
                <Box
                  sx={{
                    flex: { xs: "1 1 auto", md: "0 0 420px" },
                    overflowY: "auto",
                    p: { xs: 2, md: 2.5 },
                    borderRight: { md: "1px solid" },
                    borderColor: "divider",
                  }}
                >
                  {EnhancedCalendar}
                </Box>

                <Box
                  sx={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    bgcolor: "background.default",
                    overflow: "hidden",
                  }}
                >
                  <Box
                    sx={{
                      p: { xs: 2, md: 2.5 },
                      pb: 1,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      bgcolor: "background.paper",
                      zIndex: 1,
                    }}
                  >
                    <Typography variant="subtitle1" component="div">
                      Events on {formatLocalDisplayDate(selectedDate)}
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{ ml: 1.5, color: "text.secondary" }}
                      >
                        ({eventsOnSelectedDate.length} event
                        {eventsOnSelectedDate.length !== 1 ? "s" : ""})
                      </Typography>
                    </Typography>
                  </Box>

                  {calendarLoading ? (
                    <Box
                      sx={{
                        flex: 1,
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                      }}
                    >
                      <CircularProgress />
                    </Box>
                  ) : eventsOnSelectedDate.length === 0 ? (
                    <Box
                      sx={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "text.secondary",
                        textAlign: "center",
                        p: 4,
                      }}
                    >
                      <Event sx={{ fontSize: 64, opacity: 0.3, mb: 2 }} />
                      <Typography variant="h6" gutterBottom>
                        No events on this date
                      </Typography>
                      <Button
                        variant="outlined"
                        startIcon={<Add />}
                        onClick={handleCreateEvent}
                        sx={{ mt: 2 }}
                      >
                        Create Event for this day
                      </Button>
                    </Box>
                  ) : (
                    <Box
                      sx={{
                        flex: 1,
                        overflowY: "auto",
                        px: { xs: 2, md: 2.5 },
                        py: 1,
                        pb: 3,
                      }}
                    >
                      <Stack spacing={2}>
                        {eventsOnSelectedDate.slice(0, 2).map((e) => (
                          <Card
                            key={e._id}
                            variant="outlined"
                            sx={{
                              p: 2,
                              borderRadius: 2,
                              transition: "all 0.2s",
                              "&:hover": {
                                boxShadow: 3,
                                transform: "translateY(-2px)",
                              },
                            }}
                          >
                            <Typography
                              variant="subtitle2"
                              fontWeight="medium"
                              gutterBottom
                            >
                              {e.eventName || "Unnamed Event"}
                            </Typography>
                            <Box
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 1,
                                mb: 0.5,
                              }}
                            >
                              <Event fontSize="small" color="action" />
                              <Typography
                                variant="body2"
                                color="text.secondary"
                              >
                                {formatLocalDisplayDate(e.date)} •{" "}
                                {e.time || "No time specified"}
                              </Typography>
                            </Box>
                            <Box
                              sx={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 1,
                                mt: 1,
                              }}
                            >
                              <Chip
                                label={e.eventTypeName || "Event"}
                                size="small"
                                color="primary"
                                variant="outlined"
                              />
                              {e.location && (
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  {e.location}
                                </Typography>
                              )}
                            </Box>
                            {e.eventLeaderName && (
                              <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{ mt: 1 }}
                              >
                                Leader: {e.eventLeaderName}
                              </Typography>
                            )}
                          </Card>
                        ))}
                      </Stack>
                      {eventsOnSelectedDate.length > 0 && (
                        <Box sx={{ textAlign: "center", mt: 3, pb: 2 }}>
                          <Button
                            variant="outlined"
                            size="small"
                            onClick={() => setViewMoreModalOpen(true)}
                          >
                            View all {eventsOnSelectedDate.length} events
                          </Button>
                        </Box>
                      )}
                    </Box>
                  )}
                </Box>
              </Box>
            </Paper>

            <Dialog
              open={viewMoreModalOpen}
              onClose={() => setViewMoreModalOpen(false)}
              maxWidth="sm"
              fullWidth
            >
              <DialogTitle>
                All Events on {formatLocalDisplayDate(selectedDate)} (
                {eventsOnSelectedDate.length})
              </DialogTitle>
              <DialogContent dividers>
                <Stack spacing={2}>
                  {eventsOnSelectedDate.map((e) => (
                    <Card
                      key={e._id}
                      variant="outlined"
                      sx={{ p: 2, borderRadius: 2 }}
                    >
                      <Typography
                        variant="subtitle2"
                        fontWeight="medium"
                        gutterBottom
                      >
                        {e.eventName || "Unnamed Event"}
                      </Typography>
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 1,
                          mb: 0.5,
                        }}
                      >
                        <Event fontSize="small" color="action" />
                        <Typography variant="body2" color="text.secondary">
                          {formatLocalDisplayDate(e.date)} •{" "}
                          {e.time || "No time specified"}
                        </Typography>
                      </Box>
                      <Box
                        sx={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 1,
                          mt: 1,
                        }}
                      >
                        <Chip
                          label={e.eventTypeName || "Event"}
                          size="small"
                          color="primary"
                          variant="outlined"
                        />
                        {e.location && (
                          <Typography variant="body2" color="text.secondary">
                            {e.location}
                          </Typography>
                        )}
                      </Box>
                      {e.eventLeaderName && (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{ mt: 1 }}
                        >
                          Leader: {e.eventLeaderName}
                        </Typography>
                      )}
                    </Card>
                  ))}
                </Stack>
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setViewMoreModalOpen(false)}>
                  Close
                </Button>
              </DialogActions>
            </Dialog>
          </>
        )}
      </Box>
      {/* CREATE EVENT MODAL - Consistent with your first example */}
<Dialog
  open={createEventModalOpen}
  onClose={() => setCreateEventModalOpen(false)}
  maxWidth="md"
  fullWidth
  fullScreen={isXsDown}
  PaperProps={{
    sx: {
      borderRadius: 3,
      boxShadow: 24,
      overflow: "hidden",
    },
  }}
>
  <DialogTitle
    sx={{
      backgroundColor: theme.palette.mode === "dark" ? "#1e1e1e" : "#1976d2",
      color: "white",
      p: 3,
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
    }}
  >
    <Box>
      <Typography variant="h6" fontWeight="bold">
        Create New Event
      </Typography>
      <Typography variant="body2" sx={{ opacity: 0.9 }}>
        {formatLocalDisplayDate(selectedDate)}
      </Typography>
    </Box>
    <IconButton onClick={() => setCreateEventModalOpen(false)} sx={{ color: "white" }}>
      <Close />
    </IconButton>
  </DialogTitle>

  <DialogContent sx={{ p: 0, overflow: "auto" }}>
    <Box
      sx={{
        height: "100%",
        overflow: "auto",
        backgroundColor: theme.palette.mode === "dark"
          ? theme.palette.background.paper
          : "white",
      }}
    >
      <CreateEvents
        key={newEventData.eventTypeName || "default"}
        user={JSON.parse(localStorage.getItem("userProfile") || "{}")}
        isModal={true}
        onClose={handleCloseCreateEventModal}
        selectedEventType={newEventData.eventTypeName}
        selectedEventTypeObj={
          eventTypes.find((et) => et.name === newEventData.eventTypeName) ?? null
        }
        eventTypes={filteredEventTypes}
        defaultEventType={globalEvent?.name || "Global Events"}
      />
    </Box>
  </DialogContent>
</Dialog>

        {activeTab === 3 && canViewStaffIntern && (
          <Paper
            sx={{
              p: getResponsiveValue({ xs: 1, sm: 1.5, md: 2, lg: 2, xl: 2 }),
              borderRadius: 2,
              boxShadow: 1,
            }}
          >
            <StaffInternStatistics
              authFetch={authFetch}
              currentUser={user}
              backendUrl={BACKEND_URL}
            />
          </Paper>
        )}

    </Container>
  );
};

export default StatsDashboard;