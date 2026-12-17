import {
  useState,
  useEffect,
  useContext,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { toast } from "react-toastify";
import {
  shouldSyncServiceCheckIn,
  presetHeadcountValue,
  resolveDownloadHeadcount,
  numericFieldSum,
  computeTicketSubtotals,
  pickDownloadPeople,
} from "../utils/attendanceLogic";
import {
  ArrowLeft,
  UserPlus,
  Search,
  ChevronDown,
  X,
  Menu,
  User,
} from "lucide-react";
import {
  CircularProgress,
  Box,
  IconButton,
  Skeleton,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import DownloadIcon from "@mui/icons-material/Download";
import EventBusyIcon from "@mui/icons-material/EventBusy";
import FactCheckIcon from "@mui/icons-material/FactCheck";
import GroupsIcon from "@mui/icons-material/Groups";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import PeopleAltIcon from "@mui/icons-material/PeopleAlt";
import SaveIcon from "@mui/icons-material/Save";
import { useTheme } from "@mui/material/styles";
import { AuthContext } from "../contexts/AuthContext";
import { useOrgConfig } from "../contexts/OrgConfigContext";
import AddPersonDialog from "../components/AddPersonDialog";
import {
  findTaskPerson,
  getTaskPeopleDirectory,
  resolveLeaderForTask,
} from "../utils/taskAssignment";

const GEOAPIFY_API_KEY = import.meta.env.VITE_GEOAPIFY_API_KEY;
const GEOAPIFY_COUNTRY_CODE = (
  import.meta.env.VITE_GEOAPIFY_COUNTRY_CODE || "za"
).toLowerCase();

// Backend records sometimes carry the literal strings "null"/"undefined"
// instead of an empty leader value. Treat those (and blanks) as missing.
const NULL_LEADER_VALUES = new Set(["null", "undefined"]);

const isMissingLeader = (value) => {
  if (value == null) return true;
  const text = String(value).trim();
  return !text || NULL_LEADER_VALUES.has(text.toLowerCase());
};

const displayLeader = (value, fallback = "-") =>
  isMissingLeader(value) ? fallback : String(value).trim();

const EMPTY_ADD_PERSON_FORM = {
  name: "",
  surname: "",
  dob: "",
  address: "",
  email: "",
  number: "",
  gender: "",
  invitedBy: "",
  invitedById: "",
  leader1: "",
  leader1Id: "",
  leader12: "",
  leader12Id: "",
  leader144: "",
  leader144Id: "",
  stage: "Win",
};

const AddPersonToEvents = ({ isOpen, onClose, onPersonAdded }) => {
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === "dark";
  console.log("AddPersonToEvents - isDarkMode:", isDarkMode);
  const { authFetch } = useContext(AuthContext);

  const [formData, setFormData] = useState({
    invitedBy: "",
    name: "",
    surname: "",
    gender: "",
    email: "",
    mobile: "",
    dob: "",
    address: "",
  });

  const [peopleList, setPeopleList] = useState([]);
  const [isLoadingPeople, setIsLoadingPeople] = useState(false);
  const [inviterSearchInput, setInviterSearchInput] = useState("");
  const [showInviterDropdown, setShowInviterDropdown] = useState(false);
  const [showLeaderModal, setShowLeaderModal] = useState(false);
  const [, setTouched] = useState({});
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [autoFilledLeaders, setAutoFilledLeaders] = useState({
    leader1: "",
    leader12: "",
    leader144: "",
  });
  const [addressOptions, setAddressOptions] = useState([]);
  const [addressLoading, setAddressLoading] = useState(false);
  const [addressError, setAddressError] = useState("");
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [showAddressDropdown, setShowAddressDropdown] = useState(false);
  const [biasLonLat, setBiasLonLat] = useState(null);

  useEffect(() => {
    if (!navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBiasLonLat({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
      },
      () => {
        setBiasLonLat(null);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    if (!GEOAPIFY_API_KEY) {
      setAddressError(
        "Geoapify API key is missing. Add VITE_GEOAPIFY_API_KEY in your .env file.",
      );
      return;
    }
    const query = (formData.address || "").trim();
    if (query.length < 3) {
      setAddressOptions([]);
      setAddressError("");
      return;
    }

    let isActive = true;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setAddressLoading(true);
        setAddressError("");

        const biasParam = biasLonLat
          ? `&bias=proximity:${encodeURIComponent(
              biasLonLat.lon,
            )},${encodeURIComponent(biasLonLat.lat)}`
          : "";

        const url =
          `https://api.geoapify.com/v1/geocode/autocomplete` +
          `?text=${encodeURIComponent(query)}` +
          `&limit=10` +
          `&lang=en` +
          `&filter=countrycode:${encodeURIComponent(GEOAPIFY_COUNTRY_CODE)}` +
          biasParam +
          `&format=json` +
          `&apiKey=${encodeURIComponent(GEOAPIFY_API_KEY)}`;

        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error("Address lookup failed");

        const data = await res.json();
        if (!isActive) return;

        const results = Array.isArray(data?.results) ? data.results : [];

        const mapped = results
          .map((r) => ({
            label: r.formatted || "",
            formatted: r.formatted || "",
            suburb: r.suburb || "",
            city: r.city || r.town || r.village || "",
            state: r.state || "",
            postcode: r.postcode || "",
            lat: r.lat,
            lon: r.lon,
          }))
          .filter((x) => x.label);

        setAddressOptions(mapped);
      } catch (e) {
        if (e?.name === "AbortError") return;
        setAddressError(
          "Could not load address suggestions. Please type manually.",
        );
        setAddressOptions([]);
      } finally {
        if (isActive) setAddressLoading(false);
      }
    }, 350);

    return () => {
      isActive = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [isOpen, formData.address, biasLonLat]);

  const handleAddressInputChange = (value) => {
    setFormData((prev) => ({ ...prev, address: value }));
    setSelectedAddress(null);
    setShowAddressDropdown(true);
  };
  const handleAddressSelect = (option) => {
    const formatted = option?.formatted || option?.label || "";
    setSelectedAddress(option || null);
    setFormData((prev) => ({ ...prev, address: formatted }));
    setShowAddressDropdown(false);
  };

  const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "";

  const isFetchingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;

    const mapPerson = (raw) => {
      const name = (raw.Name || raw.name || "").toString().trim();
      const surname = (raw.Surname || raw.surname || "").toString().trim();
      return {
        id: (raw._id || raw.id || "").toString(),
        fullName: `${name} ${surname}`.trim(),
        email: (raw.Email || raw.email || "").toString().trim(),
        phone: (raw.Number || raw.Phone || raw.phone || "").toString().trim(),
        leader1: raw["Leader @1"] || raw.leader1 || "",
        leader12: raw["Leader @12"] || raw.leader12 || "",
        leader144: raw["Leader @144"] || raw.leader144 || "",
        leader1728: raw["Leader @1728"] || raw.leader1728 || "",
        fullNameLower: `${name} ${surname}`.toLowerCase().trim(),
        searchText:
          `${name} ${surname} ${raw.Email || raw.email || ""} ${raw.Number || raw.Phone || raw.phone || ""}`.toLowerCase(),
      };
    };

    // Use cache if valid — same check as DailyTasks
    const now = Date.now();
    const CACHE_DURATION = 30 * 60 * 1000;
    if (
      Array.isArray(window.globalPeopleCache) &&
      window.globalPeopleCache.length > 0 &&
      window.globalCacheTimestamp &&
      now - window.globalCacheTimestamp < CACHE_DURATION
    ) {
      // Remap cache entries to ensure all fields exist
      const remapped = window.globalPeopleCache.map((p) =>
        p.searchText ? p : mapPerson(p),
      );
      setPeopleList(remapped);
      return;
    }

    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setIsLoadingPeople(true);

    (async () => {
      try {
        const res = await authFetch(`${BACKEND_URL}/cache/people`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const rawPeople = data?.cached_data || [];

        if (rawPeople.length > 0) {
          const mapped = rawPeople.map(mapPerson);
          window.globalPeopleCache = mapped;
          window.globalCacheTimestamp = Date.now();
          setPeopleList(mapped);
        }
      } catch (err) {
        console.error("AddPersonToEvents: failed to load people", err);
      } finally {
        isFetchingRef.current = false;
        setIsLoadingPeople(false);
      }
    })();
  }, [isOpen]);

  const peopleOptions = useMemo(() => peopleList, [peopleList]);

  const filteredInviterResults = useMemo(() => {
    if (!inviterSearchInput.trim()) return [];
    const term = inviterSearchInput.toLowerCase().trim();
    return peopleList
      .filter((p) => (p.searchText || "").includes(term))
      .slice(0, 50);
  }, [inviterSearchInput, peopleList]);

  const handleInviterSelect = (person) => {
    console.log("Selected inviter:", person.fullName);

    setFormData((prev) => ({ ...prev, invitedBy: person.fullName }));
    setInviterSearchInput(person.fullName);
    setShowInviterDropdown(false);
    setTouched((prev) => ({ ...prev, invitedBy: true }));

    // Leader fields must be set manually — no auto-fill
    setAutoFilledLeaders({
      leader1: "",
      leader12: "",
      leader144: "",
    });
  };

  const handleInviterInputChange = (value) => {
    setInviterSearchInput(value);
    setShowInviterDropdown(true);
    setTouched((prev) => ({ ...prev, invitedBy: true }));

    if (value.trim() === "") {
      setFormData((prev) => ({ ...prev, invitedBy: "" }));
      setAutoFilledLeaders({
        leader1: "",
        leader12: "",
        leader144: "",
      });
    }
  };

  const handleSubmit = async (finalLeaderInfo) => {
    try {
      const norm = (s) => (s || "").toString().trim().toLowerCase();
      const dupFull = `${norm(formData.name)} ${norm(formData.surname)}`.trim();
      const dupEmail = norm(formData.email);
      const dupPhone = norm(formData.mobile || "").replace(/[^\d+]/g, "");
      const existingDup = (peopleList || []).find((p) => {
        const pEmail = norm(p.email);
        if (dupEmail && pEmail && dupEmail === pEmail) return true;
        const pFull = norm(`${p.name || ""} ${p.surname || ""}`.trim());
        const pPhone = norm(p.phone || "").replace(/[^\d+]/g, "");
        return dupFull && pFull && dupFull === pFull && dupPhone && pPhone && dupPhone === pPhone;
      });
      if (existingDup) {
        toast.error(
          `A person with this info already exists (${existingDup.email || existingDup.Email || existingDup.fullName || ""}). Search and select them instead of creating a duplicate.`,
        );
        return;
      }

      const payload = {
        invitedBy: formData.invitedBy,
        name: formData.name,
        surname: formData.surname,
        gender: formData.gender,
        email: formData.email,
        number: formData.mobile,
        dob: formData.dob,
        address: formData.address,
        leaders: [
          finalLeaderInfo.leader1 || "",
          finalLeaderInfo.leader12 || "",
          finalLeaderInfo.leader144 || "",
          finalLeaderInfo.leader1728 || "",
        ].filter((leader) => leader.trim() !== ""),
        stage: "Win",
      };

      console.log("Submitting new person:", payload);
      const response = await authFetch(`${BACKEND_URL}/people`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Failed to create person");
      }

      const result = await response.json();
      console.log("Person created:", result);
      toast.success("Person created successfully!");

      await authFetch(`${BACKEND_URL}/cache/people/refresh`, {
        method: "POST",
      });
      handleClose();
      if (typeof onPersonAdded === "function") {
        await onPersonAdded(result);
      }
    } catch (error) {
      console.error("Error creating person:", error);
      toast.error(`Error: ${error.message}`);
    }
  };

  const isFieldEmpty = (fieldName) => {
    const value =
      fieldName === "invitedBy" ? inviterSearchInput : formData[fieldName];
    return !value || value.trim() === "";
  };

  const showError = (fieldName) => {
    return attemptedSubmit && isFieldEmpty(fieldName);
  };

  const validateForm = () => {
    setAttemptedSubmit(true);
    const requiredFields = {
      name: formData.name?.trim(),
      surname: formData.surname?.trim(),
      email: formData.email?.trim(),
      mobile: formData.mobile?.trim(),
      dob: formData.dob?.trim(),
      address: formData.address?.trim(),
      invitedBy: formData.invitedBy?.trim(),
    };

    const missingFields = Object.keys(requiredFields).filter(
      (key) => !requiredFields[key],
    );

    if (missingFields.length > 0) {
      toast.error(
        `Please fill in all required fields: ${missingFields.join(", ")}`,
      );
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email)) {
      toast.error("Please enter a valid email address");
      return false;
    }

    return true;
  };

  const handleNext = () => {
    if (validateForm()) {
      setShowLeaderModal(true);
    }
  };

  const handleClose = () => {
    setFormData({
      invitedBy: "",
      name: "",
      surname: "",
      gender: "",
      email: "",
      mobile: "",
      dob: "",
      address: "",
    });
    setInviterSearchInput("");
    setPeopleList([]);
    setShowInviterDropdown(false);
    setShowLeaderModal(false);
    setAttemptedSubmit(false);
    setTouched({});
    setAutoFilledLeaders({
      leader1: "",
      leader12: "",
      leader144: "",
    });
    onClose();
  };

  if (!isOpen) return null;

  const styles = {
    overlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: "rgba(0,0,0,0.5)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 10000,
      padding: "10px",
    },
    modal: {
      background: theme.palette.background.paper,
      borderRadius: "12px",
      width: "100%",
      maxWidth: "600px",
      maxHeight: "90vh",
      overflowY: "auto",
      padding: "20px",
      color: theme.palette.text.primary,
    },
    title: {
      fontSize: "clamp(20px, 4vw, 24px)",
      fontWeight: "600",
      marginBottom: "20px",
      color: theme.palette.text.primary,
      textAlign: "center",
    },
    form: {
      display: "flex",
      flexDirection: "column",
      gap: "16px",
    },
    inputGroup: {
      display: "flex",
      flexDirection: "column",
      gap: "6px",
      position: "relative",
    },
    label: {
      fontSize: "14px",
      fontWeight: "500",
      color: theme.palette.text.primary,
      display: "flex",
      alignItems: "center",
      gap: "8px",
    },
    required: {
      color: "#dc3545",
      fontSize: "12px",
      fontWeight: "600",
    },
    input: {
      padding: "12px",
      fontSize: "16px",
      borderRadius: "8px",
      border: `1px solid ${theme.palette.divider}`,
      outline: "none",
      width: "100%",
      boxSizing: "border-box",
      backgroundColor: theme.palette.background.paper,
      color: theme.palette.text.primary,
      transition: "background-color 5000s ease-in-out 0s",
    },
    inputError: {
      padding: "12px",
      fontSize: "16px",
      borderRadius: "8px",
      border: "2px solid #dc3545",
      outline: "none",
      width: "100%",
      boxSizing: "border-box",
      backgroundColor: theme.palette.background.paper,
      color: theme.palette.text.primary,
      transition: "background-color 5000s ease-in-out 0s",
    },
    dropdown: {
      position: "absolute",
      top: "100%",
      left: 0,
      right: 0,
      marginTop: "4px",
      background: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: "8px",
      boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
      zIndex: 1000,
      maxHeight: "250px",
      overflowY: "auto",
    },
    dropdownItem: {
      padding: "12px",
      cursor: "pointer",
      borderBottom: `1px solid ${theme.palette.divider}`,
      transition: "background 0.2s",
      color: theme.palette.text.primary,
      background: theme.palette.background.paper,
    },
    dropdownEmpty: {
      padding: "12px",
      color: theme.palette.text.secondary,
      textAlign: "center",
      fontSize: "14px",
      background: theme.palette.background.paper,
    },
    loadingItem: {
      padding: "12px",
      color: theme.palette.text.secondary,
      textAlign: "center",
      fontSize: "14px",
      background: theme.palette.background.paper,
    },
    radioGroup: {
      display: "flex",
      gap: "20px",
      alignItems: "center",
      flexWrap: "wrap",
    },
    radioLabel: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      cursor: "pointer",
      color: theme.palette.text.primary,
    },
    buttonGroup: {
      display: "flex",
      gap: "12px",
      marginTop: "24px",
      flexWrap: "wrap",
    },
    closeBtn: {
      flex: "1 1 120px",
      background: "transparent",
      border: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.primary,
      padding: "12px 16px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "16px",
      fontWeight: "500",
      minWidth: "120px",
      transition: "all 0.2s ease",
    },
    nextBtn: {
      flex: "1 1 120px",
      background: theme.palette.primary.main,
      color: "#fff",
      border: "none",
      padding: "12px 16px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "16px",
      fontWeight: "500",
      minWidth: "120px",
      transition: "all 0.2s ease",
    },
  };

  return (
    <>
      <div style={styles.overlay}>
        <div style={styles.modal}>
          <h2 style={styles.title}>Create New Person</h2>
          <form style={styles.form} onSubmit={(e) => e.preventDefault()}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "20px",
                marginBottom: "20px",
                borderBottom: `1px solid ${theme.palette.divider}`,
                paddingBottom: "10px",
              }}
            >
              <div
                style={{
                  fontWeight: "600",
                  color: theme.palette.text.secondary,
                }}
              >
                NEW PERSON INFO
              </div>
              <div
                style={{
                  fontWeight: "600",
                  color: theme.palette.text.secondary,
                }}
              >
                LEADER INFO
              </div>
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>
                Invited By
                {showError("invitedBy") && (
                  <span style={styles.required}>Required</span>
                )}
              </label>
              <input
                type="text"
                value={inviterSearchInput}
                onChange={(e) => handleInviterInputChange(e.target.value)}
                onFocus={() => {
                  setShowInviterDropdown(true);
                }}
                onBlur={() => {
                  setTimeout(() => {
                    setShowInviterDropdown(false);
                  }, 200);
                  setTouched((prev) => ({ ...prev, invitedBy: true }));
                }}
                style={
                  showError("invitedBy") ? styles.inputError : styles.input
                }
                placeholder={
                  isLoadingPeople
                    ? "Loading people..."
                    : "Type to search all people..."
                }
                autoComplete="off"
                disabled={isLoadingPeople}
              />

              {showInviterDropdown && (
                <div style={styles.dropdown}>
                  {isLoadingPeople ? (
                    <div style={styles.loadingItem}>Loading people data...</div>
                  ) : filteredInviterResults.length > 0 ? (
                    filteredInviterResults.map((person) => (
                      <div
                        key={person.id}
                        style={styles.dropdownItem}
                        onClick={() => handleInviterSelect(person)}
                        onMouseEnter={(e) =>
                          (e.target.style.background =
                            theme.palette.action.hover)
                        }
                        onMouseLeave={(e) =>
                          (e.target.style.background =
                            theme.palette.background.paper)
                        }
                      >
                        <div style={{ fontWeight: "500", marginBottom: "4px" }}>
                          {person.fullName}
                        </div>
                        <div
                          style={{
                            fontSize: "12px",
                            color: theme.palette.text.secondary,
                          }}
                        >
                          {person.email || person.phone || "No contact info"}
                          {!isMissingLeader(person.leader1) && (
                            <div style={{ marginTop: "2px", fontSize: "11px" }}>
                              L@1: {displayLeader(person.leader1)}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  ) : inviterSearchInput.trim() === "" ? (
                    <div style={styles.dropdownEmpty}>
                      {peopleOptions.length > 0
                        ? "Start typing to search people..."
                        : "No people data available"}
                    </div>
                  ) : (
                    <div style={styles.dropdownEmpty}>
                      No matches found for "{inviterSearchInput}"
                    </div>
                  )}
                </div>
              )}

              {isLoadingPeople && (
                <div
                  style={{
                    fontSize: "12px",
                    color: theme.palette.text.secondary,
                    marginTop: "4px",
                  }}
                >
                  Loading people data...
                </div>
              )}
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>
                Name
                {showError("name") && (
                  <span style={styles.required}>Required</span>
                )}
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                style={showError("name") ? styles.inputError : styles.input}
              />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>
                Surname
                {showError("surname") && (
                  <span style={styles.required}>Required</span>
                )}
              </label>
              <input
                type="text"
                value={formData.surname}
                onChange={(e) =>
                  setFormData({ ...formData, surname: e.target.value })
                }
                onBlur={() =>
                  setTouched((prev) => ({ ...prev, surname: true }))
                }
                style={showError("surname") ? styles.inputError : styles.input}
              />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>Gender</label>
              <div style={styles.radioGroup}>
                <label style={styles.radioLabel}>
                  <input
                    type="radio"
                    name="gender"
                    value="Male"
                    checked={formData.gender === "Male"}
                    onChange={(e) =>
                      setFormData({ ...formData, gender: e.target.value })
                    }
                  />
                  Male
                </label>
                <label style={styles.radioLabel}>
                  <input
                    type="radio"
                    name="gender"
                    value="Female"
                    checked={formData.gender === "Female"}
                    onChange={(e) =>
                      setFormData({ ...formData, gender: e.target.value })
                    }
                  />
                  Female
                </label>
              </div>
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>
                Email Address
                {showError("email") && (
                  <span style={styles.required}>Required</span>
                )}
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                style={showError("email") ? styles.inputError : styles.input}
              />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>
                Mobile Number
                {showError("mobile") && (
                  <span style={styles.required}>Required</span>
                )}
              </label>
              <input
                type="tel"
                value={formData.mobile}
                maxLength={10}
                onChange={(e) =>
                  setFormData({ ...formData, mobile: e.target.value })
                }
                onBlur={() => setTouched((prev) => ({ ...prev, mobile: true }))}
                style={showError("mobile") ? styles.inputError : styles.input}
              />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>
                Date Of Birth
                {showError("dob") && (
                  <span style={styles.required}>Required</span>
                )}
              </label>
              <input
                type="date"
                value={formData.dob}
                onChange={(e) =>
                  setFormData({ ...formData, dob: e.target.value })
                }
                onBlur={() => setTouched((prev) => ({ ...prev, dob: true }))}
                style={showError("dob") ? styles.inputError : styles.input}
              />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>
                Home Address{" "}
                {showError("address") && (
                  <span style={styles.required}>Required</span>
                )}
              </label>

              <input
                type="text"
                value={formData.address}
                onChange={(e) => handleAddressInputChange(e.target.value)}
                onFocus={() => setShowAddressDropdown(true)}
                onBlur={() => {
                  setTimeout(() => setShowAddressDropdown(false), 200);
                  setTouched((prev) => ({ ...prev, address: true }));
                }}
                style={showError("address") ? styles.inputError : styles.input}
                placeholder={
                  GEOAPIFY_API_KEY
                    ? "Start typing your address..."
                    : "Missing Geoapify API key. Add VITE_GEOAPIFY_API_KEY in your .env."
                }
                autoComplete="off"
              />

              {showAddressDropdown &&
                (addressLoading ||
                  addressOptions.length > 0 ||
                  addressError) && (
                  <div style={styles.dropdown}>
                    {addressLoading ? (
                      <div style={styles.loadingItem}>
                        Searching addresses...
                      </div>
                    ) : addressOptions.length > 0 ? (
                      addressOptions.map((opt) => (
                        <div
                          key={`${opt.lon ?? ""}-${opt.lat ?? ""}-${opt.label}`}
                          style={styles.dropdownItem}
                          onClick={() => handleAddressSelect(opt)}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background =
                              theme.palette.action.hover)
                          }
                          onMouseLeave={(e) =>
                            (e.currentTarget.style.background =
                              theme.palette.background.paper)
                          }
                        >
                          <div
                            style={{ fontWeight: "500", marginBottom: "4px" }}
                          >
                            {opt.label}
                          </div>
                          {(opt.suburb ||
                            opt.city ||
                            opt.state ||
                            opt.postcode) && (
                            <div
                              style={{
                                fontSize: "12px",
                                color: theme.palette.text.secondary,
                              }}
                            >
                              {[opt.suburb, opt.city, opt.state, opt.postcode]
                                .filter(Boolean)
                                .join(" • ")}
                            </div>
                          )}
                        </div>
                      ))
                    ) : addressError ? (
                      <div style={styles.dropdownEmpty}>{addressError}</div>
                    ) : formData.address.trim().length < 3 ? (
                      <div style={styles.dropdownEmpty}>
                        Type at least 3 characters...
                      </div>
                    ) : (
                      <div style={styles.dropdownEmpty}>
                        No address matches found.
                      </div>
                    )}
                  </div>
                )}

              {selectedAddress?.lat && selectedAddress?.lon && (
                <div style={styles.hint}>
                  Selected:{" "}
                  {selectedAddress.city || selectedAddress.suburb || "Location"}{" "}
                  • {selectedAddress.state || "SA"}
                </div>
              )}
            </div>

            <div style={styles.buttonGroup}>
              <button
                type="button"
                style={styles.closeBtn}
                onClick={handleClose}
                disabled={isLoadingPeople}
                onMouseEnter={(e) =>
                  (e.target.style.background = theme.palette.action.hover)
                }
                onMouseLeave={(e) =>
                  (e.target.style.background = theme.palette.background.paper)
                }
              >
                CANCEL
              </button>
              <button
                type="button"
                style={styles.nextBtn}
                onClick={handleNext}
                disabled={isLoadingPeople}
                onMouseEnter={(e) =>
                  (e.target.style.background = theme.palette.primary.dark)
                }
                onMouseLeave={(e) =>
                  (e.target.style.background = theme.palette.primary.main)
                }
              >
                NEXT
              </button>
            </div>
          </form>
        </div>
      </div>
      {showLeaderModal && (
        <LeaderSelectionModal
          isOpen={showLeaderModal}
          onClose={() => setShowLeaderModal(false)}
          onBack={() => setShowLeaderModal(false)}
          onSubmit={handleSubmit}
          personData={formData}
          preloadedPeople={peopleOptions}
          autoFilledLeaders={autoFilledLeaders}
        />
      )}
    </>
  );
};

