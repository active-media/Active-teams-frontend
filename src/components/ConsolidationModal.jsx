import React, { useState, useEffect, useCallback, useContext } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Button,
  Box,
  Typography,
  Alert,
  useTheme,
} from "@mui/material";
import { LoadingButton } from "@mui/lab";
import dayjs from "dayjs";
import Autocomplete from "@mui/material/Autocomplete";
import { debounce } from "lodash";
import { AuthContext } from "../contexts/AuthContext";
import { getTokens, DISPLAY, BODY, inputSx, outlinedBtnSx, primaryBtnSx } from "../theme/checkinTokens";

const BASE_URL = `${import.meta.env.VITE_BACKEND_URL}`;
const cleanEventId = (id) => id?.split("_")[0] ?? id;

function normalizeLeaderValue(value) {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  return String(value).trim();
}

function resolveLeadersFromPerson(person) {
  if (!person) return {};

  const leaderEntries = [];

  if (Array.isArray(person.leaders) && person.leaders.length > 0) {
    for (const leader of person.leaders) {
      const level = leader?.level ?? leader?.Level ?? leader?.leader_level ?? leader?.leaderLevel;
      const name = normalizeLeaderValue(
        leader?.name || leader?.full_name || leader?.leader_name || leader?.leaderName,
      );
      if (level != null && name) {
        leaderEntries.push({ level: Number(level), name, email: normalizeLeaderValue(leader?.email || leader?.Email || leader?.leader_email || leader?.leaderEmail || leader?.mail) });
      }
    }
  }

  const directFields = [
    { level: 1, keys: ["leader1", "leaderAt1", "leader_at_1", "Leader @1", "Leader at 1"] },
    { level: 12, keys: ["leader12", "leaderAt12", "leader_at_12", "Leader @12", "Leader at 12"] },
    { level: 144, keys: ["leader144", "leaderAt144", "leader_at_144", "Leader @144", "Leader at 144"] },
    { level: 1728, keys: ["leader1728", "leaderAt1728", "leader_at_1728", "Leader @1728", "Leader at 1728"] },
  ];

  for (const group of directFields) {
    for (const key of group.keys) {
      const rawValue = person?.[key];
      if (rawValue) {
        leaderEntries.push({
          level: group.level,
          name: normalizeLeaderValue(rawValue),
          email: normalizeLeaderValue(
            person?.[`${key}Email`] || person?.[`${key}_email`] || person?.[`${key}email`] || person?.[`${key}EmailAddress`] || person?.[`${key}emailAddress`],
          ),
        });
        break;
      }
    }
  }

  const seen = new Set();
  const map = {};
  for (const entry of leaderEntries) {
    const key = `${entry.level}:${entry.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    map[`leader${entry.level}`] = entry.name;
  }

  if (Object.keys(map).length > 0) return map;

  return {
    leader1: person["Leader @1"] || person.leader1 || "",
    leader12: person["Leader @12"] || person.leader12 || "",
    leader144: person["Leader @144"] || person.leader144 || "",
    leader1728: person["Leader @1728"] || person.leader1728 || "",
  };
}

function getLeaderAt12(person) {
  const leaders = resolveLeadersFromPerson(person);

  // Try Leader @12 first
  if (leaders.leader12 && leaders.leader12.trim()) {
    return { leader: leaders.leader12.trim(), level: 12, hasLeader: true };
  }

  // Fall back to Leader @1
  if (leaders.leader1 && leaders.leader1.trim()) {
    return { leader: leaders.leader1.trim(), level: 1, hasLeader: true };
  }

  return { leader: "No Leader Assigned", level: 0, hasLeader: false };
}

const personName = (person) =>
  String(
    person?.fullName ||
      person?.full_name ||
      `${person?.Name || person?.name || ""} ${person?.Surname || person?.surname || ""}`.trim() ||
      person?.Email ||
      person?.email ||
      "",
  ).trim();

const personEmail = (person) =>
  String(person?.Email || person?.email || person?.mail || "").trim().toLowerCase();

const personId = (person) =>
  person?.person_id || person?.personId || person?._id || person?.id || "";

/**
 * Resolve the actual leader record from the People directory. The directory
 * shown on the People screen is the source of truth for who leads whom, so the
 * task must be assigned to that person's id/email rather than to whichever
 * fallback the backend happens to pick.
 */
function resolveLeaderIdentity(leaderName, recipient, peopleDirectory = []) {
  if (!leaderName || leaderName === "No Leader Assigned") {
    return { id: "", email: "", name: "" };
  }

  const target = personName({ name: leaderName }).toLowerCase();
  const byName = (peopleDirectory || []).find(
    (person) => personName(person).toLowerCase() === target,
  );
  if (byName) {
    return { id: personId(byName), email: personEmail(byName), name: personName(byName) };
  }

  if (Array.isArray(recipient?.leaders)) {
    const match = recipient.leaders.find(
      (leader) =>
        personName({
          name: leader?.name || leader?.full_name || leader?.leader_name || leader?.leaderName,
        }).toLowerCase() === target,
    );
    if (match) {
      return {
        id: match.person_id || match.personId || match._id || match.id || "",
        email: String(match.email || match.Email || "").trim().toLowerCase(),
        name: leaderName,
      };
    }
  }

  return { id: "", email: "", name: leaderName };
}

const ConsolidationModal = ({
  open,
  onClose,
  onFinish,
  attendeesWithStatus = [],
  consolidatedPeople = [],
  peopleDirectory = [],
  currentSessionId,
  eventId,
}) => {
  const [recipient, setRecipient] = useState(null);
  const [assignedTo, setAssignedTo] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [taskStage, setTaskStage] = useState("");
  const [loading, setLoading] = useState(false);
  const [recipients, setRecipients] = useState([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState("");
  const [alreadyConsolidated, setAlreadyConsolidated] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { authFetch } = useContext(AuthContext);
  const theme = useTheme();
  const tokens = getTokens(theme.palette.mode === "dark");

  const decisionTypes = ["First Time", "Recommitment"];

  const debouncedSearch = useCallback(
    debounce(async (query) => {
      if (!query || query.length < 2) {
        setRecipients([]);
        return;
      }
      try {
        setLoadingRecipients(true);
        setError("");
        const response = await authFetch(
          `${BASE_URL}/people/search-fast?query=${encodeURIComponent(query.trim())}&limit=25`,
        );
        if (response.ok) {
          const data = await response.json();
          setRecipients(
            Array.isArray(data.results) ? data.results
              : Array.isArray(data) ? data
                : []
          );
        } else {
          setRecipients([]);
        }
      } catch (err) {
        console.error("Search error:", err);
        setError("Failed to search people. Please try again.");
        setRecipients([]);
      } finally {
        setLoadingRecipients(false);
      }
    }, 350),
    [authFetch]
  );

  const resolveLeaderEmail = (leaderName, recipient) => {
    if (!leaderName || !recipient) return "";

    const normalizedLeaderName = (leaderName || "").trim().toLowerCase();
    const directFields = [
      { name: recipient?.leader1, email: recipient?.leader1Email || recipient?.leader1_email || recipient?.leader1email || recipient?.leader1EmailAddress || recipient?.leader1emailAddress },
      { name: recipient?.leader12, email: recipient?.leader12Email || recipient?.leader12_email || recipient?.leader12email || recipient?.leader12EmailAddress || recipient?.leader12emailAddress },
      { name: recipient?.leader144, email: recipient?.leader144Email || recipient?.leader144_email || recipient?.leader144email || recipient?.leader144EmailAddress || recipient?.leader144emailAddress },
      { name: recipient?.leader1728, email: recipient?.leader1728Email || recipient?.leader1728_email || recipient?.leader1728email || recipient?.leader1728EmailAddress || recipient?.leader1728emailAddress },
      { name: recipient?.["Leader @1"], email: recipient?.["Leader @1 Email"] || recipient?.["Leader @1_email"] || recipient?.["Leader @1email"] },
      { name: recipient?.["Leader @12"], email: recipient?.["Leader @12 Email"] || recipient?.["Leader @12_email"] || recipient?.["Leader @12email"] },
      { name: recipient?.["Leader @144"], email: recipient?.["Leader @144 Email"] || recipient?.["Leader @144_email"] || recipient?.["Leader @144email"] },
      { name: recipient?.["Leader @1728"], email: recipient?.["Leader @1728 Email"] || recipient?.["Leader @1728_email"] || recipient?.["Leader @1728email"] },
    ];

    for (const candidate of directFields) {
      if ((candidate.name || "").trim().toLowerCase() === normalizedLeaderName && candidate.email) {
        return candidate.email.trim().toLowerCase();
      }
    }

    if (Array.isArray(recipient.leaders)) {
      const found = recipient.leaders.find((leader) => {
        const leaderNameValue = normalizeLeaderValue(leader?.name || leader?.full_name || leader?.leader_name || leader?.leaderName);
        return leaderNameValue.toLowerCase() === normalizedLeaderName;
      });
      if (found?.email) {
        const rawEmail = found.email;
        const normalized = rawEmail.trim().toLowerCase();
        return normalized;
      }
    }

    return "";
  };

  const searchLocalAttendees = useCallback(
    (query) => {
      if (!query || query.length < 2) {
        setRecipients([]);
        return;
      }
      const term = query.toLowerCase().trim();
      const filtered = attendeesWithStatus.filter((p) => {
        const s =
          `${p.name || ""} ${p.surname || ""} ${p.email || ""} ${p.phone || ""}`.toLowerCase();
        return s.includes(term);
      });
      setRecipients(filtered.slice(0, 25));
    },
    [attendeesWithStatus],
  );
  console.log('people',recipients);

  const handleSearch = useCallback(
    (query) => {
      setSearchQuery(query);
      if (attendeesWithStatus.length > 0) {
        searchLocalAttendees(query);
      } else {
        debouncedSearch(query);
      }
    },
    [debouncedSearch, searchLocalAttendees, attendeesWithStatus.length],
  );

  useEffect(() => {
    if (open) {
      setDateTime(dayjs().format("YYYY/MM/DD, HH:mm"));
      setRecipient(null);
      setAssignedTo("");
      setTaskStage("");
      setRecipients([]);
      setSearchQuery("");
      setError("");
      setAlreadyConsolidated(false);
      setIsSubmitting(false);
    }
  }, [open]);

  const checkIfAlreadyConsolidated = useCallback(
    (person) => {
      if (!person) return false;
      if (!consolidatedPeople || consolidatedPeople.length === 0) return false;

      const validEntries = consolidatedPeople.filter(
        (c) =>
          c.person_email ||
          c.email ||
          ((c.person_name || c.name) && (c.person_surname || c.surname)),
      );
      if (validEntries.length === 0) return false;

      const personEmail = (person.Email || person.email || "")
        .trim()
        .toLowerCase();
      const personFirstName = (person.Name || person.name || "")
        .trim()
        .toLowerCase();
      const personLastName = (person.Surname || person.surname || "")
        .trim()
        .toLowerCase();
      const personFullName = `${personFirstName} ${personLastName}`.trim();

      if (!personEmail && !personFullName) return false;

      return validEntries.some((c) => {
        const cEmail = (c.email || c.person_email || "").trim().toLowerCase();
        const cFirstName = (c.name || c.person_name || "").trim().toLowerCase();
        const cLastName = (c.surname || c.person_surname || "")
          .trim()
          .toLowerCase();
        const cFullName = `${cFirstName} ${cLastName}`.trim();

        if (personEmail && cEmail && personEmail === cEmail) return true;

        if (
          personFirstName &&
          personLastName &&
          cFirstName &&
          cLastName &&
          personFullName === cFullName
        )
          return true;

        return false;
      });
    },
    [consolidatedPeople],
  );

  useEffect(() => {
    if (recipient) {
      const leaderInfo = getLeaderAt12(recipient);
      setAssignedTo(leaderInfo.leader);

      const isAlready = checkIfAlreadyConsolidated(recipient);
      setAlreadyConsolidated(isAlready);

      if (isAlready) {
        setError(
          "This person has already been consolidated. Please select someone else.",
        );
      } else {
        setError("");
      }
    } else {
      setAssignedTo("");
      setAlreadyConsolidated(false);
      setError("");
    }
  }, [recipient, checkIfAlreadyConsolidated]);


  const handleFinish = async () => {
    if (isSubmitting) return;

    setError("");

    if (!recipient) {
      setError("Please select a person for consolidation");
      return;
    }
    if (!taskStage) {
      setError("Please select a decision type");
      return;
    }

    const isAlready = checkIfAlreadyConsolidated(recipient);
    if (isAlready) {
      setAlreadyConsolidated(true);
      setError(
        "This person has already been consolidated. Please select someone else.",
      );
      return;
    }

    const leaderInfo = getLeaderAt12(recipient);
    if (!leaderInfo.hasLeader) {
      setError(
        "Cannot create consolidation task: No leader available for this person.",
      );
      return;
    }

    setIsSubmitting(true);
    setLoading(true);

    const decisionType =
      taskStage.toLowerCase() === "recommitment"
        ? "recommitment"
        : "first_time";

    const leadersMap = resolveLeadersFromPerson(recipient);
    const leadersArray = [
      leadersMap.leader1 || "",
      leadersMap.leader12 || "",
      leadersMap.leader144 || "",
      leadersMap.leader1728 || "",
    ];

    try {
      const leaderIdentity = resolveLeaderIdentity(
        leaderInfo.leader,
        recipient,
        peopleDirectory,
      );
      const resolvedLeaderEmail = resolveLeaderEmail(
        leaderInfo.leader,
        recipient,
      );
      // Prefer the People directory record: the People screen is the source of
      // truth for who the recipient is under.
      const normalizedLeaderEmail = (
        leaderIdentity.email || resolvedLeaderEmail || ""
      )
        .trim()
        .toLowerCase();
      const assignedToName = leaderIdentity.name || leaderInfo.leader;

      const consolidationData = {
        session_id: cleanEventId(currentSessionId),
        event_id: eventId,
        memberID: leaderIdentity.id || leaderInfo.person_id || "",
        person_id: personId(recipient),
        person_name: recipient.Name || recipient.name || "",
        person_surname: recipient.Surname || recipient.surname || "",
        person_email: recipient.Email || recipient.email || "",
        person_phone: recipient.Phone || recipient.phone || "",
        decision_type: decisionType,
        decision_date: new Date().toISOString().split("T")[0],
        assigned_to: assignedToName,
        assigned_to_email: normalizedLeaderEmail,
        assigned_to_user_id: leaderIdentity.id || "",
        leaders: leadersArray,
        source: "service_consolidation",
        person_data: {
          id: recipient._id || recipient.id || "",
          name: recipient.Name || recipient.name || "",
          surname: recipient.Surname || recipient.surname || "",
          email: recipient.Email || recipient.email || "",
          phone: recipient.Phone || recipient.phone || "",
        },
      };

      console.log("Consolidation payload:", consolidationData, recipient);

      // const response = await authFetch(
      //   `${BASE_URL}/service-checkin/create-consolidation`,
      //   {
      //     method: "POST",
      //     body: JSON.stringify(consolidationData),
      //   },
      // );

      const response = await authFetch(
        `${BASE_URL}/consolidations`,
        {
          method: "POST",
          body: JSON.stringify(consolidationData),
        },
      )

      if (response.ok) {
        const responseData = await response.json();

        setRecipient(null);
        setAssignedTo("");
        setTaskStage("");
        setAlreadyConsolidated(false);
        setError("");
        setIsSubmitting(false);
        setLoading(false);

        onClose();

        onFinish({
          ...responseData,
          recipientName:
            `${recipient.Name || recipient.name || ""} ${recipient.Surname || recipient.surname || ""}`.trim(),
          assignedTo: responseData.assigned_to || leaderInfo.leader,
          taskStage,
          decisionType,
          leaderLevel: leaderInfo.level,
          task_id: responseData.task_id,
          recipient_email: recipient.Email || recipient.email || "",
          recipient_phone: recipient.Phone || recipient.phone || "",
          leader_email: responseData.assigned_to_email || "",
          isConsolidationOnly: true,
        });
      } else {
        const errorData = await response.json().catch(() => ({}));
        setError(
          errorData?.detail
            ? `Error: ${errorData.detail}`
            : `Server error (${response.status})`,
        );
        setIsSubmitting(false);
        setLoading(false);
      }
    } catch (err) {
      console.error("Consolidation error:", err);
      setError(
        err.message || "An unexpected error occurred. Please try again.",
      );
      setIsSubmitting(false);
      setLoading(false);
    }
  };

  const roundedInput = inputSx(tokens);

  const renderPersonOption = (props, option) => {
    const fullName =
      `${option.Name || option.name || ""} ${option.Surname || option.surname || ""}`.trim();
    const isConsolidated = checkIfAlreadyConsolidated(option);
    return (
      <li {...props} key={option._id || option.id}>
        <Box sx={{ py: 0.4 }}>
          <Typography sx={{ fontSize: "0.9rem", fontWeight: 600, color: tokens.ink }}>
            {fullName}
          </Typography>
          {(option.Email || option.email) && (
            <Typography sx={{ fontSize: "0.72rem", color: tokens.mute }}>
              {option.Email || option.email}
            </Typography>
          )}
          {isConsolidated && (
            <Typography sx={{ fontSize: "0.7rem", color: "#d32f2f" }}>
              Already consolidated
            </Typography>
          )}
        </Box>
      </li>
    );
  };

  const isSubmitDisabled =
    loading ||
    isSubmitting ||
    !recipient ||
    !taskStage ||
    !assignedTo ||
    assignedTo === "No Leader Assigned" ||
    alreadyConsolidated;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      data-testid="consolidation-modal"
      PaperProps={{
        sx: {
          borderRadius: "18px",
          bgcolor: tokens.cardBg,
          border: `1px solid ${tokens.line}`,
          backgroundImage: "none",
          m: 2,
          maxHeight: "90vh",
        },
      }}
    >
      <DialogTitle
        sx={{
          // display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          p: "16px 20px",
          mb: 1,
          borderBottom: `1px solid ${tokens.line}`,
        }}
      >
        <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "1.25rem" }}>
          Consolidation
        </Typography>
        
        <Typography sx={{ mr: "auto", fontSize: "0.8125rem", color: tokens.mute, fontFamily: BODY }}>
          The task is assigned to their direct leader.
        </Typography>
      </DialogTitle>

      <DialogContent sx={{ p: "16px 20px 12px", overflowY: "auto" }}>
        
        {error && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: "12px" }} onClose={() => setError("")}>
            {error}
          </Alert>
        )}

        <Box sx={{ mb: 2.5 }}>
          <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>
            Person who made a decision *
          </Typography>
          <Autocomplete
            options={recipients}
            loading={loadingRecipients}
            getOptionLabel={(option) =>
              `${option.Name || option.name || ""} ${option.Surname || option.surname || ""}`.trim()
            }
            value={recipient}
            onChange={(e, newValue) => setRecipient(newValue)}
            onInputChange={(e, newInputValue) => handleSearch(newInputValue)}
            filterOptions={(x) => x}
            renderOption={renderPersonOption}
            noOptionsText={
              searchQuery.length < 2
                ? "Type at least 2 characters to search..."
                : "No people found"
            }
            sx={{
              "& .MuiOutlinedInput-root": {
                height: 44,
                borderRadius: "12px",
                bgcolor: tokens.cardBg,
                fontFamily: BODY,
                color: tokens.ink,
                "& fieldset": { borderColor: tokens.line, borderWidth: 1.5 },
                "&:hover fieldset": { borderColor: tokens.accent },
                "&.Mui-focused fieldset": { borderColor: tokens.accent, borderWidth: 1.5 },
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder="Search by name"
                sx={roundedInput}
              />
            )}
            getOptionDisabled={(option) => checkIfAlreadyConsolidated(option)}
          />
        </Box>

        <Box sx={{ mb: 2.5 }}>
          <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>
            Decision type *
          </Typography>
          <TextField
            select
            value={taskStage}
            onChange={(e) => setTaskStage(e.target.value)}
            fullWidth
            required
            error={!taskStage && isSubmitting}
            sx={roundedInput}
          >
            {decisionTypes.map((type) => (
              <MenuItem key={type} value={type}>
                {type}
              </MenuItem>
            ))}
          </TextField>
        </Box>

        <Box sx={{ bgcolor: tokens.fieldBg, border: `1px solid ${tokens.line}`, borderRadius: "14px", p: "12px 14px" }}>
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 1.5 }}>
            <Box>
              <Typography sx={{ fontSize: "0.75rem", color: tokens.mute, fontWeight: 600, fontFamily: BODY }}>Follow-up task</Typography>
              <Typography sx={{ fontSize: "0.9rem", color: tokens.ink, fontWeight: 600, fontFamily: BODY }}>Church – Consolidation</Typography>
            </Box>
            <Box>
              <Typography sx={{ fontSize: "0.75rem", color: tokens.mute, fontWeight: 600, fontFamily: BODY }}>Assigned to</Typography>
              <Typography sx={{ fontSize: "0.9rem", color: assignedTo === "No Leader Assigned" ? "#d32f2f" : tokens.ink, fontWeight: 600, fontFamily: BODY }}>
                {assignedTo || "Set when you pick a person"}
              </Typography>
            </Box>
            <Box>
              <Typography sx={{ fontSize: "0.75rem", color: tokens.mute, fontWeight: 600, fontFamily: BODY }}>Due</Typography>
              <Typography sx={{ fontSize: "0.9rem", color: tokens.ink, fontWeight: 600, fontFamily: BODY }}>{dateTime || "—"}</Typography>
            </Box>
            <Box>
              <Typography sx={{ fontSize: "0.75rem", color: tokens.mute, fontWeight: 600, fontFamily: BODY }}>Status</Typography>
              <Typography sx={{ fontSize: "0.9rem", color: tokens.ink, fontWeight: 600, fontFamily: BODY }}>Open</Typography>
            </Box>
          </Box>
        </Box>
      </DialogContent>

      <DialogActions sx={{ p: "12px 20px", borderTop: `1px solid ${tokens.line}`, gap: 1 }}>
        <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
        }}
        >

        <Button
          onClick={onClose}
          disabled={loading || isSubmitting}
          sx={{ ...outlinedBtnSx(tokens), minWidth: 96 }}
        >
          Cancel
        </Button>
        <LoadingButton
          onClick={handleFinish}
          variant="contained"
          loading={loading}
          disabled={isSubmitDisabled}
          sx={{ ...primaryBtnSx(tokens), minWidth: 100 }}
        >
          {isSubmitting ? "Saving..." : "Save"}
        </LoadingButton>
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export default ConsolidationModal;