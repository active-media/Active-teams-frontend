import React, {
  useState,
  useEffect,
  useRef,
  useContext,
  useMemo,
  useCallback,
} from "react";
import {
  Checkbox,
  FormControlLabel,
  Menu,
  DialogContentText,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import { HeadcountCard, SurplusDeficitCard, getEffectiveHeadcount } from "../Pages/HeadcountCards";
import {
  Box,
  Typography,
  Paper,
  TextField,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  IconButton,
  useTheme,
  useMediaQuery,
  TablePagination,
  MenuItem,
  Select,
  Chip,
  Card,
  CardContent,
  Stack,
  Divider,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tooltip,
  Skeleton,
  Tabs,
  Tab,
} from "@mui/material";
import { DataGrid } from "@mui/x-data-grid";
import AddPersonDialog from "../components/AddPersonDialog";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import GroupIcon from "@mui/icons-material/Group";
import PersonAddAltIcon  from "@mui/icons-material/PersonAddAlt";
import MergeIcon from "@mui/icons-material/Merge";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import CloseIcon from "@mui/icons-material/Close";
import SaveIcon from "@mui/icons-material/Save";
import RefreshIcon from "@mui/icons-material/Refresh";
// "@aldabil/react-scheduler"
import ConsolidationModal from "../components/ConsolidationModal";
import EmojiPeopleIcon from "@mui/icons-material/EmojiPeople";
import EventHistory from "../components/EventHistory";
import { saveToEventHistory } from "../utils/eventhistory";
import DownloadIcon from "@mui/icons-material/Download";
import DeleteConfirmationModal from "../components/DeleteConfirmationModal";
import EventHistoryModal from "../components/EventHistoryModal";
import { AuthContext } from "../contexts/AuthContext";
import * as XLSX from "xlsx";
import DeleteForeverIcon from "@mui/icons-material/DeleteForever";
import { useTaskUpdate } from "../contexts/TaskUpdateContext";
import {
  getTokens,
  outlinedBtnSx as sharedOutlinedBtnSx,
} from "../theme/checkinTokens";
import {
  getEntryId,
  findPresentEntry,
  isNewInSet,
  newIdentitySet,
  classifyToggleAdd,
  classifyToggleRemove,
  newPeopleFromPresent,
  saDateKey,
  saTodayKey,
} from "../utils/serviceCheckinToggle";

const isTodayService = (event) => {
  if (!event || !event.rawDate && !event.date) return false;
  const dateString = event.date
  const today = new Date();
  
  // Format today as YYYY-MM-DD in local time
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  const todayString = `${year}-${month}-${day}`;
  
  return dateString === todayString;
};

const BASE_URL = `${import.meta.env.VITE_BACKEND_URL}`;
const DISPLAY = "'Bricolage Grotesque', 'Figtree', system-ui, sans-serif";
const BODY = "'Figtree', system-ui, sans-serif";

const CACHE_DURATION = 5 * 60 * 1000;

function buildSearchableText(person) {
  const leaderText = Array.isArray(person.leaders)
    ? person.leaders.map((l) => l?.name || l?.fullName || (typeof l === "string" ? l : "")).join(" ")
    : [
        person.leader1 || person["Leader @1"] || person.leader_at_1 || "",
        person.leader12 || person["Leader @12"] || person.leader_at_12 || "",
        person.leader144 || person["Leader @144"] || person.leader_at_144 || "",
      ].join(" ");

  return [
    person.full_name || person.fullName || "",
    person.name || person.Name || "",
    person.surname || person.Surname || "",
    person.email || person.Email || "",
    person.phone || person.number || person.Number || "",
    leaderText,
    person.gender || person.Gender || "",
    person.stage || person.Stage || "",
    person.invitedBy || person.InvitedBy || "",
    person.address || person.Address || "",
  ]
    .join(" ")
    .toLowerCase();
}

function matchesSearch(person, terms) {
  const text = buildSearchableText(person);
  return terms.every((t) => text.includes(t));
}

const PRIORITY_PEOPLE = [
  { firstNameIncludes: ["vick", "vic", "vicky"], surnameIncludes: ["ensl"] },
  { firstNameIncludes: ["gav", "gavin", "gavyn"], surnameIncludes: ["ensl"] },
];
function isPriorityPerson(first, last) {
  const fn = (first || "").toLowerCase();
  const sn = (last || "").toLowerCase();
  return PRIORITY_PEOPLE.some(
    (p) =>
      p.surnameIncludes.some((s) => sn.includes(s)) &&
      p.firstNameIncludes.some((f) => fn.includes(f)),
  );
}

function normalisePerson(p) {
  let leader1 = "",
    leader12 = "",
    leader144 = "";

  if (Array.isArray(p.leaders) && p.leaders.length) {
    for (const l of p.leaders) {
      if (l.level === 1 && !leader1) leader1 = l.name || "";
      if (l.level === 12 && !leader12) leader12 = l.name || "";
      if (l.level === 144 && !leader144) leader144 = l.name || "";
    }
  }
  if (!leader1) leader1 = p["Leader @1"] || p.leader1 || "";
  if (!leader12) leader12 = p["Leader @12"] || p.leader12 || "";
  if (!leader144) leader144 = p["Leader @144"] || p.leader144 || "";

  const name = p.Name || p.name || "";
  const surname = p.Surname || p.surname || "";

  return {
    _id: p._id,
    person_id: p.person_id || p.Person_id || p.personId , 
    name, surname,
    email: p.Email || p.email || "",
    phone: p.Number || p.number || p.phone || "",
    number: p.Number || p.number || p.phone || "",
    leader1,
    leader12,
    leader144,
    gender: p.Gender || p.gender || "",
    address: p.Address || p.address || "",
    birthday: p.Birthday || p.birthday || "",
    dob: p.Birthday || p.birthday || "",
    invitedBy: p.InvitedBy || p.invitedBy || "",
    stage: p.Stage || p.stage || "Win",
    dateCreated:
      p.DateCreated || p.created_at || p.createdAt || p.CreatedAt || "",
    created_at:
      p.created_at || p.DateCreated || p.createdAt || p.CreatedAt || "",
    fullName: p.FullName || `${name} ${surname}`.trim(),
    leaders: p.leaders || [],
    LeaderId: p.LeaderId || p.leaderId || null,
    LeaderPath: p.LeaderPath || p.leaderPath || [],
    Organization: p.Organization || p.organisation || p.org_id || "",
  };
}

function s2ab(s) {
  const buf = new ArrayBuffer(s.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < s.length; i++) view[i] = s.charCodeAt(i) & 0xff;
  return buf;
}

const emptyForm = {
  name: "",
  surname: "",
  email: "",
  phone: "",
  number: "",
  gender: "",
  invitedBy: "",
  leader1: "",
  leader12: "",
  leader144: "",
  stage: "Win",
  dob: "",
  address: "",
};

const cleanEventId = (id) => id?.split("_")[0] ?? id;

const getCachedPeople = () => {
  const cache = window.globalPeopleCache;
  if (Array.isArray(cache)) return cache;
  if (cache && Array.isArray(cache.data)) return cache.data;
  return null;
};

const getCacheTimestamp = () => {
  const cache = window.globalPeopleCache;
  if (cache && typeof cache === "object" && cache.timestamp)
    return cache.timestamp;
  return window.globalCacheTimestamp;
};

const fetchCompletePeopleCache = async (authFetch, initialResponse) => {
  let response = initialResponse;
  while (true) {
    if (!response?.ok) {
      throw new Error("Failed to fetch people cache");
    }

    const data = await response.json();
    if (!data?.success) {
      throw new Error(data?.error || "People cache returned an error");
    }

    const refreshPending =
      data.is_complete === false ||
      data.source === "stale_cache" ||
      data.refresh_queued === true;
    if (!refreshPending) {
      return Array.isArray(data.cached_data) ? data.cached_data : [];
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));
    response = await authFetch(`${BASE_URL}/cache/people`);
  }
};

// Local YYYY-MM-DD for today, used to fetch only today's events at startup.
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Fresh rows replace older copies with the same session_id; everything else is kept.
const mergeEvents = (prev, fresh) => {
  const ids = new Set(fresh.map((e) => e.session_id));
  return [...fresh, ...prev.filter((e) => !ids.has(e.session_id))];
};