const LeaderSelectionModal = ({
  isOpen,
  onBack,
  onSubmit,
  preloadedPeople = [],
}) => {
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === "dark";
  const { authFetch } = useContext(AuthContext);

  const [leaderData, setLeaderData] = useState({
    leader1: "",
    leader12: "",
    leader144: "",
  });

  const [leaderSearches, setLeaderSearches] = useState({
    leader1: "",
    leader12: "",
    leader144: "",
  });

  const [, setLeaderResults] = useState({
    leader1: [],
    leader12: [],
    leader144: [],
  });

  const [showDropdowns, setShowDropdowns] = useState({
    leader1: false,
    leader12: false,
    leader144: false,
  });

  const [, setLoadingLeaders] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "";

  useEffect(() => {
    if (isOpen) {
      // Always start with empty leader fields — no auto-fill
      setLeaderData({
        leader1: "",
        leader12: "",
        leader144: "",
      });
      setLeaderSearches({
        leader1: "",
        leader12: "",
        leader144: "",
      });
    }
  }, [isOpen]);

  const fetchLeaders = async (searchTerm, leaderField) => {
    if (!searchTerm || searchTerm.length < 1) {
      setLeaderResults((prev) => ({ ...prev, [leaderField]: [] }));
      return;
    }

    try {
      setLoadingLeaders(true);
      const filteredFromCache = preloadedPeople.filter(
        (person) =>
          person.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          person.email.toLowerCase().includes(searchTerm.toLowerCase()),
      );

      if (filteredFromCache.length > 0) {
        setLeaderResults((prev) => ({
          ...prev,
          [leaderField]: filteredFromCache.slice(0, 15),
        }));
      } else {
        const params = new URLSearchParams();
        params.append("name", searchTerm);
        params.append("perPage", "15");

        const res = await authFetch(`${BACKEND_URL}/people?${params.toString()}`);
        const data = await res.json();
        const peopleArray = Array.isArray(data)
          ? data
          : data.results || data.people || [];

        const formatted = peopleArray.map((p) => {
          const leader1 =
            p["Leader @1"] ||
            p["Leader at 1"] ||
            p["Leader @ 1"] ||
            p.leader1 ||
            (p.leaders && p.leaders[0]) ||
            "";
          const leader12 =
            p["Leader @12"] ||
            p["Leader at 12"] ||
            p["Leader @ 12"] ||
            p.leader12 ||
            (p.leaders && p.leaders[1]) ||
            "";
          const leader144 =
            p["Leader @144"] ||
            p["Leader at 144"] ||
            p["Leader @ 144"] ||
            p.leader144 ||
            (p.leaders && p.leaders[2]) ||
            "";
          const leader1728 =
            p["Leader @1728"] ||
            p["Leader @ 1728"] ||
            p["Leader at 1728"] ||
            p["Leader @ 1728"] ||
            p.leader1728 ||
            (p.leaders && p.leaders[3]) ||
            "";

          return {
            id: p._id,
            fullName:
              `${p.Name || p.name || ""} ${p.Surname || p.surname || ""}`.trim(),
            email: p.Email || p.email || "",
            leader1: leader1,
            leader12: leader12,
            leader144: leader144,
            leader1728: leader1728,
          };
        });

        setLeaderResults((prev) => ({ ...prev, [leaderField]: formatted }));
      }
    } catch (err) {
      console.error(`Error fetching leaders for ${leaderField}:`, err);
    } finally {
      setLoadingLeaders(false);
    }
  };

  useEffect(() => {
    const delays = {};

    ["leader1", "leader12", "leader144"].forEach((field) => {
      const searchTerm = leaderSearches[field];
      if (searchTerm.length >= 1) {
        delays[field] = setTimeout(() => {
          fetchLeaders(searchTerm, field);
        }, 150);
      } else {
        setLeaderResults((prev) => ({ ...prev, [field]: [] }));
      }
    });

    return () => {
      Object.values(delays).forEach(clearTimeout);
    };
  }, [leaderSearches, preloadedPeople]);

  const handleLeaderSelect = (person, field) => {
    setLeaderData((prev) => ({ ...prev, [field]: person.fullName }));
    setLeaderSearches((prev) => ({ ...prev, [field]: person.fullName }));
    setShowDropdowns((prev) => ({ ...prev, [field]: false }));
  };
  console.log("leadership set", handleLeaderSelect);

  const handleSubmitLeaders = async () => {
    setIsSubmitting(true);
    const finalLeaderInfo = {
      leader1: leaderData.leader1 || "",
      leader12: leaderData.leader12 || "",
      leader144: leaderData.leader144 || "",
      leader1728: "",
    };
    try {
      await onSubmit(finalLeaderInfo);
    } finally {
      setIsSubmitting(false);
    }
  };

  const leaderLabels = {
    leader1: "Leader @1",
    leader12: "Leader @12",
    leader144: "Leader @144",
  };

  const styles = {
    overlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: isDarkMode ? "rgba(0,0,0,0.8)" : "rgba(0,0,0,0.6)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 10002,
      padding: "20px",
      backdropFilter: "blur(8px)",
    },
    modal: {
      backgroundColor: theme.palette.background.paper,
      borderRadius: "12px",
      width: "100%",
      maxWidth: "500px",
      maxHeight: "80vh",
      overflowY: "auto",
      padding: "24px",
      color: theme.palette.text.primary,
      boxShadow: "0 20px 40px rgba(0,0,0,0.3)",
    },
    title: {
      fontSize: "22px",
      fontWeight: "600",
      marginBottom: "8px",
      textAlign: "center",
      color: theme.palette.text.primary,
    },
    subtitle: {
      fontSize: "14px",
      marginBottom: "24px",
      textAlign: "center",
      color: theme.palette.text.secondary,
    },
    leaderGroup: {
      display: "flex",
      flexDirection: "column",
      gap: "16px",
      marginBottom: "24px",
    },
    inputGroup: {
      position: "relative",
    },
    label: {
      fontSize: "14px",
      fontWeight: "500",
      marginBottom: "6px",
      color: theme.palette.text.secondary,
      display: "block",
    },
    inputContainer: {
      position: "relative",
      display: "flex",
      alignItems: "center",
    },
    input: {
      padding: "12px 40px 12px 12px",
      fontSize: "14px",
      borderRadius: "8px",
      border: `1px solid ${theme.palette.divider}`,
      outline: "none",
      width: "100%",
      boxSizing: "border-box",
      backgroundColor: theme.palette.background.paper,
      color: theme.palette.text.primary,
      transition: "background-color 5000s ease-in-out 0s",
    },
    clearButton: {
      position: "absolute",
      right: "8px",
      background: "none",
      border: "none",
      color: theme.palette.text.disabled,
      cursor: "pointer",
      padding: "4px",
      borderRadius: "4px",
    },
    dropdown: {
      position: "absolute",
      top: "100%",
      left: 0,
      right: 0,
      marginTop: "4px",
      backgroundColor: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: "8px",
      boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
      zIndex: 1003,
      maxHeight: "160px",
      overflowY: "auto",
    },
    dropdownItem: {
      padding: "10px 12px",
      cursor: "pointer",
      borderBottom: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.primary,
      backgroundColor: theme.palette.background.paper,
      fontSize: "14px",
    },
    dropdownEmpty: {
      padding: "12px",
      color: theme.palette.text.disabled,
      textAlign: "center",
      fontSize: "14px",
    },
    buttonGroup: {
      display: "flex",
      gap: "12px",
      marginTop: "16px",
    },
    backBtn: {
      background: "transparent",
      border: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.secondary,
      padding: "12px 20px",
      borderRadius: "8px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "500",
      flex: 1,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "6px",
    },
    submitBtn: {
      backgroundColor: theme.palette.primary.main,
      color: theme.palette.primary.contrastText,
      border: "none",
      padding: "12px 20px",
      borderRadius: "8px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "500",
      flex: 1,
    },
  };

  if (!isOpen) return null;

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        <h2 style={styles.title}>Set Leadership</h2>

        <div style={styles.leaderGroup}>
          {["leader1", "leader12", "leader144"].map((field) => (
            <div key={field} style={styles.inputGroup}>
              <label style={styles.label}>{leaderLabels[field]}</label>

              <div style={styles.inputContainer}>
                <input
                  value={leaderSearches[field]}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLeaderSearches((prev) => ({ ...prev, [field]: val }));
                    setLeaderData((prev) => ({ ...prev, [field]: val }));
                  }}
                  onFocus={() =>
                    setShowDropdowns((prev) => ({ ...prev, [field]: true }))
                  }
                  onBlur={() =>
                    setTimeout(
                      () =>
                        setShowDropdowns((prev) => ({
                          ...prev,
                          [field]: false,
                        })),
                      200,
                    )
                  }
                  style={styles.input}
                  placeholder={`Type to search...`}
                  autoComplete="off"
                />
                {leaderSearches[field] && (
                  <button
                    style={styles.clearButton}
                    onClick={() => {
                      setLeaderSearches((prev) => ({ ...prev, [field]: "" }));
                      setLeaderData((prev) => ({ ...prev, [field]: "" }));
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
              {showDropdowns[field] &&
                leaderSearches[field].length >= 1 &&
                (() => {
                  const term = leaderSearches[field].toLowerCase();
                  const filtered = preloadedPeople
                    .filter((p) =>
                      (
                        p.searchText ||
                        p.fullName?.toLowerCase() ||
                        ""
                      ).includes(term),
                    )
                    .slice(0, 15);
                  return filtered.length > 0 ? (
                    <div style={styles.dropdown}>
                      {filtered.map((person) => (
                        <div
                          key={person.id}
                          style={styles.dropdownItem}
                          onMouseDown={() => handleLeaderSelect(person, field)}
                        >
                          {person.fullName}
                        </div>
                      ))}
                    </div>
                  ) : null;
                })()}
            </div>
          ))}
        </div>

        <div style={styles.buttonGroup}>
          <button type="button" style={styles.backBtn} onClick={onBack}>
            <ArrowLeft size={16} />
            Back
          </button>
          <button
            type="button"
            style={{
              ...styles.submitBtn,
              opacity: isSubmitting ? 0.65 : 1,
              cursor: isSubmitting ? "not-allowed" : "pointer",
              pointerEvents: isSubmitting ? "none" : "auto",
            }}
            onClick={handleSubmitLeaders}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating Person..." : "Create Person"}
          </button>
        </div>
      </div>

      <style>
        {`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}
      </style>
    </div>
  );
};

const AttendanceModal = ({
  isOpen,
  onClose,
  onSubmit,
  event,
  onAttendanceSubmitted,
  currentUser,
  isActiveTeams,
}) => {
  const { authFetch } = useContext(AuthContext);
  const { getAllHierarchyLevels } = useOrgConfig();
  const leaderFieldLabel = (field) => {
    const entry = (getAllHierarchyLevels() || []).find(
      (h) => h && h.field === field,
    );
    return (
      entry?.label ||
      (field === "leader12"
        ? "Leader at 12"
        : field === "leader144"
          ? "Leader at 144"
          : field)
    );
  };
  const [searchName, setSearchName] = useState("");
  const [activeTab, setActiveTab] = useState(0);
  const [checkedIn, setCheckedIn] = useState({});
  const [decisions, setDecisions] = useState({});
  const [decisionTypes, setDecisionTypes] = useState({});
  const [openDecisionDropdown, setOpenDecisionDropdown] = useState(null);
  const [attendeeTicketInfo, setAttendeeTicketInfo] = useState({});
  const [openPriceTierDropdown, setOpenPriceTierDropdown] = useState(null);
  const [people, setPeople] = useState([]);
  const [preloadedPeople, setPreloadedPeople] = useState([]);
  const [, setIsLoadingPeople] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [peopleLoadError, setPeopleLoadError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const isFutureSession = event?.date
    ? new Date(event.date) > new Date()
    : false;
  const [associateSearch, setAssociateSearch] = useState("");
  const [showAddPersonModal, setShowAddPersonModal] = useState(false);
  const [showAddPersonDialog, setShowAddPersonDialog] = useState(false);
  const [addPersonDialogForm, setAddPersonDialogForm] = useState(
    EMPTY_ADD_PERSON_FORM,
  );
  const [manualHeadcount, setManualHeadcount] = useState("");
  const [didNotMeet, setDidNotMeet] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showDidNotMeetConfirm, setShowDidNotMeetConfirm] = useState(false);
  const [persistentCommonAttendees, setPersistentCommonAttendees] = useState(
    [],
  );
  const [isLoadingPersistentAttendees, setIsLoadingPersistentAttendees] =
    useState(false);
  const [persistentAttendeesLoadError, setPersistentAttendeesLoadError] =
    useState(false);
  const [peoplePage, setPeoplePage] = useState(1);
  const [peopleHasMore, setPeopleHasMore] = useState(false);
  const [peopleTotal, setPeopleTotal] = useState(0);
  const [isLoadingMorePeople, setIsLoadingMorePeople] = useState(false);

  // ─── NEW: flag to prevent duplicate consolidation calls if Save is clicked twice ───
  const [consolidationsCreated, setConsolidationsCreated] = useState(false);
  const ticketSaveTimers = useRef({});
  const pendingTicketSaveIds = useRef(new Set());
  const persistentAttendeesRef = useRef([]);
  const headcountSaveTimerRef = useRef(null);
  const headcountEditedRef = useRef(false);
  const persistHeadcount = useCallback(
    (value) => {
      const parsed = parseInt(value, 10);
      const headcount = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      if (headcountSaveTimerRef.current)
        clearTimeout(headcountSaveTimerRef.current);
      headcountSaveTimerRef.current = setTimeout(async () => {
        headcountSaveTimerRef.current = null;
        const eventId = getAttendanceEventId(event);
        if (!eventId || eventId === "undefined") return;
        try {
          const res = await authFetch(
            `${BACKEND_URL}/events/${eventId}/headcount`,
            {
              method: "PUT",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ headcount }),
            },
          );
          if (!res.ok) throw new Error(`Headcount save failed: ${res.status}`);
          console.log("Headcount auto-saved:", headcount);
        } catch (err) {
          console.error("Failed to auto-save headcount:", err);
        }
      }, 600);
    },
    [event],
  );

  const handleHeadcountChange = (e) => {
    headcountEditedRef.current = true;
    setManualHeadcount(e.target.value);
    persistHeadcount(e.target.value);
  };

  const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "";
  console.log('full event:', event);
  const isTicketedEvent =  event.isTicketed;
  // Only sync to Service Check-In for events that actually appear there:
  // ticketed events and global events (services). Never cells, training, etc.
  const syncsServiceCheckIn = shouldSyncServiceCheckIn(event);
  const eventPriceTiers =
    event?.priceTiers ||
    event?.formData?.priceTiers ||
    event?.price_tiers ||
    [];

  const theme = useTheme();

  const isDarkMode = theme.palette.mode === "dark";
  const decisionOptions = [
    { value: "first-time", label: "First-time commitment" },
    { value: "re-commitment", label: "Re-commitment" },
  ];
  const [, setEventStatistics] = useState({
    totalAssociated: 0,
    lastAttendanceCount: 0,
    lastHeadcount: 0,
    lastDecisionsCount: 0,
    lastAttendanceBreakdown: {
      first_time: 0,
      recommitment: 0,
    },
  });

  // The People screen decides who someone is under; use the shared resolver so
  // consolidation tasks go to that leader rather than the highest leader id.
  const resolveAssignedTo = (person) =>
    resolveLeaderForTask(
      person,
      getTaskPeopleDirectory([preloadedPeople, people]),
    )?.name || null;

  const getAttendanceEventId = (eventObject) => {
    if (!eventObject) return "";

    const rawId = eventObject._id || eventObject.id || "";
    if (!rawId) return "";

    const [baseId, ...suffixParts] = rawId.split("_");
    const suffix = suffixParts.join("_");
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

    if (suffix && dateRegex.test(suffix)) {
      return rawId;
    }

    const originalEventId = eventObject.original_event_id || baseId;
    const dateSource =
      eventObject.date ||
      eventObject.event_date ||
      eventObject.event_date_exact ||
      eventObject.event_date_iso ||
      "";
    const cleanDate = String(dateSource).split("T")[0].split(" ")[0];

    return originalEventId && cleanDate
      ? `${originalEventId}_${cleanDate}`
      : originalEventId || rawId;
  };

  const getBaseEventId = (eventObject) => {
    const attendanceId = getAttendanceEventId(eventObject);
    if (!attendanceId) return "";
    const [baseId] = attendanceId.split("_");
    return (eventObject?.original_event_id || baseId) || "";
  };

  const getHighestAvailableLeader = (person) => {
    const leader = resolveLeaderForTask(
      person,
      getTaskPeopleDirectory([preloadedPeople, people]),
    );
    if (!leader) {
      return { leader: "No Leader Assigned", level: 0, hasLeader: false };
    }
    return {
      leader: leader.name,
      level: leader.level,
      hasLeader: true,
      person: leader.record || null,
      email: leader.email,
      id: leader.id,
    };
  };

  // The People screen is the source of truth for hierarchy. Resolve the
  // leader's real record there before falling back to fields on the person.
  const resolveLeaderRecord = (leaderName) => {
    const target = String(leaderName || "").trim().toLowerCase();
    if (!target || target === "no leader assigned") return null;
    return findTaskPerson(
      getTaskPeopleDirectory([preloadedPeople, people]),
      { name: target, email: target },
    );
  };

  // ─── NEW: Resolve a leader's email from the person's structured leaders array ───
  // Mirrors the ServiceCheckIn resolveLeaderEmail helper
  const resolveLeaderEmail = (leaderName, person) => {
    if (!leaderName || !person) return "";

    const directoryLeader = resolveLeaderRecord(leaderName);
    if (directoryLeader?.email) {
      return String(directoryLeader.email).trim().toLowerCase();
    }

    if (Array.isArray(person.leaders)) {
      const found = person.leaders.find(
        (l) =>
          (l.name || "").trim().toLowerCase() ===
          leaderName.trim().toLowerCase(),
      );
      if (found?.email) {
        return (found.email || "").trim().toLowerCase();
      }
    }
    return "";
  };

  // Create a follow-up task for a leader when a new person is added via cell
  const createCellConsolidationTaskForLeader = async ({
    leaderName,
    leaderEmail,
    leaderId,
    person,
    eventId,
  }) => {
    try {
      if (!leaderEmail) {
        console.warn(
          "No leader email found — cell consolidation task not created.",
        );
        toast.warning(
          "No leader email found. Consolidation task may not be visible to leader.",
        );
        return;
      }

      const normalizedEmail = (leaderEmail || "").trim().toLowerCase();
      const todayDate = new Date().toISOString().split("T")[0];

      // Set due date to 24 hours from now — same as ServiceCheckIn
      const dueDate = new Date();
      dueDate.setHours(dueDate.getHours() + 24);

      const taskPayload = {
        memberID: leaderId || currentUser?.id || "",
        assigned_to_user_id: leaderId || "",
        name: leaderName,
        taskType: "Cell Consolidation",
        contacted_person: {
          name: `${person.Name || person.name || ""} ${person.Surname || person.surname || ""}`.trim(),
          phone: person.Number || person.phone || "",
          email: person.Email || person.email || "",
        },
        followup_date: dueDate.toISOString(),
        status: "Open",
        type: "Cell Consolidation",
        assignedfor: normalizedEmail,
        assigned_to_email: normalizedEmail,
        created_by_email: (currentUser?.email || "").trim().toLowerCase(),
        created_by_name:
          `${currentUser?.name || ""} ${currentUser?.surname || ""}`.trim(),
        event_id: eventId,
        is_new_person_task: true,
        decision_date: todayDate,
        source: "cell_consolidation",
      };

      console.log("CELL CONSOLIDATION TASK PAYLOAD:", taskPayload);

      const res = await authFetch(`${BACKEND_URL}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(taskPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.message || "Failed to create cell consolidation task",
        );
      }

      console.log("Cell consolidation task created successfully!");
      return data;
    } catch (err) {
      console.error("Error creating cell consolidation task:", err.message);
      throw err;
    }
  };

  // ─── NEW: Fire POST /consolidations for a single person ───
  const createCellConsolidation = async ({ person, decisionType, eventId, session_id }) => {
    //logic to get assigned person's details:
    const assignedTo = resolveAssignedTo(person) || event?.eventLeaderName

    if (!assignedTo) {
      console.warn(
        `No leader found for ${person.fullName} — assigning consolidation to event leader`,
      );
      

    }

    const nameParts = (person.fullName || "").trim().split(" ");
    const personName = person.name || nameParts[0] || "";
    const personSurname = person.surname || nameParts.slice(1).join(" ") || "";
    const leaderRecord = resolveLeaderRecord(assignedTo);
    const resolvedLeaderEmail = resolveLeaderEmail(assignedTo, person);
    const assignedToName = leaderRecord?.fullName || assignedTo;
    console.log("LOOK HERE!",event)
    const payload = {
      person_name: personName,
      person_surname:  personSurname,
      person_email: person.email || "",
      person_phone: person.phone || "",
      decision_type: decisionType, // "first_time" or "recommitment"
      decision_date: new Date().toISOString().split("T")[0],
      assigned_to: assignedToName,
      assigned_to_email: resolvedLeaderEmail,
      assigned_to_user_id:
        leaderRecord?._id || leaderRecord?.person_id || leaderRecord?.id || "",
      event_id: eventId || "",
      source: "cell_consolidation",
      leaders: [person.leader12, person.leader144].filter(
        (l) => !isMissingLeader(l),
      ),
      notes: "",
      person_id: person.person_id || person.id,
      session_id: session_id || "",
      event_leader_name: event.eventLeaderName,
      event_leader_email: event.eventLeaderEmail
    };

    const response = await authFetch(`${BACKEND_URL}/consolidations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `HTTP ${response.status}`);
    }

    window.dispatchEvent(
      new CustomEvent("attendanceUpdated", {
        detail: {
          eventId: getBaseEventId(event),
          personId: person.id,
        },
      }),
    );
    return { success: true, name: person.fullName };
  };

  const calculateFinancials = (personId) => {
    const ticketInfo = attendeeTicketInfo[personId] || {};
    const toNumber = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };
    const price = toNumber(ticketInfo.price);
    const paidAmount = toNumber(ticketInfo.paidAmount);

    if (paidAmount >= price) {
      return {
        paid: paidAmount,
        owing: 0,
        change: paidAmount - price,
      };
    } else if (paidAmount > 0) {
      return {
        paid: paidAmount,
        owing: price - paidAmount,
        change: 0,
      };
    } else {
      return {
        paid: 0,
        owing: price,
        change: 0,
      };
    }
  };

  const syncServiceCheckIn = async (person, isCheckedIn) => {
    if (!syncsServiceCheckIn) return;

    const syncEventId = getAttendanceEventId(event);
    if (!syncEventId || !person?.id) return;

    const personData = {
      id: person.id,
      name: person.name || person.fullName || "",
      surname: person.surname || "",
      fullName: person.fullName || person.name || "",
      email: person.email || "",
      phone: person.phone || "",
      number: person.phone || "",
      leader12: displayLeader(person.leader12, ""),
      leader144: displayLeader(person.leader144, ""),
    };

    if (isCheckedIn) {
      const res = await authFetch(`${BACKEND_URL}/service-checkin/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: syncEventId,
          person_data: personData,
          type: "attendee",
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const message = String(body?.message || body?.error || "").toLowerCase();
        if (!message.includes("already")) {
          // Non-blocking: keep the local/attendance state consistent even if the
          // door sync rejects this person (e.g. "already" variants, id format).
          console.warn(
            `Check-in sync to Service Check-In failed (${res.status}):`,
            message,
          );
        }
      }
    } else {
      const res = await authFetch(`${BACKEND_URL}/service-checkin/remove`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: syncEventId,
          person_id: person.id,
          type: "attendees",
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        console.warn(
          `Check-in remove sync failed (${res.status}):`,
          String(body?.message || body?.error || ""),
        );
      }
    }

    window.dispatchEvent(
      new CustomEvent("attendanceUpdated", {
        detail: {
          eventId: syncEventId,
          attendanceEventId: syncEventId,
        },
      }),
    );
  };

  const persistTicketInfoDebounced = (person, nextTicket) => {
    if (!person?.id) return;
    pendingTicketSaveIds.current.add(person.id);
    if (ticketSaveTimers.current[person.id])
      clearTimeout(ticketSaveTimers.current[person.id]);
    ticketSaveTimers.current[person.id] = setTimeout(() => {
      ticketSaveTimers.current[person.id] = null;
      authFetch(`${BACKEND_URL}/update_attendee_price_tier_info`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          person_id: person.id,
          event_id: event.event_id,
          priceName: nextTicket.priceName,
          price: nextTicket.price,
          ageGroup: nextTicket.ageGroup,
          paymentMethod: nextTicket.paymentMethod,
          paid: nextTicket.paid || 0,
        }),
      })
        .catch((err) => {
          console.error("Failed to update attendee price tier info:", err);
          toast.error("Failed to update attendee price tier info");
        })
        .finally(() => {
          pendingTicketSaveIds.current.delete(person.id);
        });
    }, 600);
  };

  const clearGlobalPeopleCache = () => {
    try {
      if (typeof window !== "undefined") {
        delete window.globalPeopleCache;
        window.clearGlobalPeopleCache = () => {
          delete window.globalPeopleCache;
        };
      }
    } catch (err) {
      console.warn("Failed to clear global people cache", err);
    }
  };

  const refreshGlobalPeopleCache = async () => {
    try {
      await authFetch(`${BACKEND_URL}/cache/people/refresh`, {
        method: "POST",
      });
      delete window.globalPeopleCache;
      console.log("People cache refreshed successfully");
    } catch (err) {
      console.error("Failed to refresh people cache:", err);
    }
  };

  const loadEventStatistics = async () => {
    if (!event) return;

    try {
      const eventDate = event.date;
      console.log("Loading stats for:", eventDate);

      let weekAttendance = {};
      let firstTimeCount = 0;
      let recommitmentCount = 0;
      let attendeesCount = 0;
      let headcount = 0;
      let totalAssociated = 0;

      if (
        event.checked_in_count !== undefined ||
        event.total_headcounts !== undefined
      ) {
        attendeesCount = event.checked_in_count || 0;
        headcount = event.total_headcounts || 0;
        totalAssociated =
          event.total_associated || persistentCommonAttendees.length || 0;

        if (event.decisions) {
          firstTimeCount = event.decisions.first_time || 0;
          recommitmentCount = event.decisions.recommitment || 0;
        }

        if (event.attendees && Array.isArray(event.attendees)) {
          weekAttendance.attendees = event.attendees;

          event.attendees.forEach((att) => {
            const decision = (att.decision || "").toLowerCase();
            if (decision.includes("first")) {
              firstTimeCount++;
            } else if (
              decision.includes("re-commitment") ||
              decision.includes("recommitment")
            ) {
              recommitmentCount++;
            }
          });
        }

        weekAttendance = {
          status: "complete",
          attendees: event.attendees || [],
          total_headcounts: headcount,
          checked_in_count: attendeesCount,
          statistics: {
            total_associated: totalAssociated,
            weekly_attendance: attendeesCount,
            total_headcounts: headcount,
            decisions: {
              first_time: firstTimeCount,
              recommitment: recommitmentCount,
              total: firstTimeCount + recommitmentCount,
            },
          },
        };
      } else if (event.attendance_data) {
        weekAttendance = event.attendance_data;

        if (weekAttendance.statistics) {
          attendeesCount = weekAttendance.statistics.weekly_attendance || 0;
          headcount = weekAttendance.statistics.total_headcounts || 0;
          firstTimeCount = weekAttendance.statistics.decisions?.first_time || 0;
          recommitmentCount =
            weekAttendance.statistics.decisions?.recommitment || 0;
          totalAssociated =
            weekAttendance.statistics.total_associated ||
            persistentCommonAttendees.length;
        } else {
          attendeesCount =
            weekAttendance.checked_in_count ||
            weekAttendance.attendees?.length ||
            0;
          headcount = weekAttendance.total_headcounts || 0;
          totalAssociated = persistentCommonAttendees.length;

          if (weekAttendance.attendees) {
            weekAttendance.attendees.forEach((att) => {
              const decision = (att.decision || "").toLowerCase();
              if (decision.includes("first")) {
                firstTimeCount++;
              } else if (
                decision.includes("re-commitment") ||
                decision.includes("recommitment")
              ) {
                recommitmentCount++;
              }
            });
          }
        }
      } else {
        const attendanceData = event.attendance || {};

        if (attendanceData.status === "complete") {
          weekAttendance = attendanceData;
        } else {
          const possibleKeys = Object.keys(attendanceData).filter(
            (key) =>
              typeof attendanceData[key] === "object" &&
              attendanceData[key] !== null,
          );

          console.log("Possible date keys:", possibleKeys);

          for (const key of possibleKeys) {
            const data = attendanceData[key];

            if (
              data &&
              (data.status === "complete" ||
                data.attendees ||
                data.total_headcounts)
            ) {
              const entryDate = data.event_date_iso || data.event_date_exact;

              if (
                entryDate === eventDate ||
                key === eventDate ||
                eventDate.includes(key) ||
                key.includes(eventDate)
              ) {
                weekAttendance = data;
                console.log(`Using completed week from key: "${key}"`);
                break;
              }
            }
          }
        }

        if (weekAttendance.status === "complete") {
          const stats = weekAttendance.statistics || {};
          attendeesCount =
            weekAttendance.checked_in_count ||
            weekAttendance.attendees?.length ||
            0;
          headcount = weekAttendance.total_headcounts || 0;
          firstTimeCount = stats.decisions?.first_time || 0;
          recommitmentCount = stats.decisions?.recommitment || 0;
          totalAssociated =
            stats.total_associated || persistentCommonAttendees.length;

          if (
            firstTimeCount === 0 &&
            recommitmentCount === 0 &&
            weekAttendance.attendees
          ) {
            weekAttendance.attendees.forEach((att) => {
              const decision = (att.decision || "").toLowerCase();
              if (decision.includes("first")) {
                firstTimeCount++;
              } else if (
                decision.includes("re-commitment") ||
                decision.includes("recommitment")
              ) {
                recommitmentCount++;
              }
            });
          }
        } else {
          totalAssociated = persistentCommonAttendees.length;
        }
      }

      console.log("Final statistics:", {
        attendeesCount,
        headcount,
        firstTimeCount,
        recommitmentCount,
        totalAssociated,
      });

      setEventStatistics({
        totalAssociated: totalAssociated,
        lastAttendanceCount: attendeesCount,
        lastHeadcount: headcount,
        lastDecisionsCount: firstTimeCount + recommitmentCount,
        lastAttendanceBreakdown: {
          first_time: firstTimeCount,
          recommitment: recommitmentCount,
        },
      });

      // Headcount keeps a previously saved value, otherwise stays at zero —
      // it must never default to the number of people checked in.
      const presetHeadcount = presetHeadcountValue(headcount);
      setManualHeadcount(presetHeadcount);
      headcountEditedRef.current = false;
      window.__lastLoadedAttendance = weekAttendance;
    } catch (error) {
      console.error("Error loading event statistics:", error);
    }
  };

  const loadPersistentAttendees = async (eventId) => {
    
    if (!eventId || eventId === "undefined") {
      console.error("Invalid eventId:", eventId);
      return;
    }

    setIsLoadingPersistentAttendees(true);
    setPersistentAttendeesLoadError(false);
    try {
      const token = localStorage.getItem("token");

      const queryParams = new URLSearchParams();
      const optionalQueryValues = {
        event_id: event.event_id,
        event_name: event.eventName,
        session_id: event.session_id,
        event_leader: event.eventLeaderName,
        leader_at_12: event.leader12 || "",
        event_type: event.eventType,
      };
      Object.entries(optionalQueryValues).forEach(([key, value]) => {
        if (value != null && String(value).trim()) {
          queryParams.set(key, String(value));
        }
      });
      const queryString = queryParams.toString();

      // 2. Append it to your endpoint URL
     const response = await authFetch(`${BACKEND_URL}/events/${event.event_id}/persistent-attendees?${queryParams}`);

      if (!response.ok) {
        const detail = await response.text();
        console.error(
          "Failed to load persistent attendees:",
          response.status,
          detail,
        );
        setPersistentAttendeesLoadError(true);
        return;
      }

      const data = await response.json();

      console.log("THE EVENT",event)

      const persistentList = data.persistent_attendees || [];
      const checkedInList = data.attendees || [];
      // console.log("PERSISTENT LIST:", persistentList);
      // console.log("CHECKED-IN LIST:", checkedInList);

      setPersistentCommonAttendees(persistentList);

      const isCompleted =
        event.status === "complete" ||
        event.status === "did_not_meet";

      const attendanceEventId = getAttendanceEventId(event) || eventId;

      // Door check-ins only matter for events that actually sync with Service
      // Check-In (global services, ticketed events). Cells / training never
      // query it, so their check-in state stays a fresh, self-contained roster.
      let liveCheckedInList = [];
      let liveResponseOk = false;
      if (syncsServiceCheckIn) {
        const liveResponse = await authFetch(`${BACKEND_URL}/service-checkin/real-time-data?event_id=${event.event_id}`);
        if (liveResponse.ok) {
          liveResponseOk = true;
          const liveData = await liveResponse.json();
          liveCheckedInList = [
            ...(liveData.present_attendees || []),
            ...(liveData.new_people || []),
          ];
        }
      }

      // An event that was never captured (no status yet / "incomplete") should
      // open as a fresh instance: nobody starts checked in. Previously saved
      // checked_in_attendees are only restored once the record is captured.
      const status = String(data.attendance_status || "").toLowerCase();
      const isCaptured =
        status === "complete" ||
        status === "did_not_meet" ||
        status === "closed";
        // const checkedInList = liveResponseOk
        //   ? liveCheckedInList
        //   : isCaptured
        //     ? data.checked_in_attendees || []
        //     : [];

      setPersistentCommonAttendees(persistentList);

      const newCheckedIn = {};
      persistentList.forEach((att) => {
        if (att.id) newCheckedIn[att.id] = false;
      });

      if (isCompleted && event.status !== "did_not_meet") {
        checkedInList.forEach((att) => {
          if (att.id) newCheckedIn[att.id] = true;
        });
      }
      
      setCheckedIn(newCheckedIn);

      const newDecisions = {};
      const newDecisionTypes = {};

      if (isCompleted && event.status !== "did_not_meet") {
        checkedInList.forEach((att) => {
          if (att.id && att.decision) {
            newDecisions[att.id] = true;
            newDecisionTypes[att.id] = att.decision;
          }
        });
      }

      setDecisions(newDecisions);
      setDecisionTypes(newDecisionTypes);

      const newTicketInfo = {};

      persistentList.forEach((att) => {
        if (att.id) {
          newTicketInfo[att.id] = {
            priceName: att.priceName || "",
            price: att.price ?? att.Price ?? 0,
            ageGroup: att.ageGroup || att.AgeGroup || "",
            paymentMethod: att.paymentMethod || att.PaymentMethod || "Cash",
            paidAmount:
              att.paidAmount ?? att.PaidAmount ?? att.paid ?? att.Paid ?? 0,
            paid: att.paid ?? att.Paid ?? 0,
            owing: att.owing ?? att.Owing ?? 0,
            change: att.change ?? att.Change ?? 0,
          };
        }
      });

      checkedInList.forEach((att) => {
        const id = att.id || att._id || att.person_id;
        if (id) {
          newTicketInfo[id] = {
            ...newTicketInfo[id],
            priceName:
              att.priceName ??
              att.PriceName ??
              newTicketInfo[id]?.priceName ??
              "",
            price: att.price ?? att.Price ?? newTicketInfo[id]?.price ?? 0,
            ageGroup:
              att.ageGroup ??
              att.AgeGroup ??
              newTicketInfo[id]?.ageGroup ??
              "",
            paymentMethod:
              att.paymentMethod ??
              att.PaymentMethod ??
              newTicketInfo[id]?.paymentMethod ??
              "Cash",
            paidAmount:
              att.paidAmount ??
              att.PaidAmount ??
              att.paid ??
              att.Paid ??
              newTicketInfo[id]?.paidAmount ??
              0,
            paid: att.paid ?? att.Paid ?? newTicketInfo[id]?.paid ?? 0,
            owing: att.owing ?? att.Owing ?? newTicketInfo[id]?.owing ?? 0,
            change: att.change ?? att.Change ?? newTicketInfo[id]?.change ?? 0,
          };
        }
      });

      setAttendeeTicketInfo((current = {}) => {
        const merged = { ...newTicketInfo };
        pendingTicketSaveIds.current.forEach((personId) => {
          if (current[personId]) merged[personId] = current[personId];
        });
        return merged;
      });

      const userEditingHeadcount = headcountEditedRef.current;

      if (data.attendance_status === "did_not_meet") {
        setDidNotMeet(true);
        if (!userEditingHeadcount) {
          setManualHeadcount("0");
          headcountEditedRef.current = false;
        }
      } else if (data.total_headcounts > 0) {
        setDidNotMeet(false);
        setManualHeadcount(data.total_headcounts.toString());
      } else {
        setDidNotMeet(false);
        if (!userEditingHeadcount) {
          setManualHeadcount("0");
          headcountEditedRef.current = false;
        }
      }
    } catch (error) {
      console.error("Error loading persistent attendees:", error);
      setPersistentAttendeesLoadError(true);
    } finally {
      setIsLoadingPersistentAttendees(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !event) return;
    const eventId = getAttendanceEventId(event);
    const baseEventId = getBaseEventId(event);
    const handleAttendanceUpdated = (updatedEvent) => {
      const detail = updatedEvent.detail || {};
      const matchesBase = baseEventId && detail.eventId === baseEventId;
      const matchesComposite = eventId && detail.attendanceEventId === eventId;
      if (!matchesBase && !matchesComposite && detail.eventId !== eventId) return;
      loadPersistentAttendees(eventId);
    };
    window.addEventListener("attendanceUpdated", handleAttendanceUpdated);
    return () =>
      window.removeEventListener("attendanceUpdated", handleAttendanceUpdated);
  }, [isOpen, event]);

  useEffect(() => {
    if (isOpen && event) {
      const idParts = (event._id || "").split("_");
      const dateFromId = idParts.length === 2 ? idParts[1] : null;

      let eventId;
      if (event.original_event_id && dateFromId) {
        eventId = `${event.original_event_id}_${dateFromId}`;
      } else if (event.original_event_id && event.date) {
        const cleanDate = event.date.split("T")[0].split(" ")[0];
        eventId = `${event.original_event_id}_${cleanDate}`;
      } else if (dateFromId) {
        eventId = event._id;
      } else if (event._id && event.date) {
        const cleanDate = event.date.split("T")[0].split(" ")[0];
        eventId = `${event._id}_${cleanDate}`;
      } else {
        eventId = event._id || event.id;
      }

      console.log("🔍 Constructed eventId:", eventId);

      if (!eventId || eventId === "undefined") {
        console.error("useEffect: event has no valid _id or id", event);
        return;
      }

      setSearchName("");
      setAssociateSearch("");
      setActiveTab(0);
      setDecisions({});
      setDecisionTypes({});
      setAttendeeTicketInfo({});
      setManualHeadcount("0");
      headcountEditedRef.current = false;
      setDidNotMeet(false);
      setPersistentCommonAttendees([]);
      setCheckedIn({});
      setPeople([]);
      setPeopleLoadError("");
      // ─── NEW: reset consolidation flag when modal opens for a new event ───
      setConsolidationsCreated(false);

      loadPersistentAttendees(eventId);
    }
  }, [isOpen, event?._id, event?.id, event?.date]);

  useEffect(() => {
    persistentAttendeesRef.current = persistentCommonAttendees;
  }, [persistentCommonAttendees]);

  const fetchPeople = useCallback(
    async (q, page = 1, append = false) => {
      const query = (q || "").trim();

      if (page === 1) {
        setIsSearching(true);
        setPeopleLoadError("");
      } else {
        setIsLoadingMorePeople(true);
      }

      const params = new URLSearchParams({
        page: String(page),
        perPage: "50",
      });
      if (query) params.set("name", query);

      try {
        const res = await authFetch(
          `${BACKEND_URL}/people/paginated?${params.toString()}`,
        );
        const data = await res.json();
        const arr = data.results || data.people || [];
        const formatted = arr.map((p) => {
          const leader1 =
            p["Leader @1"] ||
            p["Leader at 1"] ||
            p["Leader @ 1"] ||
            p.leader1 ||
            "";
          const leader12 =
            p["Leader @12"] ||
            p["Leader at 12"] ||
            p["Leader @ 12"] ||
            p.leader12 ||
            "";
          const leader144 =
            p["Leader @144"] ||
            p["Leader at 144"] ||
            p["Leader @ 144"] ||
            p.leader144 ||
            "";
          const leader1728 =
            p["Leader @1728"] ||
            p["Leader at 1728"] ||
            p["Leader @ 1728"] ||
            p.leader1728 ||
            "";

          return {
            id: p._id,
            person_id: p.person_id,
            fullName: `${p.Name || ""} ${p.Surname || ""}`.trim(),
            email: p.Email || "",
            leader1,
            leader12,
            leader144,
            leader1728,
            phone: p.Number || p.Phone || "",
            invitedBy: p.InvitedBy || "",
            searchText:
              `${p.Name || ""} ${p.Surname || ""} ${p.Email || ""} ${leader1} ${leader12} ${leader144} ${leader1728}`.toLowerCase(),
          };
        });

        setPeople((prev) => (append ? [...prev, ...formatted] : formatted));
        setPeoplePage(page);
        setPeopleHasMore(Boolean(data.hasMore));
        setPeopleTotal(data.total || 0);

        if (page === 1 && !query) {
          window.globalPeopleCache = {
            data: formatted,
            timestamp: Date.now(),
            expiry: 5 * 60 * 1000,
            hasMore: Boolean(data.hasMore),
            total: data.total || 0,
          };
        }
      } catch (error) {
        console.error("Error loading people:", error);
        if (!append) {
          setPeople([]);
          setPeopleLoadError(
            error instanceof Error ? error.message : "Unable to load people.",
          );
        }
      } finally {
        setIsSearching(false);
        setIsLoadingMorePeople(false);
      }
    },
    [authFetch, BACKEND_URL],
  );

  const loadMorePeople = useCallback(() => {
    if (isLoadingMorePeople || isSearching || !peopleHasMore) return;
    fetchPeople(associateSearch, peoplePage + 1, true);
  }, [
    associateSearch,
    peoplePage,
    peopleHasMore,
    isLoadingMorePeople,
    isSearching,
    fetchPeople,
  ]);

  useEffect(() => {
    if (!isOpen || activeTab !== 1) return;

    const query = associateSearch.trim();
    if (!query) {
      const cache = window.globalPeopleCache;
      if (
        cache?.data?.length > 0 &&
        typeof cache.hasMore === "boolean" &&
        Date.now() - cache.timestamp < 5 * 60 * 1000
      ) {
        setPeople(cache.data.slice(0, 50));
        setPeoplePage(1);
        setPeopleHasMore(Boolean(cache.hasMore));
        setPeopleTotal(cache.total || cache.data.length);
        setPeopleLoadError("");
        setIsSearching(false);
        return;
      }
    }

    setIsSearching(true);
    const delay = setTimeout(() => {
      fetchPeople(query);
    }, 300);
    return () => {
      clearTimeout(delay);
    };
  }, [isOpen, activeTab, associateSearch, fetchPeople]);

  const fetchCommonAttendees = async (cellId) => {
    try {
      const res = await authFetch(`${BACKEND_URL}/events/cell/${cellId}/common-attendees`);
      await res.json();
    } catch (err) {
      console.error("Failed to fetch common attendees:", err);
    }
  };

  function get_current_week_identifier() {
    const now = new Date();
    const year = now.getFullYear();
    const week = getWeekNumber(now);
    return `${year}-W${week.toString().padStart(2, "0")}`;
  }

  function getWeekNumber(date) {
    const d = new Date(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  }

  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkScreenSize();
    window.addEventListener("resize", checkScreenSize);
    return () => window.removeEventListener("resize", checkScreenSize);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const loadPeople = async () => {
        const now = Date.now();
        const CACHE_DURATION = 5 * 60 * 1000;

        if (
          window.globalPeopleCache?.data?.length > 0 &&
          now - window.globalPeopleCache.timestamp < CACHE_DURATION
        ) {
          console.log("Using cached people data in AttendanceModal");
          setPreloadedPeople(window.globalPeopleCache.data);
          setPeople(window.globalPeopleCache.data.slice(0, 50));
        } else {
          console.log("Cache empty or expired, loading fresh data");
          setIsLoadingPeople(true);
          try {
            const res = await authFetch(
              `${BACKEND_URL}/people/paginated?page=1&perPage=200`,
            );

            if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
            const data = await res.json();

            const peopleArray = data.results || data.people || [];
            setPeopleHasMore(Boolean(data.hasMore));
            setPeopleTotal(data.total || 0);

            const formatted = peopleArray.map((person) => {
              const fullName =
                `${person.Name || ""} ${person.Surname || ""}`.trim();
              const leader1 =
                person["Leader @1"] ||
                person.leader1 ||
                person.leader_at_1 ||
                "";
              const leader12 =
                person["Leader @12"] ||
                person.leader12 ||
                person.leader_at_12 ||
                "";
              const leader144 = person["Leader @144"] || person.leader144 || "";
              const leader1728 =
                person["Leader @1728"] || person.leader1728 || "";
                console.log("Formatted person:", person)

              return {
                id: person._id,
                fullName: fullName,
                email: person.Email || "",
                leader1: leader1,
                leader12: leader12,
                leader144: leader144,
                leader1728: leader1728,
                phone: person.Number || person.Phone || "",
                invitedBy: person.InvitedBy || "",
                searchText:
                  `${person.Name || ""} ${person.Surname || ""} ${person.Email || ""}`.toLowerCase(),
              };
            });

            window.globalPeopleCache = {
              data: formatted,
              timestamp: now,
              expiry: CACHE_DURATION,
            };
            setPreloadedPeople(formatted);
            setPeople(formatted.slice(0, 50));
          } catch (err) {
            console.error("Error pre-loading people:", err);
          } finally {
            setIsLoadingPeople(false);
          }
        }
      };

      loadPeople();
    }
  }, [isOpen, authFetch, BACKEND_URL]);

  useEffect(() => {
    if (activeTab !== 1) return;
    if (preloadedPeople.length === 0) {
      const now = Date.now();
      const CACHE_DURATION = 5 * 60 * 1000;

      if (
        window.globalPeopleCache?.data?.length > 0 &&
        now - window.globalPeopleCache.timestamp < CACHE_DURATION
      ) {
        setPreloadedPeople(window.globalPeopleCache.data);
        setPeople(window.globalPeopleCache.data.slice(0, 50));
      } else {
        setIsLoadingPeople(true);
      }
    }
  }, [activeTab, preloadedPeople.length]);

  const handleCheckIn = async (id) => {
    setCheckedIn((prev) => {
      const isNowChecked = !prev[id];
      const newState = { ...prev, [id]: isNowChecked };

      if (!isNowChecked) {
        setDecisions((prevDec) => ({ ...prevDec, [id]: false }));
        setDecisionTypes((prevTypes) => {
          const updated = { ...prevTypes };
          delete updated[id];
          return updated;
        });
      }

      return newState;
    });
    const isNowChecked = !checkedIn[id];

    // Determine the person object from common attendees
    const person = getAllCommonAttendees().find((p) => p.id === id) || {
      id,
      fullName: id,
    };

    try {
      // Use the /events/check_in endpoint to add/remove the individual person
      const response = await authFetch(
        `${BACKEND_URL}/update_check_in_status`,
        {
          method: "PUT",
          body: JSON.stringify({
            event_id: event?.event_id || event?.id || "",
            session_id: event?.session_id,
            event_type: event?.eventType || event?.event_type_name || "Cells",
            ...person,
            checked_in: isNowChecked,
          }),
        }
      );

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || `Check-in ${isNowChecked ? "failed" : "removed"} error`);
      }

      const result = await response.json();
      console.log("Check-in result:", result);

      // Update local state based on response
      if (isNowChecked) {
        toast.success(result.message || "Person checked in for this week");
      } else {
        toast.warning(result.message || "Person unchecked for this week");
      }
    } catch (error) {
      console.error("Failed to check-in/out person:", error);
      toast.error(error.message || "Failed to check-in/out person");
    }
  };

  const handleDecisionTypeSelect = (id, type) => {
    setDecisionTypes((prev) => ({ ...prev, [id]: type }));
    setDecisions((prev) => ({ ...prev, [id]: true }));
    setOpenDecisionDropdown(null);
  };

  const saveAllAttendees = async (
    attendees,
    ticketInfoOverride = null,
    skipRefresh = false,
    checkedInOverride = null,
  ) => {
    if (!event) return false;

    let eventId = event?.event_id
    // let eventId = getAttendanceEventId(event);

    if (!eventId || eventId === "undefined") {
      console.error(
        "saveAllAttendees: no valid eventId found on event object",
        event,
      );
      return false;
    }

    if (eventId.includes("_")) {
      eventId = eventId.split("_")[0];
    }

    const ticketInfoToUse = ticketInfoOverride ?? attendeeTicketInfo;
    const enriched = isTicketedEvent
      ? attendees.map((p) => {
          const ticketOverride = ticketInfoToUse[p.id] || {};
          return {
            ...p,
            priceName: ticketOverride.priceName || p.priceName || "",
            price:
              ticketOverride.price != null && ticketOverride.price !== ""
                ? ticketOverride.price
                : p.price || 0,
            ageGroup: ticketOverride.ageGroup || p.ageGroup || "",
            paymentMethod:
              ticketOverride.paymentMethod || p.paymentMethod || "",
            paidAmount: ticketOverride.paidAmount ?? p.paidAmount ?? 0,
          };
        })
      : attendees;

    try {
      const response = await authFetch(
        `${BACKEND_URL}/events/${eventId}/persistent-attendees`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            persistent_attendees: enriched,
            ...(checkedInOverride !== null && {
              checked_in_attendees: checkedInOverride,
            }),
            "event_type": event?.event_type_name || "cells"
          }),
        },
      );
      if (!response.ok) {
        throw new Error(`Save failed: ${response.status}`);
      }
      if (!skipRefresh) {
        window.dispatchEvent(
          new CustomEvent("attendanceUpdated", {
            detail: {
              eventId: getBaseEventId(event),
              attendanceEventId: eventId,
            },
          }),
        );
      }
      console.log(`Saved ${enriched.length} attendees to database`);
      return true;
    } catch (error) {
      console.error("Failed to save:", error);
      toast.error("Failed to save attendees list");
      return false;
    }
  };

  const handleAssociatePerson = async (person) => {
    const isAlreadyAdded = persistentCommonAttendees.some(
      (p) =>
        p.id === person.id ||
        (person.email && p.email?.toLowerCase() === person.email.toLowerCase()),
    );

    if (isAlreadyAdded) {
      toast.info(`${person.fullName} is already associated with this event`);
      return;
    }

    const eventId = event.event_id
    console.log(person)
    if (!eventId) {
      toast.error("Unable to associate this person: event ID is missing.");
      return;
    }

    try {
      const searchQuery = (person.email || person.fullName || "").trim();
      if (!searchQuery) {
        throw new Error("Person email or name is required for lookup.");
      }

      const token = localStorage.getItem("token");
      const headers = {
        Authorization: `Bearer ${token}`,
      };
      const searchParams = new URLSearchParams({
        query: searchQuery,
        limit: "25",
      }).toString();
      const searchResponse = await authFetch(
        `${BACKEND_URL}/people/search-fast?${searchParams}`,
        { headers },
      );
      if (!searchResponse.ok) {
        throw new Error(`Person search failed: ${searchResponse.status}`);
      }

      const searchData = await searchResponse.json();
      const searchResults = Array.isArray(searchData?.results)
        ? searchData.results
        : Array.isArray(searchData)
          ? searchData
          : [];
      const normalizedEmail = (person.email || "").trim().toLowerCase();
      const normalizedName = (person.fullName || "").trim().toLowerCase();
      const matches = searchResults.filter((candidate) => {
        if (normalizedEmail) {
          return (candidate.Email || candidate.email || "")
            .trim()
            .toLowerCase() === normalizedEmail;
        }

        const candidateName =
          candidate.FullName ||
          candidate.fullName ||
          `${candidate.Name || ""} ${candidate.Surname || ""}`.trim();
        return candidateName.trim().toLowerCase() === normalizedName;
      });
      if (matches.length !== 1 || !matches[0]._id) {
        throw new Error(
          matches.length > 1
            ? "Person lookup returned multiple exact matches."
            : "Person was not found in the people search results.",
        );
      }

      const personId = matches[0]._id;
      const personResponse = await authFetch(
        `${BACKEND_URL}/people/${encodeURIComponent(personId)}`,
        { headers },
      );
      if (!personResponse.ok) {
        throw new Error(`Person details lookup failed: ${personResponse.status}`);
      }
      const personDetails = await personResponse.json();
      const resolvedPersonId = personDetails?._id || personId;
      console.log("PERSON",person)
      const personWithLeaders = {
        id: resolvedPersonId,
        person_id: person.person_id,
        full_name: person.fullName,
        email: person.email,
        leader_at_1: person.leader1,
        leader_at_12: person.leader12 || "",
        leader_at_144: person.leader144 || "",
        phone: person.phone || "",
        ...(isTicketedEvent && {
          priceName: "",
          price: 0,
          ageGroup: "",
          paymentMethod: "Cash",
          paidAmount: 0,
        }),
      };

      const response = await authFetch(
        `${BACKEND_URL}/events/${encodeURIComponent(eventId)}/persistent-attendees`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            associate: true,
            attendee: personWithLeaders,
            session_id: event?.session_id,
            event_name: event?.eventName || event?.event_name,
            event_type: event?.eventType || event?.event_type || "cells",
          }),
        },
      );
      if (!response.ok) {
        throw new Error(`Association failed: ${response.status}`);
      }

      setPersistentCommonAttendees((prev) => [...prev, personWithLeaders]);
      setCheckedIn((prev) => ({ ...prev, [resolvedPersonId]: false }));

      if (isTicketedEvent) {
        setAttendeeTicketInfo((prev) => ({
          ...prev,
          [resolvedPersonId]: {
            priceName: "",
            price: 0,
            ageGroup: "",
            paymentMethod: "Cash",
            paidAmount: 0,
            paid: 0,
            owing: 0,
            change: 0,
          },
        }));
      }

      toast.success(`${person.fullName} associated with this event`);
      window.dispatchEvent(
        new CustomEvent("attendanceUpdated", {
          detail: {
            eventId: getBaseEventId(event),
            attendanceEventId: eventId,
          },
        }),
      );
    } catch (error) {
      console.error("Failed to associate person:", error);
      const message =
        error instanceof Error ? error.message : String(error);
      toast.error(
        `Could not associate ${person.fullName} with this event: ${message}`,
      );
    }
  };

  const handleRemoveAttendee = async (personId, personName) => {
    try {
      const updatedAttendees = persistentCommonAttendees.filter(
        (p) => p.id !== personId,
      );
      setPersistentCommonAttendees(updatedAttendees);
      console.log("HEReeeE",personId)

      setCheckedIn((prev) => {
        const newState = { ...prev };
        delete newState[personId];
        return newState;
      });

      setDecisions((prev) => {
        const newState = { ...prev };
        delete newState[personId];
        return newState;
      });

      setDecisionTypes((prev) => {
        const newState = { ...prev };
        delete newState[personId];
        return newState;
      });

      if (isTicketedEvent) {
        setAttendeeTicketInfo((prev) => {
          const newState = { ...prev };
          delete newState[personId];
          return newState;
        });
      }
      toast.success("Removed associated attendee");
      try {
        const payload = {
          associate: false,
          attendee: {
            person_id: personId,
            id: personId,
            full_name: personName || "",
          },
          session_id: event?.session_id,
          event_name:
            event?.eventName || event?.event_name || event?.["Event Name"] || "",
          event_type: event?.eventType || event?.event_type || "cells",
        };

        const response = await authFetch(
          `${BACKEND_URL}/events/${event?.event_id}/persistent-attendees`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
        );
        if (!response.ok) {
          toast.error("Failed to save removal to database. Please try again.");
        }
      } catch (e) {
        console.error("Failed to remove associate", e);
        toast.error("Failed to save removal to database. Please try again.");
      }

    } catch (error) {
      console.error("Error removing attendee:", error);
      toast.error("Error removing attendee");
    }
  };

  const attendeeFullName = (attendee) => {
    if (!attendee) return "Unknown Person";
    if (attendee.fullName || attendee.full_name) {
      return attendee.fullName || attendee.full_name;
    }
    // Backend records variously use lower-case or capitalized name keys.
    const first = attendee.name || attendee.Name || "";
    const last = attendee.surname || attendee.Surname || attendee.last_name || "";
    return `${first} ${last}`.trim() || attendee.email || "Unknown Person";
  };

  const getAllCommonAttendees = useCallback(() => {
    const persistent = [...(persistentCommonAttendees || [])];
    let savedAttendees = [];

    if (event?.attendance?.attendees?.length > 0) {
      savedAttendees = event.attendance.attendees;
    } else if (event?.attendance_data?.attendees?.length > 0) {
      savedAttendees = event.attendance_data.attendees;
    } else if (event?.attendees?.length > 0) {
      savedAttendees = event.attendees;
    }

    const combinedMap = new Map();
    
    persistent.forEach((att) => {
      if (att && att.id) {
        const attendeeId = att.id;
        if (attendeeId && !combinedMap.has(attendeeId)) {
          combinedMap.set(attendeeId, {
            id: attendeeId,
            person_id: att.person_id || "",
            name: att.name || att.Name || String(att.fullName || att.full_name || "").split(" ")[0],
            fullName: attendeeFullName(att),
            surname:
              att.surname ||
              att.Surname ||
              att.last_name ||
              String(att.fullName || att.full_name || "").split(" ").slice(1).join(" "),
            email: att.email || "",
            leader12: att.leader12 || "",
            leader144: att.leader144 || "",
            phone: att.phone || "",
            invitedBy: att.invitedBy || "",
            priceName: att.priceName || "",
            price: att.price || 0,
            ageGroup: att.ageGroup || "",
            paymentMethod: att.paymentMethod || "",
            paidAmount: att.paidAmount || 0,
            isPersistent: true,
          });
        }
      }
    });

    savedAttendees.forEach((savedAtt) => {
      if (savedAtt && savedAtt.id) {
        const attendeeId = savedAtt.id;
        if (attendeeId && !combinedMap.has(attendeeId)) {
          combinedMap.set(attendeeId, {
            id: attendeeId,
            name:
              savedAtt.name ||
              savedAtt.Name ||
              String(savedAtt.fullName || savedAtt.full_name || "").split(" ")[0],
            fullName: attendeeFullName(savedAtt),
            surname:
              savedAtt.surname ||
              savedAtt.Surname ||
              savedAtt.last_name ||
              String(savedAtt.fullName || savedAtt.full_name || "")
                .split(" ")
                .slice(1)
                .join(" "),
            email: savedAtt.email || "",
            leader12: savedAtt.leader12 || "",
            leader144: savedAtt.leader144 || "",
            phone: savedAtt.phone || "",
            priceName: savedAtt.priceName || "",
            price: savedAtt.price || 0,
            ageGroup: savedAtt.ageGroup || "",
            paymentMethod: savedAtt.paymentMethod || "",
            paidAmount: savedAtt.paidAmount || 0,
            checked_in: savedAtt.checked_in !== false,
            decision: savedAtt.decision || "",
            isPersistent: false,
          });
        }
      }
    });

    return Array.from(combinedMap.values());
  }, [persistentCommonAttendees, event]);

  const attendeesCount = Object.keys(checkedIn).filter(
    (id) => checkedIn[id],
  ).length;
  console.log("Attendees checked in:", attendeesCount);

  const decisionsCount = Object.keys(decisions).filter(
    (id) => decisions[id],
  ).length;
  console.log("Total decisions made:", decisionsCount);
  const firstTimeCount = Object.values(decisionTypes).filter(
    (type) => type === "first-time",
  ).length;
  console.log("First-time decisions count:", firstTimeCount);
  const reCommitmentCount = Object.values(decisionTypes).filter(
    (type) => type === "re-commitment",
  ).length;
  console.log("Re-commitment decisions count:", reCommitmentCount);

  const [filteredCommonAttendees, setFilteredCommonAttendees] = useState([]);
  useEffect(() => {
    const term = searchName.trim().toLowerCase();
    const filtered = getAllCommonAttendees().filter((person) => {
      if (!term) return true;
      const name = String(person?.fullName || person?.name || "").toLowerCase();
      const email = String(person?.email || "").toLowerCase();
      return name.includes(term) || email.includes(term);
    });
    setFilteredCommonAttendees(filtered);
  }, [getAllCommonAttendees, searchName]);

  const subtotals = isTicketedEvent
    ? computeTicketSubtotals(filteredCommonAttendees, (person) => {
        const savedTicket = attendeeTicketInfo[person.id] || {};
        return {
          price:
            savedTicket?.price != null && savedTicket?.price !== ""
              ? savedTicket.price
              : person.price,
          paidAmount: savedTicket?.paidAmount ?? person.paidAmount ?? 0,
        };
      })
    : null;

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const allPeople = getAllCommonAttendees();
    const attendeesList = Object.keys(checkedIn).filter((id) => checkedIn[id]);
    const finalHeadcount = manualHeadcount ? parseInt(manualHeadcount) : 0;

    // const eventId = getAttendanceEventId(event);
    const eventId = event?.event_id;
    

    if (!eventId) {
      toast.error("Event ID is missing, cannot submit attendance.");
      setIsSaving(false);
      return;
    }

    try {
      const selectedAttendees = attendeesList
        .map((id) => {
          const person = allPeople.find((p) => p && p.id === id);
          if (!person) return null;

          const ticketInfo = attendeeTicketInfo[id] || person;

          const price = ticketInfo.price || 0;
          const paid = ticketInfo.paidAmount || 0;
          let owing = 0;
          let change = 0;

          if (paid >= price) {
            owing = 0;
            change = paid - price;
          } else if (paid > 0 && paid < price) {
            owing = price - paid;
            change = 0;
          } else {
            owing = price;
            change = 0;
          }
          
          const attendee = {
            id: person.id,
            name: person.fullName || "",
            email: person.email || "",
            fullName: person.fullName || "",
            leader12: person.leader12 || "",
            leader144: person.leader144 || "",
            phone: person.phone || "",
            time: new Date().toISOString(),
            decision: decisions[id] ? decisionTypes[id] || "" : "",
            checked_in: true,
            isPersistent: true,
          };

          if (isTicketedEvent) {
            attendee.priceName = ticketInfo.priceName || "";
            attendee.price = price;
            attendee.ageGroup = ticketInfo.ageGroup || "";
            attendee.paymentMethod = ticketInfo.paymentMethod || "";
            attendee.paidAmount = paid;
            attendee.paid = paid;
            attendee.owing = owing;
            attendee.change = change;
          }

          return attendee;
        })
        .filter((attendee) => attendee !== null);

      const shouldMarkAsDidNotMeet =
        didNotMeet && attendeesList.length === 0 && finalHeadcount === 0;
      const payload = {
        attendees: shouldMarkAsDidNotMeet ? [] : selectedAttendees,
        persistent_attendees: persistentCommonAttendees.map((p) => {
          const ticketOverride = isTicketedEvent
            ? attendeeTicketInfo[p.id] || {}
            : {};
          const price =
            ticketOverride.price != null && ticketOverride.price !== ""
              ? ticketOverride.price
              : p.price || 0;
          const paid = ticketOverride.paidAmount ?? p.paidAmount ?? 0;
          let owing = 0;
          let change = 0;

          if (paid >= price) {
            owing = 0;
            change = paid - price;
          } else if (paid > 0 && paid < price) {
            owing = price - paid;
            change = 0;
          } else {
            owing = price;
            change = 0;
          }

          return {
            id: p.id,
            name: p.fullName,
            fullName: p.fullName,
            email: p.email,
            leader12: p.leader12,
            leader144: p.leader144,
            phone: p.phone,
            invitedBy: p.invitedBy || "",
            ...(isTicketedEvent && {
              priceName: ticketOverride.priceName || p.priceName || "",
              price: price,
              ageGroup: ticketOverride.ageGroup || p.ageGroup || "",
              paymentMethod:
                ticketOverride.paymentMethod || p.paymentMethod || "",
              paidAmount: paid,
              paid: paid,
              owing: owing,
              change: change,
            }),
          };
        }),
        leaderEmail: currentUser?.email || "",
        leaderName:
          `${currentUser?.name || ""} ${currentUser?.surname || ""}`.trim(),
        leader12: event?.leader12 || "",
        did_not_meet: shouldMarkAsDidNotMeet,
        isTicketed: isTicketedEvent,
        week: get_current_week_identifier(),
        headcount: finalHeadcount,
        session_id: event?.session_id || "",
        event_name: event?.eventName || "",
        event_type: event?.eventType || event?.event_type_name || "Cells",
      };

      console.log("Saving payload:", payload);

      let result;

      if (typeof onSubmit === "function") {
        result = await onSubmit(payload);
      } else {
        const response = await authFetch(
          `${BACKEND_URL}/submit-attendance/${eventId}`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          },
        );
        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(
            `HTTP error! status: ${response.status}, details: ${errorText}`,
          );
        }
        result = await response.json();
      }

      if (result && result.success) {
        // ─── NEW: Fire consolidation tasks for each person who made a decision ───
        // Only fire if we haven't already done so (prevents double-fire on double-click)
        if (!consolidationsCreated) {
          setConsolidationsCreated(true);

          const decisionMakers = selectedAttendees.filter(
            (attendee) => decisions[attendee.id] === true,
          );

          if (decisionMakers.length > 0) {
            const consolidationResults = await Promise.allSettled(
              decisionMakers.map(async (attendee) => {
                // Map frontend decision type to backend expected values
                const rawType = decisionTypes[attendee.id];
                const decisionType =
                  rawType === "first-time" ? "first_time" : "recommitment";

                // 1. Create the consolidation record
                const consolidationResult = await createCellConsolidation({
                  person: attendee,
                  decisionType,
                  eventId: event?.event_id || "",
                  session_id: event?.session_id || ""
                });

                // 2. Also create the due-date follow-up task (mirrors ServiceCheckIn logic)
                try {
                  const leaderInfo = getHighestAvailableLeader(attendee);
                  if (leaderInfo.hasLeader) {
                    const resolvedLeaderEmail = resolveLeaderEmail(
                      leaderInfo.leader,
                      attendee,
                    );
                    if (resolvedLeaderEmail) {
                      await createCellConsolidationTaskForLeader({
                        leaderName: leaderInfo.leader,
                        leaderEmail: resolvedLeaderEmail,
                        leaderId: leaderInfo.id || "",
                        person: attendee,
                        eventId,
                      });
                    }
                  }
                } catch (taskErr) {
                  // Don't block the overall result if only the task fails
                  console.error(
                    `Due-date task failed for ${attendee.fullName}:`,
                    taskErr,
                  );
                }

                return consolidationResult;
              }),
            );

            // Count outcomes
            const succeeded = consolidationResults.filter(
              (r) => r.status === "fulfilled" && r.value?.success,
            ).length;
            const skipped = consolidationResults.filter(
              (r) => r.status === "fulfilled" && r.value?.skipped,
            );
            const failed = consolidationResults.filter(
              (r) => r.status === "rejected",
            );

            // Log any failures
            failed.forEach((r, i) => {
              console.error(`Consolidation task ${i} failed:`, r.reason);
            });

            // Notify skipped (no leader assigned)
            skipped.forEach((r) => {
              toast.warning(
                `Could not create consolidation for ${r.value.name} — no leader assigned`,
              );
            });

            if (succeeded > 0) {
              toast.success(
                `${succeeded} consolidation task${succeeded > 1 ? "s" : ""} created for leader${succeeded > 1 ? "s" : ""}`,
              );
            }

            if (failed.length > 0) {
              toast.warning(
                "Attendance saved, but some consolidation tasks could not be created",
              );
            }
          }
        }
        // ─── END NEW ───

        setIsSaving(false);
        await refreshGlobalPeopleCache();
        if (typeof onClose === "function") onClose();
        if (typeof onAttendanceSubmitted === "function") {
          onAttendanceSubmitted().catch(console.error);
        }
        loadPersistentAttendees(eventId).catch(console.error);
        loadEventStatistics().catch(console.error);
        toast.success("Attendance saved successfully!");
      } else {
        throw new Error(result?.message || "Failed to save attendance");
      }
    } catch (error) {
      console.error("Error saving attendance:", error);
      toast.error(
        error.message || "Failed to save attendance. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const downloadAttendanceData = (everyone = false) => {  
    try {
      const allPeople = getAllCommonAttendees();
      const checkedInIds = Object.keys(checkedIn).filter((id) => checkedIn[id]);
      const finalHeadcountExport = resolveDownloadHeadcount(
        manualHeadcount,
        checkedInIds.length,
      );

      // Default: only people actually checked in are exported. With
      // `everyone: true` every associated person is included (checked-in
      // people plus paid no-shows / registrants) so the money still counts.
      const exportIds = pickDownloadPeople(allPeople, checkedInIds, {
        includeEveryone: everyone,
      }).map((p) => p.id);

      const rowsToExport = exportIds
        .map((id) => {
          const person = allPeople.find((p) => p && p.id === id);
          if (!person) return null;

          const financials = isTicketedEvent ? calculateFinancials(id) : null;
          const isCheckedIn = !!checkedIn[id];

          return {
            "Event Name": event?.eventName || "N/A",
            "Event Date": event?.date || "N/A",
            Name: person.fullName || "N/A",
            Email: person.email || "N/A",
            "Leader @12": displayLeader(person.leader12, "N/A"),
            "Leader @144": displayLeader(person.leader144, "N/A"),
            Phone: person.phone || "N/A",
            Decision: decisionTypes[id] || "N/A",
            Status: didNotMeet
              ? "Did Not Meet"
              : isCheckedIn
                ? "Complete"
                : "Not Checked In",
            // Headcount is filled once per export below — it's an
            // event-level figure, not a per-person field.
            Headcount: "",
            ...(isTicketedEvent && {
              "Price Tier":
                attendeeTicketInfo[id]?.priceName || person.priceName || "N/A",
              "Price (R)":
                attendeeTicketInfo[id]?.price || person.price || "N/A",
              "Age Group":
                attendeeTicketInfo[id]?.ageGroup || person.ageGroup || "N/A",
              "Payment Method":
                attendeeTicketInfo[id]?.paymentMethod ||
                person.paymentMethod ||
                "N/A",
              "Paid (R)": financials?.paid || 0,
              "Owing (R)": financials?.owing || 0,
              "Change (R)": financials?.change || 0,
            }),
          };
        })
        .filter((att) => att !== null);

      if (rowsToExport.length === 0 && didNotMeet) {
        buildXlsFromRows(
          [
            {
              "Event Name": event?.eventName || "N/A",
              "Event Date": event?.date || "N/A",
              Name: "No attendees - Event Did Not Meet",
              Email: "",
              "Leader @12": "",
              "Leader @144": "",
              Phone: "",
              Decision: "",
              Status: "Did Not Meet",
              Headcount: finalHeadcountExport,
              ...(isTicketedEvent && {
                "Price Tier": "N/A",
                "Price (R)": "N/A",
                "Age Group": "N/A",
                "Payment Method": "N/A",
                "Paid (R)": "N/A",
                "Owing (R)": "N/A",
                "Change (R)": "N/A",
              }),
            },
          ],
          `attendance_${(event?.eventName || "event").replace(/\s/g, "_")}_did_not_meet`,
        );
        return;
      }

      if (rowsToExport.length === 0) {
        toast.info("No attendance data to download");
        return;
      }

      if (!isTicketedEvent && rowsToExport.length > 0) {
        // Non-ticketed events have no totals row: the headcount lives on the
        // first row so it appears exactly once per export.
        rowsToExport[0].Headcount = finalHeadcountExport;
      }

      if (isTicketedEvent) {
        const totalPrice = numericFieldSum(rowsToExport, "Price (R)");
        const totalPaid = numericFieldSum(rowsToExport, "Paid (R)");
        const totalOwing = numericFieldSum(rowsToExport, "Owing (R)");
        const totalChange = numericFieldSum(rowsToExport, "Change (R)");

        rowsToExport.push({
          // Leading cells left blank: a visible space before the total amounts.
          "Event Name": "",
          "Event Date": "",
          Name: "TOTAL",
          Email: "",
          "Leader @12": "",
          "Leader @144": "",
          Phone: "",
          Decision: "",
          Status: "",
          Headcount: finalHeadcountExport,
          "Price Tier": "",
          "Price (R)": totalPrice.toFixed(2),
          "Age Group": "",
          "Payment Method": "",
          "Paid (R)": totalPaid.toFixed(2),
          "Owing (R)": totalOwing.toFixed(2),
          "Change (R)": totalChange.toFixed(2),
        });
      }

      buildXlsFromRows(
        rowsToExport,
        `${everyone ? "everyone" : "attendance"}_${(event?.eventName || "event").replace(/\s/g, "_")}_${didNotMeet ? "did_not_meet" : "complete"}`,
      );

      toast.success(
        everyone
          ? `Downloaded ${rowsToExport.length} associated people`
          : `Downloaded ${rowsToExport.length} attendance records`,
      );
    } catch (err) {
      console.error("Download failed:", err);
      toast.error("Failed to download attendance data");
    }
  };

  const buildXlsFromRows = (rows, fileBaseName = "export") => {
    if (!rows || rows.length === 0) {
      toast.info("No data to export");
      return;
    }

    const escapeHtml = (s) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    // Ensure header row includes all possible keys from all rows so columns
    // like Paid/Owing/Change/Decision appear even if the first row lacks them.
    const headerSet = rows.reduce((set, r) => {
      Object.keys(r || {}).forEach((k) => set.add(k));
      return set;
    }, new Set());
    const headers = Array.from(headerSet);

    let html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>table{border-collapse:collapse;width:100%;font-family:Calibri,Arial,sans-serif;}th{background-color:#a3aca3ff;color:white;font-weight:bold;padding:12px 8px;text-align:center;border:1px solid #ddd;font-size:11pt;white-space:nowrap;}td{padding:8px;border:1px solid #ddd;font-size:10pt;text-align:left;}tr:nth-child(even){background-color:#f2f2f2;}</style></head><body><table border="1"><thead><tr>`;

    headers.forEach((h) => {
      html += `<th>${escapeHtml(h)}</th>`;
    });
    html += `</tr></thead><tbody>`;
    rows.forEach((row) => {
      html += `<tr>`;
      headers.forEach((h) => {
        html += `<td>${escapeHtml(row[h] || "")}</td>`;
      });
      html += `</tr>`;
    });
    html += `</tbody></table></body></html>`;

    const blob = new Blob([html], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileBaseName}_${new Date().toISOString().split("T")[0]}.xls`;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 100);
  };

  const handleDidNotMeet = () => {
    setShowDidNotMeetConfirm(true);
  };

  const confirmDidNotMeet = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setShowDidNotMeetConfirm(false);
    setDidNotMeet(true);
    setCheckedIn({});
    setDecisions({});
    setManualHeadcount("");
    headcountEditedRef.current = false;
    setAttendeeTicketInfo({});

    const eventId = getAttendanceEventId(event);

    if (!eventId) {
      setIsSaving(false);
      return;
    }

    try {
      const payload = {
        event_id: eventId,
        attendees: [],
        persistent_attendees: persistentCommonAttendees.map((p) => {
          const ticketOverride = isTicketedEvent
            ? attendeeTicketInfo[p.id] || {}
            : {};
          return {
            id: p.id,
            fullName: p.fullName,
            email: p.email || "",
            leader12: p.leader_at_12 || "",
            leader144: p.leader144 || "",
            phone: p.phone || "",
            ...(isTicketedEvent && {
              priceName: ticketOverride.priceName || p.priceName || "",
              price:
                ticketOverride.price != null && ticketOverride.price !== ""
                  ? ticketOverride.price
                  : p.price || 0,
              ageGroup: ticketOverride.ageGroup || p.ageGroup || "",
              paymentMethod:
                ticketOverride.paymentMethod || p.paymentMethod || "",
              paidAmount: ticketOverride.paidAmount ?? p.paidAmount ?? 0,
            }),
          };
        }),
        leaderEmail:event?.eventLeaderEmail || "",
        leaderName: event?.eventLeaderName,    
        leader12: event?.leader12,
        session_id:event?.session_id,
         did_not_meet: true,
        isTicketed: isTicketedEvent,
        week: get_current_week_identifier(),
        event_type: event?.eventType || event?.event_type_name || "Cells",
        event_name: event?.eventName
      };

      let result;

      if (typeof onSubmit === "function") {
        result = await onSubmit(payload);
      } else {
        const response = await authFetch(
          `${BACKEND_URL}/submit-attendance/${eventId}`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          },
        );
        result = await response.json();
        result.success = response.ok;
      }

      if (result?.success) {
        if (typeof onClose === "function") onClose();
        if (typeof onAttendanceSubmitted === "function") {
          onAttendanceSubmitted().catch(console.error);
        }
      } else {
        toast.error(
          result?.message ||
            result?.detail ||
            "Failed to mark event as 'Did Not Meet'.",
        );
      }
    } catch (error) {
      console.error("Error marking event as 'Did Not Meet':", error);
      toast.error(
        "Something went wrong while marking event as 'Did Not Meet'.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const cancelDidNotMeet = () => {
    setShowDidNotMeetConfirm(false);
  };

  // ─── handleAddPersonDialogSave — refresh people and associate the created person ───
  const handleAddPersonDialogSave = async (responseData) => {
    const created = responseData?.person || responseData || {};
    const createdPerson = {
      fullName:
        `${created.Name || created.name || addPersonDialogForm.name || ""} ${created.Surname || created.surname || addPersonDialogForm.surname || ""}`.trim(),
      email: created.Email || created.email || addPersonDialogForm.email || "",
      phone:
        created.Number || created.number || addPersonDialogForm.number || "",
      leader1: created["Leader @1"] || created.leader1 || "",
      leader12: created["Leader @12"] || created.leader12 || "",
      leader144: created["Leader @144"] || created.leader144 || "",
      leaders: created.leaders || [],
      Name: created.Name || created.name || addPersonDialogForm.name || "",
      Surname:
        created.Surname || created.surname || addPersonDialogForm.surname || "",
      Email: created.Email || created.email || addPersonDialogForm.email || "",
      Number:
        created.Number || created.number || addPersonDialogForm.number || "",
    };

    refreshGlobalPeopleCache();
    clearGlobalPeopleCache();
    fetchPeople(associateSearch);
    setAddPersonDialogForm(EMPTY_ADD_PERSON_FORM);

    if (createdPerson.fullName || createdPerson.email) {
      try {
        await handleAssociatePerson(createdPerson);
      } catch (err) {
        console.error("Failed to associate newly added person:", err);
      }
    }
  };

  // ─── handlePersonAdded — associates the new person and creates follow-up tasks ───
  const handlePersonAdded = async (newPerson) => {
    console.log("New person created:", newPerson);

    // Refresh backend cache and clear local cache
    refreshGlobalPeopleCache();
    clearGlobalPeopleCache();
    fetchPeople(associateSearch);

    if (event && event.eventType === "cell") {
      fetchCommonAttendees(event._id || event.id);
    }
    setShowAddPersonModal(false);

    // Build person object from the created person response
    const createdPerson = {
      fullName:
        `${newPerson.Name || newPerson.name || ""} ${newPerson.Surname || newPerson.surname || ""}`.trim(),
      email: newPerson.Email || newPerson.email || "",
      phone: newPerson.Number || newPerson.phone || "",
      // Correct field mapping from POST /people response
      leader12: newPerson["Leader @12"] || newPerson.leader12 || "",
      leader144: newPerson["Leader @144"] || newPerson.leader144 || "",
      leader1: newPerson["Leader @1"] || newPerson.leader1 || "",
      // Pass through the leaders array if returned, for resolveLeaderEmail
      leaders: newPerson.leaders || [],
      // Pass through raw fields for createCellConsolidationTaskForLeader
      Name: newPerson.Name || newPerson.name || "",
      Surname: newPerson.Surname || newPerson.surname || "",
      Email: newPerson.Email || newPerson.email || "",
      Number: newPerson.Number || newPerson.phone || "",
    };

    await handleAssociatePerson(createdPerson);

    // Resolve the event ID for the consolidation record
    let eventId = event?.original_event_id || event?._id || event?.id || "";
    if (eventId && eventId.includes("_")) {
      eventId = eventId.split("_")[0];
    }

    // Check if there is a leader to assign to before attempting either call
    const assignedTo = resolveAssignedTo(createdPerson);

    if (!assignedTo) {
      toast.warning(
        `Person created but no consolidation task was made — no leader assigned`,
      );
      return;
    }

    // Do not auto-create a consolidation record when adding a person.
    // Consolidations are captured manually; consolidation tasks are created
    // automatically by the backend when a consolidation is captured.

    // Create follow-up task for new person. New person tasks must go to Leader @12.
    try {
      const leaderInfo = (() => {
        const l12 = getLeaderAt12ForPerson(createdPerson);
        if (l12) return { leader: l12, hasLeader: true };
        const fallback = resolveAssignedTo(createdPerson);
        return fallback ? { leader: fallback, hasLeader: true } : { leader: "", hasLeader: false };
      })();
      if (leaderInfo.hasLeader) {
        const resolvedLeaderEmail = resolveLeaderEmail(
          leaderInfo.leader,
          createdPerson,
        );
        if (resolvedLeaderEmail) {
          const leaderRecord = resolveLeaderRecord(leaderInfo.leader);
          await createCellConsolidationTaskForLeader({
            leaderName: leaderRecord?.fullName || leaderInfo.leader,
            leaderEmail: resolvedLeaderEmail,
            leaderId: leaderRecord?._id || leaderRecord?.person_id || "",
            person: createdPerson,
            eventId,
          });
        } else {
          console.warn(
            "Leader found but no email resolvable — skipping due-date task",
          );
        }
      }
    } catch (taskErr) {
      // Do not block person creation/association.
      console.error(
        "Failed to create new-person follow-up task:",
        taskErr,
      );
    }
  };
  // ─── END NEW ───

  console.log("Event object:", event);
  console.log("Price tiers:", event?.priceTiers);
  console.log("Full event keys:", Object.keys(event || {}));

  const renderMobileAttendeeCard = (person) => {
    const isCheckedIn = checkedIn[person.id];
    const financials = isTicketedEvent ? calculateFinancials(person.id) : null;

    return (
      <div key={person.id} style={styles.mobileAttendeeCard}>
        <div style={styles.mobileCardRow}>
          <div style={styles.mobileCardInfo}>
            <div style={styles.mobileCardName}>
              {person.fullName}
              <button
                onClick={() => handleRemoveAttendee(person.id, person.fullName)}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  padding: "4px",
                  marginLeft: "8px",
                  borderRadius: "4px",
                  color: theme.palette.error.main,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  verticalAlign: "middle",
                }}
                title="Remove from attendees"
              >
                <X size={16} />
              </button>
            </div>
            <div style={styles.mobileCardEmail}>{person.email}</div>
            {!isTicketedEvent && (
              <>
                {/* <div
                  style={{
                    fontSize: "12px",
                    color: theme.palette.text.secondary,
                  }}
                >
                  Leader @12: {person.leader12}
                </div> */}
                <div
                  style={{
                    fontSize: "12px",
                    color: theme.palette.text.secondary,
                  }}
                >
                  Phone: {person.phone}
                </div>
              </>
            )}
            {isTicketedEvent && (
              <div
                style={{
                  fontSize: "12px",
                  color: theme.palette.text.secondary,
                  marginTop: "4px",
                }}
              >
                {attendeeTicketInfo[person.id]?.priceName ||
                  person.priceName ||
                  "No ticket selected"}
                {(attendeeTicketInfo[person.id]?.price || person.price) &&
                  ` - R${attendeeTicketInfo[person.id]?.price || person.price}`}
                {financials && (
                  <div style={{ marginTop: "4px", fontSize: "11px" }}>
                    Paid: R{financials.paid} | Owing: R{financials.owing} |
                    Change: R{financials.change}
                  </div>
                )}
              </div>
            )}
          </div>
          <button
            style={{
              ...styles.radioButton,
              ...(isCheckedIn ? styles.radioButtonChecked : {}),
              cursor: isFutureSession ? "not-allowed" : "pointer",
            }}
            onClick={() => handleCheckIn(person.id)}
            disabled={isFutureSession}
            title={isFutureSession ? "Can't check in until the session happens" : undefined}
          >
            {isCheckedIn && <span style={styles.radioButtonInner}>✓</span>}
          </button>
        </div>

        {isCheckedIn && !isTicketedEvent && (
          <div style={{ marginTop: "8px" }}>
            <div style={styles.inputGroup}>
              {/* <label style={styles.label}>Decision</label> */}
              <div style={styles.decisionDropdown}>
                <button
                  style={styles.decisionButton}
                  onClick={() =>
                    setOpenDecisionDropdown(
                      openDecisionDropdown === person.id ? null : person.id,
                    )
                  }
                >
                  <span>
                    {decisionTypes[person.id]
                      ? decisionOptions.find(
                          (opt) => opt.value === decisionTypes[person.id],
                        )?.label
                      : "Select Decision"}
                  </span>
                  <ChevronDown size={16} />
                </button>
                {openDecisionDropdown === person.id && (
                  <div style={styles.decisionMenu}>
                    {decisionOptions.map((option) => (
                      <div
                        key={option.value}
                        style={styles.decisionMenuItem}
                        onClick={() =>
                          handleDecisionTypeSelect(person.id, option.value)
                        }
                        onMouseEnter={(e) =>
                          (e.target.style.background =
                            theme.palette.action.hover)
                        }
                        onMouseLeave={(e) =>
                          (e.target.style.background = "transparent")
                        }
                      >
                        {option.label}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const styles = {
    overlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: isDarkMode ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.45)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 9999,
      padding: 10,
    },
    modal: {
      position: "relative",
      background: theme.palette.background.paper,
      padding: 0,
      borderRadius: 12,
      width: "100%",
      maxWidth: 1400,
      maxHeight: "90vh",
      display: "flex",
      flexDirection: "column",
      boxSizing: "border-box",
      overflow: "hidden",
      border: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.primary,
    },
    header: {
      padding: "clamp(12px, 2.5vw, 20px) clamp(16px, 3vw, 30px)",
      borderBottom: `1px solid ${theme.palette.divider}`,
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 10,
      background: theme.palette.background.default,
    },
    title: {
      fontSize: "clamp(18px, 4vw, 24px)",
      fontWeight: 600,
      margin: 0,
      color: theme.palette.text.primary,
      display: "flex",
      alignItems: "center",
      gap: 12,
      flexWrap: "wrap",
    },
    subtitle: {
      margin: "4px 0 0",
      fontSize: 13,
      color: theme.palette.text.secondary,
    },
    ticketBadge: {
      background: theme.palette.warning.main,
      color: theme.palette.warning.contrastText || "#000",
      padding: "4px 12px",
      borderRadius: 12,
      fontSize: 12,
      fontWeight: 600,
      textTransform: "uppercase",
    },
    cellConsolidationBadge: {
      background: theme.palette.success.main,
      color: theme.palette.success.contrastText || "#2d6bbd",
      padding: "4px 12px",
      borderRadius: 12,
      fontSize: 12,
      fontWeight: 600,
      textTransform: "uppercase",
    },
    addPersonBtn: {
      background: theme.palette.primary.main,
      color: theme.palette.primary.contrastText,
      border: "none",
      padding: "8px 14px",
      borderRadius: 8,
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      gap: 8,
      fontSize: 14,
      fontWeight: 500,
      whiteSpace: "nowrap",
    },
    addPersonIconBtn: {
      background: "none",
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 10,
      padding: 8,
      cursor: "pointer",
      color: theme.palette.primary.main,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      transition: "all 0.2s",
    },
    tabsContainer: {
      borderBottom: `1px solid ${theme.palette.divider}`,
      padding: "0 clamp(12px, 3vw, 30px)",
      display: "flex",
      gap: 0,
      position: "relative",
    },
    mobileMenuButton: {
      background: "none",
      border: "none",
      padding: 12,
      cursor: "pointer",
      color: theme.palette.primary.main,
      display: isMobile ? "flex" : "none",
      alignItems: "center",
    },
    tab: {
      padding: "clamp(10px, 2vw, 16px) clamp(12px, 2vw, 24px)",
      fontSize: 14,
      fontWeight: 600,
      background: "none",
      border: "none",
      borderBottom: "3px solid transparent",
      cursor: "pointer",
      color: theme.palette.text.secondary,
      transition: "all 0.2s",
      whiteSpace: "nowrap",
      flex: isMobile ? "1" : "none",
    },
    tabActive: {
      color: theme.palette.primary.main,
      borderBottom: `3px solid ${theme.palette.primary.main}`,
    },
    contentArea: {
      flex: 1,
      overflowY: "auto",
      padding: "clamp(12px, 3vw, 20px) clamp(12px, 3vw, 30px)",
    },
    searchBox: { position: "relative", marginBottom: 16 },
    searchIcon: {
      position: "absolute",
      left: 12,
      top: "50%",
      transform: "translateY(-50%)",
      color: theme.palette.text.secondary,
    },
    tableContainer: {
      marginBottom: 16,
      overflowX: "auto",
      WebkitOverflowScrolling: "touch",
      paddingBottom: 8,
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      minWidth: isTicketedEvent ? 1400 : 780,
    },
    th: {
      textAlign: "left",
      padding: "14px 20px",
      borderBottom: `2px solid ${theme.palette.divider}`,
      fontSize: 13,
      color: theme.palette.text.secondary,
      fontWeight: 600,
      textTransform: "uppercase",
      whiteSpace: "nowrap",
      letterSpacing: "0.04em",
    },
    td: {
      padding: "14px 20px",
      borderBottom: `1px solid ${theme.palette.divider}`,
      fontSize: 14,
      color: theme.palette.text.primary,
      whiteSpace: "nowrap",
    },
    radioCell: { textAlign: "center" },
    radioButton: {
      width: 20,
      height: 20,
      borderRadius: "50%",
      border: `2px solid ${theme.palette.primary.main}`,
      background: theme.palette.background.paper,
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      transition: "all 0.2s",
    },
    radioButtonChecked: {
      background: theme.palette.success.main,
      border: `2px solid ${theme.palette.success.main}`,
    },
    radioButtonInner: {
      color: "#fff",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    },
    decisionDropdown: { position: "relative", display: "inline-block" },
    decisionButton: {
      display: "flex",
      alignItems: "center",
      gap: 8,
      padding: "8px 12px",
      background: theme.palette.action.hover,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 6,
      cursor: "pointer",
      fontSize: 14,
      color: theme.palette.text.primary,
      minWidth: isMobile ? 140 : 180,
      justifyContent: "space-between",
    },
    decisionMenu: {
      position: "absolute",
      top: "100%",
      left: "0",
      marginTop: 4,
      background: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 6,
      boxShadow: theme.shadows[4],
      zIndex: 10000,
      minWidth: isMobile ? 140 : 200,
      maxHeight: 300,
      overflowY: "auto",
    },
    decisionMenuItem: {
      padding: "10px 12px",
      cursor: "pointer",
      fontSize: 14,
      color: theme.palette.text.primary,
      transition: "background 0.15s",
    },
    priceTierDropdown: { position: "relative", display: "inline-block" },
    priceTierButton: {
      display: "flex",
      alignItems: "center",
      gap: 4,
      padding: "6px 10px",
      background: theme.palette.action.hover,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 4,
      cursor: "pointer",
      fontSize: 13,
      color: theme.palette.text.primary,
      minWidth: 120,
      justifyContent: "space-between",
    },
    priceTierMenu: {
      position: "absolute",
      top: "100%",
      left: "0",
      marginTop: 2,
      background: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 4,
      boxShadow: theme.shadows[4],
      zIndex: 10000,
      minWidth: 180,
      maxHeight: 250,
      overflowY: "auto",
    },
    priceTierMenuItem: {
      padding: "8px 12px",
      cursor: "pointer",
      fontSize: 13,
      color: theme.palette.text.primary,
      borderBottom: `1px solid ${theme.palette.divider}`,
    },
    paymentMethodSelect: {
      padding: "6px 8px",
      background: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 4,
      fontSize: 13,
      color: theme.palette.text.primary,
      cursor: "pointer",
      minWidth: 100,
    },
    paidInput: {
      padding: "6px 8px",
      background: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 4,
      fontSize: 13,
      color: theme.palette.text.primary,
      width: 90,
    },
    statsContainer: {
      display: isMobile ? "grid" : "flex",
      gridTemplateColumns: isMobile
        ? `repeat(${isTicketedEvent ? 3 : 4}, minmax(0, 1fr))`
        : undefined,
      gap: isMobile ? 6 : 12,
      marginBottom: isMobile ? 12 : 16,
      flexWrap: "wrap",
    },
    statBox: {
      flex: "1 1 200px",
      background: theme.palette.background.default,
      padding: isMobile ? "8px 4px" : "clamp(12px, 2vw, 18px)",
      borderRadius: 8,
      textAlign: "center",
      position: "relative",
      minWidth: 0,
      minHeight: isMobile ? 76 : undefined,
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
      alignItems: "center",
    },
    statBoxInput: {
      flex: "1 1 200px",
      background: theme.palette.background.default,
      padding: isMobile ? "8px 4px" : "clamp(12px, 2vw, 18px)",
      borderRadius: 8,
      textAlign: "center",
      position: "relative",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      minWidth: 0,
      minHeight: isMobile ? 76 : undefined,
      gap: isMobile ? 2 : 0,
    },
    statValueRow: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: isMobile ? 3 : 6,
    },
    headcountInput: {
      fontSize: isMobile ? 18 : "clamp(20px, 3.5vw, 32px)",
      fontWeight: 700,
      color: theme.palette.info.main,
      marginBottom: isMobile ? 0 : 8,
      border: "none",
      borderRadius: 8,
      padding: isMobile ? 0 : "4px 12px",
      width: isMobile ? 40 : 100,
      textAlign: "center",
      background: "transparent",
      outline: "none",
    },
    statNumber: {
      fontSize: isMobile ? 18 : "clamp(20px, 3.5vw, 32px)",
      fontWeight: 700,
      color: theme.palette.success.main,
      marginBottom: isMobile ? 0 : 8,
    },
    statLabel: {
      fontSize: isMobile ? 8 : 13,
      lineHeight: isMobile ? 1.1 : undefined,
      color: theme.palette.text.secondary,
      textTransform: "uppercase",
      fontWeight: 600,
    },
    subtotalRow: {
      background: "rgba(128, 128, 128, 0.08)",
      borderTop: `2px solid ${theme.palette.divider}`,
    },
    subtotalLabel: {
      fontWeight: 700,
      fontSize: 13,
      textTransform: "uppercase",
      letterSpacing: "0.5px",
      color: theme.palette.text.primary,
    },
    subtotalCell: {
      padding: "8px 12px",
      fontWeight: 700,
      fontSize: 13,
    },
    subtotalAmount: {
      fontWeight: 700,
      color: theme.palette.text.primary,
    },
    mobileSubtotal: {
      marginTop: 12,
      padding: "12px 16px",
      borderRadius: 8,
      background: "rgba(128, 128, 128, 0.08)",
      border: `1px solid ${theme.palette.divider}`,
    },
    mobileSubtotalLine: {
      display: "flex",
      justifyContent: "space-between",
      fontSize: 13,
      fontWeight: 700,
      marginTop: 4,
      color: theme.palette.text.secondary,
    },
    decisionBreakdown: {
      fontSize: 14,
      color: theme.palette.text.secondary,
      marginTop: 8,
      display: "flex",
      flexDirection: "column",
      gap: 4,
    },
    footer: {
      padding: isMobile ? "8px 12px" : "clamp(12px, 3vw, 20px)",
      borderTop: `1px solid ${theme.palette.divider}`,
      display: "flex",
      flexDirection: isMobile ? "column" : undefined,
      justifyContent: isMobile ? "center" : "space-between",
      alignItems: isMobile ? "stretch" : undefined,
      gap: isMobile ? 8 : 12,
      flexWrap: isMobile ? "nowrap" : "wrap",
    },
    mobileFooterActions: {
      display: "grid",
      gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
      alignItems: "start",
      justifyItems: "center",
      gap: 4,
      width: "100%",
    },
    mobileFooterAction: {
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 4,
      minWidth: 0,
    },
    mobileFooterLabel: {
      maxWidth: "100%",
      minHeight: 22,
      color: theme.palette.text.secondary,
      fontSize: 9,
      fontWeight: 600,
      lineHeight: 1.15,
      textAlign: "center",
    },
    closeBtn: {
      background: "transparent",
      border: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.primary,
      padding: "12px 20px",
      borderRadius: 6,
      cursor: "pointer",
      fontSize: 16,
      fontWeight: 500,
      flex: isMobile ? "1 1 100%" : "none",
      minWidth: 120,
    },
    didNotMeetBtn: {
      background: theme.palette.error.main,
      color: theme.palette.error.contrastText || "#fff",
      border: "none",
      padding: "12px 20px",
      borderRadius: 6,
      cursor: "pointer",
      fontSize: 16,
      fontWeight: 500,
      flex: isMobile ? "1 1 100%" : "none",
      minWidth: 140,
    },
    saveBtn: {
      background: theme.palette.success.main,
      color: theme.palette.success.contrastText || "#fff",
      border: "none",
      padding: "12px 20px",
      borderRadius: 6,
      cursor: "pointer",
      fontSize: 16,
      fontWeight: 500,
      flex: isMobile ? "1 1 100%" : "none",
      minWidth: 120,
    },
    persistentBadge: {
      background: theme.palette.primary.main,
      color: theme.palette.primary.contrastText || "#fff",
      padding: "2px 8px",
      borderRadius: 4,
      fontSize: 10,
      fontWeight: 600,
      marginLeft: 8,
    },
    iconButton: {
      background: "none",
      border: "none",
      cursor: "pointer",
      padding: 4,
      borderRadius: 4,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: theme.palette.text.primary,
    },
    mobileAttendeeCard: {
      background: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 8,
      padding: 12,
      marginBottom: 12,
    },
    mobileCardRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 12,
    },
    mobileCardInfo: { flex: 1 },
    mobileCardName: {
      fontWeight: 600,
      fontSize: 16,
      color: theme.palette.text.primary,
      marginBottom: 4,
      display: "flex",
      alignItems: "center",
      flexWrap: "wrap",
    },
    mobileCardEmail: {
      fontSize: 14,
      color: theme.palette.text.secondary,
      marginBottom: 4,
    },
    confirmOverlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: isDarkMode ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.45)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 10002,
      padding: 20,
    },
    confirmModal: {
      background: theme.palette.background.paper,
      borderRadius: 12,
      padding: 24,
      maxWidth: 400,
      width: "100%",
      border: `1px solid ${theme.palette.divider}`,
    },
    confirmHeader: { marginBottom: 16 },
    confirmTitle: {
      fontSize: 18,
      fontWeight: 600,
      color: theme.palette.text.primary,
      margin: 0,
      textAlign: "center",
    },
    confirmBody: { marginBottom: 20, textAlign: "center" },
    confirmMessage: {
      fontSize: 16,
      color: theme.palette.text.primary,
      marginBottom: 8,
    },
    confirmSubMessage: {
      fontSize: 14,
      color: theme.palette.text.secondary,
      margin: 0,
    },
    confirmFooter: { display: "flex", gap: 12, justifyContent: "flex-end" },
    confirmCancelBtn: {
      background: "transparent",
      border: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.primary,
      padding: "10px 20px",
      borderRadius: 6,
      cursor: "pointer",
      fontSize: 14,
      fontWeight: 500,
    },
    confirmProceedBtn: {
      background: theme.palette.error.main,
      color: theme.palette.error.contrastText || "#fff",
      border: "none",
      padding: "10px 20px",
      borderRadius: 6,
      cursor: "pointer",
      fontSize: 14,
      fontWeight: 500,
    },
    label: {
      fontSize: 12,
      color: theme.palette.text.secondary,
      marginBottom: 4,
      display: "block",
      fontWeight: 600,
    },
    removeButton: {
      background: "none",
      border: "none",
      cursor: "pointer",
      padding: "4px",
      borderRadius: "4px",
      color: theme.palette.error.main,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      margin: "0 auto",
      transition: "all 0.2s",
    },
    inputGroup: { position: "relative" },
    financialHighlight: {
      background: theme.palette.action.hover,
      padding: "2px 6px",
      borderRadius: 4,
      fontSize: 12,
      fontWeight: 500,
    },
    owingHighlight: {
      color: theme.palette.error.main,
      fontWeight: 600,
    },
    changeHighlight: {
      color: theme.palette.success.main,
      fontWeight: 600,
    },
  };

  if (!isOpen) return null;

  return (
    <>
      <div style={styles.overlay}>
        <div style={styles.modal}>
          <div style={styles.header}>
            <div>
              <h2 style={styles.title}>
                Attendance
                {isTicketedEvent && (
                  <span style={styles.ticketBadge}>Ticketed Event</span>
                )}
              </h2>
              <p style={styles.subtitle}>
                {event?.eventName || "Event"} {event?.date ? `· ${event.date}` : ""}
              </p>
            </div>
            <button
              type="button"
              style={styles.addPersonIconBtn}
              onClick={() => setShowAddPersonDialog(true)}
              aria-label="Add person"
              title="Add person"
            >
              <UserPlus size={18} />
            </button>
            {/* <button
              style={styles.addPersonBtn}
              onClick={() => setShowAddPersonModal(true)}
            >
              <UserPlus size={18} />
              Associate New Person
            </button> */}
          </div>

          <div style={styles.tabsContainer}>
            {isMobile && (
              <button
                style={styles.mobileMenuButton}
                onClick={() => setShowMobileMenu(!showMobileMenu)}
              >
                <Menu size={20} />
              </button>
            )}
            {(!isMobile || showMobileMenu) && (
              <>
                <button
                  style={{
                    ...styles.tab,
                    ...(activeTab === 0 ? styles.tabActive : {}),
                  }}
                  onClick={() => setActiveTab(0)}
                >
                  Capture attendance
                </button>
                <button
                  style={{
                    ...styles.tab,
                    ...(activeTab === 1 ? styles.tabActive : {}),
                  }}
                  onClick={() => setActiveTab(1)}
                >
                  Associate person
                </button>
              </>
            )}
          </div>

          <div style={styles.contentArea}>
            {activeTab === 0 && (
              <>
                <div style={styles.searchBox}>
                  <Search size={20} style={styles.searchIcon} />
                  <input
                    type="text"
                    placeholder="Search attendees..."
                    value={searchName}
                    onChange={(e) => setSearchName(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "14px 14px 14px 45px",
                      fontSize: 16,
                      borderRadius: 8,
                      border: `1px solid ${isDarkMode ? "#555" : "#ccc"}`,
                      backgroundColor: isDarkMode
                        ? theme.palette.background.default
                        : theme.palette.background.paper,
                      color: isDarkMode ? theme.palette.text.primary : "#000",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                {isLoadingPersistentAttendees ? (
                  isMobile ? (
                    <Box
                      role="status"
                      aria-label="Loading persistent attendees"
                      sx={{ display: "grid", gap: 1, py: 1 }}
                    >
                      {Array.from({ length: 4 }, (_, index) => (
                        <Box
                          key={index}
                          sx={{
                            p: 2,
                            border: "1px solid",
                            borderColor: "divider",
                            borderRadius: 2,
                          }}
                        >
                          <Skeleton variant="text" width="55%" height={28} />
                          <Skeleton variant="text" width="75%" />
                          <Skeleton variant="text" width="40%" />
                        </Box>
                      ))}
                    </Box>
                  ) : (
                    <div style={styles.tableContainer}>
                      <table style={styles.table}>
                        <tbody
                          role="status"
                          aria-label="Loading persistent attendees"
                        >
                          {Array.from({ length: 5 }, (_, rowIndex) => (
                            <tr key={rowIndex}>
                              {Array.from(
                                {
                                  length:
                                    3 +
                                    (isActiveTeams ? 2 : 1) +
                                    1 +
                                    (isTicketedEvent ? 7 : 0) +
                                    1 +
                                    (!isTicketedEvent && isActiveTeams ? 1 : 0) +
                                    1,
                                },
                                (_, cellIndex) => (
                                  <td key={cellIndex} style={styles.td}>
                                    <Skeleton
                                      variant="text"
                                      width={`${55 + ((rowIndex + cellIndex) % 4) * 10}%`}
                                    />
                                  </td>
                                ),
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : persistentAttendeesLoadError ? (
                  <Box sx={{ py: 5, textAlign: "center" }} role="alert">
                    <Typography color="text.secondary">
                      Unable to load attendees.
                    </Typography>
                  </Box>
                ) : persistentCommonAttendees.length === 0 ||
                  filteredCommonAttendees.length === 0 ? (
                  <Box sx={{ py: 5, textAlign: "center" }}>
                    <Typography color="text.secondary">
                      {persistentCommonAttendees.length === 0
                        ? "No persistent attendees for this event."
                        : "No attendees match your search."}
                    </Typography>
                  </Box>
                ) : isMobile ? (
                  <div>
                    {filteredCommonAttendees.map(renderMobileAttendeeCard)}
                    {isTicketedEvent && subtotals && (
                      <div style={styles.mobileSubtotal}>
                        <span style={styles.subtotalLabel}>Total</span>
                        <div style={styles.mobileSubtotalLine}>
                          <span>Price</span>
                          <span style={styles.subtotalAmount}>
                            R{subtotals.totalPrice.toFixed(2)}
                          </span>
                        </div>
                        <div style={styles.mobileSubtotalLine}>
                          <span>Paid</span>
                          <span style={styles.subtotalAmount}>
                            R{subtotals.totalPaid.toFixed(2)}
                          </span>
                        </div>
                        <div style={styles.mobileSubtotalLine}>
                          <span>Owing</span>
                          <span style={styles.subtotalAmount}>
                            R{subtotals.totalOwing.toFixed(2)}
                          </span>
                        </div>
                        <div style={styles.mobileSubtotalLine}>
                          <span>Change</span>
                          <span style={styles.subtotalAmount}>
                            R{subtotals.totalChange.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={styles.tableContainer}>
                    <table style={styles.table}>
                      <thead>
                        <tr>
                          <th style={styles.th}>Attendees Name</th>
                          <th style={styles.th}>Attendees Surname</th>
                          <th style={styles.th}>Attendees Email</th>
                          {isActiveTeams ? (
                            <>
                              <th style={styles.th}>
                                Attendees {leaderFieldLabel("leader12")}
                              </th>
                              <th style={styles.th}>
                                Attendees {leaderFieldLabel("leader144")}
                              </th>
                            </>
                          ) : (
                            <th style={styles.th}>Attendees Invited By</th>
                          )}
                          <th style={styles.th}>Attendees Number</th>
                          {isTicketedEvent && (
                            <>
                              <th style={styles.th}>Price Tier</th>
                              <th style={styles.th}>Price (R)</th>
                              <th style={styles.th}>Age Group</th>
                              <th style={styles.th}>Payment Method</th>
                              <th style={styles.th}>Paid (R)</th>
                              <th style={styles.th}>Owing (R)</th>
                              <th style={styles.th}>Change (R)</th>
                            </>
                          )}
                          <th style={{ ...styles.th, textAlign: "center" }}>
                            Check In
                          </th>
                          {!isTicketedEvent && isActiveTeams && (
                            <th style={{ ...styles.th, textAlign: "center" }}>
                              Decision
                            </th>
                          )}
                          <th
                            style={{
                              ...styles.th,
                              textAlign: "center",
                              width: "50px",
                            }}
                          >
                            Remove
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCommonAttendees.map((person) => {
                          const savedTicket = attendeeTicketInfo[person.id];
                          const ticketInfo = {
                            priceName:
                              savedTicket?.priceName || person.priceName || "",
                            price:
                              savedTicket?.price != null &&
                              savedTicket?.price !== ""
                                ? savedTicket.price
                                : person.price,
                            ageGroup:
                              savedTicket?.ageGroup || person.ageGroup || "",
                            paymentMethod:
                              savedTicket?.paymentMethod ||
                              person.paymentMethod ||
                              "",
                            paidAmount:
                              savedTicket?.paidAmount ?? person.paidAmount ?? 0,
                          };

                          const financials = isTicketedEvent
                            ? calculateFinancials(person.id)
                            : null;
                          const nameParts = (person.fullName || person.full_name || "").split(" ");
                          const firstName = person.name || nameParts[0] || "";
                          const lastName =
                            person.surname || nameParts.slice(1).join(" ") || "";

                          console.log("PRICE TIERS", eventPriceTiers)

                          return (
                            <tr key={person.id}>
                              <td style={styles.td}>{firstName || "—"}</td>
                              <td style={styles.td}>{lastName || "—"}</td>
                              <td style={styles.td}>
                                {person.email || "No email"}
                              </td>
                              {isActiveTeams ? (
                                <>
                                  <td style={styles.td}>
                                    {displayLeader(person.leader12)}
                                  </td>
                                  <td style={styles.td}>
                                    {displayLeader(person.leader144)}
                                  </td>
                                </>
                              ) : (
                                <td style={styles.td}>
                                  {person.invitedBy || ""}
                                </td>
                              )}
                              <td style={styles.td}>{person.phone || ""}</td>

                              {isTicketedEvent && (
                                <>
                                  <td style={styles.td}>
                                    <div style={styles.priceTierDropdown}>
                                      <button
                                        style={styles.priceTierButton}
                                        onClick={() =>{

                                          // alert("??");
                                          setOpenPriceTierDropdown(
                                            openPriceTierDropdown === person.id
                                              ? null
                                              : person.id,
                                          )
                                        }
                                        }
                                      >
                                        <span
                                          style={
                                            ticketInfo.priceName
                                              ? {}
                                              : {
                                                  color:
                                                    theme.palette.text.disabled,
                                                  fontStyle: "italic",
                                                }
                                          }
                                        >
                                          {ticketInfo.priceName ||
                                            "Select Tier"}
                                        </span>
                                        <ChevronDown size={14} />
                                      </button>
                                      {openPriceTierDropdown === person.id &&
                                        eventPriceTiers &&
                                        eventPriceTiers.length > 0 && (
                                          <div style={styles.priceTierMenu}>
                                            {eventPriceTiers.map(
                                              (tier, index) => (
                                                <div
                                                  key={index}
                                                  style={
                                                    styles.priceTierMenuItem
                                                  }
                                                  onClick={() => {
                                                    const nextTicket = {
                                                      ...(attendeeTicketInfo[
                                                        person.id
                                                      ] || {}),
                                                      priceName: tier.name,
                                                      price: tier.price,
                                                      ageGroup: tier.ageGroup,
                                                      paymentMethod:
                                                        tier.paymentMethod ||
                                                        "Cash",
                                                    };
                                                    setAttendeeTicketInfo(
                                                      (prev) => ({
                                                        ...prev,
                                                        [person.id]: {
                                                          ...(prev[person.id] ||
                                                            {}),
                                                          priceName:
                                                            tier.name,
                                                          price: tier.price,
                                                          ageGroup:
                                                            tier.ageGroup,
                                                          paymentMethod:
                                                            tier.paymentMethod ||
                                                            "Cash",
                                                        },
                                                      }),
                                                    );
                                                    persistTicketInfoDebounced(
                                                      person,
                                                      nextTicket,
                                                    );
                                                    setOpenPriceTierDropdown(
                                                      null,
                                                    );
                                                  }}
                                                >
                                                  <div
                                                    style={{ fontWeight: 500 }}
                                                  >
                                                    {tier.name}
                                                  </div>
                                                  <div
                                                    style={{
                                                      fontSize: 11,
                                                      color:
                                                        theme.palette.text
                                                          .secondary,
                                                    }}
                                                  >
                                                    R{tier.price} •{" "}
                                                    {tier.ageGroup} •{" "}
                                                    {tier.paymentMethod ||
                                                      "Cash"}
                                                  </div>
                                                </div>
                                              ),
                                            )}
                                          </div>
                                        )}
                                    </div>
                                  </td>
                                  <td style={styles.td}>
                                    <span
                                      style={{
                                        color: theme.palette.text.primary,
                                        fontWeight: 500,
                                      }}
                                    >
                                      {ticketInfo.price
                                        ? `R${ticketInfo.price}`
                                        : "-"}
                                    </span>
                                  </td>
                                  <td style={styles.td}>
                                    <span
                                      style={{
                                        color: theme.palette.text.secondary,
                                      }}
                                    >
                                      {ticketInfo.ageGroup || "-"}
                                    </span>
                                  </td>
                                  <td style={styles.td}>
                                    <span
                                      style={{
                                        color: theme.palette.text.secondary,
                                      }}
                                    >
                                      {ticketInfo.paymentMethod || "-"}
                                    </span>
                                  </td>
                                  <td style={styles.td}>
                                    <input
                                      type="number"
                                      value={ticketInfo.paidAmount || ""}
                                      onChange={(e) => {
                                        const value =
                                          parseFloat(e.target.value) || 0;
                                        setAttendeeTicketInfo((prev) => ({
                                          ...prev,
                                          [person.id]: {
                                            ...prev[person.id],
                                            paidAmount: value,
                                            priceName:
                                              prev[person.id]?.priceName ||
                                              ticketInfo.priceName,
                                            price:
                                              prev[person.id]?.price ??
                                              ticketInfo.price,
                                            ageGroup:
                                              prev[person.id]?.ageGroup ||
                                              ticketInfo.ageGroup,
                                            paymentMethod:
                                              prev[person.id]?.paymentMethod ||
                                              ticketInfo.paymentMethod,
                                          },
                                        }));
                                        persistTicketInfoDebounced(person, {
                                          priceName: ticketInfo.priceName,
                                          price: ticketInfo.price ?? 0,
                                          ageGroup: ticketInfo.ageGroup,
                                          paymentMethod:
                                            ticketInfo.paymentMethod || "Cash",
                                          paid: value,
                                        });
                                      }}
                                      style={styles.paidInput}
                                      placeholder="0"
                                      min="0"
                                      step="10"
                                    />
                                  </td>
                                  <td style={styles.td}>
                                    <span
                                      style={
                                        financials?.owing > 0
                                          ? styles.owingHighlight
                                          : {}
                                      }
                                    >
                                      R{financials?.owing || 0}
                                    </span>
                                  </td>
                                  <td style={styles.td}>
                                    <span
                                      style={
                                        financials?.change > 0
                                          ? styles.changeHighlight
                                          : {}
                                      }
                                    >
                                      R{financials?.change || 0}
                                    </span>
                                  </td>
                                </>
                              )}

                              <td style={{ ...styles.td, ...styles.radioCell }}>
                                <button
                                  style={{
                                    ...styles.radioButton,
                                    ...(checkedIn[person.id]
                                      ? styles.radioButtonChecked
                                      : {}),
                                      cursor: isFutureSession ? "not-allowed" : "pointer",
                                  }}
                                  disabled={isFutureSession}
                                  onClick={() => handleCheckIn(person.id)}
                                  title={isFutureSession ? "Can't check in until the session happens" : undefined}
                                >
                                  {checkedIn[person.id] && (
                                    <span style={styles.radioButtonInner}>
                                      ✓
                                    </span>
                                  )}
                                </button>
                              </td>

                              {!isTicketedEvent && isActiveTeams && (
                                <td
                                  style={{ ...styles.td, ...styles.radioCell }}
                                >
                                  {checkedIn[person.id] ? (
                                    <div style={styles.decisionDropdown}>
                                      <button
                                        style={styles.decisionButton}
                                        onClick={() =>
                                          setOpenDecisionDropdown(
                                            openDecisionDropdown === person.id
                                              ? null
                                              : person.id,
                                          )
                                        }
                                      >
                                        <span>
                                          {decisionTypes[person.id]
                                            ? decisionOptions.find(
                                                (opt) =>
                                                  opt.value ===
                                                  decisionTypes[person.id],
                                              )?.label
                                            : "Select Decision"}
                                        </span>
                                        <ChevronDown size={16} />
                                      </button>
                                      {openDecisionDropdown === person.id && (
                                        <div style={styles.decisionMenu}>
                                          {decisionOptions.map((option) => (
                                            <div
                                              key={option.value}
                                              style={styles.decisionMenuItem}
                                              onClick={() =>
                                                handleDecisionTypeSelect(
                                                  person.id,
                                                  option.value,
                                                )
                                              }
                                            >
                                              {option.label}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <button
                                      style={{
                                        ...styles.radioButton,
                                        opacity: 0.3,
                                        cursor: "not-allowed",
                                      }}
                                      disabled
                                    />
                                  )}
                                </td>
                              )}

                              <td style={{ ...styles.td, textAlign: "center" }}>
                                <button
                                  onClick={() =>
                                    handleRemoveAttendee(
                                      person.id,
                                      person.fullName || "Unknown",
                                    )
                                  }
                                  style={{
                                    background: "none",
                                    border: "none",
                                    cursor: "pointer",
                                    padding: "4px",
                                    borderRadius: "4px",
                                    color: theme.palette.error.main,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    margin: "0 auto",
                                  }}
                                  title="Remove from attendees"
                                >
                                  <X size={18} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {isTicketedEvent && subtotals && (
                          <tr style={styles.subtotalRow}>
                            <td colSpan={isActiveTeams ? 6 : 5}>
                              <span style={styles.subtotalLabel}>Subtotal</span>
                            </td>
                            <td style={styles.subtotalCell} />
                            <td style={styles.subtotalCell}>
                              <span style={styles.subtotalAmount}>
                                R{subtotals.totalPrice.toFixed(2)}
                              </span>
                            </td>
                            <td style={styles.subtotalCell} />
                            <td style={styles.subtotalCell} />
                            <td style={styles.subtotalCell}>
                              <span style={styles.subtotalAmount}>
                                R{subtotals.totalPaid.toFixed(2)}
                              </span>
                            </td>
                            <td style={styles.subtotalCell}>
                              <span style={styles.subtotalAmount}>
                                R{subtotals.totalOwing.toFixed(2)}
                              </span>
                            </td>
                            <td style={styles.subtotalCell}>
                              <span style={styles.subtotalAmount}>
                                R{subtotals.totalChange.toFixed(2)}
                              </span>
                            </td>
                            <td colSpan={2} />
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={styles.statsContainer}>
                  <div style={styles.statBox}>
                    <div style={styles.statValueRow}>
                      {isMobile && (
                        <GroupsIcon sx={{ fontSize: 16, color: theme.palette.info.main }} />
                      )}
                      <div
                        style={{
                          ...styles.statNumber,
                          color: theme.palette.info.main,
                        }}
                      >
                        {filteredCommonAttendees.length}
                      </div>
                    </div>
                    <div style={styles.statLabel}>Associated People</div>
                  </div>
                  <div style={styles.statBox}>
                    <div style={styles.statValueRow}>
                      {isMobile && (
                        <HowToRegIcon sx={{ fontSize: 16, color: theme.palette.success.main }} />
                      )}
                      <div
                        style={{
                          ...styles.statNumber,
                          color: theme.palette.success.main,
                        }}
                      >
                        {
                          Object.keys(checkedIn).filter((id) => checkedIn[id])
                            .length
                        }
                      </div>
                    </div>
                    <div style={styles.statLabel}>Attendees</div>
                  </div>
                  <div style={styles.statBoxInput}>
                    <div style={styles.statValueRow}>
                      {isMobile && (
                        <PeopleAltIcon sx={{ fontSize: 16, color: theme.palette.info.main }} />
                      )}
                      <input
                        type="number"
                        min="0"
                        value={manualHeadcount}
                        onChange={handleHeadcountChange}
                        style={styles.headcountInput}
                        aria-label="Headcount"
                      />
                    </div>
                    <div style={styles.statLabel}>Headcount</div>
                  </div>
                  {!isTicketedEvent && (
                    <div style={styles.statBox}>
                      <div style={styles.statValueRow}>
                        {isMobile && (
                          <FactCheckIcon sx={{ fontSize: 16, color: "#ffc107" }} />
                        )}
                        <div style={{ ...styles.statNumber, color: "#ffc107" }}>
                          {
                            Object.keys(decisions).filter((id) => decisions[id])
                              .length
                          }
                        </div>
                      </div>
                      <div style={styles.statLabel}>Decisions</div>
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 1 && (
              <>
                <div style={styles.searchBox}>
                  <Search size={20} style={styles.searchIcon} />
                  <input
                    type="text"
                    placeholder="Search for a person to associate..."
                    value={associateSearch}
                    onChange={(e) => setAssociateSearch(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "14px 14px 14px 45px",
                      fontSize: 16,
                      borderRadius: 8,
                      border: `1px solid ${isDarkMode ? theme.palette.divider : "#ccc"}`,
                      backgroundColor: isDarkMode
                        ? theme.palette.background.default
                        : theme.palette.background.paper,
                      color: isDarkMode ? theme.palette.text.primary : "#000",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                {isMobile ? (
                  <div>
                    {isSearching ? (
                      <div style={{ textAlign: "center", padding: "20px" }}>
                        <CircularProgress size={30} />
                        <Typography
                          variant="body2"
                          sx={{ mt: 1, color: theme.palette.text.secondary }}
                        >
                          {associateSearch.trim()
                            ? "Searching..."
                            : "Loading people..."}
                        </Typography>
                      </div>
                    ) : peopleLoadError ? (
                      <div
                        style={{
                          textAlign: "center",
                          padding: "20px",
                          color: theme.palette.text.secondary,
                        }}
                      >
                        <div>Unable to load people.</div>
                        <button
                          type="button"
                          onClick={() => fetchPeople(associateSearch)}
                          style={{
                            marginTop: 8,
                            border: 0,
                            background: "transparent",
                            color: theme.palette.primary.main,
                            cursor: "pointer",
                          }}
                        >
                          Try again
                        </button>
                      </div>
                    ) : people.length === 0 ? (
                      <div
                        style={{
                          textAlign: "center",
                          padding: "20px",
                          color: theme.palette.text.secondary,
                        }}
                      >
                        No people found
                      </div>
                    ) : (
                      people.map((person) => {
                        const isAlreadyAdded = persistentCommonAttendees.some(
                          (p) =>
                            p.id === person.id ||
                            p.person_id === person.id ||
                            p.id === person.person_id,
                        );
                        const nameParts = (person.fullName || "").split(" ");
                        const firstName = nameParts[0] || "";
                        const lastName = nameParts.slice(1).join(" ") || "";

                        return (
                          <div
                            key={person.id}
                            style={styles.mobileAttendeeCard}
                          >
                            <div style={styles.mobileCardRow}>
                              <div style={styles.mobileCardInfo}>
                                <div style={styles.mobileCardName}>
                                  {firstName} {lastName}
                                </div>
                                <div style={styles.mobileCardEmail}>
                                  {person.email}
                                </div>
                                {isActiveTeams ? (
                                  <>
                                    <div
                                      style={{
                                        fontSize: "12px",
                                        color: theme.palette.text.secondary,
                                      }}
                                    >
                                      {leaderFieldLabel("leader12")}:{" "}
                                      {displayLeader(person.leader12)}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: "12px",
                                        color: theme.palette.text.secondary,
                                      }}
                                    >
                                      {leaderFieldLabel("leader144")}:{" "}
                                      {displayLeader(person.leader144)}
                                    </div>
                                  </>
                                ) : (
                                  <div
                                    style={{
                                      fontSize: "12px",
                                      color: theme.palette.text.secondary,
                                    }}
                                  >
                                    Invited By: {person.invitedBy || "—"}
                                  </div>
                                )}
                                <div
                                  style={{
                                    fontSize: "12px",
                                    color: theme.palette.text.secondary,
                                  }}
                                >
                                  Phone: {person.phone || "—"}
                                </div>
                              </div>
                              <button
                                style={{
                                  ...styles.iconButton,
                                  color: isAlreadyAdded ? "#dc3545" : "#6366f1",
                                  cursor: isAlreadyAdded
                                    ? "not-allowed"
                                    : "pointer",
                                  opacity: isAlreadyAdded ? 0.3 : 1,
                                }}
                                onClick={() => handleAssociatePerson(person)}
                                disabled={isAlreadyAdded}
                                title={
                                  isAlreadyAdded
                                    ? "Already associated"
                                    : "Associate with this event"
                                }
                              >
                                <UserPlus size={20} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <div style={styles.tableContainer}>
                    <table style={styles.table}>
                      <thead>
                        <tr>
                          <th style={styles.th}>Name</th>
                          <th style={styles.th}>Surname</th>
                          <th style={styles.th}>Email</th>
                          {isActiveTeams ? (
                            <>
                              <th style={styles.th}>
                                {leaderFieldLabel("leader12")}
                              </th>
                              <th style={styles.th}>
                                {leaderFieldLabel("leader144")}
                              </th>
                            </>
                          ) : (
                            <th style={styles.th}>Invited By</th>
                          )}
                          <th style={styles.th}>Phone</th>
                          <th style={{ ...styles.th, textAlign: "center" }}>
                            Associate
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {isSearching ? (
                          <tr>
                            <td
                              colSpan="7"
                              style={{ ...styles.td, textAlign: "center" }}
                            >
                              <Box
                                sx={{
                                  display: "flex",
                                  justifyContent: "center",
                                  alignItems: "center",
                                  gap: 2,
                                  py: 3,
                                }}
                              >
                                <CircularProgress size={24} />
                                <Typography
                                  variant="body2"
                                  sx={{ color: theme.palette.text.secondary }}
                                >
                                  {associateSearch.trim()
                                    ? "Searching..."
                                    : "Loading people..."}
                                </Typography>
                              </Box>
                            </td>
                          </tr>
                        ) : peopleLoadError ? (
                          <tr>
                            <td
                              colSpan="7"
                              style={{ ...styles.td, textAlign: "center" }}
                            >
                              <Typography
                                variant="body2"
                                sx={{ color: theme.palette.text.secondary }}
                              >
                                Unable to load people.
                              </Typography>
                              <button
                                type="button"
                                onClick={() => fetchPeople(associateSearch)}
                                style={{
                                  marginTop: 8,
                                  border: 0,
                                  background: "transparent",
                                  color: theme.palette.primary.main,
                                  cursor: "pointer",
                                }}
                              >
                                Try again
                              </button>
                            </td>
                          </tr>
                        ) : people.length === 0 ? (
                          <tr>
                            <td
                              colSpan="7"
                              style={{
                                ...styles.td,
                                textAlign: "center",
                                color: theme.palette.text.secondary,
                              }}
                            >
                              No people found
                            </td>
                          </tr>
                        ) : (
                          people.map((person) => {
                            const isAlreadyAdded =
                              persistentCommonAttendees.some(
                                (p) =>
                                  p.id === person.id ||
                                  p.person_id === person.id ||
                                  p.id === person.person_id,
                              );
                            const nameParts = (person.fullName || "").split(
                              " ",
                            );
                            const firstName = nameParts[0] || "";
                            const lastName = nameParts.slice(1).join(" ") || "";

                            return (
                              <tr key={person.id}>
                                <td style={styles.td}>{firstName || "—"}</td>
                                <td style={styles.td}>{lastName || "—"}</td>
                                <td style={styles.td}>{person.email || "—"}</td>
                                {isActiveTeams ? (
                                  <>
                                    <td style={styles.td}>
                                      {displayLeader(person.leader12)}
                                    </td>
                                    <td style={styles.td}>
                                      {displayLeader(person.leader144)}
                                    </td>
                                  </>
                                ) : (
                                  <td style={styles.td}>
                                    {person.invitedBy || "—"}
                                  </td>
                                )}
                                <td style={styles.td}>{person.phone || "—"}</td>
                                <td
                                  style={{ ...styles.td, textAlign: "center" }}
                                >
                                  <button
                                    style={{
                                      ...styles.iconButton,
                                      color: isAlreadyAdded
                                        ? "#dc3545"
                                        : "#6366f1",
                                      cursor: isAlreadyAdded
                                        ? "not-allowed"
                                        : "pointer",
                                      opacity: isAlreadyAdded ? 0.3 : 1,
                                    }}
                                    onClick={() =>
                                      handleAssociatePerson(person)
                                    }
                                    disabled={isAlreadyAdded}
                                    title={
                                      isAlreadyAdded
                                        ? "Already associated"
                                        : "Associate with this event"
                                    }
                                  >
                                    <UserPlus size={20} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {peopleHasMore && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      gap: 12,
                      padding: "12px 0",
                    }}
                  >
                    <button
                      onClick={loadMorePeople}
                      disabled={isLoadingMorePeople}
                      style={{
                        padding: "10px 20px",
                        borderRadius: 8,
                        border: "none",
                        background: "#6366f1",
                        color: "#fff",
                        cursor: isLoadingMorePeople
                          ? "not-allowed"
                          : "pointer",
                        opacity: isLoadingMorePeople ? 0.6 : 1,
                        fontSize: 14,
                        fontWeight: 500,
                      }}
                    >
                      {isLoadingMorePeople ? "Loading..." : "Load more"}
                    </button>
                    <Typography
                      variant="body2"
                      sx={{ color: theme.palette.text.secondary }}
                    >
                      Showing {people.length}
                      {peopleTotal > 0 ? ` of ${peopleTotal}` : ""}
                    </Typography>
                  </div>
                )}
              </>
            )}
          </div>

          <div style={styles.footer}>
            {isMobile && (
              <div
                style={styles.mobileFooterActions}
                role="group"
                aria-label="Additional attendance actions"
              >
                <div style={styles.mobileFooterAction}>
                  <IconButton
                    aria-label="Close attendance"
                    title="Close attendance"
                    onClick={onClose}
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2,
                      color: theme.palette.text.primary,
                      border: `1px solid ${theme.palette.divider}`,
                    }}
                  >
                    <CloseIcon />
                  </IconButton>
                  <span style={styles.mobileFooterLabel}>Close</span>
                </div>
                <div style={styles.mobileFooterAction}>
                  <IconButton
                    aria-label="Download attendance"
                    title="Download attendance"
                    onClick={() => downloadAttendanceData()}
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2,
                      color: theme.palette.info.contrastText || "#fff",
                      bgcolor: theme.palette.info.main,
                      "&:hover": { bgcolor: theme.palette.info.dark },
                    }}
                  >
                    <DownloadIcon />
                  </IconButton>
                  <span style={styles.mobileFooterLabel}>Attendance</span>
                </div>
                <div style={styles.mobileFooterAction}>
                  <IconButton
                    aria-label="Download everyone"
                    title="Download everyone"
                    onClick={() => downloadAttendanceData(true)}
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2,
                      color: "#fff",
                      bgcolor: "#7b1fa2",
                      "&:hover": { bgcolor: "#6a1b9a" },
                    }}
                  >
                    <GroupsIcon />
                  </IconButton>
                  <span style={styles.mobileFooterLabel}>Everyone</span>
                </div>
                <div style={styles.mobileFooterAction}>
                  <IconButton
                    aria-label="Mark as did not meet"
                    title="Mark as did not meet"
                    onClick={handleDidNotMeet}
                    disabled={isSaving || isFutureSession}
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2,
                      color: theme.palette.error.contrastText || "#fff",
                      bgcolor: theme.palette.error.main,
                      "&:hover": { bgcolor: theme.palette.error.dark },
                    }}
                  >
                    <EventBusyIcon />
                  </IconButton>
                  <span style={styles.mobileFooterLabel}>Did not meet</span>
                </div>
              </div>
            )}
            {isMobile && (
              <button
                type="button"
                aria-label={isSaving ? "Saving attendance" : "Save attendance"}
                onClick={handleSave}
                disabled={isSaving || isFutureSession}
                style={{
                  ...styles.saveBtn,
                  width: "100%",
                  minHeight: 48,
                  boxSizing: "border-box",
                  padding: "8px 12px",
                  fontSize: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  opacity: isSaving ? 0.7 : 1,
                  cursor: isSaving || isFutureSession ? "not-allowed" : "pointer",
                }}
              >
                <SaveIcon />
                {isSaving ? "Saving..." : "Save attendance"}
              </button>
            )}
            {!isMobile && (
              <>
            <button style={styles.closeBtn} onClick={onClose}>
              Close
            </button>

            <button
              onClick={() => downloadAttendanceData()}
              style={{
                background: theme.palette.info.main,
                color: theme.palette.info.contrastText || "#fff",
                border: "none",
                padding: "12px 20px",
                borderRadius: 6,
                cursor: "pointer",
                fontSize: 16,
                fontWeight: 500,
                flex: isMobile ? "1 1 100%" : "none",
                minWidth: 120,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
              }}
              title="Download attendance data"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download attendance
            </button>
            <button
              onClick={() => downloadAttendanceData(true)}
              style={{
                background: "#7b1fa2",
                color: "#fff",
                border: "none",
                padding: "12px 20px",
                borderRadius: 6,
                cursor: "pointer",
                fontSize: 16,
                fontWeight: 500,
                flex: isMobile ? "1 1 100%" : "none",
                minWidth: 120,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
              }}
              title="Download all associated people (checked in + paid no-shows)"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              Download Everyone
            </button>

            <div
              style={{
                display: "flex",
                gap: "12px",
                flex: isMobile ? "1 1 100%" : "none",
                flexWrap: isMobile ? "wrap" : "nowrap",
              }}
            >
              <button
                style={{
                  ...styles.didNotMeetBtn,
                  opacity: isSaving ? 0.7 : 1,
                  cursor: isSaving || isFutureSession ? "not-allowed" : "pointer",
                }}
                onClick={handleDidNotMeet}
                disabled={isSaving || isFutureSession}
                title={isFutureSession ? "Can't save until the session happens" : undefined}
              >
                {isSaving ? "Saving..." : "Mark as did not meet"}
              </button>
              <button
                style={{
                  ...styles.saveBtn,
                  opacity: isSaving ? 0.7 : 1,
                  cursor: isSaving || isFutureSession ? "not-allowed" : "pointer",
                }}
                onClick={handleSave}
                disabled={isSaving || isFutureSession}
                title={isFutureSession ? "Can't save until the session happens" : undefined}
              >
                {isSaving ? "Saving..." : "Save attendance"}
              </button>
            </div>
              </>
            )}
          </div>
        </div>
      </div>

      {showDidNotMeetConfirm && (
        <div style={styles.confirmOverlay}>
          <div style={styles.confirmModal}>
            <div style={styles.confirmHeader}>
              <h3 style={styles.confirmTitle}>Confirm Event Status</h3>
            </div>
            <div style={styles.confirmBody}>
              <p style={styles.confirmMessage}>
                Are you sure you want to mark this event as{" "}
                <strong>'Did Not Meet'</strong>?
              </p>
              <p style={styles.confirmSubMessage}>
                This will clear all current attendance data and cannot be
                undone.
              </p>
            </div>
            <div style={styles.confirmFooter}>
              <button
                style={styles.confirmCancelBtn}
                onClick={cancelDidNotMeet}
              >
                Cancel
              </button>
              <button
                style={{
                  ...styles.confirmProceedBtn,
                  opacity: isSaving ? 0.7 : 1,
                  cursor: isSaving ? "not-allowed" : "pointer",
                }}
                onClick={confirmDidNotMeet}
                disabled={isSaving}
              >
                {isSaving ? "Saving..." : "Did Not Meet"}
              </button>
            </div>
          </div>
        </div>
      )}
      <AddPersonToEvents
        isOpen={showAddPersonModal}
        onClose={() => setShowAddPersonModal(false)}
        onPersonAdded={handlePersonAdded}
        event={event}
      />
      <AddPersonDialog
        open={showAddPersonDialog}
        zIndex={10001}
        onClose={() => {
          setShowAddPersonDialog(false);
          setAddPersonDialogForm(EMPTY_ADD_PERSON_FORM);
        }}
        onSave={handleAddPersonDialogSave}
        formData={addPersonDialogForm}
        setFormData={setAddPersonDialogForm}
      />
      <style>
        {`
          input[type="text"]:focus, input[type="text"]:active,
          input[type="text"]:-webkit-autofill, input[type="text"]:-webkit-autofill:hover,
          input[type="text"]:-webkit-autofill:focus, input[type="text"]:-webkit-autofill:active {
            -webkit-box-shadow: 0 0 0 1000px transparent inset !important;
            box-shadow: 0 0 0 1000px transparent inset !important;
            background-color: transparent !important;
            background: transparent !important;
          }
          input[type="number"] {
            -moz-appearance: textfield;
          }
          input[type="number"]::-webkit-inner-spin-button,
          input[type="number"]::-webkit-outer-spin-button {
            -webkit-appearance: none;
            margin: 0;
          }
        `}
      </style>
    </>
  );
};

export default AttendanceModal;