import { useEffect, useState } from "react";
import { Autocomplete, TextField } from "@mui/material";
import { getReportLeaders } from "../../../api/reportingApi";

export default function ReportLeaderSelect({
  authFetch,
  organization,
  value,
  onChange,
  requiresOrganization = false,
}) {
  const [leaders, setLeaders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loadedFor, setLoadedFor] = useState(null);

  useEffect(() => {
    let active = true;
    const requestKey = JSON.stringify([organization || "", requiresOrganization]);
    setLeaders([]);
    setError("");
    setLoading(false);
    setLoadedFor(null);
    if (requiresOrganization && !organization) {
      setError("Select an organization before filtering by leader.");
      setLoadedFor(requestKey);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    getReportLeaders(authFetch, organization)
      .then((result) => {
        if (active) {
          setLeaders(result);
          setLoadedFor(requestKey);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError?.message || "Leader options could not be loaded.");
          setLoadedFor(requestKey);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authFetch, organization, requiresOrganization]);

  useEffect(() => {
    const requestKey = JSON.stringify([organization || "", requiresOrganization]);
    if (
      value
      && ((requiresOrganization && !organization)
        || (loadedFor === requestKey
          && !loading
          && !error
          && !leaders.some((leader) => leader.person_id === value)))
    ) {
      onChange("");
    }
  }, [error, leaders, loadedFor, loading, onChange, organization, requiresOrganization, value]);

  const selectedLeader = leaders.find((leader) => leader.person_id === value) || null;

  return (
    <Autocomplete
      options={leaders}
      value={selectedLeader}
      loading={loading}
      loadingText="Loading leaders..."
      noOptionsText={error ? "Leader options could not be loaded" : "No leaders with descendants"}
      getOptionLabel={(leader) => leader?.name || ""}
      isOptionEqualToValue={(option, selected) => option.person_id === selected?.person_id}
      onChange={(_event, leader) => onChange(leader?.person_id || "")}
      renderInput={(params) => (
        <TextField
          {...params}
          label="Leader"
          size="small"
          error={Boolean(error)}
          helperText={error || "No selection shows the whole organization."}
        />
      )}
    />
  );
}
