import React, { useContext, useState } from "react";
import {
  Paper, Typography, Tooltip, Box, useTheme, useMediaQuery,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField, Button,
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

export const getEffectiveHeadcount = (savedHeadcount, presentCount) => {
  const saved = Number(savedHeadcount) || 0;
  return saved > 0 ? saved : Number(presentCount) || 0;
};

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

function StatCard({ value, title, valueColor, onClick, disabled = false, tooltip = "", editable = false }) {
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

  const interactive = Boolean(onClick);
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
      <Typography
        sx={{
          fontFamily: DISPLAY, fontWeight: 800, lineHeight: 1,
          color: valueColor || ink,
          fontSize: rv("1.5rem", "1.7rem", "2rem", "2.1rem"),
        }}
      >
        {value}
      </Typography>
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

export function HeadcountCard({ sessionId, presentCount = 0, savedHeadcount = 0, onSaved, disabled = false }) {
  const { authFetch, user } = useContext(AuthContext);

  const canEdit =
    user?.is_supreme_admin === true || REG_TEAM_ROLES.includes(normalizeRole(user?.role));
  const headcount = getEffectiveHeadcount(savedHeadcount, presentCount);
  const isEdited = (Number(savedHeadcount) || 0) > 0;

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);

  const openDialog = () => {
    setInput(String(headcount));
    setOpen(true);
  };

  const save = async (value) => {
    if (!sessionId) return;
    setSaving(true);
    try {
      const res = await authFetch(`${BASE_URL}/service-checkin/headcount`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, headcount: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.detail === "string" ? data.detail : "Failed to save headcount");
      }
      onSaved?.(value);
      toast.success(value > 0 ? "Headcount saved" : "Headcount reset to Present");
      setOpen(false);
    } catch (e) {
      toast.error(e.message || "Failed to save headcount");
    } finally {
      setSaving(false);
    }
  };

  const inputIsValid = /^\d+$/.test(input);
  const preview = inputIsValid ? getVariance(parseInt(input, 10), presentCount) : null;

  return (
    <>
      <StatCard
        value={headcount}
        title="Headcount"
        disabled={disabled}
        editable
        onClick={canEdit ? openDialog : undefined}
        tooltip={
          disabled
            ? ""
            : `${isEdited ? "Edited" : "Same as Present"}. ${
                canEdit ? "Click to edit the headcount" : "Only the registration team can edit the headcount"
              }`
        }
      />

      <Dialog open={open} onClose={() => !saving && setOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Edit headcount</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            type="number"
            label="Headcount"
            sx={{ mt: 1 }}
            value={input}
            inputProps={{ min: 0 }}
            onChange={(e) => setInput(e.target.value)}
            helperText={
              preview
                ? `${presentCount} recorded in People. ${
                    preview.kind === "balanced" ? "Balanced." : `${preview.label} of ${Math.abs(preview.diff)}.`
                  }`
                : `${presentCount} recorded in People so far.`
            }
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => save(0)} disabled={saving}>Reset to Present</Button>
          <Button onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" disabled={saving || !inputIsValid} onClick={() => save(parseInt(input, 10))}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function SurplusDeficitCard({ headcount = 0, presentCount = 0, disabled = false }) {
  const v = getVariance(headcount, presentCount);
  return (
    <StatCard
      value={v.value}
      title={v.label}
      valueColor={v.color}
      disabled={disabled}
      tooltip={disabled ? "" : `Headcount ${headcount} vs ${presentCount} recorded: ${v.text}`}
    />
  );
}

export default HeadcountCard