import { useContext, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Phone, Plus, Filter, X, Check, Search, Users, ChevronDown, MapPin } from "lucide-react";
import { useTheme } from "@mui/material/styles";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { AuthContext } from "../contexts/AuthContext";
import { useTaskUpdate } from "../contexts/TaskUpdateContext";
import { getSpecialTaskLabel, mergeTaskResults } from "../utils/dailyTaskHelpers";
import {
  buildPersonIndex,
  findTaskPerson,
  findTaskPersonInIndex,
  getTaskPeopleDirectory,
  resolveLeaderForTask,
} from "../utils/taskAssignment";
import {
  Box,
  Button,
  TextField,
  MenuItem,
  Select,
  FormControl,
  IconButton,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Checkbox,
  Divider,
  Typography,
  InputAdornment,
} from "@mui/material";
import { useMediaQuery } from "@mui/material";

//

const CACHE_DURATION = 30 * 60 * 1000;

const getRawCachedPeople = () => {
  if (Array.isArray(window.dailyTasksPeopleCache) && window.dailyTasksPeopleCache.length > 0) {
    return window.dailyTasksPeopleCache;
  }
  const cache = window.globalPeopleCache;
  return Array.isArray(cache)
    ? cache
    : Array.isArray(cache?.data)
      ? cache.data
      : [];
};

const getPeopleCacheTimestamp = () =>
  Array.isArray(window.dailyTasksPeopleCache) && window.dailyTasksPeopleCache.length > 0
    ? window.dailyTasksPeopleCacheTimestamp || 0
    : window.globalCacheTimestamp || 0;

const isPeopleCachePartial = () =>
  Array.isArray(window.dailyTasksPeopleCache) && window.dailyTasksPeopleCache.length > 0
    ? window.dailyTasksPeopleCachePartial === true
    : false;

const normalizePerson = (raw = {}) => {
  const fullName = (raw.FullName || raw.fullName || "").toString().trim();
  const nameParts = fullName ? fullName.split(/\s+/) : [];
  const name = (raw.Name || raw.name || nameParts[0] || "").toString().trim();
  const surname = (raw.Surname || raw.surname || nameParts.slice(1).join(" "))
    .toString()
    .trim();
  const displayName = `${name} ${surname}`.trim();

  return {
    _id: (raw._id || raw.id || raw.person_id || "").toString(),
    name,
    surname,
    fullName: displayName,
    fullNameLower: displayName.toLowerCase(),
    email: (raw.Email || raw.email || "").toString().trim().toLowerCase(),
    phone: (raw.Number || raw.phone || raw.Phone || "").toString().trim(),
    leader1: (raw["Leader @1"] || raw.leader1 || "").toString().trim(),
    leader12: (raw["Leader @12"] || raw.leader12 || "").toString().trim(),
    leader144: (raw["Leader @144"] || raw.leader144 || "").toString().trim(),
    leader1728: (raw["Leader @1728"] || raw.leader1728 || "").toString().trim(),
  };
};

const getCachedPeople = () => getRawCachedPeople().map(normalizePerson);

const searchPeopleLocal = (peopleList, searchValue) => {
  if (!Array.isArray(peopleList)) return [];
  const q = (searchValue || "").toLowerCase().trim();
  if (!q) return peopleList;

  return peopleList.filter((person) => {
    const haystack = [
      person.fullNameLower,
      person.name,
      person.surname,
      person.email,
      person.phone,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
};

const COMPLETED_STAGES = ["completed", "done", "closed", "finished"];

const DATE_RANGE_OPTIONS = [
  { value: "this_week", label: "This Week" },
  { value: "last_week", label: "Last Week" },
  { value: "this_month", label: "This Month" },
  { value: "previous_month", label: "Previous Month" },
  { value: "custom", label: "Custom Range" },
];

const toDateOnly = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const isTaskCompleted = (task) => {
  const stage = String(task?.taskStage ?? task?.status ?? "")
    .toLowerCase()
    .trim();
  return COMPLETED_STAGES.includes(stage);
};

const isTaskOverdue = (task) => {
  if (isTaskCompleted(task)) return false;
  const rawDate = task?.followup_date || task?.date;
  if (!rawDate) return false;
  const due = new Date(rawDate);
  return !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
};

const getTaskStageKey = (task) => {
  const stage = String(task?.taskStage ?? task?.status ?? "open")
    .toLowerCase()
    .trim();
  if (COMPLETED_STAGES.includes(stage)) return "completed";
  if (isTaskOverdue(task)) return "overdue";
  if (stage === "awaiting task" || stage === "awaiting") return "awaiting task";
  return stage || "open";
};

// Not completed and scheduled for a calendar day after today
const isTaskUpcoming = (task) => {
  if (isTaskCompleted(task)) return false;
  const rawDate = task?.followup_date || task?.date;
  if (!rawDate) return false;
  const due = new Date(rawDate);
  if (Number.isNaN(due.getTime())) return false;
  return toDateOnly(due) > toDateOnly(new Date());
};

const getPillKey = (task) => {
  const key = getTaskStageKey(task);
  if (key === "completed" || key === "overdue") return key;
  if (isTaskUpcoming(task)) return "upcoming";
  return "in-progress";
};

// Completed/Overdue map to their own pill; other stage filters are already
// applied server-side, so show everything that came back.
const stageToPill = (stage) =>
  stage === "completed" || stage === "overdue" ? stage : "all";

const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

const DT_CSS = `
.dt-root{display:flex;flex-direction:column;min-height:100%;background:var(--dt-surface);color:var(--dt-fg);box-sizing:border-box}
.dt-root *{box-sizing:border-box}
.dt-topbar{padding:32px 40px 16px;border-bottom:1px solid var(--dt-surface-border)}
.dt-topbar h1{margin:0;font-size:20px;font-weight:600;letter-spacing:-.02em;color:var(--dt-fg)}
.dt-main{flex:1;min-width:0;padding:0 40px 64px}
.dt-heading-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:24px}
.dt-title{margin:0;font-size:36px;font-weight:700;letter-spacing:-.02em;color:var(--dt-fg)}
.dt-actions{display:flex;gap:12px;flex-wrap:wrap}
.dt-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:10px;padding:12px 20px;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;font-family:inherit;background:var(--dt-card);color:var(--dt-fg);border:1px solid var(--dt-border)}
.dt-btn--primary{background:var(--dt-primary);color:var(--dt-primary-fg);border-color:var(--dt-primary-border)}
.dt-btn--teal{background:transparent;color:var(--dt-teal);border-color:var(--dt-teal)}
.dt-btn--small{padding:10px 16px;font-size:13px}
.dt-btn--solid{background:var(--dt-fg);color:var(--dt-bg);border:none;font-weight:600;padding:10px 16px;font-size:13px}
.dt-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:16px;margin-top:32px}
.dt-stat{border-radius:14px;border:1px solid var(--dt-border);background:var(--dt-card);padding:10px 10px;min-width:160px}
.dt-stat-num{font-size:48px;font-weight:700;line-height:1;color:var(--dt-fg)}
.dt-stat-label{margin-top:8px;font-size:11px;font-weight:500;letter-spacing:.18em;text-transform:uppercase;color:var(--dt-muted)}
.dt-pills{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.dt-pill{border-radius:10px;padding:10px 16px;font-size:13px;font-weight:500;cursor:pointer;transition:all .2s;white-space:nowrap;font-family:inherit;background:var(--dt-card);color:var(--dt-fg);border:1px solid var(--dt-border)}
.dt-pill.is-active{background:var(--dt-primary);color:var(--dt-primary-fg);border-color:var(--dt-primary)}
.dt-controls{margin-left:auto;display:flex;align-items:center;gap:12px}
.dt-select-wrap{position:relative;display:inline-flex;align-items:center}
.dt-select{appearance:none;-webkit-appearance:none;border-radius:10px;border:1px solid var(--dt-border);background:var(--dt-card);color:var(--dt-fg);padding:10px 36px 10px 16px;font-size:13px;font-weight:500;font-family:inherit;cursor:pointer;min-width:0}
.dt-select-wrap svg{position:absolute;right:12px;pointer-events:none;color:var(--dt-fg)}
.dt-custom-range{display:flex;flex-wrap:wrap;gap:12px;margin-top:16px}
.dt-custom-range input{border-radius:10px;border:1px solid var(--dt-border);background:var(--dt-card);color:var(--dt-fg);padding:8px 12px;font-size:13px;font-family:inherit}
.dt-list{display:flex;flex-direction:column;gap:16px;margin-top:40px;min-height:55vh}
.dt-row{display:flex;align-items:center;gap:20px;border-radius:14px;border:1px solid var(--dt-border);background:var(--dt-card);padding:24px;cursor:pointer;transition:background .15s}
.dt-row:hover{background:var(--dt-card-hover)}
.dt-avatar{width:48px;height:48px;flex-shrink:0;border-radius:50%;background:var(--dt-border);display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:600;color:var(--dt-fg);text-transform:uppercase}
.dt-row-body{min-width:0;flex:1}
.dt-source-badge{display:inline-flex;align-items:center;margin-bottom:8px;padding:4px 9px;border:1px solid var(--dt-teal);border-radius:999px;color:var(--dt-teal);font-size:11px;font-weight:600;line-height:1;text-transform:uppercase;letter-spacing:.04em}
.dt-row-name{font-size:18px;font-weight:600;color:var(--dt-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dt-row-sub{margin-top:4px;font-size:14px;color:var(--dt-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dt-row-meta{display:flex;flex-shrink:0;align-items:center;gap:20px;margin-left:auto}
.dt-row-date{font-size:14px;color:var(--dt-muted);white-space:nowrap}
.dt-empty{border-radius:14px;border:1px solid var(--dt-border);background:var(--dt-card);padding:40px;text-align:center;font-size:14px;color:var(--dt-muted)}
.dt-loading{padding:40px;color:var(--dt-muted);display:flex;flex-direction:column;align-items:center;gap:16px}
.dt-more{align-self:center;margin-top:8px}
.dt-skel{background:linear-gradient(90deg,var(--dt-border) 25%,var(--dt-card-hover) 50%,var(--dt-border) 75%);background-size:200% 100%;animation:dt-shimmer 1.4s ease-in-out infinite;border-radius:6px}
.dt-skel--avatar{width:48px;height:48px;border-radius:50%;flex-shrink:0}
.dt-skel--name{height:18px;width:min(220px,60%)}
.dt-skel--sub{height:14px;width:min(300px,80%);margin-top:10px}
.dt-skel--status{height:16px;width:80px}
.dt-skel--date{height:14px;width:90px}
.dt-skel--num{display:inline-block;height:44px;width:64px;border-radius:8px}
.dt-row--skeleton{cursor:default}
.dt-row--skeleton:hover{background:var(--dt-card)}
@keyframes dt-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.dt-skel{animation:none}}
@media (max-width:1100px){
  .dt-controls{margin-left:0;width:100%}
}
@media (max-width:768px){
  .dt-topbar{padding:20px 20px 12px}
  .dt-main{padding:0 20px 40px}
  .dt-title{font-size:28px}
  .dt-actions{width:100%}
  .dt-actions .dt-btn{flex:1 1 auto}
  .dt-toolbar{gap:12px;margin-top:24px}
  .dt-stat{width:100%;display:flex;align-items:baseline;gap:16px;padding:16px 20px}
  .dt-stat-label{margin-top:0}
  .dt-stat-num{font-size:36px}
  .dt-pills{flex-wrap:nowrap;overflow-x:auto;width:100%;padding-bottom:4px;-webkit-overflow-scrolling:touch;scrollbar-width:none}
  .dt-pills::-webkit-scrollbar{display:none}
  .dt-pill{flex-shrink:0}
  .dt-list{margin-top:24px;gap:12px}
  .dt-row{flex-wrap:wrap;padding:16px;gap:12px 16px}
  .dt-row-meta{width:100%;margin-left:0;justify-content:space-between;padding-top:12px;border-top:1px solid var(--dt-border)}
}
@media (max-width:480px){
  .dt-topbar{padding:16px 16px 12px}
  .dt-main{padding:0 16px 32px}
  .dt-title{font-size:24px}
  .dt-btn{padding:11px 14px;font-size:13px}
  .dt-actions .dt-btn--teal{flex-basis:100%}
  .dt-controls{flex-wrap:wrap}
  .dt-select-wrap{flex:1}
  .dt-select{width:100%}
  .dt-btn--solid{flex:1 1 100%}
  .dt-avatar{width:40px;height:40px;font-size:16px}
  .dt-skel--avatar{width:40px;height:40px}
  .dt-row-name{font-size:16px}
  .dt-row-sub{font-size:13px}
}
@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
`;

function Spinner({ size = 16, color = "#6b7280" }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        border: `2px solid transparent`,
        borderTop: `2px solid ${color}`,
        borderRight: `2px solid ${color}`,
        borderRadius: "50%",
        animation: "spin 0.6s linear infinite",
        flexShrink: 0,
      }}
    />
  );
}