function ServiceCheckIn() {
  const { authFetch, user } = useContext(AuthContext);
  const { notifyTaskUpdate } = useTaskUpdate();

  const [attendees, setAttendees] = useState(() => {
    const cache = getCachedPeople();
    const ts = getCacheTimestamp();
    if (cache && ts && Date.now() - ts < CACHE_DURATION) {
      return cache.map(normalisePerson);
    }
    return [];
  });

  const [currentSessionId, setCurrentSessionId] = useState("");//session_id
  const [eventSearch, setEventSearch] = useState("");
  const [events, setEvents] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(100);
  const [openDialog, setOpenDialog] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [newPeopleModalOpen, setNewPeopleModalOpen] = useState(false);
  const [consolidatedModalOpen, setConsolidatedModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState(null);
  const [consolidationOpen, setConsolidationOpen] = useState(false);
  const [sortModel, setSortModel] = useState([]);
  const [realTimeData, setRealTimeData] = useState(null);
  const [presentCount, setPresentCount] = useState(0);
  const [newPeopleCount, setNewPeopleCount] = useState(0);
  const [, setHasDataLoaded] = useState(attendees.length > 0);
  const [isLoadingPeople, setIsLoadingPeople] = useState(
    attendees.length === 0,
  );
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isClosingEvent, setIsClosingEvent] = useState(false);
  const [saveSummaryOpen, setSaveSummaryOpen] = useState(false);
  const [headcountValue, setHeadcountValue] = useState("0");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [modalSearch, setModalSearch] = useState("");
  const [modalPage, setModalPage] = useState(0);
  const [modalRowsPerPage, setModalRowsPerPage] = useState(100);
  const [newPeopleSearch, setNewPeopleSearch] = useState("");
  const [newPeoplePage, setNewPeoplePage] = useState(0);
  const [newPeopleRowsPerPage, setNewPeopleRowsPerPage] = useState(100);
  const [consolidatedSearch, setConsolidatedSearch] = useState("");
  const [consolidatedPage, setConsolidatedPage] = useState(0);
  const [consolidatedRowsPerPage, setConsolidatedRowsPerPage] = useState(100);
  const [activeTab, setActiveTab] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);
  const [checkInLoading, setCheckInLoading] = useState(new Set());
  // Always points at the latest checkInLoading so the polling interval can read
  // it without the effect having to re-subscribe on every check-in click.
  const checkInLoadingRef = useRef(checkInLoading);
  checkInLoadingRef.current = checkInLoading;
  const [deleteConfirmation, setDeleteConfirmation] = useState({
    open: false,
    personId: null,
    personName: "",
  });
  const [eventHistoryModal, setEventHistoryModal] = useState({
    open: false,
    event: null,
    type: null,
    data: [],
  });
  const [formData, setFormData] = useState(emptyForm);
  const [, setContextMenu] = useState({
    mouseX: null,
    mouseY: null,
    data: null,
    type: null,
  });

  const theme = useTheme();
  const isXs = useMediaQuery("(max-width: 480px)");
  const isSm = useMediaQuery(theme.breakpoints.down("sm"));
  const isMd = useMediaQuery(theme.breakpoints.down("md"));
  const isLg = useMediaQuery(theme.breakpoints.down("lg"));
  const isDarkMode = theme.palette.mode === "dark";

  const accent = theme.palette.primary.main;
  const ink = isDarkMode ? "#f1f0f8" : "#1c1b2e";
  const mute = isDarkMode ? "#9a98b0" : "#6c6a80";
  const line = isDarkMode ? "#2a2a38" : "#e3e1ec";
  const fieldBg = isDarkMode ? "#1d1d29" : "#f8f7fb";
  const cardBg = isDarkMode ? "#16161f" : "#ffffff";
  const modalTokens = getTokens(isDarkMode);
  const modalPaperSx = {
    borderRadius: "18px",
    bgcolor: modalTokens.cardBg,
    border: `1px solid ${modalTokens.line}`,
    backgroundImage: "none",
    m: 2,
    maxHeight: "90vh",
    ...(isSm && !isXs && { mx: 1.5 }),
  };
  const outlinedBtnSx = {
    height: 44,
    borderRadius: "12px",
    textTransform: "none",
    fontWeight: 600,
    fontFamily: BODY,
    color: ink,
    borderColor: line,
    borderWidth: 1.5,
    bgcolor: cardBg,
    "&:hover": { borderColor: accent, borderWidth: 1.5, bgcolor: cardBg },
  };
  const iconBtnSx = useCallback((disabled) => ({
    p: isSm ? "4px" : "7px",
    color: mute,
    opacity: disabled ? 0.4 : 1,
    "&:hover": { bgcolor: fieldBg, color: ink },
  }), [isSm, mute, fieldBg, ink]);

  const rv = useCallback(
    (xs, sm, md, lg, xl) => {
      if (isXs) return xs;
      if (isSm) return sm;
      if (isMd) return md;
      if (isLg) return lg;
      return xl;
    },
    [isXs, isSm, isMd, isLg],
  );

  const containerPadding = rv(1.5, 1, 1, 1, 2);
  const cardSpacing = rv(0.5, 1, 1.25, 1.5, 1.5);

  const attendeeMap = useMemo(() => {
    const map = new Map();
    attendees.forEach((a) => {
      if (a._id) map.set(a._id, a);
      if (a.person_id) map.set(a.person_id, a);
    });
    return map;
  }, [attendees]);

  // Declared up here because several callbacks below list it as a dependency.
  const getEventId = useCallback(
    (sessionId) => events.find((e) => e.session_id === sessionId)?.event_id,
    [events],
  );

  const getFilteredEvents = useCallback((eventsList = events) => {
  
    return eventsList.filter(event => {
      const typeName = (event.eventType || "").toLowerCase();
      if (["cells", "all cells", "cell"].includes(typeName)) return false;
      if (event.isGlobal !== true && event.isGlobal !== "true") return false;
      const status = event.status?.toLowerCase() || "";
      if (["complete", "closed", "cancelled", "did_not_meet"].includes(status)) return false;
      return isTodayService(event);
    });
  }, [events]);

  const menuEvents = useMemo(() => {
    const filtered = getFilteredEvents();
    
    const list = [...filtered];

    // Only preserve currentSessionId in the dropdown if it's actually a valid today event.
    // Don't re-add stale/closed events from previous weeks.
    if (currentSessionId && !list.some(ev => ev.session_id === currentSessionId)) {
      const cur = events.find(ev => ev.session_id === currentSessionId);
      if (cur && getFilteredEvents([cur]).length > 0) {
        list.unshift(cur);
      }
    }
    return list;
  }, [events, currentSessionId, getFilteredEvents]);

  const fetchRealTimeEventData = useCallback(async (sessionId) => {
    if (!sessionId) return null;
    try {
      const currentEvent = events.find(
        (entry) =>
          entry?.session_id == sessionId
      );
      const isMenuEvent = menuEvents.includes(currentEvent);
     

      const eventId = currentEvent?.event_id;
      const historyUrl = isMenuEvent
        ? `${BASE_URL}/service-checkin/events-history?session_id=${encodeURIComponent(sessionId)}`
        : `${BASE_URL}/service-checkin/real-time-data?event_id=${encodeURIComponent(eventId)}`;

      const res = await authFetch(historyUrl);
      if (!res.ok) return null;
      const payload = await res.json();
      if (!payload || typeof payload !== "object") return null;

      const attendeesArr = payload.present_attendees ?? payload.attendees ?? [];
      const newPeopleArr = payload.new_people ?? payload.newPeople ?? [];
      const consolidationsArr = payload.consolidations ?? payload.consolidatedData ?? [];
      setPresentCount(payload.present_count);
      setNewPeopleCount(payload.new_people_count ?? newPeopleArr.length);
      return {
        ...payload,
        success: payload.success ?? true,
        present_attendees: attendeesArr,
        new_people: newPeopleArr,
        consolidations: consolidationsArr,
        present_count:
          payload.present_count,
        new_people_count:
          payload.new_people_count ?? newPeopleArr.length,
        consolidation_count:
          payload.consolidation_count ?? consolidationsArr.length,
      };
    } catch { return null; }
  }, [authFetch, events, menuEvents]);

  // Captures made by this browser session. A non-recurring service stores its
  // attendees in the event's root array while consolidations live in the
  // date-scoped attendance bucket; the server real-time read can therefore
  // return a different (empty/stale) attendee list. Until the backend read is
  // fixed, keep session captures visible across refetches.
  const sessionCaptured = useRef(new Map());
  const [sessionNew, setSessionNew] = useState(new Map());
  useEffect(() => {
    sessionCaptured.current = new Map();
    setSessionNew(new Map());
    setRealTimeData(null);
    setPresentCount(0);
    setNewPeopleCount(0);
  }, [currentSessionId]);

  const commitRealTimeData = useCallback((freshData) => {
    if (!freshData) return;
    setRealTimeData((prev) => {
      const basePrev = prev || { present_attendees: [], new_people: [], consolidations: [] };
      // Reconcile consolidations: a freshly created consolidation is shown
      // optimistically before the server write is visible on a refetch. Keep
      // recently-created ids that are missing from the fresh payload so they
      // don't briefly "disappear"; older ids defer to server truth.
      const freshCons = freshData.consolidations || [];
      const prevCons = basePrev.consolidations || [];
      const freshIds = new Set(freshCons.map((c) => c.id || c._id));
      const preserved = prevCons.filter((c) => {
        if (freshIds.has(c.id || c._id)) return false;
        const createdMs = c.created_at ? new Date(c.created_at).getTime() : 0;
        return createdMs > Date.now() - 20000;
      });
      let result;
      if (preserved.length) {
        const mergedCons = [...freshCons, ...preserved];
        result = {
          ...freshData,
          consolidations: mergedCons,
          consolidation_count: mergedCons.length,
        };
      } else {
        result = freshData;
      }
      // Overlay this session's captures so they never drop off the door list
      // because of the server's date-bucket ambiguity.
      if (sessionCaptured.current.size > 0) {
        const present = [...(result.present_attendees || [])];
        const ids = new Set(present.map((a) => a.person_id || getEntryId(a)));
        const added = [];
        sessionCaptured.current.forEach((entry, gid) => {
          if (gid && !ids.has(gid)) added.push(entry);
        });
        if (added.length) {
          const mergedPresent = [...present, ...added];
          result = {
            ...result,
            present_attendees: mergedPresent,
            present_count: mergedPresent.length,
          };
        }
      }
      // Keep stat counters in sync with the actual committed data.
      const nextPresentCount = result.present_count ?? (result.present_attendees || []).length ?? 0;
      const nextNewPeopleCount = result.new_people_count ?? (result.new_people || []).length ?? 0;
      setPresentCount(nextPresentCount);
      setNewPeopleCount(nextNewPeopleCount);
      return result;
    });
  }, []);

  const transformEvents = useCallback((eventsData, normalisedPeople) => {
    const peopleById = new Map();
    const peopleByEmail = new Map();
    normalisedPeople.forEach((p) => {
      if (p._id) peopleById.set(p._id, p);
      if (p.email) peopleByEmail.set(p.email.toLowerCase(), p);
    });

    const findPerson = (id, email) => {
      if (id && peopleById.has(id)) return peopleById.get(id);
      if (email) return peopleByEmail.get(email.toLowerCase()) || null;
      return null;
    };

    const mapEntry = (entry, isNew = false) => {
      const id = entry.id || entry._id || entry.person_id;
      const fp = findPerson(
        id,
        entry.email || entry.Email || entry.person_email,
      );
      return {
        ...entry,
        name: entry.name || entry.Name || fp?.name || "",
        surname: entry.surname || entry.Surname || fp?.surname || "",
        email: entry.email || entry.Email || fp?.email || "",
        phone: entry.phone || entry.Number || fp?.phone || "",
        leader1: fp?.leader1 || entry.leader1 || "",
        leader12: fp?.leader12 || entry.leader12 || "",
        leader144: fp?.leader144 || entry.leader144 || "",
        id: id || Math.random().toString(36),
        _id: id,
        ...(isNew && { isNew: true }),
      };
    };

    const seen = new Set();
    return eventsData
      .map((event) => {
        try {
          if (!event) return null;
          const attendeesArray = Array.isArray(event.attendees)
            ? event.attendees
            : [];
          const newPeopleArray = Array.isArray(event.new_people)
            ? event.new_people
            : [];
          const consolidationsArray = Array.isArray(event.consolidations)
            ? event.consolidations
            : [];

          const attendanceData = attendeesArray.map((a) => mapEntry(a));
          const newPeopleData = newPeopleArray.map((np) => mapEntry(np, true));
          const consolidatedData = consolidationsArray.map((c) => {
            const nestedPerson = c.person_data || c.person || {};
            const id = c.person_id || c.id || c._id || nestedPerson.id;
            const email =
              c.person_email ||
              c.email ||
              nestedPerson.email ||
              nestedPerson.Email;
            const fp = findPerson(id, email);
            return {
              ...c,
              name:
                c.person_name ||
                c.name ||
                nestedPerson.name ||
                nestedPerson.Name ||
                fp?.name ||
                "",
              surname:
                c.person_surname ||
                c.surname ||
                nestedPerson.surname ||
                nestedPerson.Surname ||
                fp?.surname ||
                "",
              person_name:
                c.person_name ||
                c.name ||
                nestedPerson.name ||
                nestedPerson.Name ||
                fp?.name ||
                "",
              person_surname:
                c.person_surname ||
                c.surname ||
                nestedPerson.surname ||
                nestedPerson.Surname ||
                fp?.surname ||
                "",
              person_email:
                c.person_email ||
                c.email ||
                nestedPerson.email ||
                nestedPerson.Email ||
                fp?.email ||
                "",
              person_phone:
                c.person_phone ||
                c.phone ||
                nestedPerson.phone ||
                nestedPerson.Number ||
                fp?.phone ||
                "",
              assigned_to: c.assigned_to || c.assignedTo || "",
              decision_type:
                c.decision_type || c.consolidation_type || "Commitment",
              status: c.status || "active",
              leader1: fp?.leader1 || c.leader1 || "",
              leader12: fp?.leader12 || c.leader12 || "",
              leader144: fp?.leader144 || c.leader144 || "",
              id: id || Math.random().toString(36),
              _id: id,
            };
          });

          return {
            id: event._id || event.id || Math.random().toString(36),
            event_id:event.event_id,
            eventName: event.eventName || event.Event_Name || "Unnamed Event",
            session_id: event.session_id,
            status: (event.status || "open").toLowerCase(),
            isGlobal: event.isGlobal === true || event.isGlobal === "true",
            isTicketed: event.isTicketed === true,
            date: event.date || event.createdAt,
            rawDate: event.date || "",
            eventType: event.eventType || "Global Events",
            closed_by: event.closed_by,
            closed_at: event.closed_at,
            attendees: attendeesArray,
            new_people: newPeopleArray,
            consolidations: consolidationsArray,
            total_attendance:event.attendance,
            attendance: event.attendance,
            newPeople: event.new_people,
            consolidated: event.total_consolidation,
            headcount: event.headcount ?? event.total_headcounts ?? null,
            attendanceData, newPeopleData, consolidatedData,
            location: event.location || event.Location || "",
            description: event.description || "",
            UUID: event.UUID || "",
            created_at: event.created_at,
            updated_at: event.updated_at,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .filter((ev) => {
        const key = ev.session_id || ev.id || `${ev.event_id || ""}__${ev.rawDate || ev.date || ""}__${ev.eventName || ""}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, []);

  const filterValidEvents = useCallback((all) =>
    all.filter(event => {
      if (!event || event.status === "error") return false;
      const typeName = (event.eventType || "").toLowerCase();
      if (["cells", "all cells", "cell", "training"].includes(typeName)) return false;
      if (event.isGlobal !== true && event.isGlobal !== "true") return false;
      return true;
    }),
    []);

  // Every event this page renders is a global one, so the request asks for
  // exactly those instead of downloading the whole grid and discarding the rest.
  //
  // The endpoint paginates and this used to ask for a single page of 500, so the
  // Event History only ever held the most recent ~14 weeks: it ran out at
  // 2026-06-23 while the data goes back to 2024-10-14, which is why older
  // Church Service and Conference services never appeared. Asking for is_global
  // narrows 3,628 rows down to the 1,261 that belong here, so this is three
  // requests rather than eight.
  const SERVICE_EVENTS_PAGE_SIZE = 500;
  const MAX_SERVICE_EVENT_PAGES = 12; // 6,000 rows; a stop against a bad has_more.

  const fetchAllServiceEvents = useCallback(async (startDate = "2024-10-10") => {
    const collected = [];
    for (let page = 1; page <= MAX_SERVICE_EVENT_PAGES; page += 1) {
      const res = await authFetch(
        `${BASE_URL}/events/eventsdata?limit=${SERVICE_EVENTS_PAGE_SIZE}` +
        `&page=${page}&start_date=${startDate}&is_global=true`,
      );
      if (!res.ok) {
        // A later page failing should not throw away the pages that worked.
        if (collected.length) break;
        throw new Error(`eventsdata page ${page} failed (${res.status})`);
      }
      const data = await res.json();
      const rows = Array.isArray(data.events) ? data.events : [];
      collected.push(...rows);
      if (!data.has_more || rows.length === 0) break;
    }
    return collected;
  }, [authFetch]);

  const hasInitialized = useRef(false);
  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    (async () => {
      try {
        const cachedPeople = getCachedPeople();
        const cacheTimestamp = getCacheTimestamp();
        const cacheHit =
          cachedPeople?.length > 0 &&
          cacheTimestamp &&
          Date.now() - cacheTimestamp < CACHE_DURATION;

        if (cacheHit) {
          const normalisedPeople = cachedPeople.map(normalisePerson);
          setAttendees(normalisedPeople);
          setHasDataLoaded(true);
          setIsLoadingPeople(false);

          const evRows = await fetchAllServiceEvents(todayKey());
          {
            const transformed = transformEvents(evRows, normalisedPeople);
            const valid = filterValidEvents(transformed);
            setEvents(valid);
            setIsLoadingEvents(false);
            setIsLoadingHistory(false);

            const todayOpen = valid
              .filter((e) => {
                const status = e.status?.toLowerCase() || "";
                if (
                  ["complete", "closed", "cancelled", "did_not_meet"].includes(
                    status,
                  )
                )
                  return false;
                return isTodayService(e);
              })
              .sort((a, b) => (b.attendance + b.newPeople + b.consolidated) - (a.attendance + a.newPeople + a.consolidated));
            if (todayOpen.length > 0) setCurrentSessionId(todayOpen[0].session_id);
          }
        } else {
          setIsLoadingPeople(true);
          const [evRows, peopleResponse] = await Promise.all([
            fetchAllServiceEvents(todayKey()),
            authFetch(`${BASE_URL}/cache/people`),
          ]);

          const people = await fetchCompletePeopleCache(
            authFetch,
            peopleResponse,
          );
          const normalisedPeople = people.map(normalisePerson);
          window.globalPeopleCache = people;
          window.globalCacheTimestamp = Date.now();
          setAttendees(normalisedPeople);
          setHasDataLoaded(true);
          setIsLoadingPeople(false);

          {
            const transformed = transformEvents(evRows, normalisedPeople);
            const valid = filterValidEvents(transformed);
            setEvents(valid);
            setIsLoadingEvents(false);
            setIsLoadingHistory(false);

            const todayOpen = valid
              .filter((e) => {
                const status = e.status?.toLowerCase() || "";
                if (
                  ["complete", "closed", "cancelled", "did_not_meet"].includes(
                    status,
                  )
                )
                  return false;
                return isTodayService(e);
              })
              .sort((a, b) => (b.attendance + b.newPeople + b.consolidated) - (a.attendance + a.newPeople + a.consolidated));
            if (todayOpen.length > 0) setCurrentSessionId(todayOpen[0].session_id);
          }
        }
      } catch {
        setIsLoadingPeople(false);
        toast.error("Failed to load initial data.");
      }
    })();
  }, [authFetch, fetchAllServiceEvents, filterValidEvents, transformEvents]);

  const fetchEvents = useCallback(async () => {
    try {
      const rows = await fetchAllServiceEvents(todayKey());
      const transformed = transformEvents(rows, attendees);
      const fresh = filterValidEvents(transformed);
      setEvents((prev) => mergeEvents(prev, fresh));
    } catch { toast.error("Failed to fetch events. Please try again."); }
    finally { setIsLoadingEvents(false); setIsLoadingHistory(false); }
  }, [fetchAllServiceEvents, attendees, transformEvents, filterValidEvents]);

  // People added on the People screen (or in another tab) must show up here
  // without a full page reload. The cache timestamp is reset by
  // notifyPeopleUpdated(), and this also covers updates from other tabs.
  const refreshPeopleFromCache = useCallback(async ({ silent = true } = {}) => {
    try {
      const response = await authFetch(`${BASE_URL}/cache/people`);
      const people = await fetchCompletePeopleCache(authFetch, response);
      window.globalPeopleCache = people;
      window.globalCacheTimestamp = Date.now();
      setAttendees(people.map(normalisePerson));
      return people;
    } catch (err) {
      if (!silent) toast.error("Failed to refresh people.");
      return null;
    }
  }, [authFetch]);

  // The full history is only needed on the Event history tab, so load it the
  // first time that tab is opened instead of on every page load.
  const historyLoaded = useRef(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  useEffect(() => {
    if (activeTab !== 1 || historyLoaded.current) return;
    historyLoaded.current = true;
    setHistoryLoading(true);
    (async () => {
      try {
        const rows = await fetchAllServiceEvents();
        const fresh = filterValidEvents(transformEvents(rows, attendees));
        setEvents((prev) => mergeEvents(prev, fresh));
      } catch {
        toast.error("Failed to load event history.");
      } finally {
        setHistoryLoading(false);
      }
    })();
  }, [activeTab, fetchAllServiceEvents, filterValidEvents, transformEvents, attendees]);

  useEffect(() => {
    if (!search.trim()) setSortModel([]);
  }, [search]);

  useEffect(() => {
    if (!currentSessionId) { setRealTimeData(null); return; }
    let isMounted = true;
    const loadRT = async () => {
      const data = await fetchRealTimeEventData(currentSessionId);
      if (data && isMounted) commitRealTimeData(data);
    };
    loadRT();
    const handleAttendanceUpdated = (event) => {
      if (event.detail?.eventId !== currentSessionId) return;
      fetchRealTimeEventData(currentSessionId).then(data => {
        if (data && isMounted) commitRealTimeData(data);
      });
    };
    const handlePeopleUpdated = () => {
      refreshPeopleFromCache().then((people) => {
        if (people && isMounted) {
          fetchRealTimeEventData(currentSessionId).then((data) => {
            if (data && isMounted) commitRealTimeData(data);
          });
        }
      });
    };
    window.addEventListener("attendanceUpdated", handleAttendanceUpdated);
    window.addEventListener("peopleUpdated", handlePeopleUpdated);
    const evInterval = setInterval(() => {
      if (checkInLoadingRef.current.size === 0) fetchEvents();
    }, 30_000);
    const peopleInterval = setInterval(() => {
      const stamp = getCacheTimestamp();
      if (!stamp || Date.now() - stamp >= CACHE_DURATION) {
        refreshPeopleFromCache();
      }
    }, 60_000);
    return () => {
      isMounted = false;
      window.removeEventListener("attendanceUpdated", handleAttendanceUpdated);
      window.removeEventListener("peopleUpdated", handlePeopleUpdated);
      clearInterval(evInterval);
      clearInterval(peopleInterval);
    };
  }, [currentSessionId, fetchRealTimeEventData, fetchEvents, commitRealTimeData, refreshPeopleFromCache]);

  const getFilteredClosedEvents = useCallback(() => {
    const closed = events.filter((event) => {
      if (event.isGlobal !== true && event.isGlobal !== "true") return false;
      const typeName = (event.eventType || "").toLowerCase();
      if (["cells", "all cells", "cell"].includes(typeName)) return false;
      const status = (event.status || "").toLowerCase();
      if (status !== "closed" && status !== "complete") return false;
      return true;
    });
    if (!eventSearch.trim()) return closed;
    const q = eventSearch.toLowerCase();
    return closed.filter(
      (e) =>
        e.eventName?.toLowerCase().includes(q) ||
        (e.date &&
          new Date(e.date).toLocaleDateString().toLowerCase().includes(q)) ||
        e.status?.toLowerCase().includes(q) ||
        e.closed_by?.toLowerCase().includes(q),
    );
  }, [events, eventSearch]);

  // delete window.globalPeopleCache;
  // delete window.globalCacheTimestamp;
  // window.location.reload();

  const presentIds = useMemo(() => {
    const ids = new Set();
    (realTimeData?.present_attendees || []).forEach(a => ids.add(a.person_id)); 
    return ids;
  }, [realTimeData]);

  const mergedNewSet = useMemo(() => {
    const entries = new Map();
    (realTimeData?.new_people || []).forEach((e) => {
      const key = getEntryId(e) || String(e?.email || "")?.toLowerCase();
      if (key) entries.set(`server:${key}`, e);
    });
    sessionNew.forEach((e, key) => entries.set(`session:${key}`, e));
    return newIdentitySet([...entries.values()]);
  }, [realTimeData, sessionNew]);

  const attendeesWithStatus = useMemo(() =>{
    return attendees.map((a) => {
     return {
      ...a,
      present: presentIds.has(a.person_id),
      isNew: isNewInSet(a, mergedNewSet),
      id: a._id || a.email || `temp-${a.email}`,
    }
  })
  
  },
    [attendees, presentIds, mergedNewSet]
  );


  const filteredAttendees = useMemo(() => {
    if (!search.trim()) return attendeesWithStatus;
    const terms = search.toLowerCase().trim().split(/\s+/);
    const filtered = attendeesWithStatus.filter((p) => matchesSearch(p, terms));
    return [...filtered].sort((a, b) => {
      const sa = isPriorityPerson(a.name, a.surname) ? 1 : 0;
      const sb = isPriorityPerson(b.name, b.surname) ? 1 : 0;
      if (sa !== sb) return sb - sa;
      return `${a.name} ${a.surname}`.localeCompare(`${b.name} ${b.surname}`);
    });
  }, [attendeesWithStatus, search]);

  const sortedFilteredAttendees = useMemo(() => {
    const result = [...filteredAttendees];
    const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    // Score how well a value matches the search terms
    const matchScore = (value) => {
      if (!terms.length || !value) return 0;
      const v = value.toString().toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (v === term)
          score += 10; // exact match
        else if (v.startsWith(term))
          score += 5; // starts with
        else if (v.includes(term)) score += 2; // contains
      }
      return score;
    };

    if (sortModel?.length > 0) {
      const { field, sort } = sortModel[0];
      if (field && field !== "actions") {
        result.sort((a, b) => {
          // If there's an active search, boost higher-scoring rows to the top
          if (terms.length > 0) {
            const sa = matchScore(a[field], field);
            const sb = matchScore(b[field], field);
            if (sa !== sb) return sort === "desc" ? sa - sb : sb - sa;
          }
          // Fall back to normal alphabetical sort
          const cmp = (a[field] || "")
            .toString()
            .toLowerCase()
            .localeCompare((b[field] || "").toString().toLowerCase());
          return sort === "desc" ? -cmp : cmp;
        });
      }
    } else {
      result.sort((a, b) => {
        if (a.isNew && !b.isNew) return -1;
        if (!a.isNew && b.isNew) return 1;
        return `${a.name} ${a.surname}`.localeCompare(`${b.name} ${b.surname}`);
      });
    }
    return result;
  }, [filteredAttendees, sortModel, search]);

  const consolidationCount = realTimeData?.consolidations?.length ?? realTimeData?.consolidation_count ?? 0;
  const attendanceCount =
    realTimeData?.present_attendees?.length ??
    realTimeData?.present_count ??
    presentCount ??
    0;
  const newPeopleTotal =
    realTimeData?.new_people?.length ??
    realTimeData?.new_people_count ??
    newPeopleCount;

  const modalFilteredAttendees = useMemo(() => {
    const full = (realTimeData?.present_attendees || []).map((a) => {
      const fp = attendeeMap.get(a.id || a._id || a.person_id) || {};
      const name = fp.name || a.name || "";
      const surname = fp.surname || a.surname || "";
      const fullName =
        fp.full_name ||
        a.full_name ||
        [name, surname].filter(Boolean).join(" ").trim();
      return {
        ...a,
        ...fp,
        full_name: fullName,
        name,
        surname,
        email: fp.email || a.email || "",
        phone: fp.phone || fp.number || a.phone || a.number || "",
        number: fp.number || fp.phone || a.number || a.phone || "",
        leader1: fp.leader1 || a.leader1 || a.leader_at_1 || "",
        leader12: fp.leader12 || a.leader12 || a.leader_at_12 || "",
        leader144: fp.leader144 || a.leader144 || a.leader_at_144 || "",
        id: a.id || a._id || a.person_id,
        _id: a.id || a._id || a.person_id,
      };
    });
    const sorted = [...full].sort((a, b) =>
      `${a.full_name}`
        .toLowerCase()
        .localeCompare(`${b.full_name}`.toLowerCase()),
    );
    if (!modalSearch.trim()) return sorted;
    const terms = modalSearch.toLowerCase().trim().split(/\s+/);
    return sorted.filter((p) => matchesSearch(p, terms));
  }, [realTimeData, attendeeMap, modalSearch]);

  const modalPaginatedAttendees = useMemo(
    () =>
      modalFilteredAttendees.slice(
        modalPage * modalRowsPerPage,
        modalPage * modalRowsPerPage + modalRowsPerPage,
      ),
    [modalFilteredAttendees, modalPage, modalRowsPerPage],
  );

  const newPeopleFilteredList = useMemo(() => {
    const full = newPeopleFromPresent(
      realTimeData?.present_attendees || [],
      attendeeMap,
      mergedNewSet,
      undefined,
      [...(realTimeData?.new_people || []), ...sessionNew.values()],
    );
    const sorted = [...full].sort((a, b) =>
      `${a.name} ${a.surname}`
        .toLowerCase()
        .localeCompare(`${b.name} ${b.surname}`.toLowerCase()),
    );
    if (!newPeopleSearch.trim()) return sorted;
    const terms = newPeopleSearch.toLowerCase().trim().split(/\s+/);
    return sorted.filter((p) => matchesSearch(p, terms));
  }, [realTimeData, attendeeMap, mergedNewSet, sessionNew, newPeopleSearch]);

  const newPeoplePaginatedList = useMemo(
    () =>
      newPeopleFilteredList.slice(
        newPeoplePage * newPeopleRowsPerPage,
        newPeoplePage * newPeopleRowsPerPage + newPeopleRowsPerPage,
      ),
    [newPeopleFilteredList, newPeoplePage, newPeopleRowsPerPage],
  );

  const filteredConsolidatedPeople = useMemo(() => {
    const full = (realTimeData?.consolidations || []).map((cons) => {
      const nestedPerson = cons.person_data || cons.person || {};
      const personId = cons.person_id || nestedPerson.id || cons.id || cons._id;
      const personEmail =
        cons.person_email ||
        cons.email ||
        nestedPerson.email ||
        nestedPerson.Email ||
        "";
      const fp =
        attendeeMap.get(personId) ||
        (personEmail
          ? [...attendeeMap.values()].find(
              (a) => a.email?.toLowerCase() === personEmail.toLowerCase(),
            )
          : null) ||
        attendees.find(
          (a) =>
            a.name === (cons.person_name || cons.name || nestedPerson.name) &&
            a.surname ===
              (cons.person_surname || cons.surname || nestedPerson.surname),
        ) ||
        {};
      return {
        ...cons,
        ...fp,
        person_name:
          fp.name ||
          cons.person_name ||
          cons.name ||
          nestedPerson.name ||
          nestedPerson.Name ||
          "",
        person_surname:
          fp.surname ||
          cons.person_surname ||
          cons.surname ||
          nestedPerson.surname ||
          nestedPerson.Surname ||
          "",
        person_email: fp.email || personEmail || "",
        person_phone:
          fp.phone ||
          fp.number ||
          cons.person_phone ||
          cons.phone ||
          nestedPerson.phone ||
          nestedPerson.Number ||
          "",
        assigned_to: cons.assigned_to || cons.assignedTo || "",
        decision_type: cons.decision_type || cons.consolidation_type || "",
        created_at: cons.created_at || cons.createdAt || "",  
        notes: cons.notes || "",
      };
    });
    const sorted = [...full].sort((a, b) =>
      `${a.person_name} ${a.person_surname}`
        .toLowerCase()
        .localeCompare(`${b.person_name} ${b.person_surname}`.toLowerCase()),
    );
    if (!consolidatedSearch.trim()) return sorted;
    const terms = consolidatedSearch.toLowerCase().trim().split(/\s+/);
    return sorted.filter((p) => matchesSearch(p, terms));
  }, [realTimeData, attendeeMap, attendees, consolidatedSearch]);

  const consolidatedPaginatedList = useMemo(
    () =>
      filteredConsolidatedPeople.slice(
        consolidatedPage * consolidatedRowsPerPage,
        consolidatedPage * consolidatedRowsPerPage + consolidatedRowsPerPage,
      ),
    [filteredConsolidatedPeople, consolidatedPage, consolidatedRowsPerPage],
  );

  const handleFullRefresh = useCallback(async () => {
    if (!currentSessionId) { toast.error("Please select an event first"); return; }
    setIsRefreshing(true);
    setOpenDialog(false);
    setEditingPerson(null);
    setFormData(emptyForm);
    setSearch("");
    setIsLoadingPeople(true);
    window.globalPeopleCache = null;
    window.globalCacheTimestamp = null;
    try {
      const refreshResponse = await authFetch(
        `${BASE_URL}/cache/people/refresh`,
        { method: "POST" },
      );
      if (!refreshResponse?.ok) {
        throw new Error("Failed to start people cache refresh");
      }
      const refreshData = await refreshResponse.json();
      if (!refreshData?.success) {
        throw new Error(
          refreshData?.error || "Failed to start people cache refresh",
        );
      }
      const [data, cacheResponse] = await Promise.all([
        fetchRealTimeEventData(currentSessionId),
        authFetch(`${BASE_URL}/cache/people`),
      ]);
      if (data) commitRealTimeData(data);
      const people = await fetchCompletePeopleCache(authFetch, cacheResponse);
      window.globalPeopleCache = people;
      window.globalCacheTimestamp = Date.now();
      setAttendees(people.map(normalisePerson));
      toast.success("Refresh complete!");
    } catch {
      toast.error("Failed to refresh data from database");
    } finally {
      setIsLoadingPeople(false);
      setIsRefreshing(false);
    }
  }, [currentSessionId, authFetch, fetchRealTimeEventData, commitRealTimeData]);

  const handleRemoveConsolidation = useCallback(async (consolidation) => {
    if (!currentSessionId) { toast.error("Please select an event first"); return; }
    const fullName = `${consolidation?.person_name || consolidation?.name || ""} ${consolidation?.person_surname || consolidation?.surname || ""}`.trim();
    try {
      setIsDeleting(true);
      const response = await authFetch(
        `${BASE_URL}/service-checkin/remove-consolidation?event_id=${getEventId(currentSessionId)}&session_id=${currentSessionId}&consolidation_id=${consolidation.id}&keep_person_in_attendees=true`,
        { method: "DELETE" }
      );
      if (response.ok) {
        const result = await response.json();
        if (result.task_deletion?.deleted && result.task_deletion.count > 0) {
          toast.success(`${fullName || "Consolidation"} removed and ${result.task_deletion.count} task(s) deleted`);
          notifyTaskUpdate?.();
          window.dispatchEvent(new CustomEvent("taskUpdated", { detail: { action: "tasksDeleted", count: result.task_deletion.count } }));
        } else {
          toast.success(`${fullName || "Consolidation"} removed successfully`);
        }
        const freshData = await fetchRealTimeEventData(currentSessionId);
        if (freshData) commitRealTimeData(freshData);
      }
    } catch { toast.error(`Failed to remove${fullName ? ` ${fullName}` : ""}. Please try again.`); }
    finally { setIsDeleting(false); }
  }, [currentSessionId, authFetch, getEventId, fetchRealTimeEventData, notifyTaskUpdate, commitRealTimeData]);

  const handleContextMenu = useCallback((event, person, type) => {
    event.preventDefault();
    setContextMenu({
      mouseX: event.clientX - 2,
      mouseY: event.clientY - 4,
      data: person,
      type,
    });
  }, []);

  const handleToggleCheckIn = useCallback(async (attendee, presentEntry) => {
    if (!currentSessionId) { toast.error("Please select an event"); return; }
    console.log("Toggling check-in for attendee:", attendee, "presentEntry:", presentEntry);

    const gridId = attendee?.person_id
    if (!gridId) { toast.error("Missing person ID"); return; }
    if (checkInLoading.has(gridId)) return;

      const isCurrentlyPresent = presentIds.has(gridId);

      // When uncapturing, prefer the exact id the server stored on the present
      // entry. The grid row id comes from the local people cache and can differ
      // from the stored record (e.g. duplicate rows for the same person), which
      // makes the server's $pull miss -> 404 -> the row bounces back to checked.
      const storedPresentEntry =
        presentEntry ||
        findPresentEntry(realTimeData?.present_attendees || [], gridId);
      const presentId =
        isCurrentlyPresent && storedPresentEntry
          ? getEntryId(storedPresentEntry) || gridId
          : gridId;

      setCheckInLoading((prev) => new Set(prev).add(gridId));
      const fullName =
        `${attendee?.name || ""} ${attendee?.surname || ""}`.trim();

    const optimisticEntry = {
      person_id: gridId, _id: gridId,
      name: attendee?.name || "", surname: attendee?.surname || "",
      email: attendee?.email || "",
      phone: attendee?.phone || attendee?.number || "",
      leader1: attendee?.leader1 || "", leader12: attendee?.leader12 || "", leader144: attendee?.leader144 || "",
    };

    const removeFromPresent = (prevState) => {
      if (!prevState) return prevState;
      const filtered = (prevState.present_attendees || []).filter(a => {
        const aId = getEntryId(a);
        return a.person_id !== gridId
      });
      return { ...prevState, present_attendees: filtered, present_count: filtered.length };
    };

    const addToPresent = (prevState) => {
      const base = prevState || { present_attendees: [], new_people: [], consolidations: [] };
      const already = (base.present_attendees || []).some(a => {
        const aId = getEntryId(a);
        return aId === gridId || aId === presentId;
      });
      if (already) return base;
      const newPresent = [...(base.present_attendees || []), optimisticEntry];
      return { ...base, present_attendees: newPresent, present_count: newPresent.length };
    };

      setRealTimeData((prev) =>
        isCurrentlyPresent ? removeFromPresent(prev) : addToPresent(prev),
      );

      const readServerBody = async (res) => {
        try {
          return await res.json();
        } catch {
          return {};
        }
      };
      const serverMsg = (body) =>
        String(body?.detail || body?.message || body?.error || "server error");

      try {
        if (!isCurrentlyPresent) {
          const response = await authFetch(
            `${BASE_URL}/service-checkin/checkin`,
            {
              method: "POST",
              body: JSON.stringify({
                session_id: cleanEventId(currentSessionId),
                event_id: getEventId(currentSessionId),
                person_data: {
                  id: gridId,
                  ...attendee,
                },
                type: "attendee",
              }),
            },
          );
          const body = await readServerBody(response);
          const status = classifyToggleAdd(response.status, body);
          if (status === "failure") {
            setRealTimeData(removeFromPresent);
            toast.error(
              `${fullName} could not be checked in: ${serverMsg(body)}`,
            );
          } else {
            sessionCaptured.current.set(gridId, optimisticEntry);
            if (status === "alreadyPresent") {
              toast.info(`${fullName} was already captured`);
            } else {
              toast.success(`${fullName} checked in`);
            }
          }
        } else {
          const response = await authFetch(
            `${BASE_URL}/service-checkin/remove`,
            {
              method: "DELETE",
              body: JSON.stringify({
                event_id: getEventId(currentSessionId),
                session_id: currentSessionId,
                person_id: attendee?.person_id,
                type: "attendee",
              }), 
            },
          );
          const body = await readServerBody(response);
          const status = classifyToggleRemove(response.status, body);
          if (status === "failure") {
            setRealTimeData(addToPresent);
            toast.error(
              `${fullName} could not be removed from check-in: ${serverMsg(body)}`,
            );
          } else {
            sessionCaptured.current.delete(gridId);
            toast.info(`${fullName} removed from check-in`);
          }
        }

        commitRealTimeData(await fetchRealTimeEventData(currentSessionId));
      } catch (err) {
        setRealTimeData((prev) =>
          isCurrentlyPresent ? addToPresent(prev) : removeFromPresent(prev),
        );
        toast.error(err.message || "Failed to toggle check-in");
      } finally {
        setCheckInLoading((prev) => {
          const s = new Set(prev);
          s.delete(gridId);
          return s;
        });
      }
    },
    [
      currentSessionId,
      checkInLoading,
      presentIds,
      realTimeData,
      authFetch,
      getEventId,
      fetchRealTimeEventData,
      commitRealTimeData,
    ],
  );

  const setPersonNewFlag = useCallback(async (person) => {
    if (!currentSessionId) { toast.error("Please select an event first"); return; }
    const personId = person?.person_id 
    const entryKey = personId || String(person?.email || "").toLowerCase().trim();
    if (!entryKey) { toast.error("Missing person details"); return; }
    const fullName = `${person?.name || ""} ${person?.surname || ""}`.trim() || "This person";
    const currentlyNew = isNewInSet(person, mergedNewSet);
    const personData = {
      person_id: personId,
      id: personId, name: person?.name,
      fullName: fullName === " " ? "" : fullName,
      email: person?.email || "",
      phone: person?.number || person?.phone || "",
      number: person?.number || person?.phone || "",
      invitedBy:person?.invitedBy,
      gender: person?.gender,
      leader1: person?.leader1 || "",
      leader12: person?.leader12 || "",
      leader144: person?.leader144 || "",
    };

    if (currentlyNew) {
      setSessionNew(prev => { const m = new Map(prev); m.delete(entryKey); return m; });
      if (personId) {
        authFetch(`${BASE_URL}/service-checkin/remove`, {
          method: "DELETE",
          body: JSON.stringify({event_id: getEventId(currentSessionId), session_id: cleanEventId(currentSessionId), person_id: personId, type: "new_people" }),
        }).catch(() => { });
      }
      toast.info(`${fullName} no longer marked as new`);
    } else {
      setSessionNew(prev => { const m = new Map(prev); m.set(entryKey, { ...personData, _id: personId }); return m; });
      authFetch(`${BASE_URL}/service-checkin/checkin`, {
        method: "POST",
        body: JSON.stringify({session_id: cleanEventId(currentSessionId), event_id: events.find((e)=>e.session_id === currentSessionId)?.event_id, person_data: personData, type: "new_person" }),
      }).catch(() => { });
      toast.success(`${fullName} marked as new this service`);
    }
  }, [currentSessionId, mergedNewSet, authFetch]);

  const normalizeLeaderValue = useCallback((value) => {
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    return String(value).trim();
  }, []);

  // Helper function to get highest available leader
  const getHighestAvailableLeader = useCallback(
    (person) => {
      if (!person)
        return { leader: "No Leader Assigned", level: 0, hasLeader: false };

      const leaderEntries = [];

    if (Array.isArray(person.leaders) && person.leaders.length > 0) {
      person.leaders.forEach((leader) => {
        const level = leader?.level ?? leader?.Level ?? leader?.leader_level ?? leader?.leaderLevel;
        const name = normalizeLeaderValue(leader?.name || leader?.full_name || leader?.leader_name || leader?.leaderName);
        if (level != null && name) {
          leaderEntries.push({ level: Number(level), name });
        }
      });
    }

    const directFields = [
      { level: 1, keys: ["leader1", "leaderAt1", "leader_at_1", "Leader @1", "Leader at 1"] },
      { level: 12, keys: ["leader12", "leaderAt12", "leader_at_12", "Leader @12", "Leader at 12"] },
      { level: 144, keys: ["leader144", "leaderAt144", "leader_at_144", "Leader @144", "Leader at 144"] },
      { level: 1728, keys: ["leader1728", "leaderAt1728", "leader_at_1728", "Leader @1728", "Leader at 1728"] },
    ];

    directFields.forEach((group) => {
      for (const key of group.keys) {
        const value = person?.[key];
        if (value) {
          leaderEntries.push({ level: group.level, name: normalizeLeaderValue(value) });
          break;
        }
      }
    });

    if (leaderEntries.length === 0) {
      return { leader: "No Leader Assigned", level: 0, hasLeader: false };
    }

    leaderEntries.sort((a, b) => b.level - a.level);
    return { leader: leaderEntries[0].name, level: leaderEntries[0].level, hasLeader: true };
  }, [normalizeLeaderValue]);

  // New-person tasks should be assigned to Leader @12 (not the lowest/highest available leader).
  const getLeaderAt12 = useCallback((person) => {
    if (!person) return { leader: "No Leader Assigned", level: 12, hasLeader: false };

    if (Array.isArray(person.leaders) && person.leaders.length > 0) {
      const l12 = person.leaders.find((leader) => {
        const level = leader?.level ?? leader?.Level ?? leader?.leader_level ?? leader?.leaderLevel;
        return Number(level) === 12;
      });
      const name = normalizeLeaderValue(l12?.name || l12?.full_name || l12?.leader_name || l12?.leaderName);
      if (name) return { leader: name, level: 12, hasLeader: true };
    }

    const keys = ["leader12", "leaderAt12", "leader_at_12", "Leader @12", "Leader at 12"];
    for (const key of keys) {
      const value = normalizeLeaderValue(person?.[key]);
      if (value) return { leader: value, level: 12, hasLeader: true };
    }

    return { leader: "No Leader Assigned", level: 12, hasLeader: false };
  }, [normalizeLeaderValue]);

  // The People screen is the source of truth for hierarchy. Resolve the
  // leader's actual record there before falling back to fields on the person.
  const resolveLeaderRecord = useCallback((leaderName) => {
    if (!leaderName || leaderName === "No Leader Assigned") return null;
    const target = String(leaderName).trim().toLowerCase();
    return (attendees || []).find((person) => {
      const fullName = (
        person?.fullName ||
        `${person?.name || ""} ${person?.surname || ""}`.trim()
      ).toLowerCase();
      return fullName === target || String(person?.email || "").toLowerCase() === target;
    }) || null;
  }, [attendees]);

  // Helper function to resolve leader email from person object
  const resolveLeaderEmail = useCallback((leaderName, person) => {
    if (!leaderName || !person) return "";

    const directoryLeader = resolveLeaderRecord(leaderName);
    if (directoryLeader?.email) {
      return String(directoryLeader.email).trim().toLowerCase();
    }

    const normalizedLeaderName = (leaderName || "").trim().toLowerCase();
    const directFields = [
      { name: person?.leader1, email: person?.leader1Email || person?.leader1_email || person?.leader1email },
      { name: person?.leader12, email: person?.leader12Email || person?.leader12_email || person?.leader12email },
      { name: person?.leader144, email: person?.leader144Email || person?.leader144_email || person?.leader144email },
      { name: person?.leader1728, email: person?.leader1728Email || person?.leader1728_email || person?.leader1728email },
      { name: person?.["Leader @1"], email: person?.["Leader @1 Email"] || person?.["Leader @1_email"] || person?.["Leader @1email"] },
      { name: person?.["Leader @12"], email: person?.["Leader @12 Email"] || person?.["Leader @12_email"] || person?.["Leader @12email"] },
      { name: person?.["Leader @144"], email: person?.["Leader @144 Email"] || person?.["Leader @144_email"] || person?.["Leader @144email"] },
      { name: person?.["Leader @1728"], email: person?.["Leader @1728 Email"] || person?.["Leader @1728_email"] || person?.["Leader @1728email"] },
    ];

    for (const candidate of directFields) {
      if ((candidate.name || "").trim().toLowerCase() === normalizedLeaderName && candidate.email) {
        return candidate.email.trim().toLowerCase();
      }
    }

    if (Array.isArray(person.leaders)) {
      const found = person.leaders.find((leader) => {
        const leaderNameValue = normalizeLeaderValue(leader?.name || leader?.full_name || leader?.leader_name || leader?.leaderName);
        return leaderNameValue.toLowerCase() === normalizedLeaderName;
      });
      if (found?.email) {
        return normalizeLeaderValue(found.email).toLowerCase();
      }
    }
    return "";
  }, [normalizeLeaderValue, resolveLeaderRecord]);

  // Create task for leader when new person is added
  const createNewPersonTaskForLeader = useCallback(async ({
    leaderName,
    leaderEmail,
    leaderId,
    person,
    eventId,
  }) => {
    try {
      if (!leaderEmail) {
        console.warn("No leader email found for task assignment.");
        toast.warning("No leader email is available for this person, so the follow-up task was not assigned.");
        return;
      }

      const normalizedEmail = (leaderEmail || "").trim().toLowerCase();
      const todayDate = new Date().toISOString().split("T")[0];
      const dueDate = new Date();
      dueDate.setHours(dueDate.getHours() + 24);

      const taskPayload = {
        memberID: leaderId || user?.id || "",
        assigned_to_user_id: leaderId || "",
        name: leaderName,
        taskType: "Service follow up",
        contacted_person: {
          name: `${person.Name || person.name || ""} ${person.Surname || person.surname || ""}`.trim(),
          phone: person.Number || person.phone || "",
          email: person.Email || person.email || "",
        },
        followup_date: dueDate.toISOString(),
        status: "Open",
        type: "Service follow up",
        assignedfor: normalizedEmail,
        assigned_to_email: normalizedEmail,
        created_by_email: (user?.email || "").trim().toLowerCase(),
        created_by_name: `${user?.name || ""} ${user?.surname || ""}`.trim(),
        event_id: eventId,
        is_new_person_task: true,
        decision_date: todayDate,
      };

      console.log("NEW PERSON TASK PAYLOAD:", taskPayload);

      const res = await authFetch(`${BASE_URL}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(taskPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Failed to create follow-up task");
      }

      console.log("New person task created successfully!");
      return data;
    } catch (err) {
      console.error("Error creating new person task:", err.message);
      toast.error("Failed to create new person task: " + err.message);
      throw err;
    }
  }, [user, authFetch]);

  const handlePersonSave = useCallback(async (responseData) => {
    if (!currentSessionId) { toast.error("Please select an event first before adding people"); return; }
    try {
      if (editingPerson) {
        const { __updatedNewPerson, ...normalizedUpdate } = responseData;
        const pid = editingPerson._id;
        toast.success(`${normalizedUpdate.name} ${normalizedUpdate.surname} updated successfully`);
        setAttendees(prev => prev.map(p =>
          p._id === pid ? normalisePerson({ ...p, ...normalizedUpdate, _id: pid }) : p
        ));
        setRealTimeData(prev => {
          if (!prev) return prev;
          const patch = (list) => (list || []).map(entry =>
            entry.id === pid || entry._id === pid
              ? { ...entry, ...normalizedUpdate, person_id: pid, id: pid, _id: pid, person_name: normalizedUpdate.name, person_surname: normalizedUpdate.surname, person_email: normalizedUpdate.email, person_phone: normalizedUpdate.phone || normalizedUpdate.number }
              : entry
          );
          return { ...prev, new_people: patch(prev.new_people), present_attendees: patch(prev.present_attendees) };
        });
        setOpenDialog(false); setEditingPerson(null); setFormData(emptyForm);
        fetchRealTimeEventData(currentSessionId).then(fd => { if (fd) commitRealTimeData(fd); });
        authFetch(`${BASE_URL}/cache/people/refresh`, { method: "POST" }).catch(() => { });
        return;
      }

      const newPersonData = responseData.person || responseData;
      const insertedId = newPersonData._id;
      const fullName = `${formData.name} ${formData.surname}`.trim();

      toast.success(`${fullName} added successfully`);
      setOpenDialog(false); setEditingPerson(null); setFormData(emptyForm); setSearch("");

      const newPersonForGrid = normalisePerson({
        _id: insertedId,
        person_id: newPersonData.person_id || insertedId,
        Name: newPersonData.Name || formData.name,
        Surname: newPersonData.Surname || formData.surname,
        Email: newPersonData.Email || formData.email,
        Number: newPersonData.Number || formData.number,
        Gender: newPersonData.Gender || formData.gender,
        InvitedBy: newPersonData.InvitedBy || formData.invitedBy,
        leaders: [newPersonData["Leader @1"], newPersonData["Leader @12"], newPersonData["Leader @144"]].filter(Boolean).map((name, index) => ({ name, level: [1, 12, 144][index] })),
        Stage: "First Time",
        isNew: true,
        DateCreated: newPersonData.DateCreated || new Date().toISOString(),
      });

      setAttendees(prev => [newPersonForGrid, ...prev]);
      setSessionNew(prev => {
        const m = new Map(prev);
        m.set(String(insertedId || newPersonForGrid.email || "").toLowerCase() || `added:${Date.now()}`, {
          id: insertedId, _id: insertedId,
          name: newPersonForGrid.name, surname: newPersonForGrid.surname,
          email: newPersonForGrid.email || "", phone: newPersonForGrid.number || "",
          number: newPersonForGrid.number || "", leader12: newPersonForGrid.leader12 || "",
        });
        return m;
      });
      authFetch(`${BASE_URL}/cache/people/refresh`, { method: "POST" }).catch(() => {});
      if (insertedId) {
        authFetch(`${BASE_URL}/service-checkin/checkin`, {
          method: "POST",
          body: JSON.stringify({event_id: getEventId(currentSessionId), session_id: cleanEventId(currentSessionId), type: "new_person", person_data: {
            person_id:newPersonData.person_id,
            id: insertedId, name: newPersonForGrid.name, fullName: fullName,
            email: newPersonForGrid.email || "", phone: newPersonForGrid.number || "",
            number: newPersonForGrid.number || "", leader12: newPersonForGrid.leader12 || "",
          } }),
        }).catch(() => { });
      }
      fetchRealTimeEventData(currentSessionId).then(fd => { if (fd) commitRealTimeData(fd); });

      try {
        // New person tasks must be assigned to Leader @12 (not lowest/highest available leader).
        const leaderInfo = getLeaderAt12(newPersonForGrid);
        if (leaderInfo.hasLeader) {
          const leaderRecord = resolveLeaderRecord(leaderInfo.leader);
          const resolvedLeaderEmail = resolveLeaderEmail(leaderInfo.leader, newPersonForGrid);
          if (resolvedLeaderEmail) {
            await createNewPersonTaskForLeader({
              leaderName: leaderRecord?.fullName || leaderInfo.leader,
              leaderEmail: resolvedLeaderEmail,
              leaderId: leaderRecord?._id || leaderRecord?.person_id || "",
              person: newPersonForGrid,
              eventId: cleanEventId(currentSessionId),
            });
          }
        }
      } catch (taskErr) {
        console.error("Failed to create new person task:", taskErr);
      }
    } catch (error) { toast.error(error.message || "Failed to save person"); }
  }, [currentSessionId, editingPerson, formData, authFetch, getEventId, fetchRealTimeEventData, createNewPersonTaskForLeader, getHighestAvailableLeader, resolveLeaderEmail, resolveLeaderRecord, commitRealTimeData]);

  const handleFinishConsolidation = useCallback(async (task) => {
    if (!currentSessionId) return;
    const fullName =
      task.recipientName ||
      `${task.person_name || ""} ${task.person_surname || ""}`.trim() ||
      "Unknown Person";
    setConsolidationOpen(false);
    toast.success(`${fullName} consolidated successfully`);

    const newCons = {
      id: task.consolidation?.id || task.consolidation_id || `opt_${Date.now()}`,
      person_name: task.person_name || "",
      person_surname: task.person_surname || "",
      person_email: task.person_email || "",
      person_phone: task.person_phone || "",
      decision_type: task.decision_type || "Commitment",
      assigned_to: task.assigned_to || "",
      status: "active",
      created_at: new Date().toISOString(),
    };

    setRealTimeData((prev) => {
      const base = prev || { present_attendees: [], new_people: [], consolidations: [] };
      const consArr = [...(base.consolidations || []), newCons];
      return { ...base, consolidations: consArr, consolidation_count: consArr.length };
    });

    setTimeout(async () => {
      commitRealTimeData(await fetchRealTimeEventData(currentSessionId));
    }, 1500);

    notifyTaskUpdate?.();
    window.dispatchEvent(new CustomEvent("taskUpdated", { detail: { action: "consolidationCreated", task } }));
  }, [currentSessionId, fetchRealTimeEventData, notifyTaskUpdate, commitRealTimeData]);

  const handleSaveAndCloseEvent = useCallback(() => {
    if (!currentSessionId) { toast.error("Please select an event first"); return; }
    const currentEvent = events.find(e => e.session_id === currentSessionId);
    if (!currentEvent) { toast.error("Selected event not found"); return; }
    setHeadcountValue(String(getEffectiveHeadcount(realTimeData?.headcount)));
    setSaveSummaryOpen(true);
  }, [currentSessionId, events, realTimeData?.headcount]);

  const handleConfirmSaveAndCloseEvent = useCallback(async () => {
    if (!currentSessionId) { toast.error("Please select an event first"); return; }
    const currentEvent = events.find(e => e.session_id === currentSessionId);
    if (!currentEvent) { toast.error("Selected event not found"); return; }
    if (!/^\d+$/.test(headcountValue) || !Number.isSafeInteger(Number(headcountValue))) {
      toast.error("Enter a valid whole-number headcount");
      return;
    }

    setIsClosingEvent(true);
    try {
      const response = await authFetch(
        `${BASE_URL}/events/${currentSessionId}/${currentEvent.event_id}/toggle-status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ headcount: Number(headcountValue) }),
        },
      );
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      const result = await response.json();
      if (result.already_closed)
        toast.info(result.message || "Event was already closed");
      else
        toast.success(
          result.message ||
            `Event "${currentEvent.eventName}" closed successfully!`,
        );

      setEvents(prev => {
        const updated = prev.map(e =>
          cleanEventId(e.id) === cleanEventId(currentSessionId)
            ? { ...e, status: "complete", closed_by: result.closed_by, closed_at: result.closed_at }
            : e
        )
        const todayStr = saTodayKey();
        const nextEvent = updated.find(e => {
          if (cleanEventId(e.id) === cleanEventId(currentSessionId)) return false;
          if (e.isGlobal !== true) return false;
          const typeName = (e.eventType || "").toLowerCase();
          if (["cells", "all cells", "cell"].includes(typeName)) return false;
          const status = (e.status || "").toLowerCase();
          if (
            ["complete", "closed", "cancelled", "did_not_meet"].includes(status)
          )
            return false;
          if (!e.rawDate) return false;
          return saDateKey(e.rawDate) === todayStr;
        });
        setCurrentSessionId(nextEvent?.session_id || "");
        return updated;
      });

      setRealTimeData(null);
      setSaveSummaryOpen(false);
      try {
        const payload = {
          eventId: getEventId(currentSessionId),
          sessionId: currentSessionId,
          service_name: currentEvent.eventName || currentEvent.name || "",
          eventType: currentEvent.eventType || currentEvent.type || "",
          status: "complete",
          // include attendance/new people/consolidations if available
          attendees:
            realTimeData?.present_attendees ||
            realTimeData?.attendanceData ||
            attendees ||
            [],
          attendanceData:
            realTimeData?.present_attendees ||
            realTimeData?.attendanceData ||
            attendees ||
            [],
          new_people: realTimeData?.new_people || realTimeData?.newPeople || [],
          newPeopleData:
            realTimeData?.new_people || realTimeData?.newPeople || [],
          consolidations: realTimeData?.consolidations || [],
          consolidatedData: realTimeData?.consolidations || [],
          total_attendance: attendanceCount,
          headcount: Number(headcountValue),
          new_people_count:
            realTimeData?.new_people_count ??
            realTimeData?.new_people?.length ??
            0,
          consolidation_count:
            realTimeData?.consolidation_count ??
            realTimeData?.consolidations?.length ??
            0,
          date: currentEvent.date || new Date().toISOString(),
          eventName: currentEvent.eventName || currentEvent.name || "",
          closed_by: result?.closed_by,
          closed_at: result?.closed_at || result?.closedAt,
          userEmail: user?.email || "",
        };

        saveToEventHistory(payload);
      } catch (err) {
        console.error("Failed to save event history:", err);
      }
      setTimeout(() => fetchEvents(), 500);
    } catch (error) {
      if (error.message.includes("404")) toast.error("Event not found.");
      else if (error.message.includes("400")) toast.error("Invalid event ID.");
      else toast.error("Failed to close event. Please try again.");
    } finally {
      setIsClosingEvent(false);
    }
  }, [currentSessionId, events, headcountValue, authFetch, getEventId, fetchEvents, attendees, realTimeData?.attendanceData, realTimeData?.consolidation_count, realTimeData?.consolidations, realTimeData?.newPeople, realTimeData?.new_people, realTimeData?.new_people_count, realTimeData?.present_attendees, attendanceCount, user?.email]);

  // session_id of the event currently being reopened. Drives the per-row
  // Reopen loader in EventHistory; null when no reopen is in flight.
  const [unsaveLoadingId, setUnsaveLoadingId] = useState(null);
  const handleUnsaveEvent = useCallback(async (event) => {
    const targetSessionId = event?.session_id;
    if (!targetSessionId) { toast.error("Please select an event first"); return; }
    if (unsaveLoadingId) return; // one reopen at a time
    const currentEvent = events.find(e => e.session_id === targetSessionId);
    if (!currentEvent) { toast.error("Selected event not found"); return; }

    setUnsaveLoadingId(targetSessionId);
    try {
      const response = await authFetch(`${BASE_URL}/events/${targetSessionId}/${currentEvent.event_id}/toggle-status`, { method: "PATCH" });
      if (!response.ok) { const e = await response.json(); throw new Error(e.detail || "HTTP error"); }
      const result = await response.json();
      if (result.action !== "reopened") { toast.error("Server did not reopen the event. Please try again."); return; }
      toast.success(`Event "${event.eventName}" has been reopened!`);
      setEvents(prev => prev.map(e =>
        e.session_id === targetSessionId
          ? { ...e, status: "incomplete", closed_by: undefined, closed_at: undefined }
          : e
      ));
      setCurrentSessionId(targetSessionId);
      setTimeout(() => fetchEvents(), 1500);
    } catch (error) {
      toast.error(error.message || "Failed to reopen event");
    } finally {
      setUnsaveLoadingId(null);
    }
  }, [authFetch, fetchEvents, events, unsaveLoadingId]);

  const handleConsolidationClick = useCallback(() => {
    if (!currentSessionId) { toast.error("Please select an event first"); return; }
    setConsolidationOpen(true);
  }, [currentSessionId]);

  const handleEditClick = useCallback((person) => {
    setEditingPerson(person);
    setFormData({
      name: person.name || "",
      surname: person.surname || "",
      dob: person.dob || person.dateOfBirth || person.birthday || "",
      address: person.homeAddress || person.address || "",
      email: person.email || "",
      number: person.phone || person.number || "",
      phone: person.phone || person.number || "",
      gender: person.gender || "",
      invitedBy: person.invitedBy || "",
      leader1: person.leader1 || "",
      leader12: person.leader12 || "",
      leader144: person.leader144 || "",
      stage: person.stage || "Win",
    });
    setOpenDialog(true);
  }, []);

  const handleDelete = useCallback(
    async (personId, personName) => {
      setIsDeleting(true);
      try {
        const res = await authFetch(`${BASE_URL}/people/${personId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const e = await res.json();
          toast.error(`Delete failed: ${e.detail}`);
          return;
        }
        setAttendees((prev) =>
          prev.filter((p) => p._id !== personId && p.id !== personId),
        );
        setRealTimeData((prev) => {
          if (!prev) return prev;
          const filterFn = (a) => a.id !== personId && a._id !== personId;
          const newPresent = (prev.present_attendees || []).filter(filterFn);
          const newPeople = (prev.new_people || []).filter(filterFn);
          return {
            ...prev,
            present_attendees: newPresent,
            new_people: newPeople,
            present_count: newPresent.length,
            new_people_count: newPeople.length,
          };
        });
        authFetch(`${BASE_URL}/cache/people/refresh`, { method: "POST" }).catch(
          () => {},
        );
        toast.success(`"${personName}" deleted successfully`);
      } catch {
        toast.error("An error occurred while deleting the person");
      } finally {
        setIsDeleting(false);
        setDeleteConfirmation({ open: false, personId: null, personName: "" });
      }
    },
    [authFetch],
  );

  const exportToExcel = useCallback((data, filename = "export") => {
    if (!data?.length) {
      toast.error("No data to export");
      return;
    }
    const headers = [
      "Name",
      "Surname",
      "Email",
      "Phone",
      "Leader @1",
      "Leader @12",
      "Leader @144",
      "CheckIn_Time",
      "Status",
    ];
    const worksheetData = data.map((row) => {
      const o = {};
      headers.forEach((h) => (o[h] = row[h] ?? ""));
      return o;
    });
    const ws = XLSX.utils.json_to_sheet(worksheetData, { header: headers });
    ws["!cols"] = headers.map((h) => {
      let maxw = h.length;
      worksheetData.forEach((row) => {
        const v = String(row[h] || "");
        if (v.length > maxw) maxw = v.length;
      });
      return { wch: maxw + 3 };
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Present Attendees");
    const today = new Date().toISOString().split("T")[0];
    try {
      const wbout = XLSX.write(wb, {
        bookType: "xlsx",
        type: "binary",
        compression: true,
      });
      const blob = new Blob([s2ab(wbout)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}_${today}.xlsx`;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${data.length} records`);
    } catch {
      toast.error("Failed to create Excel file");
    }
  }, []);

  const handleAddPersonClick = useCallback(() => {
    if (!currentSessionId) { toast.error("Please select an event first before adding people"); return; }
    setEditingPerson(null); setFormData(emptyForm); setOpenDialog(true);
  }, [currentSessionId]);

  const handleViewEventDetails = useCallback((event, data) => { setEventHistoryModal({ open: true, event, type: "attendance", data: data || [] }); }, []);

  // Declared before handleViewNewPeople / handleViewConsolidated, which call it.
  const handleViewEventStats = useCallback(async (row,type="attendance") => {
    const sessionId = row?.session_id
    if (!sessionId) {
      toast.error("This event does not have a session id for stats.");
      return;
    }

    try {
      setEventHistoryModal({ open: true, event: row, type: type, data: [], isLoading: true });
      const response = await authFetch(`${BASE_URL}/service-checkin/events-history?session_id=${encodeURIComponent(sessionId)}`);
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.detail || "Unable to load event stats");
      }

      const eventData = payload && typeof payload === 'object' ? payload : {};
      setEventHistoryModal({
        open: true,
        event: {
          ...row,
          eventName: row?.eventName || eventData?.event_name || "Event",
          // Prefer the headcount from the fresh session fetch; fall back to the row value.
          headcount: eventData?.headcount ?? row?.headcount ?? null,
        },
        type: type,
        data: eventData,
        // isLoading: false,
      });
    } catch (error) {
      console.error("Failed to fetch event stats", error);
      toast.error(error.message || "Unable to load event stats.");
      setEventHistoryModal({ open: false, event: null, type: null, data: [], isLoading: false });
    }
  }, [authFetch]);

  const handleViewNewPeople = useCallback((event, data) => {
    setEventHistoryModal({ open: true, event, type: "newPeople", data: data || [] });
    handleViewEventStats(event, "newPeople");
  }, [handleViewEventStats]);

  const handleViewConsolidated = useCallback((event, data) => {
    setEventHistoryModal({ open: true, event, type: "consolidated", data: data || [] });
    handleViewEventStats(event, "consolidated");
  }, [handleViewEventStats]);

const mainColumns = useMemo(() => {
  const textSx = { fontSize: isSm ? "0.72rem" : "0.85rem", color: ink, fontFamily: BODY };
  return [
    {
      field: "name", headerName: "Name", flex: 1.2, minWidth: isSm ? 130 : 180, sortable: true,
      renderCell: (params) => (
        <Box sx={{ minWidth: 0, lineHeight: 1.25 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            <Typography noWrap sx={{ ...textSx, fontWeight: 600 }}>
              {params.row.name} {params.row.surname}
            </Typography>
            {params.row.isNew === true && (
              <Box component="span" sx={{
                flexShrink: 0, fontSize: "0.68rem", fontWeight: 600, color: mute,
                border: `1px solid ${line}`, borderRadius: 99, px: 0.9, lineHeight: "16px",
              }}>
                New
              </Box>
            )}
          </Box>
          {isXs && (
            <Typography noWrap sx={{ fontSize: "0.68rem", color: mute, fontFamily: BODY }}>
              {[params.row.leader1 && `L1 ${params.row.leader1}`,
                params.row.leader12 && `L12 ${params.row.leader12}`,
                params.row.leader144 && `L144 ${params.row.leader144}`]
                .filter(Boolean)
                .join(" · ") || "No leader details"}
            </Typography>
          )}
          {!isSm && (
            <Typography noWrap sx={{ fontSize: "0.75rem", color: mute, fontFamily: BODY }}>
              {params.row.email || "—"}
            </Typography>
          )}
        </Box>
      ),
    },
    ...(!isSm ? [{
      field: "phone", headerName: "Phone", flex: 0.7, minWidth: 110, sortable: true,
      renderCell: (p) => <Typography noWrap sx={textSx}>{p.row.number || "—"}</Typography>,
    }] : []),
    ...(!isXs ? [{
      field: "leader1", headerName: isSm ? "L@1" : "Leader @1", flex: 0.6, minWidth: isSm ? 48 : 100, sortable: true,
      renderCell: (p) => <Typography noWrap sx={textSx}>{p.row.leader1 || "—"}</Typography>,
    }] : []),
    ...(!isXs ? [{
      field: "leader12", headerName: isSm ? "L@12" : "Leader @12", flex: 0.6, minWidth: isSm ? 52 : 100, sortable: true,
      renderCell: (p) => <Typography noWrap sx={textSx}>{p.row.leader12 || "—"}</Typography>,
    }] : []),
    ...(!isXs ? [{
      field: "leader144", headerName: isSm ? "L@144" : "Leader @144", flex: 0.6, minWidth: isSm ? 56 : 104, sortable: true,
      renderCell: (p) => <Typography noWrap sx={textSx}>{p.row.leader144 || "—"}</Typography>,
    }] : []),
    {
      field: "actions", headerName: "", width: isSm ? 104 : 136, sortable: false, filterable: false,
      renderCell: (params) => {
        const fullName = `${params.row.name || ""} ${params.row.surname || ""}`.trim();
        const noEvent = !currentSessionId;
        const busy = checkInLoading.has(params.row._id);
        const disabled = noEvent || busy;
        const iconSz = isSm ? "18px" : "20px";
        return (
          <Stack direction="row" spacing={0} sx={{ alignItems: "center" }}>
            <Tooltip title={noEvent ? "Select event first" : "Delete"}>
              <span>
                <IconButton size="small" aria-label={`Delete ${fullName}`} disabled={disabled}
                  onClick={() => setDeleteConfirmation({ open: true, personId: params.row._id, personName: fullName })}
                  sx={iconBtnSx(disabled)}>
                  <DeleteIcon sx={{ fontSize: iconSz }} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={noEvent ? "Select event first" : "Edit"}>
              <span>
                <IconButton size="small" aria-label={`Edit ${fullName}`} disabled={disabled}
                  onClick={() => handleEditClick(params.row)} sx={iconBtnSx(disabled)}>
                  <EditIcon sx={{ fontSize: iconSz }} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={noEvent ? "Select event first" : busy ? "Processing…" : params.row.present ? "Remove check-in" : "Check in"}>
              <span>
                <IconButton size="small" disabled={disabled}
                  aria-label={`${params.row.present ? "Remove check-in for" : "Check in"} ${fullName}`}
                  aria-pressed={!!params.row.present}
                  onClick={() => handleToggleCheckIn(params.row)}
                  sx={{ ...iconBtnSx(disabled), color: params.row.present ? accent : mute }}>
                  {params.row.present
                    ? <CheckCircleIcon sx={{ fontSize: iconSz }} />
                    : <CheckCircleOutlineIcon sx={{ fontSize: iconSz }} />}
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        );
      },
    },
  ];
}, [isXs, isSm, currentSessionId, checkInLoading, handleEditClick, handleToggleCheckIn,
    ink, mute, line, accent, fieldBg, iconBtnSx]);



  const StatsCard = useCallback(({ title, count, onClick, disabled = false }) => (
  <Paper
    variant="outlined"
    component="button"
    type="button"
    onClick={onClick}
    disabled={disabled}
    sx={{
      width: "100%", textAlign: "left", font: "inherit", color: "inherit",
      p: rv(1.25, 1.5, 2, 2, 2), bgcolor: cardBg, border: `1px solid ${line}`, borderRadius: "18px",
      cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
      transition: "border-color .15s",
      "&:hover": disabled ? {} : { borderColor: accent },
      "&:focus-visible": { outline: `3px solid ${accent}55`, outlineOffset: 1 },
    }}
  >
    <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: ink, lineHeight: 1, fontSize: rv("1.5rem", "1.7rem", "2rem", "2.1rem", "2.1rem") }}>
      {count}
    </Typography>
    <Typography sx={{ mt: 0.5, color: mute, fontWeight: 600, fontFamily: BODY, fontSize: rv("0.7rem", "0.75rem", "0.8rem", "0.85rem", "0.85rem") }}>
      {title}
    </Typography>
  </Paper>
), [rv, cardBg, line, accent, ink, mute]);


  const gridHeight = isSm
    ? "calc(100vh - 340px)"
    : isMd
      ? "calc(100vh - 300px)"
      : 620;
  const gridMinHeight = isSm ? 380 : isMd ? 450 : 550;

  return (
    <Box
      p={containerPadding}
      sx={{
        width: "100%",
        maxWidth: 1200,
        minWidth: 0,
        boxSizing: "border-box",
        mx: "auto",
        mt: { xs: 1, sm: 2, md: 3 },
        minHeight: "100vh",
        overflowX: "hidden",
      }}
    >
      <ToastContainer
        position={isSm ? "top-center" : "top-right"}
        autoClose={3000}
        hideProgressBar={isSm}
        style={{ marginTop: isSm ? "0px" : "20px", zIndex: 9999 }}
      />

      <DeleteConfirmationModal
        open={deleteConfirmation.open}
        onClose={() =>
          setDeleteConfirmation({ open: false, personId: null, personName: "" })
        }
        onConfirm={() =>
          handleDelete(
            deleteConfirmation.personId,
            deleteConfirmation.personName,
          )
        }
        personName={deleteConfirmation.personName}
        isLoading={isDeleting}
      />

      <Dialog
        open={saveSummaryOpen}
        onClose={() => {
          if (!isClosingEvent) setSaveSummaryOpen(false);
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          Review service totals
        </DialogTitle>
        <DialogContent dividers>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Confirm the service statistics before saving and closing.
          </Typography>
          <Box sx={{ display: "grid", gap: 1.5, mb: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" } }}>
            {[
              { label: "Attendance", value: attendanceCount },
              { label: "Consolidation", value: consolidationCount },
              { label: "New people", value: newPeopleTotal },
            ].map((stat) => (
              <Paper key={stat.label} variant="outlined" sx={{ p: 2, textAlign: "center" }}>
                  <Typography variant="h5" fontWeight={700}>
                    {stat.value}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {stat.label}
                  </Typography>
                </Paper>
            ))}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button
            onClick={() => setSaveSummaryOpen(false)}
            disabled={isClosingEvent}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmSaveAndCloseEvent}
            disabled={
              isClosingEvent ||
              !/^\d+$/.test(headcountValue) ||
              !Number.isSafeInteger(Number(headcountValue))
            }
          >
            {isClosingEvent ? "Saving…" : "Save and close"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Header */}
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 1, mb: 2 }}>
        <Box sx={{ width: { xs: "100%", sm: "auto" } }}>
          <Typography component="h1" sx={{ mb: 0.75, fontFamily: DISPLAY, fontWeight: 800, color: ink, letterSpacing: "-0.01em", fontSize: rv("1.4rem", "1.5rem", "1.75rem", "1.9rem", "1.9rem") }}>
            Service check-in
          </Typography>
          <Typography component="label" htmlFor="service-event-select" sx={{ display: "block", mb: 0.5, color: mute, fontSize: "0.75rem", fontWeight: 600, fontFamily: BODY }}>
            Global event
          </Typography>
        </Box>
        <Typography sx={{ pb: { xs: 0, sm: 0.5 }, color: mute, fontSize: "0.8125rem", fontWeight: 600, fontFamily: BODY }}>
          {currentSessionId ? "Service open" : "Select an event to start"}
        </Typography>
      </Box>

      {/* Stats Cards */}
      <Box
        mb={cardSpacing}
        sx={{
          display: "grid",
          gap: cardSpacing,
          gridTemplateColumns: { xs: "repeat(6, minmax(0, 1fr))", md: "repeat(5, minmax(0, 1fr))" },
        }}
      >
        <Box sx={{ gridColumn: { xs: "span 2", md: "span 1" }, minWidth: 0 }}>
          <StatsCard title="Present" count={attendanceCount} icon={<GroupIcon />} color="primary"
            onClick={() => { if (currentSessionId) { setModalOpen(true); setModalSearch(""); setModalPage(0); } }}
            disabled={!currentSessionId} />
        </Box>
        <Box sx={{ gridColumn: { xs: "span 2", md: "span 1" }, minWidth: 0 }}>
          <StatsCard title="New People" count={newPeopleTotal} icon={<PersonAddAltIcon />} color="success"
            onClick={() => { if (currentSessionId) { setNewPeopleModalOpen(true); setNewPeopleSearch(""); setNewPeoplePage(0); } }}
            disabled={!currentSessionId} />
        </Box>
        <Box sx={{ gridColumn: { xs: "span 2", md: "span 1" }, minWidth: 0 }}>
          <StatsCard title="Consolidated" count={consolidationCount} icon={<MergeIcon />} color="secondary"
            onClick={() => { if (currentSessionId) { setConsolidatedModalOpen(true); setConsolidatedSearch(""); setConsolidatedPage(0); } }}
            disabled={!currentSessionId} />
        </Box>

        {/* NEW: Headcount (editable by the registration team) and Surplus/Deficit */}
        <Box sx={{ gridColumn: { xs: "span 3", md: "span 1" }, minWidth: 0 }}>
          <HeadcountCard
            sessionId={currentSessionId}
            eventId={getEventId(currentSessionId)}
            presentCount={presentCount}
            savedHeadcount={realTimeData?.headcount}
            onSaved={(value) => setRealTimeData((prev) => ({ ...(prev || {}), headcount: value }))}
            disabled={!currentSessionId}
          />
        </Box>
        <Box sx={{ gridColumn: { xs: "span 3", md: "span 1" }, minWidth: 0 }}>
          <SurplusDeficitCard
            headcount={getEffectiveHeadcount(realTimeData?.headcount)}
            presentCount={presentCount}
            disabled={!currentSessionId}
          />
        </Box>
      </Box>

      {/* Controls Row */}
      <Box mb={cardSpacing}>
        <Box
          mb={1}
          sx={{
            display: "grid",
            gap: 1,
            alignItems: "center",
            gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", md: "minmax(0, 5fr) minmax(0, 4fr) auto" },
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Select size="small" value={currentSessionId} onChange={e => setCurrentSessionId(e.target.value)}
              displayEmpty fullWidth sx={{ boxShadow: 1, fontSize: isSm ? "0.8rem" : "0.9rem" }}>
              <MenuItem value="">
                <Typography color="text.secondary" sx={{ fontSize: "inherit" }}>
                  {isLoadingEvents ? "Loading events…" : "Select Global Event"}
                </Typography>
              </MenuItem>
              {menuEvents.map(ev => (
                <MenuItem key={ev.session_id} value={ev.session_id}>
                  <Typography variant="body2" fontWeight="medium" noWrap>{ev.eventName}</Typography>
                </MenuItem>
              ))}
              {menuEvents.length === 0 && events.length > 0 && (
                <MenuItem disabled><Typography variant="body2" color="text.secondary" fontStyle="italic">No open global events</Typography></MenuItem>
              )}
              {events.length === 0 && !isLoadingEvents && (
                <MenuItem disabled><Typography variant="body2" color="text.secondary" fontStyle="italic">No events available</Typography></MenuItem>
              )}
            </Select>
          </Box>
          <Box sx={{ minWidth: 0 }}>
            {activeTab === 0
              ? <TextField size="small" placeholder="Search attendees…" value={search}
                onChange={e => { setSearch(e.target.value); setPage(0); }} fullWidth sx={{ boxShadow: 1 }} />
              : <TextField size="small" placeholder="Search events…" value={eventSearch}
                onChange={e => setEventSearch(e.target.value)} fullWidth sx={{ boxShadow: 1 }} />
            }
          </Box>
          {!isMd && (
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center">
                <ActionButtons
                  currentSessionId={currentSessionId} isDarkMode={isDarkMode} isSm={isSm}
                  isClosingEvent={isClosingEvent} isRefreshing={isRefreshing}
                  handleAddPersonClick={handleAddPersonClick}
                  handleConsolidationClick={handleConsolidationClick}
                  handleSaveAndCloseEvent={handleSaveAndCloseEvent}
                  handleFullRefresh={handleFullRefresh} theme={theme}
                />
              </Stack>
            </Box>
          )}
        </Box>
        {isMd && (
          <Stack direction="row" spacing={isSm ? 0.5 : 1} justifyContent="flex-start" alignItems="center" flexWrap="wrap" gap={0.5}>
            <ActionButtons
              currentSessionId={currentSessionId} isDarkMode={isDarkMode} isSm={isSm}
              isClosingEvent={isClosingEvent} isRefreshing={isRefreshing}
              handleAddPersonClick={handleAddPersonClick}
              handleConsolidationClick={handleConsolidationClick}
              handleSaveAndCloseEvent={handleSaveAndCloseEvent}
              handleFullRefresh={handleFullRefresh}
              theme={theme}
              accent={accent}
              outlinedBtnSx={outlinedBtnSx}
            />
          </Stack>
        )}
        </Box>
    
      {/* Tabs + Content */}
      <Box sx={{ width: "100%" }}>
        <Tabs
          value={activeTab}
          onChange={(_, v) => setActiveTab(v)}
          sx={{
            borderBottom: `1px solid ${line}`,
            mb: 1.5,
            minHeight: 42,
            "& .MuiTabs-indicator": { bgcolor: accent, height: 3 },
            "& .MuiTab-root": {
              textTransform: "none",
              fontWeight: 600,
              fontFamily: BODY,
              color: mute,
              minHeight: 42,
              fontSize: rv("0.8rem", "0.85rem", "0.9rem", "0.9rem", "0.9rem"),
            },
            "& .Mui-selected": { color: `${ink} !important` },
          }}
        >
          <Tab label="All attendees" />
          <Tab label="Event history" />
        </Tabs>

        {activeTab === 0 && (
          <Paper variant="outlined" sx={{ boxShadow: 3, overflow: "hidden", width: "100%", height: gridHeight, minHeight: gridMinHeight }}>
           
            <DataGrid
              rows={sortedFilteredAttendees} columns={mainColumns}
              getRowId={(row) => row._id || row.id || row.email || `temp-${row._id || row.email || 'unknown'}`}
              loading={isLoadingPeople} pagination
              paginationModel={{ page, pageSize: rowsPerPage }}
              onPaginationModelChange={(model) => {
                setPage(model.page);
                setRowsPerPage(model.pageSize);
              }}
              rowCount={filteredAttendees.length}
              pageSizeOptions={[25, 50, 100]}
              disableRowSelectionOnClick
              disableColumnMenu={isSm}
              sortModel={sortModel}
              onSortModelChange={(model) => {
                setPage(0);
                setSortModel(model);
              }}
              rowHeight={isSm ? 56 : 60}
              columnHeaderHeight={isSm ? 40 : 46}
              sx={{
                border: 0,
                width: "100%",
                height: "100%",
                fontFamily: BODY,
                "& .MuiDataGrid-cell": {
                  display: "flex",
                  alignItems: "center",
                  px: isSm ? "6px" : "14px",
                  borderColor: line,
                  outline: "none !important",
                },
                "& .MuiDataGrid-columnHeaders": {
                  bgcolor: fieldBg,
                  borderBottom: `1px solid ${line}`,
                },
                "& .MuiDataGrid-columnHeader": {
                  px: isSm ? "6px" : "14px",
                  outline: "none !important",
                },
                "& .MuiDataGrid-columnHeaderTitle": {
                  fontWeight: 600,
                  fontSize: isSm ? "0.72rem" : "0.8rem",
                  color: mute,
                },
                "& .MuiDataGrid-row": {
                  bgcolor: cardBg,
                  color: ink,
                },
                "& .MuiDataGrid-row:hover": {
                  bgcolor: fieldBg,
                },
                "& .MuiDataGrid-footerContainer": {
                  borderTop: `1px solid ${line}`,
                  minHeight: 48,
                },
                "& .MuiTablePagination-root": {
                  fontSize: "0.75rem",
                  color: mute,
                },
                ...(isSm && {
                  "& .MuiDataGrid-columnSeparator": { display: "none" },
                }),
              }}
            />
          </Paper>
        )}

        {activeTab === 1 && (
          <Box sx={{ width: "100%" }}>
            <EventHistory
              onViewDetails={handleViewEventDetails} onViewNewPeople={handleViewNewPeople}
              onViewConverts={handleViewConsolidated} onUnsaveEvent={handleUnsaveEvent}
              onViewEventStats={handleViewEventStats}
              events={getFilteredClosedEvents()} searchTerm={eventSearch}
              isLoading={historyLoading || (isLoadingEvents && events.length === 0 && isLoadingHistory)}
              unsaveLoadingId={unsaveLoadingId}
            />
          </Box>
        )}
      </Box>

      {/* Add/Edit Person Dialog */}
      <AddPersonDialog
        open={openDialog}
        onClose={() => { setOpenDialog(false); setEditingPerson(null); setFormData(emptyForm); }}
        onSave={handlePersonSave} formData={formData} setFormData={setFormData}
        isEdit={Boolean(editingPerson)} personId={editingPerson?._id || null}
        currentSessionId={currentSessionId} preloadedPeople={attendees}
        editingPersonObject={editingPerson}
      />

      {/* Present Attendees Modal */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} fullWidth maxWidth={isSm ? "sm" : "lg"}
        fullScreen={isXs} PaperProps={{ sx: modalPaperSx }}>
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            px: 2.5,
            py: 2,
            borderBottom: `1px solid ${modalTokens.line}`,
          }}
        >
          <Box>
            <Typography
              sx={{
                fontFamily: DISPLAY,
                fontWeight: 800,
                color: modalTokens.ink,
                fontSize: isSm ? "1.05rem" : "1.25rem",
                lineHeight: 1.25,
              }}
            >
              Attendees Present: {attendanceCount}
            </Typography>
            <Typography
              sx={{
                mt: 0.5,
                color: modalTokens.mute,
                fontSize: "0.8125rem",
                fontWeight: 600,
                fontFamily: BODY,
              }}
            >
              People checked in at this service
            </Typography>
          </Box>
          <Button
            variant="outlined"
            onClick={() => setModalOpen(false)}
            size="small"
            sx={{ ...sharedOutlinedBtnSx(modalTokens), height: 38, px: 1.5 }}
          >
            Close
          </Button>
        </DialogTitle>
        <DialogContent dividers sx={{ p: isSm ? 1 : 2, overflowY: "auto" }}>
          <TextField size="small" placeholder="Search…" value={modalSearch}
            onChange={e => { setModalSearch(e.target.value); setModalPage(0); }} fullWidth sx={{ mb: 1.5 }} />
          {!currentSessionId
            ? <Typography color="text.secondary" textAlign="center" py={4}>Please select an event</Typography>
            : modalFilteredAttendees.length === 0
              ? <Typography color="text.secondary" textAlign="center" py={4}>{modalSearch ? "No matching attendees" : "No attendees present"}</Typography>
              : (
                <>
                  <Box sx={{ overflowX: "auto" }}>
                    <Table size="small" stickyHeader sx={{ minWidth: isSm ? 380 : 700 }}>
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 700, width: 32, px: isSm ? 0.5 : 1 }}>#</TableCell>
                          <TableCell sx={{ fontWeight: 700, minWidth: 120 }}>Name</TableCell>
                          {!isXs && <TableCell sx={{ fontWeight: 700 }}>Phone</TableCell>}
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Email</TableCell>}
                          <TableCell sx={{ fontWeight: 700 }}>Leader @1</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>Leader @12</TableCell>
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Leader @144</TableCell>}
                          <TableCell align="center" sx={{ fontWeight: 700, width: 56 }}>✕</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {modalPaginatedAttendees.map((a, idx) => (
                          <TableRow key={a.id || a._id} hover>
                            <TableCell sx={{ px: isSm ? 0.5 : 1 }}>{modalPage * modalRowsPerPage + idx + 1}</TableCell>
                            <TableCell><Typography variant="body2" fontWeight={600} noWrap sx={{ fontSize: isSm ? "0.75rem" : "0.875rem" }}>{a.full_name || "—"}</Typography></TableCell>
                            {!isXs && <TableCell><Typography variant="body2" noWrap sx={{ fontSize: "0.8rem" }}>{a.phone || a.number || "—"}</Typography></TableCell>}
                            {!isSm && <TableCell><Typography variant="body2" noWrap sx={{ fontSize: "0.8rem" }}>{a.email || "—"}</Typography></TableCell>}
                            <TableCell><Typography variant="body2" noWrap sx={{ fontSize: "0.78rem" }}>{a.leader_at_1 || "—"}</Typography></TableCell>
                            <TableCell><Typography variant="body2" noWrap sx={{ fontSize: "0.78rem" }}>{a.leader_at_12 || "—"}</Typography></TableCell>
                            {!isSm && <TableCell><Typography variant="body2" noWrap sx={{ fontSize: "0.78rem" }}>{a.leader_at_144 || "—"}</Typography></TableCell>}
                            <TableCell align="center">
                              <Tooltip title="Remove from check-in">
                                <IconButton color="error" size="small"
                                  onClick={() => handleToggleCheckIn(attendeeMap.get(a.id || a._id || a.person_id) || a, a)}>
                                  <CheckCircleOutlineIcon sx={{ fontSize: "18px" }} />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                  <TablePagination component="div" count={modalFilteredAttendees.length}
                    page={modalPage} onPageChange={(_, p) => setModalPage(p)}
                    rowsPerPage={modalRowsPerPage} onRowsPerPageChange={e => { setModalRowsPerPage(parseInt(e.target.value, 10)); setModalPage(0); }}
                    rowsPerPageOptions={[25, 50, 100]} />
                </>
              )
          }
        </DialogContent>
        <DialogActions sx={{ borderTop: `1px solid ${modalTokens.line}`, px: 2.5, py: 1.5, gap: 1 }}>
          <Typography sx={{ mr: "auto", color: modalTokens.mute, fontSize: "0.8125rem", fontWeight: 600, fontFamily: BODY }}>
            {modalFilteredAttendees.length} attendees
          </Typography>
          <Button variant="outlined" size="small" startIcon={<DownloadIcon />}
            sx={{ ...sharedOutlinedBtnSx(modalTokens), height: 38, px: 1.5 }}
            onClick={() => exportToExcel(
              modalFilteredAttendees.map((a) => {
                const full = (a.full_name || [a.name, a.surname].filter(Boolean).join(" ")).trim();
                const nameParts = full ? full.split(/\s+/) : [];
                const firstName = a.name || nameParts[0] || "";
                const surname = a.surname || nameParts.slice(1).join(" ") || "";
                return {
                  Name: firstName,
                  Surname: surname,
                  Email: a.email || "",
                  Phone: a.phone || a.number || "",
                  "Leader @1": a.leader1 || a.leader_at_1 || "",
                  "Leader @12": a.leader12 || a.leader_at_12 || "",
                  "Leader @144": a.leader144 || a.leader_at_144 || "",
                  CheckIn_Time: a.time || a.checkin_time || a.check_in_time || a.created_at || "",
                  Status: "Present",
                };
              }),
              `Present_Attendees_${cleanEventId(currentSessionId)}`
            )}
            disabled={modalFilteredAttendees.length === 0}>
            {isSm ? "Export" : "Download XLSX"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* New People Modal */}
      <Dialog
        open={newPeopleModalOpen}
        onClose={() => setNewPeopleModalOpen(false)}
        fullWidth
        maxWidth={isSm ? "sm" : "lg"}
        fullScreen={isXs}
        PaperProps={{
          sx: modalPaperSx,
        }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            px: 2.5,
            py: 2,
            borderBottom: `1px solid ${modalTokens.line}`,
          }}
        >
          <Box>
            <Typography
              sx={{
                fontFamily: DISPLAY,
                fontWeight: 800,
                color: modalTokens.ink,
                fontSize: isSm ? "1.05rem" : "1.25rem",
                lineHeight: 1.25,
              }}
            >
              New people: {newPeopleTotal}
            </Typography>
            <Typography
              sx={{
                mt: 0.5,
                color: modalTokens.mute,
                fontSize: "0.8125rem",
                fontWeight: 600,
                fontFamily: BODY,
              }}
            >
              First-time visitors at this service
            </Typography>
          </Box>
          <Button
            variant="outlined"
            onClick={() => setNewPeopleModalOpen(false)}
            size="small"
            sx={{ ...sharedOutlinedBtnSx(modalTokens), height: 38, px: 1.5 }}
          >
            Close
          </Button>
        </DialogTitle>
        <DialogContent dividers sx={{ p: isSm ? 1 : 2, overflowY: "auto" }}>
          <TextField size="small" placeholder="Search…" value={newPeopleSearch}
            onChange={e => { setNewPeopleSearch(e.target.value); setNewPeoplePage(0); }} fullWidth sx={{ mb: 1.5 }} />
          {!currentSessionId
            ? <Typography color="text.secondary" textAlign="center" py={4}>Please select an event</Typography>
            : newPeopleFilteredList.length === 0
              ? <Typography color="text.secondary" textAlign="center" py={4}>{newPeopleSearch ? "No matching people" : "No new people present"}</Typography>
              : (
                <>
                  <Box sx={{ overflowX: "auto" }}>
                    <Table size="small" stickyHeader sx={{ minWidth: isSm ? 340 : 500 }}>
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 700, width: 32 }}>#</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>Name</TableCell>
                          {!isXs && <TableCell sx={{ fontWeight: 700 }}>Phone</TableCell>}
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Email</TableCell>}
                          <TableCell sx={{ fontWeight: 700 }}>Gender</TableCell>
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Invited By</TableCell>}
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Leader @12</TableCell>}
                          <TableCell sx={{ fontWeight: 700, width: 56 }}>Del</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {newPeoplePaginatedList.map((a, idx) => (
                          <TableRow key={a.id || a._id} hover onContextMenu={e => handleContextMenu(e, a, "new_person")}>
                            <TableCell>{newPeoplePage * newPeopleRowsPerPage + idx + 1}</TableCell>
                            <TableCell><Typography variant="body2" fontWeight="medium" noWrap sx={{ fontSize: isSm ? "0.75rem" : "0.875rem" }}>{a.full_name || "-"}</Typography></TableCell>
                            {!isXs && <TableCell sx={{ fontSize: "0.8rem" }}>{a.phone || "—"}</TableCell>}
                            {!isSm && <TableCell sx={{ fontSize: "0.8rem" }}>{a.email || "—"}</TableCell>}
                            <TableCell sx={{ fontSize: "0.8rem" }}>{a.gender || "—"}</TableCell>
                            {!isSm && <TableCell sx={{ fontSize: "0.8rem" }}>{a.invitedBy || "—"}</TableCell>}
                            {!isSm && <TableCell sx={{ fontSize: "0.8rem" }}>{a.leader12 || "—"}</TableCell>}
                            <TableCell>
                              <Tooltip title="Remove">
                                <IconButton size="small" color="error"
                                  onClick={() => handleToggleCheckIn(attendeeMap.get(a.id || a._id || a.person_id) || a, a)}
                                  sx={{ p: "3px" }}>
                                  <DeleteForeverIcon sx={{ fontSize: "18px" }} />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                  <TablePagination component="div" count={newPeopleFilteredList.length}
                    page={newPeoplePage} onPageChange={(_, p) => setNewPeoplePage(p)}
                    rowsPerPage={newPeopleRowsPerPage} onRowsPerPageChange={e => { setNewPeopleRowsPerPage(parseInt(e.target.value, 10)); setNewPeoplePage(0); }}
                    rowsPerPageOptions={[25, 50, 100]} />
                </>
              )
          }
        </DialogContent>
        <DialogActions sx={{ borderTop: `1px solid ${modalTokens.line}`, px: 2.5, py: 1.5, gap: 1 }}>
          <Typography sx={{ mr: "auto", color: modalTokens.mute, fontSize: "0.8125rem", fontWeight: 600, fontFamily: BODY }}>
            {newPeopleFilteredList.length} people
          </Typography>
        </DialogActions>
      </Dialog>

      {/* Consolidated Modal */}
      <Dialog open={consolidatedModalOpen} onClose={() => setConsolidatedModalOpen(false)} fullWidth maxWidth="md"
        fullScreen={isXs} PaperProps={{ sx: modalPaperSx }}>
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            px: 2.5,
            py: 2,
            borderBottom: `1px solid ${modalTokens.line}`,
          }}
        >
          <Box>
            <Typography
              sx={{
                fontFamily: DISPLAY,
                fontWeight: 800,
                color: modalTokens.ink,
                fontSize: isSm ? "1.05rem" : "1.25rem",
                lineHeight: 1.25,
              }}
            >
              Consolidated: {consolidationCount}
            </Typography>
            <Typography
              sx={{
                mt: 0.5,
                color: modalTokens.mute,
                fontSize: "0.8125rem",
                fontWeight: 600,
                fontFamily: BODY,
              }}
            >
              People followed up after this service
            </Typography>
          </Box>
          <Button
            variant="outlined"
            onClick={() => setConsolidatedModalOpen(false)}
            size="small"
            sx={{ ...sharedOutlinedBtnSx(modalTokens), height: 38, px: 1.5 }}
          >
            Close
          </Button>
        </DialogTitle>
        <DialogContent dividers sx={{ p: isSm ? 1 : 2, overflowY: "auto" }}>
          <TextField size="small" placeholder="Search…" value={consolidatedSearch}
            onChange={e => { setConsolidatedSearch(e.target.value); setConsolidatedPage(0); }} fullWidth sx={{ mb: 1.5 }} />
          {!currentSessionId
            ? <Typography color="text.secondary" textAlign="center" py={4}>Please select an event</Typography>
            : filteredConsolidatedPeople.length === 0
              ? <Typography color="text.secondary" textAlign="center" py={4}>{consolidatedSearch ? "No matching people" : "No consolidated people"}</Typography>
              : (
                <>
                  <Box sx={{ overflowX: "auto" }}>
                    <Table size="small" stickyHeader sx={{ minWidth: isSm ? 340 : 580 }}>
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 700, width: 32 }}>#</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>Name</TableCell>
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Contact</TableCell>}
                          <TableCell sx={{ fontWeight: 700 }}>Type</TableCell>
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Assigned To</TableCell>}
                          {!isSm && <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>}
                          <TableCell sx={{ fontWeight: 700, width: 56 }}>Del</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {consolidatedPaginatedList.map((person, idx) => (
                          <TableRow key={person.id || person._id || idx} hover onContextMenu={e => handleContextMenu(e, person, "consolidation")}>
                            <TableCell>{consolidatedPage * consolidatedRowsPerPage + idx + 1}</TableCell>
                            <TableCell><Typography variant="body2" fontWeight="medium" noWrap sx={{ fontSize: isSm ? "0.75rem" : "0.875rem" }}>{person.person_name} {person.person_surname}</Typography></TableCell>
                            {!isSm && (
                              <TableCell>
                                <Box>
                                  {person.person_email && <Typography variant="body2" sx={{ fontSize: "0.78rem" }} noWrap>{person.person_email}</Typography>}
                                  {person.person_phone && <Typography variant="body2" color="text.secondary" sx={{ fontSize: "0.75rem" }}>{person.person_phone}</Typography>}
                                  {!person.person_email && !person.person_phone && "—"}
                                </Box>
                              </TableCell>
                            )}
                            <TableCell>
                              <Chip label={person.decision_type || "Commitment"} size="small"
                                color={person.decision_type === "Recommitment" ? "primary" : "secondary"}
                                sx={{ fontSize: isSm ? "0.62rem" : "0.72rem", height: isSm ? 18 : 22 }} />
                            </TableCell>
                            {!isSm && <TableCell sx={{ fontSize: "0.8rem" }}>{person.assigned_to || "Not assigned"}</TableCell>}
                            {!isSm && <TableCell sx={{ fontSize: "0.78rem" }}>{person.created_at ? new Date(person.created_at).toLocaleDateString() : "—"}</TableCell>}
                            <TableCell>
                              <Tooltip title="Remove">
                                <IconButton size="small" color="error" onClick={() => handleRemoveConsolidation(person)} sx={{ p: "3px" }}>
                                  <DeleteForeverIcon sx={{ fontSize: "18px" }} />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                  <TablePagination component="div" count={filteredConsolidatedPeople.length}
                    page={consolidatedPage} onPageChange={(_, p) => setConsolidatedPage(p)}
                    rowsPerPage={consolidatedRowsPerPage} onRowsPerPageChange={e => { setConsolidatedRowsPerPage(parseInt(e.target.value, 10)); setConsolidatedPage(0); }}
                    rowsPerPageOptions={[25, 50, 100]} />
                </>
              )
          }
        </DialogContent>
        <DialogActions sx={{ borderTop: `1px solid ${modalTokens.line}`, px: 2.5, py: 1.5, gap: 1 }}>
          <Typography sx={{ mr: "auto", color: modalTokens.mute, fontSize: "0.8125rem", fontWeight: 600, fontFamily: BODY }}>
            {filteredConsolidatedPeople.length} people
          </Typography>
          <Button variant="contained" size="small" startIcon={<EmojiPeopleIcon />}
            sx={{
              height: 38,
              borderRadius: "12px",
              textTransform: "none",
              fontWeight: 600,
              fontFamily: BODY,
              boxShadow: "none",
              "&:hover": { boxShadow: "none" },
            }}
            onClick={() => { setConsolidatedModalOpen(false); handleConsolidationClick(); }}
            disabled={!currentSessionId}>
            {isSm ? "Add" : "Add Consolidation"}
          </Button>
        </DialogActions>
      </Dialog>

      <EventHistoryModal
        open={eventHistoryModal.open}
        onClose={() =>
          setEventHistoryModal({
            open: false,
            event: null,
            type: null,
            data: [],
          })
        }
        event={eventHistoryModal.event}
        type={eventHistoryModal.type}
        data={eventHistoryModal.data}
      />

      <ConsolidationModal
        open={consolidationOpen} onClose={() => setConsolidationOpen(false)}
        attendeesWithStatus={attendeesWithStatus} onFinish={handleFinishConsolidation}
        consolidatedPeople={filteredConsolidatedPeople} currentSessionId={currentSessionId}
        peopleDirectory={attendees}
        eventId={getEventId(currentSessionId)}
      />
    </Box>
  );
}

