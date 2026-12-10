import { useEffect, useState, useMemo, useContext, useRef } from "react";
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, Button, Typography, useTheme, MenuItem,
  Box, Alert, CircularProgress, Grid,
} from "@mui/material";
import { LoadingButton } from "@mui/lab";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { AuthContext } from "../contexts/AuthContext";
import { getTokens, DISPLAY, BODY, inputSx, outlinedBtnSx, primaryBtnSx } from "../theme/checkinTokens";

const BASE_URL = `${import.meta.env.VITE_BACKEND_URL}`;
const GEOAPIFY_API_KEY = import.meta.env.VITE_GEOAPIFY_API_KEY;
const CACHE_DURATION = 30 * 60 * 1000;

const initialFormState = {
  name: "", surname: "", dob: "", address: "", email: "",
  number: "", gender: "", invitedBy: "", invitedById: "",
  leader1: "", leader1Id: "",
  leader12: "", leader12Id: "",
  leader144: "", leader144Id: "",
  stage: "Win",
};

const uniformInputSx = (t) => ({
  "& .MuiOutlinedInput-root": {
    height: 44,
    borderRadius: "12px",
    bgcolor: t.fieldBg,
    "& fieldset": { borderColor: t.line, borderWidth: 1.5 },
    "&:hover fieldset": { borderColor: t.accent },
    "&.Mui-focused fieldset": { borderColor: t.accent, borderWidth: 1.5 },
  },
  "& .MuiOutlinedInput-input": { fontSize: "0.95rem", padding: "10px 10px", fontFamily: BODY },
  "& .MuiSelect-select": { fontSize: "0.95rem", padding: "10px 10px", fontFamily: BODY },
  "& .MuiFormHelperText-root": { fontSize: "0.75rem", color: "#d32f2f" },
});

// ── Module-level store — lives outside React, never causes re-renders ─────────
const peopleStore = {
  list: [],
  ready: false,
  loading: false,
  ts: 0,
};

const mapPerson = (raw) => {
  const name    = (raw.Name    || raw.name    || "").toString().trim();
  const surname = (raw.Surname || raw.surname || "").toString().trim();
  const fullName = `${name} ${surname}`.trim();
  const email   = (raw.Email   || raw.email   || "").toString().trim();
  const phone   = (raw.Number  || raw.phone   || raw.Phone || "").toString().trim();
  const personId = (raw.person_id || raw.personId || raw.PersonId || raw._id || raw.id || "").toString();
  const leaderPath = Array.isArray(raw.LeaderPath) ? raw.LeaderPath : [];
  const leaderPath0 = raw["LeaderPath[0]"] || leaderPath[0] || raw.leader1Id || "";
  const leaderPath1 = raw["LeaderPath[1]"] || leaderPath[1] || raw.leader12Id || "";
  const leaderPath2 = raw["LeaderPath[2]"] || leaderPath[2] || raw.leader144Id || "";
 
  let leader1   = raw["Leader @1"]   || raw["leader @1"]   || raw.leader1   || raw["Leader at 1"]   || "";
  let leader12  = raw["Leader @12"]  || raw["leader @12"]  || raw.leader12  || raw["Leader at 12"]  || "";
  let leader144 = raw["Leader @144"] || raw["leader @144"] || raw.leader144 || raw["Leader at 144"] || "";

  if ((!leader1 || !leader12) && Array.isArray(raw.leaders)) {
    for (const l of raw.leaders) {
      const n = l.name || "";
      if (l.level === 1   && !leader1)   leader1   = n;
      if (l.level === 12  && !leader12)  leader12  = n;
      if (l.level === 144 && !leader144) leader144 = n;
    }
  }

  return {
    _id: (raw._id || raw.id || "").toString(),
    person_id: personId,
    name, surname, email, phone, fullName,
    fullNameLower: fullName.toLowerCase(),
    searchText: `${fullName} ${email} ${phone}`.toLowerCase(),
    leader1, leader12, leader144,
    leader1Id: leaderPath0,
    leader12Id: leaderPath1,
    leader144Id: leaderPath2,
    "LeaderPath[0]": leaderPath0,
    "LeaderPath[1]": leaderPath1,
    "LeaderPath[2]": leaderPath2,
  };
};