function TaskRowSkeleton() {
  return (
    <div className="dt-row dt-row--skeleton" aria-hidden="true">
      <div className="dt-skel dt-skel--avatar" />
      <div className="dt-row-body">
        <div className="dt-skel dt-skel--name" />
        <div className="dt-skel dt-skel--sub" />
      </div>
      <div className="dt-row-meta">
        <div className="dt-skel dt-skel--status" />
        <div className="dt-skel dt-skel--date" />
      </div>
    </div>
  );
}

function StatusBadge({ status, colors }) {
  const normalized = String(status || "open").toLowerCase();
  const map = {
    completed: [colors.completed, "Completed"],
    overdue: ["#f50b0b", "Overdue"],
    "in-progress": [colors.inProgress, "In Progress"],
    "in progress": [colors.inProgress, "In Progress"],
    "awaiting task": [colors.gold, "Awaiting Task"],
    awaiting: [colors.gold, "Awaiting Task"],
  };
  const [color, label] = map[normalized] || [
    colors.mutedForeground,
    normalized.charAt(0).toUpperCase() + normalized.slice(1),
  ];

  return (
    <span style={{ color, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}>
      {label}
    </span>
  );
}

function CallTaskModal({
  isOpen,
  onClose,
  taskData,
  handleChange,
  taskTypes,
  handleSubmit,
  submitting,
  recipientPeople,
  assigneePeople,
  isLoadingPeople,
  modalType,
}) {
  const isSmall = useMediaQuery("(max-width:600px)");

  const availableTaskTypes = taskTypes.length
    ? taskTypes.map((taskType) => typeof taskType === "string" ? taskType : taskType.name).filter(Boolean)
    : ["Awaiting Call", "Service Invitation", "Service Follow Up", "Follow Up", "New Member Care"];

  if (taskData.taskType && !availableTaskTypes.includes(taskData.taskType)) {
    availableTaskTypes.unshift(taskData.taskType);
  }

  const stageOptions = ["Awaiting Task", "Open", "Completed"];

  const todayStr = toDateOnly(new Date());
  const isFutureDate = !!taskData.dueDate && taskData.dueDate > todayStr;

  // If the date is moved to the future, "Completed" is no longer valid, so revert to "Open"
  useEffect(() => {
    if (isFutureDate && taskData.taskStage === "Completed") {
      handleChange({ target: { name: "taskStage", value: "Open" } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFutureDate, taskData.taskStage]);

  const [recipientSearch, setRecipientSearch] = useState(taskData.recipientDisplay || "");
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [assigneeSearch, setAssigneeSearch] = useState(taskData.assignedTo || "");
  const [assigneeOpen, setAssigneeOpen] = useState(false);

  const recipientResults = useMemo(
    () =>
      searchPeopleLocal(recipientPeople || [], recipientSearch)
        .filter((person) => person.fullName)
        .slice(0, 50),
    [recipientPeople, recipientSearch],
  );

  const assigneeResults = useMemo(
    () =>
      searchPeopleLocal(assigneePeople || [], assigneeSearch)
        .filter((person) => person.fullName)
        .slice(0, 50),
    [assigneePeople, assigneeSearch],
  );

  const handleRecipientInput = (event) => {
    const value = event.target.value;
    setRecipientSearch(value);
    setRecipientOpen(true);

    if (taskData.recipient && value !== taskData.recipientDisplay) {
      handleChange({ target: { name: "recipient", value: null } });
    }
    handleChange({ target: { name: "recipientDisplay", value } });
  };

  const handleRecipientSelect = (person) => {
    setRecipientSearch(person.fullName);
    setRecipientOpen(false);
    handleChange({ target: { name: "recipient", value: person } });
    handleChange({ target: { name: "recipientDisplay", value: person.fullName } });
    handleChange({ target: { name: "contactedPersonName", value: person.fullName } });
    handleChange({ target: { name: "contactedPersonEmail", value: person.email } });
    handleChange({ target: { name: "contactedPersonPhone", value: person.phone } });
  };

  const handleAssigneeInput = (event) => {
    const value = event.target.value;
    setAssigneeSearch(value);
    setAssigneeOpen(true);
    handleChange({ target: { name: "assignedTo", value } });
    handleChange({ target: { name: "assignedEmail", value: "" } });
  };

  const handleAssigneeSelect = (person) => {
    setAssigneeSearch(person.fullName);
    setAssigneeOpen(false);
    handleChange({ target: { name: "assignedTo", value: person.fullName } });
    handleChange({ target: { name: "assignedEmail", value: person.email } });
  };

  const renderPeopleDropdown = (people, onSelect, emptyLabel) => (
    <Box
      sx={{
        position: "absolute",
        top: "calc(100% + 4px)",
        left: 0,
        right: 0,
        zIndex: 1400,
        maxHeight: 260,
        overflowY: "auto",
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 2,
        boxShadow: 6,
      }}
    >
      {people.length === 0 ? (
        <Box sx={{ px: 2, py: 1.5, fontSize: 13, color: "text.secondary" }}>
          {emptyLabel}
        </Box>
      ) : (
        people.map((person) => (
          <MenuItem
            key={`${person.email || person._id || person.fullName}-${person.fullName}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(person)}
            sx={{ py: 1 }}
          >
            {person.fullName}
          </MenuItem>
        ))
      )}
    </Box>
  );

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      // fullScreen={!isSmall}/
      PaperProps={{
        sx: {
          borderRadius: isSmall ? "6px" : "18px",
          background: "background.paper",

        },
      }}
    >
      <form onSubmit={handleSubmit} noValidate>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {modalType === "visit" ? "Visit Task" : "Call Task"}
        </DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: "12px !important" }}>
          <TextField
            select
            required
            label="Task Type"
            name="taskType"
            value={taskData.taskType}
            onChange={handleChange}
          >
            {availableTaskTypes.map((taskType) => (
              <MenuItem key={taskType} value={taskType}>{taskType}</MenuItem>
            ))}
          </TextField>

          <Box sx={{ position: "relative" }}>
            <TextField
              required
              fullWidth
              autoComplete="off"
              label="Recipient"
              placeholder="Type name to search..."
              value={recipientSearch}
              onChange={handleRecipientInput}
              onFocus={() => setRecipientOpen(true)}
              onBlur={() => setTimeout(() => setRecipientOpen(false), 150)}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    {isLoadingPeople && recipientPeople.length === 0 ? (
                      <Spinner size={16} />
                    ) : (
                      <Search size={18} color="action" />
                    )}
                  </InputAdornment>
                ),
              }}
            />
            {recipientOpen &&
              renderPeopleDropdown(
                recipientResults,
                handleRecipientSelect,
                isLoadingPeople && recipientPeople.length === 0
                  ? "Loading people…"
                  : recipientSearch.trim()
                    ? "No matching people found."
                    : "Start typing a name…",
              )}
          </Box>

          <Box sx={{ position: "relative" }}>
            <TextField
              required
              fullWidth
              autoComplete="off"
              label="Assigned To"
              placeholder="Search and select assignee..."
              value={assigneeSearch}
              onChange={handleAssigneeInput}
              onFocus={() => setAssigneeOpen(true)}
              onBlur={() => setTimeout(() => setAssigneeOpen(false), 150)}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <Search size={18} color="action" />
                  </InputAdornment>
                ),
              }}
            />
            {assigneeOpen &&
              renderPeopleDropdown(
                assigneeResults,
                handleAssigneeSelect,
                assigneeSearch.trim()
                  ? "No matching people found."
                  : "Start typing a name…",
              )}
          </Box>

          <Box>
            <Typography
              variant="caption"
              sx={{ display: "block", mb: 1, fontWeight: 700, color: "text.secondary" }}
            >
              Due Date &amp; Time
            </Typography>
            <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
              <TextField
                label="Due Date"
                type="date"
                name="dueDate"
                required
                value={taskData.dueDate || ""}
                onChange={handleChange}
                sx={{ flex: "1 1 140px" }}
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: todayStr }}
              />
              <TextField
                label="Time"
                type="time"
                name="dueTime"
                value={taskData.dueTime || ""}
                onChange={handleChange}
                sx={{ flex: "1 1 140px" }}
                InputLabelProps={{ shrink: true }}
              />
            </Box>
          </Box>

          <TextField
            select
            required
            label="Task Stage"
            name="taskStage"
            value={taskData.taskStage || "Open"}
            onChange={handleChange}
            helperText={
              isFutureDate
                ? "Scheduled for a future date, so it can only be completed on or after that date."
                : ""
            }
          >
            {stageOptions.map((stage) => (
              <MenuItem
                key={stage}
                value={stage}
                disabled={stage === "Completed" && isFutureDate}
              >
                {stage}
              </MenuItem>
            ))}
          </TextField>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={submitting}>
            {submitting ? "Saving..." : "Save Task"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function NewTaskTypeModal({ isOpen, onClose, newTaskTypeName, setNewTaskTypeName, createTaskType, addingTaskType }) {
  return (
    <Dialog open={isOpen} onClose={onClose} fullWidth maxWidth="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          createTaskType();
        }}
      >
        <DialogTitle>New Task Type</DialogTitle>
        <DialogContent sx={{ pt: "12px !important" }}>
          <TextField
            autoFocus
            required
            fullWidth
            label="Task type name"
            value={newTaskTypeName}
            onChange={(event) => setNewTaskTypeName(event.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={addingTaskType || !newTaskTypeName.trim()}>
            {addingTaskType ? "Adding..." : "Add Type"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function PersonFilterModal({
  open,
  onClose,
  teamMembers,
  selectedPeople,
  onSelectionChange,
  isDarkMode,
  isAdmin,
}) {
  const [searchResults, setSearchResults] = useState([]);
  const [localSearch, setLocalSearch] = useState("");

  useEffect(() => {
    if (open) setLocalSearch("");
  }, [open]);

  useEffect(() => {
    if (localSearch.trim().length >= 1) {
      const q = localSearch.toLowerCase().trim();
      const results = teamMembers
        .filter((p) => {
          const name = `${p.name || ""} ${p.surname || ""}`.toLowerCase().trim();
          const email = (p.email || "").toLowerCase().trim();
          return name.includes(q) || email.includes(q);
        })
        .slice(0, 50)
        .map((p) => ({
          email: (p.email || "").toLowerCase().trim(),
          name: `${p.name || ""} ${p.surname || ""}`.trim(),
          _id: p._id,
        }));
      setSearchResults(results);
    } else {
      setSearchResults(teamMembers.slice(0, 50).map((p) => ({
        email: (p.email || "").toLowerCase().trim(),
        name: `${p.name || ""} ${p.surname || ""}`.trim(),
        _id: p._id,
      })));
    }
  }, [localSearch, teamMembers]);

  const handleToggle = (person) => {
    const newSelection = selectedPeople.some((p) => p.email === person.email)
      ? selectedPeople.filter((p) => p.email !== person.email)
      : [...selectedPeople, person];
    onSelectionChange(newSelection);
  };

  const isSelected = (person) => selectedPeople.some((p) => p.email === person.email);

  const selectAllLimit = 200;
  const selectAllPeople = teamMembers.slice(0, selectAllLimit);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth sx={{ "& .MuiDialog-paper": { maxHeight: "90vh" } }}>
      <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Box>
          <Typography variant="h6">Select People</Typography>
          <Typography variant="caption" color="text.secondary">
            {isAdmin
              ? `${teamMembers.length} ${teamMembers.length === 1 ? "person" : "people"} in your organization`
              : `${teamMembers.length} ${teamMembers.length === 1 ? "person" : "people"} under you`}
          </Typography>
        </Box>
        <IconButton onClick={onClose} size="small" aria-label="close">
          <X />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ maxHeight: "60vh", overflow: "auto" }}>
        <Box sx={{ mb: 2, display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button
            variant="outlined"
            size="small"
            onClick={() => onSelectionChange(selectAllPeople)}
            startIcon={<Check />}
          >
            Select All ({selectAllPeople.length}{teamMembers.length > selectAllLimit ? ` of ${teamMembers.length}` : ""})
          </Button>
          <Button
            variant="outlined"
            size="small"
            onClick={() => onSelectionChange([])}
            startIcon={<X />}
          >
            Clear All
          </Button>
        </Box>

        <Box sx={{ mb: 2 }}>
          <TextField
            fullWidth
            size="small"
            autoFocus
            placeholder="Search by name or email, e.g. Kenny Gloire"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search color="action" />
                </InputAdornment>
              ),
            }}
          />
        </Box>

        <Divider />

        <List dense>
          {searchResults.map((person) => (
            <ListItem
              key={person.email}
              button
              onClick={() => handleToggle(person)}
              sx={{
                backgroundColor: isSelected(person)
                  ? (isDarkMode ? "rgba(25, 118, 210, 0.12)" : "rgba(25, 118, 210, 0.08)")
                  : "transparent",
                "&:hover": {
                  backgroundColor: isDarkMode
                    ? "rgba(25, 118, 210, 0.08)"
                    : "rgba(25, 118, 210, 0.04)",
                },
              }}
            >
              <ListItemIcon>
                <Checkbox
                  checked={isSelected(person)}
                  onClick={(e) => e.stopPropagation()}
                />
              </ListItemIcon>
              <ListItemText
                primary={person.name}
                secondary={person.email}
              />
            </ListItem>
          ))}
        </List>

        {searchResults.length === 0 && (
          <Box sx={{ p: 3, textAlign: "center", color: "text.secondary" }}>
            {teamMembers.length === 0
              ? "No people found under you. Check that your name is set as Leader @1/@12/@144/@1728 on the People page."
              : "No people match your search."}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {selectedPeople.length} of {teamMembers.length} selected
        </Typography>
        <Button onClick={onClose} variant="outlined">Done</Button>
      </DialogActions>
    </Dialog>
  );
}

function FilterPanelModal({
  open,
  onClose,
  onApply,
  isDarkMode,
  canViewTeam,
  isAdmin,
  pendingViewFilter,
  setPendingViewFilter,
  pendingFilterType,
  setPendingFilterType,
  pendingStageFilter,
  setPendingStageFilter,
  pendingDateRange,
  setPendingDateRange,
  customDateRange,
  setCustomDateRange,
  selectedPeople,
  allPeople,
  onOpenPersonModal,
  onClearPeople,
  onRemovePerson,
  batchSize,
  setBatchSize,
  taskTypes,
}) {
  const isSmallScreen = useMediaQuery("(max-width:600px)");

  const typeOptions = [
    { value: "all", label: "All Types" },
    { value: "call", label: "Call" },
    { value: "visit", label: "Visit" },
    { value: "follow up", label: "Follow Up" },
    { value: "consolidation", label: "Consolidation" },
  ];

  const stageOptions = [
    { value: "all", label: "All Stages" },
    { value: "open", label: "Open" },
    { value: "completed", label: "Completed" },
    { value: "awaiting task", label: "Awaiting Task" },
    { value: "overdue", label: "Overdue" },
  ];

  const viewOptions = [
    { value: "personal", label: "Personal", description: "Only your own tasks" },
    ...(canViewTeam || isAdmin
      ? [{
          value: "disciples",
          label: "Disciples",
          description: isAdmin
            ? "Tasks for any person you select in your organization"
            : "Tasks for your disciples and hierarchy",
        }]
      : []),
    ...(isAdmin ? [{ value: "all", label: "All", description: "Every task in your organization" }] : []),
  ];

  const clearAllFilters = () => {
    setPendingViewFilter(isAdmin ? "all" : "personal");
    setPendingFilterType("all");
    setPendingStageFilter("all");
    setPendingDateRange("this_week");
    setCustomDateRange({ start: "", end: "" });
    onClearPeople();
  };

  const toggleButtonSx = (isActive) => ({
    textTransform: "none",
    fontWeight: 600,
    borderRadius: "10px",
    background: isActive
      ? isDarkMode
        ? "#fff"
        : "#111"
      : "transparent",
    color: isActive
      ? isDarkMode
        ? "#111"
        : "#fff"
      : isDarkMode
        ? "#e5e7eb"
        : "#374151",
    borderColor: isDarkMode ? "#4b5563" : "#d1d5db",
    "&:hover": {
      background: isActive
        ? isDarkMode
          ? "#f3f4f6"
          : "#000"
        : isDarkMode
          ? "rgba(255,255,255,0.08)"
          : "rgba(17,17,17,0.06)",
    },
  });

  const sectionLabelSx = {
    fontWeight: 700,
    color: isDarkMode ? "#9ca3af" : "#6b7280",
    letterSpacing: "0.08em",
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      fullScreen={isSmallScreen}
      PaperProps={{
        sx: {
          borderRadius: isSmallScreen ? 0 : "18px",
          background: isDarkMode ? "#1a1a1e" : "#fff",
          color: isDarkMode ? "#fff" : "#1a1a24",
        },
      }}
    >
      <DialogTitle
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontWeight: 700,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Filter size={20} />
          <span>Filter Tasks</span>
        </Box>
        <IconButton onClick={onClose} size="small" aria-label="close filters">
          <X size={20} />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ display: "flex", flexDirection: "column", gap: 3, py: 3 }}>
        <Box>
          <Typography variant="overline" sx={sectionLabelSx}>
            View
          </Typography>
          <Box sx={{ display: "flex", gap: 1, mt: 1, flexWrap: "wrap" }}>
            {viewOptions.map((option) => {
              const isActive = pendingViewFilter === option.value;
              return (
                <Button
                  key={option.value}
                  size="small"
                  variant={isActive ? "contained" : "outlined"}
                  onClick={() => {
                    setPendingViewFilter(option.value);
                    if (option.value === "personal") {
                      onClearPeople();
                    }
                  }}
                  sx={toggleButtonSx(isActive)}
                >
                  {option.label}
                </Button>
              );
            })}
          </Box>
          <Typography variant="caption" sx={{ display: "block", mt: 1, color: isDarkMode ? "#9ca3af" : "#6b7280" }}>
            {viewOptions.find((o) => o.value === pendingViewFilter)?.description}
          </Typography>

          {pendingViewFilter === "disciples" && (
            <Box
              sx={{
                mt: 2,
                p: 2,
                borderRadius: "12px",
                border: `1px solid ${isDarkMode ? "#374151" : "#e5e7eb"}`,
                background: isDarkMode ? "rgba(255,255,255,0.03)" : "#f9fafb",
              }}
            >
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    People
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {allPeople.length === 0
                      ? "No people found"
                      : selectedPeople.length === 0
                        ? `All ${allPeople.length} people available`
                        : `${selectedPeople.length} of ${allPeople.length} selected`}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", gap: 1 }}>
                  {selectedPeople.length > 0 && (
                    <Button size="small" onClick={onClearPeople} sx={{ textTransform: "none" }}>
                      Clear
                    </Button>
                  )}
                  <Button
                    size="small"
                    variant="contained"
                    onClick={onOpenPersonModal}
                    startIcon={<Users size={16} />}
                    disabled={allPeople.length === 0}
                    sx={{
                      textTransform: "none",
                      fontWeight: 600,
                      borderRadius: "10px",
                      background: isDarkMode ? "#fff" : "#111",
                      color: isDarkMode ? "#111" : "#fff",
                      "&:hover": { background: isDarkMode ? "#f3f4f6" : "#000" },
                      "&.Mui-disabled": {
                        background: isDarkMode ? "#374151" : "#e5e7eb",
                        color: isDarkMode ? "#6b7280" : "#9ca3af",
                      },
                    }}
                  >
                    Choose People
                  </Button>
                </Box>
              </Box>

              {selectedPeople.length > 0 && (
                <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", mt: 1.5 }}>
                  {selectedPeople.slice(0, 8).map((person) => (
                    <Chip
                      key={person.email}
                      label={person.name || person.email}
                      size="small"
                      onDelete={() => onRemovePerson && onRemovePerson(person)}
                      sx={{ maxWidth: 180 }}
                    />
                  ))}
                  {selectedPeople.length > 8 && (
                    <Chip label={`+${selectedPeople.length - 8} more`} size="small" />
                  )}
                </Box>
              )}
            </Box>
          )}
        </Box>

        <Divider />

        <Box>
          <Typography variant="overline" sx={sectionLabelSx}>
            Time Period
          </Typography>
          <Box sx={{ display: "flex", gap: 1, mt: 1, flexWrap: "wrap" }}>
            {DATE_RANGE_OPTIONS.map((option) => {
              const isActive = pendingDateRange === option.value;
              return (
                <Button
                  key={option.value}
                  size="small"
                  variant={isActive ? "contained" : "outlined"}
                  onClick={() => setPendingDateRange(option.value)}
                  sx={toggleButtonSx(isActive)}
                >
                  {option.label}
                </Button>
              );
            })}
          </Box>

          {pendingDateRange === "custom" && (
            <Box sx={{ display: "flex", gap: 2, mt: 2, flexWrap: "wrap" }}>
              <TextField
                type="date"
                label="Start Date"
                size="small"
                value={customDateRange.start}
                onChange={(e) => setCustomDateRange({ ...customDateRange, start: e.target.value })}
                sx={{ flex: "1 1 180px" }}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                type="date"
                label="End Date"
                size="small"
                value={customDateRange.end}
                onChange={(e) => setCustomDateRange({ ...customDateRange, end: e.target.value })}
                sx={{ flex: "1 1 180px" }}
                InputLabelProps={{ shrink: true }}
              />
            </Box>
          )}
        </Box>

        <Divider />

        <Box>
          <Typography variant="overline" sx={sectionLabelSx}>
            Task Stage
          </Typography>
          <FormControl fullWidth size="small" sx={{ mt: 1 }}>
            <Select
              value={pendingStageFilter}
              onChange={(e) => setPendingStageFilter(e.target.value)}
              sx={{ borderRadius: "10px" }}
            >
              {stageOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>

        <Divider />

        <Box>
          <Typography variant="overline" sx={sectionLabelSx}>
            Task Type
          </Typography>
          <FormControl fullWidth size="small" sx={{ mt: 1 }}>
            <Select
              value={pendingFilterType}
              onChange={(e) => setPendingFilterType(e.target.value)}
              sx={{ borderRadius: "10px" }}
            >
              {typeOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
              {taskTypes
                .map((t) => (t.name || "").toLowerCase().trim())
                .filter(
                  (name) =>
                    name &&
                    !typeOptions.some((o) => o.value === name) &&
                    !["service follow up", "new_person", "new person"].includes(name),
                )
                .map((name) => (
                  <MenuItem key={name} value={name}>
                    {name.charAt(0).toUpperCase() + name.slice(1)}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
        </Box>

        <Divider />

        <Box>
          <Typography variant="overline" sx={sectionLabelSx}>
            Tasks Per Fetch
          </Typography>
          <Box sx={{ display: "flex", gap: 1, mt: 1, flexWrap: "wrap" }}>
            {[25, 50, 100, 200, 500].map((size) => {
              const isActive = batchSize === size;
              return (
                <Button
                  key={size}
                  size="small"
                  variant={isActive ? "contained" : "outlined"}
                  onClick={() => setBatchSize(size)}
                  sx={{ ...toggleButtonSx(isActive), minWidth: 64 }}
                >
                  {size}
                </Button>
              );
            })}
          </Box>
        </Box>
      </DialogContent>

      <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
        <Button
          onClick={clearAllFilters}
          sx={{ textTransform: "none", fontWeight: 600, color: isDarkMode ? "#9ca3af" : "#6b7280" }}
        >
          Reset
        </Button>
        <Box sx={{ flex: 1 }} />
        <Button onClick={onClose} sx={{ textTransform: "none", fontWeight: 600 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={onApply}
          startIcon={<Check size={16} />}
          sx={{
            textTransform: "none",
            fontWeight: 700,
            borderRadius: "10px",
            background: isDarkMode ? "#fff" : "#111",
            color: isDarkMode ? "#111" : "#fff",
            "&:hover": { background: isDarkMode ? "#f3f4f6" : "#000" },
          }}
        >
          Apply Filters
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function DailyTasks() {
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === "dark";
  const sidebarBg = theme.palette.background.default;
  const sidebarBorder = theme.palette.divider;
  const colors = {
    background: theme.palette.background.default,
    backgroundSecondary: theme.palette.background.paper,
    card: theme.palette.background.paper,
    border: theme.palette.divider,
    borderSecondary: theme.palette.action.hover,
    foreground: theme.palette.text.primary,
    mutedForeground: theme.palette.text.secondary,
    primary: theme.palette.primary.main,
    primaryForeground: theme.palette.primary.contrastText,
    primaryHover: theme.palette.primary.dark,
    primaryBorder: theme.palette.primary.main,
    teal: theme.palette.secondary.main,
    tealBg: theme.palette.secondary.dark,
    tealBorder: theme.palette.secondary.main,
    gold: theme.palette.warning.main,
    overdue: theme.palette.error.main,
    completed: theme.palette.success.main,
    inProgress: theme.palette.primary.main,
    awaiting: theme.palette.error.main,
    cardHover: theme.palette.action.hover,
    inputBg: theme.palette.background.paper,
    inputBorder: theme.palette.divider,
    ring: theme.palette.primary.main,
    overlay: "rgba(0, 0, 0, 0.6)",
    sidebar: sidebarBg,
    sidebarBorder: sidebarBorder,
    sidebarActive: theme.palette.action.hover,
  };

  const { user, authFetch } = useContext(AuthContext);
  const { updateCount } = useTaskUpdate();
  const userEmail = user?.email || "";

  const userOrgKey = (user?.org_id || user?.Organization || user?.organization || "")
    .toString()
    .toLowerCase()
    .trim();

  const loadInitialPeople = () => {
    const cachedOrg = window.dailyTasksPeopleCacheOrg || "";
    if (cachedOrg && userOrgKey && cachedOrg !== userOrgKey) {
      window.dailyTasksPeopleCache = null;
      window.dailyTasksPeopleCacheTimestamp = 0;
      window.dailyTasksPeopleCacheOrg = "";
    }
    return getCachedPeople();
  };

  const [tasks, setTasks] = useState([]);
  const [taskTypes, setTaskTypes] = useState([]);
  const [allPeople, setAllPeople] = useState(loadInitialPeople);
  const [isLoadingPeople, setIsLoadingPeople] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState("call");
  const [editingTask, setEditingTask] = useState(null);
  const [isAddTypeModalOpen, setIsAddTypeModalOpen] = useState(false);
  const [newTaskTypeName, setNewTaskTypeName] = useState("");
  const [addingTaskType, setAddingTaskType] = useState(false);

  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [pendingViewFilter, setPendingViewFilter] = useState("personal");
  const [pendingFilterType, setPendingFilterType] = useState("all");
  const [pendingStageFilter, setPendingStageFilter] = useState("all");
  const [pendingDateRange, setPendingDateRange] = useState("this_week");
  const [customDateRange, setCustomDateRange] = useState({ start: "", end: "" });
  const [selectedPeople, setSelectedPeople] = useState([]);
  const [teamPeopleObjects, setTeamPeopleObjects] = useState([]);
  const [batchSize, setBatchSize] = useState(100);
  const [canViewTeam, setCanViewTeam] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [filter, setFilter] = useState("all");

  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalTasks, setTotalTasks] = useState(0);

  const [personFilterOpen, setPersonFilterOpen] = useState(false);

  const API_URL = `${import.meta.env.VITE_BACKEND_URL}`;

  const isFetchingPeopleRef = useRef(false);
  const peopleFetchPromiseRef = useRef(null);

  const applyPeople = useCallback((rawPeople, { isPartial = false } = {}) => {
    const mapped = (Array.isArray(rawPeople) ? rawPeople : []).map(normalizePerson);
    if (mapped.length > 0) {
      window.dailyTasksPeopleCache = mapped;
      window.dailyTasksPeopleCacheTimestamp = Date.now();
      window.dailyTasksPeopleCacheOrg = userOrgKey;
      if (isPartial) {
        window.dailyTasksPeopleCachePartial = true;
      } else {
        delete window.dailyTasksPeopleCachePartial;
      }
      setAllPeople(mapped);
    }
    return mapped;
  }, [userOrgKey]);

  const fetchMinimalPeopleFallback = useCallback(async () => {
    try {
      const fallbackRes = await authFetch(`${API_URL}/people/all-minimal`);
      if (fallbackRes?.ok) {
        const fallbackData = await fallbackRes.json();
        const mapped = applyPeople(fallbackData?.people || [], { isPartial: true });
        if (mapped.length > 0) setIsLoadingPeople(false);
        return mapped.length;
      }
    } catch (fallbackErr) {
      console.error("People fallback failed:", fallbackErr.message);
    }
    return 0;
  }, [API_URL, authFetch, applyPeople]);

  const fetchAllPeople = useCallback(async (forceRefresh = false) => {
    const cachedOrg = window.dailyTasksPeopleCacheOrg || "";
    if (cachedOrg && userOrgKey && cachedOrg !== userOrgKey) {
      window.dailyTasksPeopleCache = null;
      window.dailyTasksPeopleCacheTimestamp = 0;
      window.dailyTasksPeopleCacheOrg = "";
    }

    const cached = getCachedPeople();
    const cacheTimestamp = getPeopleCacheTimestamp();
    const cacheIsFresh =
      cached.length > 0 &&
      !isPeopleCachePartial() &&
      cacheTimestamp &&
      Date.now() - cacheTimestamp < CACHE_DURATION;

    if (!forceRefresh && cacheIsFresh) {
      setAllPeople(cached);
      return cached;
    }

    if (isFetchingPeopleRef.current && peopleFetchPromiseRef.current) {
      return peopleFetchPromiseRef.current;
    }
    if (isFetchingPeopleRef.current) return cached;

    isFetchingPeopleRef.current = true;
    setIsLoadingPeople(true);

    peopleFetchPromiseRef.current = (async () => {
      try {
        const res = await authFetch(`${API_URL}/cache/people`);
        if (!res?.ok) throw new Error("Failed to fetch people cache");
        const data = await res.json();
        const mapped = applyPeople(data?.cached_data || data?.people || []);

        if (mapped.length > 0 && data?.is_complete !== false) {
          setIsLoadingPeople(false);
          return mapped;
        }

        if (mapped.length === 0) {
          fetchMinimalPeopleFallback();
        }
        return mapped;
      } catch (err) {
        console.error("Fetch people error:", err.message);
        setIsLoadingPeople(false);
        await fetchMinimalPeopleFallback();
        return getCachedPeople();
      } finally {
        isFetchingPeopleRef.current = false;
        peopleFetchPromiseRef.current = null;
      }
    })();

    return peopleFetchPromiseRef.current;
  }, [API_URL, authFetch, applyPeople, fetchMinimalPeopleFallback, userOrgKey]);

  useEffect(() => {
    if (!userEmail) return;
    fetchAllPeople(false).catch(() => {});
  }, [userEmail, fetchAllPeople]);

  useEffect(() => {
    const userName = `${user?.name || ""} ${user?.surname || ""}`.trim().toLowerCase();
    const userEmail = (user?.email || "").trim().toLowerCase();
    if (!userName && !userEmail) return;

    const team = allPeople.filter((person) => {
      const leaderFields = [
        person.leader1,
        person.leader12,
        person.leader144,
        person.leader1728,
      ].map((leader) => (leader || "").toLowerCase().trim());

      return leaderFields.includes(userName) || leaderFields.includes(userEmail);
    });

    setTeamPeopleObjects(team);
    setCanViewTeam(team.length > 0);
  }, [allPeople, user]);

  useEffect(() => {
    const role = (user?.role || "").toLowerCase();
    setIsAdmin(["admin", "super_admin"].includes(role));
  }, [user]);

  const currentUserFullName = `${user?.name || ""} ${user?.surname || ""}`.trim();

  const currentUserPerson = useMemo(() => {
    const person = normalizePerson({
      _id: user?.id || user?.email || "",
      Name: user?.name || "",
      Surname: user?.surname || "",
      Email: user?.email || "",
      Number: user?.phone || user?.number || "",
    });
    if (!person.fullName) {
      person.fullName = "Me";
      person.fullNameLower = "me";
    }
    return person;
  }, [user]);

  // Task capture should search all people for everyone (no restricted subset).
  const recipientPeople = useMemo(() => allPeople, [allPeople]);

  const assigneePeople = useMemo(() => {
    const base = allPeople;
    const hasSelf = base.some(
      (person) => person.email && person.email === currentUserPerson.email,
    );
    return hasSelf ? base : [currentUserPerson, ...base];
  }, [allPeople, currentUserPerson]);

  const selectablePeople = useMemo(
    () => (isAdmin ? allPeople : teamPeopleObjects),
    [isAdmin, allPeople, teamPeopleObjects],
  );

  const taskDirectory = useMemo(
    () => getTaskPeopleDirectory(allPeople),
    [allPeople],
  );

  // Prebuilt lookup index so per-task resolution is O(1) instead of scanning
  // ~17k people for every task row. Rebuilt only when the directory changes.
  const personIndex = useMemo(
    () => buildPersonIndex(taskDirectory),
    [taskDirectory],
  );

  // Resolve the correct assignee for a task using the People directory.
  // The contacted person's leader chain (leader12 → leader1 → leader144 → leader1728)
  // is the source of truth, not whatever the task's assigned_to field happens to say.
  const resolveTaskAssignee = useCallback(
    (task) => {
      if (!task) return null;

      // Find the contacted person in the People directory (O(1) via index)
      const contactedPerson = findTaskPersonInIndex(personIndex, {
        id: task.contacted_person_id || task.contactedPersonId || task.person_id,
        email: task.contacted_person?.email || task.contactedPersonEmail,
        name: task.contacted_person?.name || task.person_name || task.personName,
      });

      if (!contactedPerson) return null;

      // Resolve who this person is actually under using the leader hierarchy
      const leader = resolveLeaderForTask(contactedPerson, taskDirectory, personIndex);
      return leader ? { name: leader.name, email: leader.email, id: leader.id } : null;
    },
    [taskDirectory, personIndex],
  );

  const filterCounts = useMemo(
    () =>
      tasks.reduce(
        (acc, t) => {
          acc.all++;
          acc[getPillKey(t)]++;
          return acc;
        },
        { all: 0, completed: 0, "in-progress": 0, upcoming: 0, overdue: 0 },
      ),
    [tasks],
  );

  const FILTERS = useMemo(
    () => [
      { key: "all", label: `All (${filterCounts.all})` },
      { key: "completed", label: `Completed (${filterCounts.completed})` },
      { key: "in-progress", label: `In Progress (${filterCounts["in-progress"]})` },
      { key: "upcoming", label: `Upcoming (${filterCounts.upcoming})` },
      { key: "overdue", label: `Overdue (${filterCounts.overdue})` },
    ],
    [filterCounts],
  );

  const getTodayDateInput = () => toDateOnly(new Date());

  const getCurrentTimeInput = () => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  };

  const toLocalDateInput = (value) => {
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) return getTodayDateInput();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };

  const toLocalTimeInput = (value) => {
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) return getCurrentTimeInput();
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  };

  const normalizeStage = (status) => {
    const normalized = String(status || "Open").toLowerCase().trim();
    if (normalized === "completed" || normalized === "done") return "Completed";
    if (normalized === "awaiting task" || normalized === "awaiting") return "Awaiting Task";
    return "Open";
  };

  const formatTaskDate = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const [taskData, setTaskData] = useState({
    taskType: "",
    recipient: null,
    recipientDisplay: "",
    contactedPersonName: "",
    contactedPersonEmail: "",
    contactedPersonPhone: "",
    assignedTo: currentUserFullName || "Me",
    assignedEmail: user?.email || "",
    assignedId: user?.id || "",
    dueDate: getTodayDateInput(),
    dueTime: getCurrentTimeInput(),
    taskStage: "Open",
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchTaskTypes = useCallback(async () => {
    if (!userEmail) return;
    try {
      const res = await authFetch(`${API_URL}/tasktypes`);
      if (!res.ok) throw new Error("Failed to fetch task types");
      const data = await res.json();
      const types = Array.isArray(data) ? data : data.taskTypes || [];
      setTaskTypes(types);
    } catch (err) {
      console.error("Error fetching task types:", err.message);
    }
  }, [userEmail, authFetch, API_URL]);

  const getInitialTaskData = () => ({
    taskType: "",
    recipient: null,
    recipientDisplay: "",
    contactedPersonName: "",
    contactedPersonEmail: "",
    contactedPersonPhone: "",
    assignedTo: currentUserFullName || "Me",
    assignedEmail: user?.email || "",
    assignedId: user?.id || "",
    dueDate: getTodayDateInput(),
    dueTime: getCurrentTimeInput(),
    taskStage: "Open",
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setTaskData((prev) => ({ ...prev, [name]: value }));
  };

  const handleOpen = (type) => {
    const nextType = type === "visit" ? "visit" : "call";
    setModalType(nextType);
    setEditingTask(null);

    const initialData = getInitialTaskData();
    const defaultTypeName = nextType === "call" ? "Awaiting Call" : "Service Invitation";
    const matchingType = taskTypes.find(
      (taskType) =>
        (taskType?.name || taskType || "").toLowerCase().trim() ===
        defaultTypeName.toLowerCase(),
    );
    initialData.taskType = matchingType?.name || defaultTypeName;

    setTaskData(initialData);
    setSubmitting(false);
    setIsModalOpen(true);

    // Always refresh/load the full people cache when opening task capture so search includes everyone.
    fetchAllPeople(false).catch(() => {});
  };

  const handleEdit = (task) => {
    if (isTaskCompleted(task)) {
      toast.info("This task is completed and cannot be edited.");
      return;
    }
    // Ensure full people list is available for reassignment/search when editing.
    if (allPeople.length === 0 || isPeopleCachePartial()) {
      fetchAllPeople(isPeopleCachePartial()).catch(() => {});
    }

    const recipientName = (
      task.contacted_person?.name ||
      task.person_name ||
      ""
    ).trim();
    const nameParts = recipientName.split(/\s+/).filter(Boolean);
    const recipientPerson = normalizePerson({
      Name: nameParts[0] || "",
      Surname: nameParts.slice(1).join(" "),
      Email: task.contacted_person?.email || "",
      Number: task.contacted_person?.phone || "",
    });

    const matchedType = taskTypes.find(
      (taskType) =>
        (taskType?.name || "").toLowerCase().trim() ===
          (task.taskType || "").toLowerCase().trim() ||
        String(taskType?._id || taskType?.id || "") === String(task.taskType || ""),
    );

    const currentStatus = normalizeStage(task.taskStage || task.status);
    // Use the People directory to resolve who the task should be under,
    // not whatever the task's assigned_to field happens to say.
    const resolvedAssignee = resolveTaskAssignee(task);
    const taskDirectory = getTaskPeopleDirectory(allPeople);
    const taskIdentity = {
      id: task.assigned_to_user_id,
      email: task.assigned_to_email || task.assignedfor,
      name: task.name === "Unknown" ? "" : task.name,
    };
    const matchedAssignee =
      resolvedAssignee
        ? findTaskPerson(taskDirectory, resolvedAssignee)
        : findTaskPerson(taskDirectory, taskIdentity);
    const assigneeEmail =
      resolvedAssignee?.email ||
      taskIdentity.email ||
      matchedAssignee?.email ||
      user?.email ||
      "";

    const taskKindLabel = `${task.taskKind || ""} ${task.taskType || ""}`.toLowerCase();
    const isVisitTask =
      task.taskKind === "visit" ||
      taskKindLabel.includes("visit") ||
      taskKindLabel.includes("service invitation");

    setEditingTask(task);
    setModalType(isVisitTask ? "visit" : "call");
    setTaskData({
      taskType: matchedType?.name || task.taskType || "",
      recipient: recipientPerson.fullName ? recipientPerson : null,
      recipientDisplay: recipientPerson.fullName,
      contactedPersonName: recipientPerson.fullName,
      contactedPersonEmail: recipientPerson.email,
      contactedPersonPhone: recipientPerson.phone,
      assignedTo:
        resolvedAssignee?.name ||
        matchedAssignee?.fullName ||
        (task.name && task.name !== "Unknown" ? task.name : "") ||
        currentUserFullName ||
        "Me",
      assignedEmail: assigneeEmail,
      assignedId:
        resolvedAssignee?.id ||
        matchedAssignee?._id ||
        task.assigned_to_user_id ||
        "",
      dueDate: toLocalDateInput(task.followup_date || task.date),
      dueTime: toLocalTimeInput(task.followup_date || task.date),
      taskStage: currentStatus,
    });
    setSubmitting(false);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setIsAddTypeModalOpen(false);
    setEditingTask(null);
  };

  const createTaskType = async () => {
    if (!newTaskTypeName.trim() || addingTaskType) return;
    setAddingTaskType(true);
    try {
      const res = await authFetch(`${API_URL}/tasktypes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTaskTypeName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to create task type");

      const created = data.taskType || data;
      if (created?.name) {
        setTaskTypes((prev) => [...prev, created]);
      }
      toast.success("Task type created successfully");
      setIsAddTypeModalOpen(false);
      setNewTaskTypeName("");
    } catch (err) {
      toast.error(err.message || "Failed to create task type");
    } finally {
      setAddingTaskType(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const todayStr = getTodayDateInput();
    const chosenDate = taskData.dueDate || todayStr;
    const originalDate = editingTask
      ? toLocalDateInput(editingTask.followup_date || editingTask.date)
      : null;

    // Past dates are only tolerated when editing a task and leaving its date untouched
    if (chosenDate < todayStr && chosenDate !== originalDate) {
      toast.error("Due date cannot be in the past.");
      return;
    }

    if (chosenDate > todayStr && normalizeStage(taskData.taskStage) === "Completed") {
      toast.error("A task scheduled for a future date can't be marked as completed yet.");
      return;
    }

    const person = taskData.recipient;
    if (!person?.fullName) {
      toast.error("Please select a recipient from the list.");
      return;
    }

    const assigneeName = (taskData.assignedTo || "").trim();
    if (!assigneeName) {
      toast.error("Please select who the task is assigned to.");
      return;
    }

    setSubmitting(true);
    try {
      const normalizedAssigneeName = assigneeName.toLowerCase().trim();
      const directory = getTaskPeopleDirectory(assigneePeople);
      // Always provide name to findTaskPerson so it can disambiguate
      // when multiple people share the same email
      const selectedAssignee = findTaskPerson(directory, {
        id: taskData.assignedId || editingTask?.assigned_to_user_id,
        email: taskData.assignedEmail,
        name: normalizedAssigneeName,
      });

      if (!selectedAssignee) {
        throw new Error("Please select an assignee from the people list.");
      }

      let assigneeEmail = selectedAssignee.email || "";
      if (
        !assigneeEmail &&
        (selectedAssignee._id || "") === (user?.id || "") &&
        user?.email
      ) {
        assigneeEmail = String(user.email).trim().toLowerCase();
      }
      if (!assigneeEmail) {
        throw new Error("The selected assignee does not have an email address.");
      }
      const resolvedAssigneeName = selectedAssignee.fullName || assigneeName;

      const dueDatePart = taskData.dueDate || getTodayDateInput();
      const dueTimePart = taskData.dueTime || getCurrentTimeInput();
      const localDue = new Date(`${dueDatePart}T${dueTimePart}:00`);
      const followupDate = Number.isNaN(localDue.getTime())
        ? new Date().toISOString()
        : localDue.toISOString();

      const payload = {
        memberID: user?.id || user?.email || "",
        name: resolvedAssigneeName,
        taskType: taskData.taskType,
        type: modalType,
        followup_date: followupDate,
        status: taskData.taskStage || "Open",
        assignedfor: assigneeEmail,
        assigned_to_email: assigneeEmail,
        assigned_to_user_id:
          selectedAssignee?._id ||
          (assigneeEmail === (user?.email || "").trim().toLowerCase() ? user?.id : "") ||
          editingTask?.assigned_to_user_id ||
          "",
        created_by_email: user?.email || "",
        created_by_name: currentUserFullName,
        contacted_person: {
          name: person.fullName,
          email: person.email || "",
          phone: person.phone || "",
        },
        description: taskData.description || "",
        priority: taskData.priority || "",
      };

      const res = await authFetch(
        editingTask
          ? `${API_URL}/tasks/${editingTask._id || editingTask.id}`
          : `${API_URL}/tasks`,
        {
          method: editingTask ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || data.message || "Failed to save task");
      }

      toast.success(
        editingTask
          ? "Task updated successfully"
          : `Task captured for ${person.fullName}`,
      );
      handleClose();
      setPage(1);
      await fetchUserTasks(1, false);
    } catch (err) {
      toast.error(err.message || "Failed to save task");
    } finally {
      setSubmitting(false);
    }
  };

  const getFilterDateRangeParams = useCallback((range, customRange) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (range) {
      case "this_week": {
        const day = today.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        const start = new Date(today);
        start.setDate(today.getDate() + diff);
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        end.setHours(23, 59, 59, 999);
        return { start_date: toDateOnly(start), end_date: toDateOnly(end) };
      }
      case "last_week": {
        const day = today.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        const thisWeekStart = new Date(today);
        thisWeekStart.setDate(today.getDate() + diff);
        const lastWeekStart = new Date(thisWeekStart);
        lastWeekStart.setDate(thisWeekStart.getDate() - 7);
        const lastWeekEnd = new Date(lastWeekStart);
        lastWeekEnd.setDate(lastWeekStart.getDate() + 6);
        lastWeekEnd.setHours(23, 59, 59, 999);
        return { start_date: toDateOnly(lastWeekStart), end_date: toDateOnly(lastWeekEnd) };
      }
      case "this_month": {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        end.setHours(23, 59, 59, 999);
        return { start_date: toDateOnly(start), end_date: toDateOnly(end) };
      }
      case "previous_month": {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const end = new Date(now.getFullYear(), now.getMonth(), 0);
        end.setHours(23, 59, 59, 999);
        return { start_date: toDateOnly(start), end_date: toDateOnly(end) };
      }
      case "custom": {
        if (customRange.start && customRange.end) {
          return { start_date: customRange.start, end_date: customRange.end };
        }
        return { all_dates: true };
      }
      default:
        return { all_dates: true };
    }
  }, []);

  const fetchUserTasks = useCallback(async (pageNum = 1, append = false) => {
    if (!userEmail) return;
    setLoading(true);
    setLoadingMore(append);
    try {
      const dateParams = getFilterDateRangeParams(pendingDateRange, customDateRange);
      const params = new URLSearchParams({
        email: userEmail,
        page: pageNum.toString(),
        limit: batchSize.toString(),
      });

      if (dateParams.start_date) params.append("start_date", dateParams.start_date);
      if (dateParams.end_date) params.append("end_date", dateParams.end_date);
      if (dateParams.all_dates) params.append("all_dates", "true");

      if (pendingStageFilter !== "all") {
        params.append("task_stage", pendingStageFilter);
      }

      if (pendingFilterType !== "all") {
        params.append("task_type", pendingFilterType);
      }

      if (pendingViewFilter === "all") {
        params.append("view_all", "true");
      } else if (pendingViewFilter === "disciples" && selectedPeople.length > 0) {
        const discipleEmails = [
          ...new Set(selectedPeople.map((person) => person.email).filter(Boolean)),
        ];
        if (discipleEmails.length > 0) {
          params.set("email", discipleEmails.join(","));
        }
      }

      const [res, specialRes] = await Promise.all([
        authFetch(`${API_URL}/tasks?${params.toString()}`),
        authFetch(`${API_URL}/tasks/my-special-tasks?${params.toString()}`),
      ]);
      if (!res.ok) throw new Error("Failed to fetch tasks");
      const data = await res.json();
      let specialData = { tasks: [] };
      if (specialRes.ok) {
        try {
          specialData = await specialRes.json();
        } catch (err) {
          console.error("Failed to parse special tasks response:", err);
        }
      } else {
        console.error(
          `Failed to fetch special tasks: ${specialRes.status} ${specialRes.statusText}`,
        );
      }

      const fetchedTasks = Array.isArray(data) ? data : data.tasks || [];
      const fetchedSpecialTasks = Array.isArray(specialData)
        ? specialData
        : specialData.tasks || [];

      const normalized = mergeTaskResults(fetchedTasks, fetchedSpecialTasks).map((task) => ({
        ...task,
        taskKind: task.type === "visit" ? "visit" : "call",
        name: task.name || task.taskName || "Unknown",
        person: task.contacted_person?.name || task.person_name || "Unknown",
        type: task.taskType || task.type || "Unknown",
        taskStage: (task.taskStage || task.status || "open"),
        date: task.followup_date || task.date || task.created_at || new Date().toISOString(),
        specialTaskLabel: getSpecialTaskLabel(task),
      }));

      if (append) {
        setTasks((prev) => mergeTaskResults(prev, normalized));
      } else {
        setTasks(normalized);
      }

      setHasMore(Boolean(data.has_more || specialData.has_more));
      setTotalTasks(
        Math.max(
          data.total || data.total_tasks || 0,
          specialData.total || specialData.total_tasks || 0,
          normalized.length,
        ),
      );
      setPage(pageNum);
    } catch (err) {
      console.error("Error fetching tasks:", err.message);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [userEmail, authFetch, API_URL, pendingDateRange, customDateRange, pendingStageFilter, pendingFilterType, pendingViewFilter, selectedPeople, batchSize, getFilterDateRangeParams]);

  useEffect(() => {
    if (userEmail) {
      setPage(1);
      fetchUserTasks(1, false);
      fetchTaskTypes();
    }
  }, [userEmail, fetchUserTasks, fetchTaskTypes]);

  useEffect(() => {
    if (updateCount > 0) {
      setPage(1);
      fetchUserTasks(1, false);
    }
  }, [updateCount, fetchUserTasks]);

  const visibleTasks = tasks.filter((t) => filter === "all" || getPillKey(t) === filter);
  const totalCount = tasks.length;
  const completedTaskCount = filterCounts.completed;
  const isInitialLoading = loading && !loadingMore;

  const downloadFilteredTasks = () => {
    const header = ["Recipient", "Assigned To", "Task Type", "Stage", "Date"];
    const rows = visibleTasks.map((t) => [
      t.person,
      t.name,
      t.type,
      getTaskStageKey(t),
      formatTaskDate(t.date),
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `daily-tasks-${toDateOnly(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="dt-root"
      style={{
        "--dt-surface": sidebarBg,
        "--dt-surface-border": sidebarBorder,
        "--dt-bg": colors.background,
        "--dt-card": colors.card,
        "--dt-card-hover": colors.cardHover,
        "--dt-border": colors.border,
        "--dt-fg": colors.foreground,
        "--dt-muted": colors.mutedForeground,
        "--dt-primary": colors.primary,
        "--dt-primary-fg": colors.primaryForeground,
        "--dt-primary-border": colors.primaryBorder,
        "--dt-teal": colors.teal,
      }}
    >
      <style>{DT_CSS}</style>

      <main className="dt-main">
        <div className="dt-heading-row">
          <h2 className="dt-title">Daily Tasks</h2>
          <div className="dt-actions">
            <button className="dt-btn dt-btn--primary" onClick={() => handleOpen("call")}>
              <Phone sizes={16} />
              Call Tasks
            </button>
            <button className="dt-btn" onClick={() => handleOpen("visit")}>
              <MapPin size={16} />
              Visit Task
            </button>
            {
              isAdmin && (
            <button
              className="dt-btn dt-btn--teal"
              onClick={() => {
                setIsAddTypeModalOpen(true);
                setNewTaskTypeName("");
              }}
            >
              <Plus size={16} />
              New Task Type
            </button>)
            }
          </div>
        </div>

        <div className="dt-toolbar">
          <div className="dt-stat">
            <div className="dt-stat-num">
              {isInitialLoading ? <span className="dt-skel dt-skel--num" /> : completedTaskCount}
            </div>
            <div className="dt-stat-label">Tasks Complete</div>
          </div>

          <div className="dt-pills" role="tablist" aria-label="Task status">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                role="tab"
                aria-selected={filter === f.key}
                className={`dt-pill${filter === f.key ? " is-active" : ""}`}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="dt-controls">
            <div className="dt-select-wrap">
              <select
                className="dt-select"
                aria-label="Time period"
                value={pendingDateRange}
                onChange={(e) => setPendingDateRange(e.target.value)}
              >
                {DATE_RANGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} />
            </div>
            <button className="dt-btn dt-btn--small" onClick={() => setFilterPanelOpen(true)}>
              <Filter size={16} />
              Filters
            </button>
            <button className="dt-btn dt-btn--solid" onClick={downloadFilteredTasks}>
              Download Filtered Tasks
            </button>
          </div>
        </div>

        {pendingDateRange === "custom" && (
          <div className="dt-custom-range">
            <input
              type="date"
              aria-label="Start date"
              value={customDateRange.start}
              onChange={(e) => setCustomDateRange({ ...customDateRange, start: e.target.value })}
            />
            <input
              type="date"
              aria-label="End date"
              value={customDateRange.end}
              onChange={(e) => setCustomDateRange({ ...customDateRange, end: e.target.value })}
            />
          </div>
        )}

        <div className="dt-list" aria-busy={loading}>
          {isInitialLoading ? (
            Array.from({ length: 6 }).map((_, i) => <TaskRowSkeleton key={i} />)
          ) : visibleTasks.length === 0 ? (
            <div className="dt-empty">No tasks in this view.</div>
          ) : (
            <>
              {visibleTasks.map((task) => {
                // Use the People directory to resolve who the task should be under,
                // not whatever the task's assigned_to field happens to say.
                const resolvedAssignee = resolveTaskAssignee(task);
                const assignee = resolvedAssignee || findTaskPersonInIndex(personIndex, {
                  id: task.assigned_to_user_id,
                  email: task.assigned_to_email || task.assignedfor,
                  name: task.name === "Unknown" ? "" : task.name,
                });
                return (
                <div
                  key={task._id || task.id || `${task.name}-${task.date}`}
                  className="dt-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => handleEdit(task)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleEdit(task)}
                >
                  <div className="dt-avatar">{(task.person || task.name || "?").charAt(0)}</div>
                  <div className="dt-row-body">
                    {task.specialTaskLabel && (
                      <span className="dt-source-badge">{task.specialTaskLabel}</span>
                    )}
                    <div className="dt-row-name">{task.person || "No recipient"}</div>
                    <div className="dt-row-sub">
                      {assignee?.fullName || task.name || "Unassigned"} <span style={{ margin: "0 6px" }}>•</span> {task.type}
                    </div>
                  </div>
                  <div className="dt-row-meta">
                    <StatusBadge status={getTaskStageKey(task)} colors={colors} />
                    <span className="dt-row-date">{formatTaskDate(task.date)}</span>
                  </div>
                </div>
                );
              })}
              {loadingMore &&
                Array.from({ length: 2 }).map((_, i) => <TaskRowSkeleton key={`more-${i}`} />)}
            </>
          )}

          {hasMore && !loading && (
            <button
              className="dt-btn dt-btn--primary dt-more"
              onClick={() => fetchUserTasks(page + 1, true)}
            >
              Load More ({totalCount} of {totalTasks})
            </button>
          )}
        </div>
      </main>

      {isModalOpen && (
        <CallTaskModal
          isOpen={isModalOpen}
          onClose={handleClose}
          taskData={taskData}
          handleChange={handleChange}
          taskTypes={taskTypes}
          handleSubmit={handleSubmit}
          submitting={submitting}
          recipientPeople={recipientPeople}
          assigneePeople={assigneePeople}
          isLoadingPeople={isLoadingPeople}
          modalType={modalType}
        />
      )}

      {isAddTypeModalOpen && (
        <NewTaskTypeModal
          isOpen={isAddTypeModalOpen}
          onClose={() => {
            setIsAddTypeModalOpen(false);
            setNewTaskTypeName("");
          }}
          newTaskTypeName={newTaskTypeName}
          setNewTaskTypeName={setNewTaskTypeName}
          createTaskType={createTaskType}
          addingTaskType={addingTaskType}
        />
      )}

      <PersonFilterModal
        open={personFilterOpen}
        onClose={() => setPersonFilterOpen(false)}
        teamMembers={selectablePeople}
        selectedPeople={selectedPeople}
        onSelectionChange={setSelectedPeople}
        isDarkMode={isDarkMode}
        isAdmin={isAdmin}
      />

      <FilterPanelModal
        open={filterPanelOpen}
        onClose={() => setFilterPanelOpen(false)}
        onApply={() => {
          setFilterPanelOpen(false);
          setFilter(stageToPill(pendingStageFilter));
          setPage(1);
          fetchUserTasks(1, false);
        }}
        isDarkMode={isDarkMode}
        canViewTeam={canViewTeam}
        isAdmin={isAdmin}
        pendingViewFilter={pendingViewFilter}
        setPendingViewFilter={setPendingViewFilter}
        pendingFilterType={pendingFilterType}
        setPendingFilterType={setPendingFilterType}
        pendingStageFilter={pendingStageFilter}
        setPendingStageFilter={setPendingStageFilter}
        pendingDateRange={pendingDateRange}
        setPendingDateRange={setPendingDateRange}
        customDateRange={customDateRange}
        setCustomDateRange={setCustomDateRange}
        selectedPeople={selectedPeople}
        allPeople={selectablePeople}
        onOpenPersonModal={() => setPersonFilterOpen(true)}
        onClearPeople={() => setSelectedPeople([])}
        onRemovePerson={(person) => setSelectedPeople((prev) => prev.filter((p) => p.email !== person.email))}
        batchSize={batchSize}
        setBatchSize={setBatchSize}
        taskTypes={taskTypes}
      />

      <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop={true}
        closeOnClick
        pauseOnHover
        theme={isDarkMode ? "dark" : "light"}
      />
    </div>
  );
}