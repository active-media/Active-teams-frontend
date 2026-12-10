import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Paper, Typography, Tooltip, Box, useTheme, useMediaQuery, InputBase,
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import { toast } from "react-toastify";
import { AuthContext } from "../contexts/AuthContext";
import { normalizeRole } from "../utils/roleNormalizer";

const BASE_URL = `${import.meta.env.VITE_BACKEND_URL}`;
const DISPLAY = "'Bricolage Grotesque', 'Figtree', system-ui, sans-serif";
const BODY = "'Figtree', system-ui, sans-serif";

// Roles allowed to edit the headcount
const REG_TEAM_ROLES = ["admin", "registrant"];

// The headcount starts at 0 and only changes when the registration team enters a number.
export const getEffectiveHeadcount = (savedHeadcount) => Number(savedHeadcount) || 0;

// comparing the headcount with the people recorded
export const getVariance = (headcount, presentCount) => {
  const diff = (Number(headcount) || 0) - (Number(presentCount) || 0);
  if (diff > 0) {
    return {
      kind: "surplus", diff, value: `+${diff}`, label: "Surplus", color: "warning.main",
      text: `${diff} more counted in the headcount than recorded in People`,
    };
  }
  if (diff < 0) {
    return {
      kind: "deficit", diff, value: `\u2212${Math.abs(diff)}`, label: "Deficit", color: "error.main",
      text: `${Math.abs(diff)} more recorded in People than counted in the headcount`,
    };
  }
  return {
    kind: "balanced", diff: 0, value: "0", label: "Balanced", color: "success.main",
    text: "The headcount matches the people recorded",
  };
};

function StatCard({ value, title, valueColor, onClick, disabled = false, tooltip = "", editable = false, editor = null }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const accent = theme.palette.primary.main;
  // Same breakpoints as StatsCard on the check-in page
  const isXs = useMediaQuery("(max-width: 480px)");
  const isSm = useMediaQuery(theme.breakpoints.down("sm"));
  const isMd = useMediaQuery(theme.breakpoints.down("md"));
  const rv = (xs, sm, md, lg) => (isXs ? xs : isSm ? sm : isMd ? md : lg);
  const ink = isDark ? "#f1f0f8" : "#1c1b2e";
  const mute = isDark ? "#9a98b0" : "#6c6a80";
  const line = isDark ? "#2a2a38" : "#e3e1ec";
  const cardBg = isDark ? "#16161f" : "#ffffff";

  // While an inline editor is open the card is a plain div (an input cannot live inside a button)
  const interactive = Boolean(onClick) && !editor;
  const clickable = interactive && !disabled;

  const card = (
    <Paper
      variant="outlined"
      component={interactive ? "button" : "div"}
      type={interactive ? "button" : undefined}
      onClick={interactive ? onClick : undefined}
      disabled={interactive ? disabled : undefined}
      sx={{
        width: "100%", height: "100%", textAlign: "left", font: "inherit", color: "inherit",
        p: rv(1.25, 1.5, 2, 2),
        bgcolor: cardBg, border: `1px solid ${line}`, borderRadius: "18px",
        cursor: disabled ? "not-allowed" : clickable ? "pointer" : "default",
        opacity: disabled ? 0.5 : 1,
        transition: "border-color .15s",
        "&:hover": clickable ? { borderColor: accent } : {},
        "&:focus-visible": { outline: `3px solid ${accent}55`, outlineOffset: 1 },
      }}
    >
      {editor || (
      <Typography
        sx={{
          fontFamily: DISPLAY, fontWeight: 800, lineHeight: 1,
          color: valueColor || ink,
          fontSize: rv("1.5rem", "1.7rem", "2rem", "2.1rem"),
        }}
      >
        {value}
      </Typography>
      )}
      <Typography
        sx={{
          mt: 0.5, color: mute, fontWeight: 600, fontFamily: BODY,
          fontSize: rv("0.7rem", "0.75rem", "0.8rem", "0.85rem"),
        }}
      >
        {title}
        {clickable && editable && <EditIcon sx={{ fontSize: 13, ml: 0.5, verticalAlign: "middle" }} />}
      </Typography>
    </Paper>
  );

  return tooltip ? (
    <Tooltip title={tooltip} arrow>
      <Box component="span" sx={{ display: "block", height: "100%" }}>{card}</Box>
    </Tooltip>
  ) : card;
}