// Synchronous in-memory search — instant, no debounce needed
const searchPeople = (term) => {
  if (!term || term.length < 1) return [];
  const t = term.toLowerCase().trim();
  const results = [];
  for (const p of peopleStore.list) {
    if (p.searchText.includes(t)) {
      results.push(p);
      if (results.length >= 40) break;
    }
  }
  return results;
};

const capitaliseWords = (str) =>
  str.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : "")).join(" ");

const digitsOnly = (str) => str.replace(/[^\d+]/g, "");

const useDebounce = (value, delay) => {
  const [dv, setDv] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setDv(value), delay);
    return () => clearTimeout(h);
  }, [value, delay]);
  return dv;
};

function extractLeaders(person) {
  if (!person) return { leader1: "", leader12: "", leader144: "" };
  if (Array.isArray(person.leaders) && person.leaders.length) {
    let l1 = "", l12 = "", l144 = "";
    for (const l of person.leaders) {
      if (l.level === 1   && !l1)   l1   = l.name || "";
      if (l.level === 12  && !l12)  l12  = l.name || "";
      if (l.level === 144 && !l144) l144 = l.name || "";
    }
    if (l1 || l12 || l144) return { leader1: l1, leader12: l12, leader144: l144 };
  }
  return {
    leader1:   person["Leader @1"]   || person.leader1   || "",
    leader12:  person["Leader @12"]  || person.leader12  || "",
    leader144: person["Leader @144"] || person.leader144 || "",
  };
}

function normalizeLeaderChain({ leader1, leader12, leader144 }) {
  const normalized = [leader1, leader12, leader144]
    .filter(Boolean)
    .map((name) => name.trim())
    .filter((name, index, arr) => arr.indexOf(name) === index);

  return {
    leader1: normalized[0] || "",
    leader12: normalized[1] || "",
    leader144: normalized[2] || "",
  };
}

