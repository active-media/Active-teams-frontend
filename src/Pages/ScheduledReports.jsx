import { useCallback, useContext, useEffect, useState } from "react";
import { Alert, Autocomplete, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import PauseCircleOutlineIcon from "@mui/icons-material/PauseCircleOutline";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutline";
import { AuthContext } from "../contexts/AuthContext";
import { API_BASE } from "../api/config";
import { createSchedule, deleteSchedule, getCatalog, getSchedules, updateSchedule } from "../api/reportingApi";
import { SCHEDULE_FORMATS, SCHEDULE_FREQUENCIES, SCHEDULE_TIMES, WEEKDAYS, formatScheduleTime, getReportTitle, scheduleTimeOptions } from "../features/reporting/constants";
import { ReportErrorState } from "../features/reporting/components/ReportStates";

const emptyForm = { report_type: "", frequency: "weekly", weekday: "monday", day_of_month: 1, time: SCHEDULE_TIMES[0], format: "pdf", recipients: "", selectedUser: null };
const titleCase = (value = "") => value.charAt(0).toUpperCase() + value.slice(1);

function scheduleSummary(schedule) {
  const time = formatScheduleTime(schedule.time);
  if (schedule.frequency === "daily") return `Daily at ${time}`;
  if (schedule.frequency === "weekly") return `Weekly on ${titleCase(schedule.weekday)} at ${time}`;
  return `Monthly on day ${schedule.day_of_month} at ${time}`;
}

export default function ScheduledReports() {
  const { authFetch } = useContext(AuthContext);
  const [catalog, setCatalog] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [items, rows] = await Promise.all([getCatalog(authFetch), getSchedules(authFetch)]);
      setCatalog(items);
      setSchedules(rows);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    const fetchUsers = async () => {
      setUsersLoading(true);
      setUsersError("");
      try {
        const url = `${API_BASE}/admin/users?skip=0&limit=500`;
        const res = await authFetch(url, { method: "GET", headers: { "Content-Type": "application/json" } });
        if (!res.ok) throw new Error(`Users fetch failed: ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data?.users)) throw new Error("Users response did not contain a users list");
        const transformed = data.users.map((u) => ({
          id: u.id || u._id,
          personRecordId: u.person_record_id,
          name: u.name && u.surname ? `${u.name} ${u.surname}`.trim() : u.name || u.surname || 'Unknown',
          email: u.email || '',
          role: u.role || 'Unknown',
        }));
        if (active) setUsers(transformed);
      } catch (err) {
        console.error("Failed to fetch users:", err);
        if (active) {
          setUsers([]);
          setUsersError("Unable to load users. Check your connection or permissions and try again.");
        }
      } finally {
        if (active) setUsersLoading(false);
      }
    };
    fetchUsers();
    return () => { active = false; };
  }, [authFetch]);

  const createNew = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError("");
    setDialogOpen(true);
  };

  const edit = (schedule) => {
    // Find the user that matches any of the schedule's recipient emails
    let selectedUser = null;
    if (schedule.recipients && schedule.recipients.length > 0) {
      const firstEmail = schedule.recipients[0].email || schedule.recipients[0];
      selectedUser = users.find(u => u.email === firstEmail) || null;
    }
    setEditingId(schedule.id);
    setForm({
      report_type: schedule.report_type,
      frequency: schedule.frequency,
      weekday: schedule.weekday || "monday",
      day_of_month: schedule.day_of_month || 1,
      time: schedule.time || SCHEDULE_TIMES[0],
      format: schedule.format,
      recipients: schedule.recipients.join(", "),
      selectedUser,
      scopeOwner: users.find((user) => user.personRecordId === schedule.scope_owner_person_id) || null,
    });
    setFormError("");
    setDialogOpen(true);
  };

  const save = async () => {
    let recipientEmails = [];
    if (form.selectedUser) {
      recipientEmails = [form.selectedUser.email];
    } else if (form.recipients) {
      recipientEmails = form.recipients.split(",").map((email) => email.trim()).filter(Boolean);
    }
    if (!form.report_type || recipientEmails.length === 0 || !form.time) {
      setFormError("Choose a report, time, and at least one recipient email.");
      return;
    }
    if (recipientEmails.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      setFormError("Enter valid recipient email addresses separated by commas.");
      return;
    }
    setSaving(true);
    setFormError("");
    const payload = {
      ...form,
      recipients: recipientEmails,
      scope_owner_person_id: form.scopeOwner?.personRecordId || undefined,
      ...(form.frequency === "weekly" ? { weekday: form.weekday } : { weekday: undefined }),
      ...(form.frequency === "monthly" ? { day_of_month: Number(form.day_of_month) } : { day_of_month: undefined }),
    };
    try {
      if (editingId) await updateSchedule(authFetch, editingId, payload);
      else await createSchedule(authFetch, payload);
      setDialogOpen(false);
      await load();
    } catch (requestError) {
      setFormError(requestError.message || "Unable to save schedule.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (schedule) => {
    try {
      await updateSchedule(authFetch, schedule.id, { active: !schedule.active });
      setSchedules((previous) => previous.map((item) => item.id === schedule.id ? { ...item, active: !item.active } : item));
    } catch (requestError) {
      setError(requestError);
    }
  };

  const remove = async (schedule) => {
    try {
      await deleteSchedule(authFetch, schedule.id);
      setSchedules((previous) => previous.filter((item) => item.id !== schedule.id));
    } catch (requestError) {
      setError(requestError);
    }
  };

  return (
    <Box sx={{ px: { xs: 2, md: 4 }, py: 3, maxWidth: 1440, mx: "auto" }}>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", sm: "center" }} spacing={2} sx={{ mb: 2.5 }}>
        <Box><Typography variant="h4" component="h1" fontWeight={800}>Scheduled Reports</Typography><Typography color="text.secondary" sx={{ mt: 0.5 }}>Manage recurring report delivery.</Typography></Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={createNew}>New schedule</Button>
      </Stack>
      {error && <ReportErrorState error={error} onRetry={load} />} 
      <Paper variant="outlined" sx={{ borderRadius: 1, overflow: "hidden" }}>
        {loading ? <Box sx={{ py: 5, display: "grid", placeItems: "center" }}><CircularProgress size={28} /></Box> : schedules.length === 0 ? <Typography color="text.secondary" sx={{ p: 3 }}>No scheduled reports yet.</Typography> : (
          <Table size="small"><TableHead><TableRow>{["Report", "Owner", "Schedule", "Format", "Recipients", "Status", "Actions"].map((label) => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
            <TableBody>{schedules.map((schedule) => <TableRow key={schedule.id} hover>
              <TableCell sx={{ fontWeight: 600 }}>{getReportTitle(catalog, schedule.report_type)}</TableCell>
              <TableCell>{schedule.scope_owner_person_id ? (users.find((user) => user.personRecordId === schedule.scope_owner_person_id)?.name || "Owner unavailable") : "Organization-wide"}</TableCell>
              <TableCell>{scheduleSummary(schedule)}</TableCell>
              <TableCell>{schedule.format?.toUpperCase()}</TableCell>
              <TableCell><Tooltip title={(schedule.recipients || []).join(", ")}><span>{schedule.recipients?.length || 0} recipient(s)</span></Tooltip></TableCell>
              <TableCell><Chip size="small" label={schedule.active ? "Active" : "Paused"} color={schedule.active ? "success" : "default"} variant={schedule.active ? "filled" : "outlined"} /></TableCell>
              <TableCell align="right">
                <Tooltip title={schedule.active ? "Pause" : "Resume"}><IconButton size="small" onClick={() => toggle(schedule)}>{schedule.active ? <PauseCircleOutlineIcon fontSize="small" /> : <PlayCircleOutlineIcon fontSize="small" />}</IconButton></Tooltip>
                <Tooltip title="Edit"><IconButton size="small" onClick={() => edit(schedule)}><EditOutlinedIcon fontSize="small" /></IconButton></Tooltip>
                <Tooltip title="Delete"><IconButton size="small" onClick={() => remove(schedule)}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip>
              </TableCell>
            </TableRow>)}</TableBody>
          </Table>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{editingId ? "Edit schedule" : "New schedule"}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          {formError && <Alert severity="error" role="alert">{formError}</Alert>}
          <TextField select label="Report" value={form.report_type} onChange={(event) => setForm((previous) => ({ ...previous, report_type: event.target.value }))}>
            {catalog.map((item) => <MenuItem key={item.report_type} value={item.report_type}>{item.title}{item.implemented ? "" : " (coming soon)"}</MenuItem>)}
          </TextField>
          {/* Report owner field is hidden; schedules no longer require an owner.
          <Autocomplete
            options={users.filter((user) => user.personRecordId)}
            value={form.scopeOwner}
            loading={usersLoading}
            loadingText="Loading report owners..."
            noOptionsText={usersError ? "Users could not be loaded" : "No users with a linked person record"}
            getOptionLabel={(user) => user?.name ? `${user.name} (${user.email})` : user?.email || ""}
            isOptionEqualToValue={(option, value) => option.personRecordId === value?.personRecordId}
            onChange={(_event, scopeOwner) => setForm((previous) => ({ ...previous, scopeOwner }))}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Report owner"
                helperText="The report will include only this person's own data and descendants."
                fullWidth
              />
            )}
          />
          */}
          <TextField select label="Frequency" value={form.frequency} onChange={(event) => setForm((previous) => ({ ...previous, frequency: event.target.value }))}>
            {SCHEDULE_FREQUENCIES.map((frequency) => <MenuItem key={frequency} value={frequency}>{titleCase(frequency)}</MenuItem>)}
          </TextField>
          {form.frequency === "weekly" && <TextField select label="Weekday" value={form.weekday} onChange={(event) => setForm((previous) => ({ ...previous, weekday: event.target.value }))}>{WEEKDAYS.map((day) => <MenuItem key={day} value={day}>{titleCase(day)}</MenuItem>)}</TextField>}
          {form.frequency === "monthly" && <TextField type="number" label="Day of month" value={form.day_of_month} inputProps={{ min: 1, max: 28 }} onChange={(event) => setForm((previous) => ({ ...previous, day_of_month: event.target.value }))} />}
          <TextField select label="Time" value={form.time} onChange={(event) => setForm((previous) => ({ ...previous, time: event.target.value }))}>{scheduleTimeOptions(form.time).map((time) => <MenuItem key={time} value={time}>{formatScheduleTime(time)}</MenuItem>)}</TextField>
          <TextField select label="Format" value={form.format} onChange={(event) => setForm((previous) => ({ ...previous, format: event.target.value }))}>{SCHEDULE_FORMATS.map((format) => <MenuItem key={format} value={format}>{format.toUpperCase()}</MenuItem>)}</TextField>
          <Autocomplete
            options={users.filter((user) => user.email)}
            value={form.selectedUser}
            loading={usersLoading}
            loadingText="Loading users..."
            noOptionsText={usersError ? "Users could not be loaded" : "No users with email addresses"}
            getOptionLabel={(user) => user?.name ? `${user.name} (${user.email})` : user?.email || ""}
            isOptionEqualToValue={(option, value) => option.id === value?.id || option.email === value?.email}
            onChange={(_event, user) => setForm((previous) => ({
              ...previous,
              selectedUser: user,
              recipients: user?.email || "",
            }))}
            renderOption={(props, user) => (
              <li {...props} key={user.id || user.email}>
                <Box>
                  <Typography variant="body2">{user.name || user.email}</Typography>
                  {user.name && <Typography variant="caption" color="text.secondary">{user.email}</Typography>}
                </Box>
              </li>
            )}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Recipients"
                placeholder="Search users by name or email"
                helperText={usersError || "Select a user by name or email."}
                error={Boolean(usersError)}
                fullWidth
              />
            )}
          />
        </Stack></DialogContent>
        <DialogActions sx={{ p: 2 }}><Button disabled={saving} onClick={() => setDialogOpen(false)}>Cancel</Button><Button variant="contained" disabled={saving} onClick={save}>{saving ? "Saving..." : "Save schedule"}</Button></DialogActions>
      </Dialog>
    </Box>
  );
}