function ActionButtons({
  currentSessionId, isDarkMode, isSm, isClosingEvent, isRefreshing,
  handleAddPersonClick, handleConsolidationClick, handleSaveAndCloseEvent,
  handleFullRefresh, theme,
}) {
  const iconColor = currentSessionId ? (isDarkMode ? "white" : "black") : "text.disabled";
  const iconFilter = currentSessionId ? "drop-shadow(0px 2px 3px rgba(0,0,0,0.25))" : "none";
  const iconSz = isSm ? 28 : 34;

  return (
    <>
      <Tooltip title={currentSessionId ? "Add Person" : "Select event first"}>
        <span>
          <PersonAddIcon onClick={handleAddPersonClick} sx={{
            cursor: currentSessionId ? "pointer" : "not-allowed", fontSize: iconSz,
            color: iconColor, filter: iconFilter,
            opacity: currentSessionId ? 1 : 0.4,
            "&:hover": { color: currentSessionId ? "primary.main" : iconColor },
          }} />
        </span>
      </Tooltip>
      <Tooltip title={currentSessionId ? "Consolidation" : "Select event first"}>
        <span>
          <EmojiPeopleIcon 
            data-testid="EmojiPeopleIcon"
            onClick={handleConsolidationClick} 
            sx={{
              cursor: currentSessionId ? "pointer" : "not-allowed", fontSize: iconSz,
              color: iconColor, filter: iconFilter,
              opacity: currentSessionId ? 1 : 0.4,
              "&:hover": { color: currentSessionId ? "secondary.main" : iconColor },
            }} />
        </span>
      </Tooltip>
      <Tooltip title={currentSessionId ? "Save and Close Event" : "Select event first"}>
        <span>
          <Button variant="contained" size={isSm ? "small" : "medium"}
            startIcon={isClosingEvent ? <CloseIcon /> : <SaveIcon />}
            onClick={handleSaveAndCloseEvent} disabled={!currentSessionId || isClosingEvent}
            sx={{
              minWidth: "auto", px: isSm ? 1.2 : 2, opacity: currentSessionId ? 1 : 0.4,
              backgroundColor: theme.palette.warning.main,
              "&:hover": currentSessionId ? { backgroundColor: theme.palette.warning.dark, transform: "translateY(-1px)" } : {},
            }}>
            {isClosingEvent ? "Closing…" : "Save"}
          </Button>
        </span>
      </Tooltip>
      <Tooltip title={currentSessionId ? "Refresh" : "Select event first"}>
        <span>
          <IconButton onClick={handleFullRefresh} color="primary" size={isSm ? "small" : "medium"}
            disabled={!currentSessionId || isRefreshing} sx={{ opacity: currentSessionId ? 1 : 0.4 }}>
            <RefreshIcon />
          </IconButton>
        </span>
      </Tooltip>
    </>
  );
}

export default ServiceCheckIn