// ─── PeopleSearchField ────────────────────────────────────────────────────────
function PeopleSearchField({ label, value, onChange, disabled, error }) {
  const theme  = useTheme();
  const isDark = theme.palette.mode === "dark";
  const tokens = getTokens(isDark);

  const [inputVal, setInputVal] = useState(value || "");
  const [results,  setResults]  = useState([]);
  const [showDrop, setShowDrop] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => { setInputVal(value || ""); }, [value]);

  useEffect(() => {
    const h = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setShowDrop(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const handleChange = (e) => {
    const val = e.target.value;
    setInputVal(val);
    onChange(val, null);
    if (val.trim().length >= 1) {
      if (peopleStore.ready) {
        const hits = searchPeople(val);
        setResults(hits);
        setShowDrop(true);
      } else {
        setResults([]);
        setShowDrop(true);
      }
    } else {
      setShowDrop(false);
      setResults([]);
    }
  };

  const handleSelect = (person) => {
    setInputVal(person.fullName);
    setResults([]);
    setShowDrop(false);
    onChange(person.fullName, person);
  };

  const fieldId = `psf-${label.replace(/\s+/g, "-").toLowerCase()}`;
  const border      = error ? "#d32f2f" : tokens.line;
  const hoverBorder = error ? "#d32f2f" : tokens.accent;
  const focusBorder = error ? "#d32f2f" : tokens.accent;

  let displayBorder = border;
  if (isFocused) displayBorder = focusBorder;
  else if (isHovering && !disabled) displayBorder = hoverBorder;

  return (
    <Box ref={wrapRef} sx={{ position: "relative", mb: 1.5 }}>
      <Box sx={{ position: "relative" }}>
        <input
          id={fieldId}
          type="text" value={inputVal} disabled={disabled}
          autoComplete="off" placeholder={label}
          onChange={handleChange}
          onMouseEnter={() => !disabled && setIsHovering(true)}
          onMouseLeave={() => setIsHovering(false)}
          onFocus={() => {
            setIsFocused(true);
            if (inputVal.trim().length >= 1 && peopleStore.ready) {
              const hits = searchPeople(inputVal);
              setResults(hits);
              setShowDrop(true);
            } else if (inputVal.trim().length >= 1) {
              setShowDrop(true);
            }
          }}
          onBlur={() => setIsFocused(false)}
          onKeyDown={(e) => { if (e.key === "Escape") setShowDrop(false); }}
          style={{
            width: "100%", height: "44px", padding: "10px 14px",
            fontSize: "0.95rem", borderRadius: "12px",
            border: `1px solid ${displayBorder}`,
            background: tokens.fieldBg,
            color: tokens.ink, outline: "none",
            boxSizing: "border-box", fontFamily: BODY,
            cursor: disabled ? "not-allowed" : "text",
            transition: "border-color 0.2s ease",
          }}
        />
      </Box>

      {error && (
        <Typography sx={{ fontSize: "0.75rem", color: "#d32f2f", mt: "3px", ml: "2px" }}>{error}</Typography>
      )}
      {!peopleStore.ready && (
        <Box sx={{ display: "flex", alignItems: "center", gap: "6px", mt: "4px", ml: "14px" }}>
          <CircularProgress size={11} />
          <Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>
            {peopleStore.loading ? "Loading people data, search will be ready shortly…" : "Preparing search…"}
          </Typography>
        </Box>
      )}

      {showDrop && (
        <Box sx={{
          position: "absolute", top: "100%", left: 0, right: 0, mt: "4px",
          bgcolor: tokens.cardBg,
          border: `1px solid ${tokens.line}`,
          borderRadius: "12px",
          zIndex: 9999, maxHeight: "240px", overflowY: "auto",
        }}>
          {results.length > 0 ? results.map((person, idx) => (
            <Box
              key={person._id || `${person.fullName}-${idx}`}
              onMouseDown={() => handleSelect(person)}
              sx={{
                px: 2, py: 1.2, cursor: "pointer",
                borderBottom: `1px solid ${theme.palette.divider}`,
                "&:last-child": { borderBottom: "none" },
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Typography sx={{ fontSize: "0.9rem", fontWeight: 500, color: "text.primary" }}>
                {person.fullName}
              </Typography>
              {(person.email || person.phone) && (
                <Typography sx={{ fontSize: "0.75rem", color: "text.secondary" }}>
                  {[person.email, person.phone].filter(Boolean).join(" · ")}
                </Typography>
              )}
            </Box>
          )) : (
            <Box sx={{ px: 2, py: 1.5 }}>
              <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                {!peopleStore.ready ? "Still loading people…" : "No matches found"}
              </Typography>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

// ─── AddressSearchField ───────────────────────────────────────────────────────
function AddressSearchField({ value, onChange, error, disabled }) {
  const theme  = useTheme();
  const isDark = theme.palette.mode === "dark";
  const tokens = getTokens(isDark);

  const [inputVal,    setInputVal]    = useState(value || "");
  const [suggestions, setSuggestions] = useState([]);
  const [loading,     setLoading]     = useState(false);
  const [showDrop,    setShowDrop]    = useState(false);
  const [isHovering,  setIsHovering]  = useState(false);
  const [isFocused,   setIsFocused]   = useState(false);
  const wrapRef   = useRef(null);
  const debounced = useDebounce(inputVal, 300);

  useEffect(() => { setInputVal(value || ""); }, [value]);

  useEffect(() => {
    if (!debounced || debounced.length < 2 || !GEOAPIFY_API_KEY) { setSuggestions([]); return; }
    const ctrl = new AbortController();
    setLoading(true);
    fetch(`https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(debounced)}&apiKey=${GEOAPIFY_API_KEY}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => { setSuggestions(d.features?.map((f) => f.properties.formatted).filter(Boolean) || []); if (debounced.length >= 2) setShowDrop(true); })
      .catch(() => {})
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [debounced]);

  useEffect(() => {
    const h = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setShowDrop(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const border      = error ? "#d32f2f" : tokens.line;
  const hoverBorder = error ? "#d32f2f" : tokens.accent;
  const focusBorder = error ? "#d32f2f" : tokens.accent;

  let displayBorder = border;
  if (isFocused) displayBorder = focusBorder;
  else if (isHovering && !disabled) displayBorder = hoverBorder;

  return (
    <Box ref={wrapRef} sx={{ position: "relative", mb: 1.5 }}>
      <Box sx={{ position: "relative" }}>
        <input
          type="text" value={inputVal} disabled={disabled}
          autoComplete="off" placeholder="Home address"
          onChange={(e) => { setInputVal(e.target.value); onChange(e.target.value); setShowDrop(false); }}
          onMouseEnter={() => !disabled && setIsHovering(true)}
          onMouseLeave={() => setIsHovering(false)}
          onFocus={() => { setIsFocused(true); if (suggestions.length) setShowDrop(true); }}
          onBlur={() => setIsFocused(false)}
          style={{
            width: "100%", height: "44px", padding: "10px 14px",
            fontSize: "0.95rem", borderRadius: "12px",
            border: `1px solid ${displayBorder}`,
            background: tokens.fieldBg,
            color: tokens.ink, outline: "none",
            boxSizing: "border-box", fontFamily: BODY,
            transition: "border-color 0.2s ease",
          }}
        />
      </Box>
      {error  && <Typography sx={{ fontSize: "0.75rem", color: "#d32f2f", mt: "3px", ml: "2px" }}>{error}</Typography>}
      {loading && (
        <Box sx={{ display: "flex", alignItems: "center", gap: "6px", mt: "4px", ml: "14px" }}>
          <CircularProgress size={11} />
          <Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>Searching addresses…</Typography>
        </Box>
      )}

      {showDrop && suggestions.length > 0 && (
        <Box sx={{
          position: "absolute", top: "100%", left: 0, right: 0, mt: "4px",
          bgcolor: tokens.cardBg,
          border: `1px solid ${tokens.line}`,
          borderRadius: "12px",
          zIndex: 9999, maxHeight: "220px", overflowY: "auto",
        }}>
          {suggestions.map((addr, idx) => (
            <Box key={idx} onMouseDown={() => { setInputVal(addr); onChange(addr); setShowDrop(false); }}
              sx={{
                px: 2, py: 1.2, cursor: "pointer", fontSize: "0.88rem",
                color: "text.primary",
                borderBottom: `1px solid ${theme.palette.divider}`,
                "&:last-child": { borderBottom: "none" },
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              {addr}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}

// ─── Main Dialog ──────────────────────────────────────────────────────────────
export default function AddPersonDialog({
  open, onClose, onSave, formData, setFormData,
  isEdit = false, personId = null, editingPersonObject = null,
  currentSessionId = null,
  zIndex,
}) {
  const { authFetch, user } = useContext(AuthContext);
  const theme = useTheme();
  const tokens = getTokens(theme.palette.mode === "dark");

  const [errors,           setErrors]           = useState({});
  const [isSubmitting,     setIsSubmitting]      = useState(false);
  const [showLeaderFields, setShowLeaderFields]  = useState(false);
  const [originalFormData, setOriginalFormData]  = useState(null);
  const [peopleReady,      setPeopleReady]       = useState(peopleStore.ready);

  useEffect(() => {
    if (!open) return;

    if (peopleStore.ready && Date.now() - peopleStore.ts < CACHE_DURATION) {
      setPeopleReady(true);
      return;
    }

    if (peopleStore.loading) return;

    const flatCache = Array.isArray(window.globalPeopleCache) ? window.globalPeopleCache : null;
    const objCache  = window.globalPeopleCache?.data;
    const cacheTs   = window.globalCacheTimestamp || window.globalPeopleCache?.timestamp || 0;

    if (flatCache?.length > 0 && Date.now() - cacheTs < CACHE_DURATION) {
      peopleStore.list  = flatCache.map((p) => p.searchText ? p : mapPerson(p)).filter((p) => p.fullName);
      peopleStore.ready = true;
      peopleStore.ts    = cacheTs;
      setPeopleReady(true);
      return;
    }
    if (objCache?.length > 0 && Date.now() - cacheTs < CACHE_DURATION) {
      peopleStore.list  = objCache.map((p) => p.searchText ? p : mapPerson(p)).filter((p) => p.fullName);
      peopleStore.ready = true;
      peopleStore.ts    = cacheTs;
      setPeopleReady(true);
      return;
    }

    peopleStore.loading = true;
    setPeopleReady(false);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    let didCancel = false;

    (async () => {
      try {
        let rawPeople = [];
        const res = await authFetch(`${BASE_URL}/cache/people`, { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          rawPeople = data?.cached_data || data?.results || data?.people || [];
        }
        if (rawPeople.length === 0) {
          const res2 = await authFetch(`${BASE_URL}/people?perPage=500`, { signal: controller.signal });
          if (res2.ok) {
            const d2 = await res2.json();
            rawPeople = d2?.results || d2?.people || [];
          }
        }
        if (rawPeople.length > 0) {
          const mapped = rawPeople.map(mapPerson).filter((p) => p.fullName);
          peopleStore.list  = mapped;
          peopleStore.ready = true;
          peopleStore.ts    = Date.now();
          window.globalPeopleCache    = mapped;
          window.globalCacheTimestamp = Date.now();
        } else {
          peopleStore.ready = true;
          peopleStore.ts    = Date.now();
        }
      } catch (err) {
        if (!controller.signal.aborted) console.error("AddPersonDialog: failed to load people", err);
        peopleStore.ready = true;
        peopleStore.ts    = Date.now();
      } finally {
        clearTimeout(timeoutId);
        peopleStore.loading = false;
        if (!didCancel) setPeopleReady(peopleStore.ready);
      }
    })();

    return () => { didCancel = true; controller.abort(); clearTimeout(timeoutId); };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setIsSubmitting(false);
      setErrors({});
      setShowLeaderFields(false);
      setOriginalFormData(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !isEdit || !editingPersonObject) return;
    const leaders  = extractLeaders(editingPersonObject);
    const src      = editingPersonObject;
    const initData = {
      name:      src.name      || src.Name      || "",
      surname:   src.surname   || src.Surname   || "",
      dob:       (src.dob || src.birthday || src.Birthday || "").replace(/\//g, "-"),
      address:   src.location  || src.address   || src.homeAddress || src.Address || "",
      email:     src.email     || src.Email     || "",
      number:    src.number    || src.phone     || src.Number || src.Phone || "",
      gender:    src.gender    || src.Gender    || "",
      invitedBy: src.invitedBy || src.InvitedBy || "",
      leader1:   leaders.leader1,
      leader12:  leaders.leader12,
      leader144: leaders.leader144,
      stage:     src.stage     || src.Stage     || "Win",
    };
    setFormData(initData);
    setOriginalFormData(initData);
    setShowLeaderFields(true);
  }, [open, isEdit, editingPersonObject]);

  const canEditLeaders = ["leaderat12", "leader", "admin", "manager"]
    .includes(String(user?.role || "").toLowerCase());

  const hasChanges = useMemo(() => {
    if (!isEdit || !originalFormData) return true;
    return Object.keys(originalFormData).some((k) => (formData[k] || "") !== (originalFormData[k] || ""));
  }, [isEdit, formData, originalFormData]);

  const validate = () => {
    const required = ["name", "surname", "dob", "address", "email", "number", "gender", "leader1"];
    const errs = {};
    required.forEach((f) => { if (!formData[f]?.trim()) errs[f] = "This field is required"; });
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const isFormValid = () =>
    ["name", "surname", "dob", "address", "email", "number", "gender", "leader1"]
      .every((f) => formData[f]?.toString().trim() !== "");

  console.log("AddPersonDialog: formData", formData, "errors", errors, "isFormValid", isFormValid(), "hasChanges", hasChanges); 
  const handleSaveClick = async () => {
    if (!validate() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (!isEdit) {
        const norm = (s) => (s || "").toString().trim().toLowerCase();
        const dupFull = `${norm(formData.name)} ${norm(formData.surname)}`.trim();
        const dupEmail = norm(formData.email);
        const dupPhone = digitsOnly(formData.number || "");
        const existingDup = peopleStore.list.find((p) => {
          const pEmail = norm(p.email);
          if (dupEmail && pEmail && dupEmail === pEmail) return true;
          const pFull = p.fullNameLower || `${norm(p.name)} ${norm(p.surname)}`.trim();
          const pPhone = digitsOnly(p.phone || "");
          return dupFull && pFull && dupFull === pFull && dupPhone && pPhone && dupPhone === pPhone;
        });
        if (existingDup) {
          toast.warning(
            `A person with this email or name already exists (${existingDup.fullName || existingDup.email}). Search and select the existing person instead of creating a duplicate.`,
          );
          return;
        }
      }

      const normalizedLeaders = normalizeLeaderChain({
        leader1: formData.leader1,
        leader12: formData.leader12,
        leader144: formData.leader144,
      });
      console.log("NEW PERSON PAYLOAD", normalizedLeaders, editingPersonObject);
      const payload = {
        _id: personId,
        person_id:editingPersonObject?.person_id,
        invitedBy: formData.invitedBy || "",
        invitedById: formData.invitedById || "",
        name: formData.name, surname: formData.surname,
        gender: formData.gender, email: formData.email,
        number: formData.number, phone: formData.number,
        dob: formData.dob ? formData.dob.replace(/-/g, "/") : "",
        address: formData.address,
        leaders: [
          normalizedLeaders.leader1,
          normalizedLeaders.leader12,
          normalizedLeaders.leader144,
          "",
        ],
        leader1: normalizedLeaders.leader1,
        leader1Id: formData.leader1Id || "",
        leader12: normalizedLeaders.leader12,
        leader12Id: formData.leader12Id || "",
        leader144: normalizedLeaders.leader144,
        leader144Id: formData.leader144Id || "",
        // leaderId is what your backend's create_person endpoint checks first
        leaderId: formData.leader1Id || formData.invitedById || "",
        stage: formData.stage || "Win",
      };
      console.log('NEW PERSON PAYLOAD', payload,formData);

      if (isEdit && personId) {
        const response = await authFetch(`${BASE_URL}/people/${personId}`, { method: "PATCH", body: JSON.stringify(payload) });
        if (response.ok) {
          const data = await response.json();
          onSave({
            _id: personId,
            name: data.person?.Name || payload.name,
            surname: data.person?.Surname || payload.surname,
            email: data.person?.Email || payload.email,
            number: data.person?.Number || payload.number,
            phone: data.person?.Number || payload.number,
            gender: data.person?.Gender || payload.gender,
            address: data.person?.Address || payload.address,
            birthday: data.person?.Birthday || payload.dob,
            invitedBy: data.person?.InvitedBy || payload.invitedBy,
            leader1: data.person?.["Leader @1"] ?? formData.leader1 ?? "",
            leader12: data.person?.["Leader @12"] ?? formData.leader12 ?? "",
            leader144: data.person?.["Leader @144"] ?? formData.leader144 ?? "",
            stage: data.person?.Stage || payload.stage || "Win",
            fullName: `${payload.name} ${payload.surname}`.trim(),
            __updatedNewPerson: true,
          });
        } else {
          const err = await response.json().catch(() => ({}));
          throw new Error(err.detail || `Update failed (${response.status})`);
        }
      } else {
        const response = await authFetch(`${BASE_URL}/people`, { method: "POST", body: JSON.stringify(payload) });
        if (response.ok) {
          const data = await response.json();
          const created = data.person || data;
          peopleStore.ready = false;

          if (currentSessionId) {
            try {
              const generatedPersonId = created?._id || created?.id || created?.person_id || "";
              const newPersonConsolidation = {
                person_name: payload.name,
                person_surname: payload.surname,
                person_email: payload.email,
                person_phone: payload.number,
                person_id: generatedPersonId,
                decision_type: "first_time",
                decision_date: new Date().toISOString().split("T")[0],
                assigned_to: normalizedLeaders.leader1 || payload.leader1 || "",
                assigned_to_email: "",
                leaders: [normalizedLeaders.leader1, normalizedLeaders.leader12, normalizedLeaders.leader144].filter(Boolean),
                event_id: "" ,
                source: "service_consolidation",
                session_id: currentSessionId,
                notes: "New person added during registration",
                task_type: "New person",
                event_leader_name: user?.name ? `${user.name} ${user.surname || ""}`.trim() : "",
                event_leader_email: user?.email || "",
              };
              await authFetch(`${BASE_URL}/consolidations`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newPersonConsolidation),
              });
            } catch (consolidationErr) {
              console.warn("New-person consolidation creation failed:", consolidationErr);
            }
          }

          onSave({
            ...data,
            person: {
              ...created,
              leader1:   created["Leader @1"]   || created.leader1   || "",
              leader12:  created["Leader @12"]  || created.leader12  || "",
              leader144: created["Leader @144"] || created.leader144 || "",
            },
          });
        } else {
          const err = await response.json().catch(() => ({}));
          throw new Error(err.detail || `Save failed (${response.status})`);
        }
      }

      if (!isEdit) setFormData(initialFormState);
      onClose();
    } catch (err) {
      toast.error(`Error: ${err.message || "An error occurred"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (isSubmitting) return;
    if (!isEdit) setFormData(initialFormState);
    onClose();
  };

  const renderTextField = (name, label, options = {}) => {
    const { select, selectOptions, type } = options;
    const currentValue = formData[name] || "";
    const onChange = (e) => {
      let val = e.target.value;
      if (name === "name" || name === "surname") val = capitaliseWords(val);
      if (name === "number") val = digitsOnly(val);
      setFormData((p) => ({ ...p, [name]: val }));
      setErrors((p) => ({ ...p, [name]: "" }));
    };
    const required = !!options.required;
    return (
      <Box sx={{ mb: 1.5 }}>
        <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>
          {label}{required ? " *" : ""}
        </Typography>
        <TextField
          fullWidth name={name}
          type={type || "text"} select={select} disabled={isSubmitting}
          value={currentValue} onChange={onChange}
          error={!!errors[name]} helperText={errors[name] || " "}
          InputLabelProps={{ shrink: type === "date" || Boolean(currentValue) }}
          inputProps={name === "number" ? { inputMode: "tel" } : undefined}
          sx={uniformInputSx(tokens)}
        >
          {select && selectOptions.map((opt) => (
            <MenuItem key={opt} value={opt} sx={{ fontSize: "0.95rem" }}>{opt}</MenuItem>
          ))}
        </TextField>
      </Box>
    );
  };

  return (
    <Dialog
      open={open} onClose={handleClose} maxWidth="md" fullWidth
      disableEscapeKeyDown={isSubmitting}
      sx={zIndex ? { zIndex } : undefined}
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
      <DialogTitle sx={{ p: "16px 20px", borderBottom: `1px solid ${tokens.line}` }}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
          <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "1.25rem" }}>
            {isEdit ? "Update person" : "Add new person"}
          </Typography>
          {!peopleReady && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: tokens.mute }}>
              <CircularProgress size={16} sx={{ color: tokens.mute }} />
              <Typography sx={{ fontFamily: BODY, fontSize: "0.75rem", color: tokens.mute }}>Loading people…</Typography>
            </Box>
          )}
        </Box>
         <Typography sx={{ mr: "auto", fontSize: "0.8125rem", color: tokens.mute, fontFamily: BODY }}>
          {isEdit && !hasChanges ? "Change something to enable Update" : "Fill in every field marked *"}
        </Typography>
      </DialogTitle>

      <DialogContent sx={{ p: "8px 20px 16px", overflowY: "auto" }}>
        {Object.keys(errors).length > 0 && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: "12px" }} onClose={() => setErrors({})}>
            Please fill in all required fields
          </Alert>
        )}

        <Grid container spacing={2} sx={{ mt: 0 }}>
          <Grid item xs={12} md={6}>
            <Box sx={{ mb: 0.5 }}>
              <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>About</Typography>
            </Box>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                {renderTextField("name", "First name", { required: true })}
              </Grid>
              <Grid item xs={12} sm={6}>
                {renderTextField("surname", "Last name", { required: true })}
              </Grid>
              <Grid item xs={12} sm={6}>
                {renderTextField("dob", "Date of birth", { type: "date", required: true })}
              </Grid>
              <Grid item xs={12} sm={6}>
                {renderTextField("gender", "Gender", { select: true, selectOptions: ["Male", "Female"], required: true })}
              </Grid>
            </Grid>
          </Grid>

          <Grid item xs={12} md={6}>
            <Box sx={{ mb: 0.5 }}>
              <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Contact</Typography>
            </Box>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                {renderTextField("email", "Email address", { type: "email", required: true })}
              </Grid>
              <Grid item xs={12} sm={6}>
                {renderTextField("number", "Phone number", { required: true })}
              </Grid>
              <Grid item xs={12}>
                <Box sx={{ mb: 1.5 }}>
                  <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Home address *</Typography>
                  <AddressSearchField
                    value={formData.address}
                    onChange={(val) => { setFormData((p) => ({ ...p, address: val })); setErrors((p) => ({ ...p, address: "" })); }}
                    error={errors.address}
                    disabled={isSubmitting}
                  />
                </Box>
              </Grid>
            </Grid>
          </Grid>

          <Grid item xs={12} md={6}>
            <Box sx={{ mb: 0.5 }}>
              <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Church</Typography>
            </Box>
            <Box sx={{ mb: 1.5 }}>
              <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Invited by</Typography>
              <PeopleSearchField
                label="Invited by"
                value={formData.invitedBy}
                onChange={(val, person) => {
                  setFormData((p) => {
                    console.log("Invited by changed:", val, person);
                    const update = { ...p, invitedBy: val };
                    if (person) {
                      update.invitedById = person._id || "";

                      const ancestors = [
                        { name: person.leader1, id: person.leader1Id },
                        { name: person.leader12, id: person.leader12Id },
                        { name: person.leader144, id: person.leader144Id },
                      ].filter((a) => a.name && a.name.trim());

                      const inviterName = person.fullName?.trim();
                      const inviterId = person._id || "";
                      if (
                        inviterName &&
                        ancestors.length < 3 &&
                        ancestors[ancestors.length - 1]?.name !== inviterName
                      ) {
                        ancestors.push({ name: inviterName, id: inviterId });
                      }

                      const seen = new Set();
                      const uniqueAncestors = ancestors.filter((a) => {
                        if (seen.has(a.name)) return false;
                        seen.add(a.name);
                        return true;
                      });

                      update.leader1 = uniqueAncestors[0]?.name || "";
                      update.leader1Id = uniqueAncestors[0]?.id || "";
                      update.leader12 = uniqueAncestors[1]?.name || "";
                      update.leader12Id = uniqueAncestors[1]?.id || "";
                      update.leader144 = uniqueAncestors[2]?.name || "";
                      update.leader144Id = uniqueAncestors[2]?.id || "";
                      update.invitedById = person.person_id || "";
                    } else {
                      update.invitedById = "";
                      update.leader1 = "";
                      update.leader1Id = "";
                      update.leader12 = "";
                      update.leader12Id = "";
                      update.leader144 = "";
                      update.leader144Id = "";
                    }
                    return update;
                  });
                  setErrors((p) => ({ ...p, invitedBy: "", leader1: "", leader12: "", leader144: "" }));
                }}
                disabled={isSubmitting}
                error={errors.invitedBy}
              />
            </Box>
          </Grid>

          <Grid item xs={12} md={6}>
            <Box sx={{ mb: 0.5 }}>
              <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Leadership</Typography>
              <Typography sx={{ fontSize: "0.75rem", color: tokens.mute, mb: 1 }}>Filled in from who invited them</Typography>
            </Box>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={4}>
                <Box sx={{ mb: 1.5 }}>
                  <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Leader @1 *</Typography>
                  <PeopleSearchField
                    label="Leader @1"
                    value={formData.leader1}
                    onChange={(val, person) => {
                      setFormData((p) => ({ ...p, leader1: val, leader1Id: person?.person_id || "" }));
                      setErrors((p) => ({ ...p, leader1: "" }));
                    }}
                    disabled={isSubmitting || !canEditLeaders}
                    error={errors.leader1}
                    required
                  />
                </Box>
              </Grid>
              <Grid item xs={12} sm={4}>
                <Box sx={{ mb: 1.5 }}>
                  <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Leader @12</Typography>
                  <PeopleSearchField
                    label="Leader @12"
                    value={formData.leader12}
                    onChange={(val, person) =>
                      setFormData((p) => ({ ...p, leader12: val, leader12Id: person?.person_id || "" }))
                    }
                    disabled={isSubmitting || !canEditLeaders}
                  />
                </Box>
              </Grid>
              <Grid item xs={12} sm={4}>
                <Box sx={{ mb: 1.5 }}>
                  <Typography sx={{ fontFamily: DISPLAY, fontWeight: 800, color: tokens.ink, fontSize: "0.95rem", mb: 0.75 }}>Leader @144</Typography>
                  <PeopleSearchField 
                    label="Leader @144"
                    value={formData.leader144}
                    onChange={(val, person) => {
                      setFormData((p) => ({ ...p, leader144: val, leader144Id: person?._id || "" }))
                    }
                    }
                    disabled={isSubmitting || !canEditLeaders}
                  />
                </Box>
              </Grid>
            </Grid>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ p: "12px 20px", borderTop: `1px solid ${tokens.line}`, gap: 1 }}>
       
        <Button onClick={handleClose} disabled={isSubmitting} sx={{ ...outlinedBtnSx(tokens), minWidth: 96 }}>
          Cancel
        </Button>
        <LoadingButton
          onClick={handleSaveClick}
          variant="contained"
          loading={isSubmitting}
          disabled={!isFormValid() || (isEdit && !hasChanges)}
          sx={{ ...primaryBtnSx(tokens), minWidth: 100 }}
        >
          {isEdit ? "Update" : "Save"}
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
}