export function HeadcountCard({ sessionId, eventId, presentCount = 0, savedHeadcount = 0, onSaved, disabled = false }) {
  const { authFetch, user } = useContext(AuthContext);
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const ink = isDark ? "#f1f0f8" : "#1c1b2e";

  const canEdit =
    user?.is_supreme_admin === true || REG_TEAM_ROLES.includes(normalizeRole(user?.role));
  const headcount = getEffectiveHeadcount(savedHeadcount);
  const isEdited = (Number(savedHeadcount) || 0) > 0;

  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const inputRef = useRef(null);
  const finishing = useRef(false); // stops Enter + blur from saving twice

  // Leave edit mode if the service changes underneath us
  useEffect(() => { setEditing(false); }, [sessionId]);

  const startEdit = () => {
    finishing.current = false;
    setInput(String(headcount));
    setEditing(true);
  };

  const cancel = () => {
    finishing.current = true;
    setEditing(false);
  };

  // Saves straight away in the UI (so Balanced updates at once) and rolls back if the server refuses.
  const commit = async () => {
    if (finishing.current) return;
    finishing.current = true;

    const text = input.trim();
    // Clearing the box puts the headcount back to 0
    const isReset = text === "";
    if (!isReset && (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text)))) {
      toast.error("Enter a whole number");
      setEditing(false);
      return;
    }
    const value = isReset ? 0 : parseInt(text, 10);
    setEditing(false);
    if (!sessionId) return;
    if (isReset ? !isEdited : value === headcount) return; // nothing changed

    const previous = Number(savedHeadcount) || 0;
    onSaved?.(value);
    try {
      const res = await authFetch(`${BASE_URL}/service-checkin/headcount`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, event_id: eventId, headcount: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.detail === "string" ? data.detail : "Failed to save headcount");
      }
      toast.success(isReset ? "Headcount reset to 0" : "Headcount saved");
    } catch (e) {
      onSaved?.(previous);
      toast.error(e.message || "Failed to save headcount");
    }
  };

  const editor = editing ? (
    <InputBase
      autoFocus
      inputRef={inputRef}
      value={input}
      onChange={(e) => setInput(e.target.value.replace(/[^\d]/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape") { e.preventDefault(); cancel(); }
      }}
      onFocus={(e) => e.target.select()}
      inputProps={{ inputMode: "numeric", "aria-label": "Headcount" }}
      sx={{
        width: "100%",
        color: ink,
        fontFamily: DISPLAY,
        fontWeight: 800,
        lineHeight: 1,
        "& input": {
          p: 0, MozAppearance: "textfield",
          height: "auto",
          fontSize: { xs: "1.5rem", sm: "1.7rem", md: "2rem", lg: "2.1rem" },
          borderBottom: `2px solid ${theme.palette.primary.main}`,
        },
      }}
    />
  ) : null;

  return (
    <StatCard
      value={headcount}
      title="Headcount"
      disabled={disabled}
      editable
      editor={editor}
      onClick={canEdit ? startEdit : undefined}
      tooltip={
        disabled || editing
          ? ""
          : `${isEdited ? "Edited" : "Not set yet"}. ${
              canEdit ? "Click to edit the headcount" : "Only the registration team can edit the headcount"
            }`
      }
    />
  );
}

export function SurplusDeficitCard({ headcount = 0, presentCount = 0, disabled = false }) {
  const v =headcount == 0 ? { value: 0, label: "Surplus/Deficit", color: "inherit",text:"No headcount set" } : getVariance(presentCount,headcount,);
  return (
    <StatCard
      value={v.value}
      title={v.label == "Deficit" ? "Missing People" : v.label == "Surplus" ? "Extra People" : "Balanced"}
      valueColor={v.color}
      disabled={disabled}
      tooltip={disabled ? "" : `Headcount ${headcount} vs ${presentCount} recorded: ${v.text}`}
    />
  );
}

export default HeadcountCard