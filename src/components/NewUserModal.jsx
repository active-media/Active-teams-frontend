import React, { useContext, useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  TextField,
  Button,
  Grid,
  Stack,
  Typography,
  MenuItem,
  InputAdornment,
  IconButton,
  Autocomplete,
  Box,
  CircularProgress,
  useTheme
} from '@mui/material';
import {
  Visibility,
  VisibilityOff,
  Close
} from '@mui/icons-material';
import PasswordField, { isPasswordValid } from './PasswordField';
import { AuthContext } from '../contexts/AuthContext';

const BASE_URL = `${import.meta.env.VITE_BACKEND_URL}`;
const GEOAPIFY_API_KEY = import.meta.env.VITE_GEOAPIFY_API_KEY;
const GEOAPIFY_COUNTRY_CODE = (import.meta.env.VITE_GEOAPIFY_COUNTRY_CODE || 'za').toLowerCase();
const LEADER_LEVELS = [1, 12, 144, 1728];
const LEADER_KEY_ALIASES = {
  1: ['Leader @1', 'leader @1', 'leader1', 'Leader at 1', 'leaderAt1', 'leader_at_1'],
  12: ['Leader @12', 'leader @12', 'leader12', 'Leader at 12', 'leaderAt12', 'leader_at_12'],
  144: ['Leader @144', 'leader @144', 'leader144', 'Leader at 144', 'leaderAt144', 'leader_at_144'],
  1728: [
    'Leader @1728', 'Leader @ 1728', 'leader @1728', 'leader1728',
    'Leader at 1728', 'leaderAt1728', 'leader_at_1728',
  ],
};

const getPersonName = (person) =>
  [person?.Name || person?.name, person?.Surname || person?.surname]
    .filter(Boolean)
    .join(' ')
    .trim();

const getPersonLeader = (person, keys) => {
  for (const key of keys) {
    const value = person?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const getLeaderName = (leader) => {
  if (typeof leader === 'string') return leader.trim();
  if (!leader || typeof leader !== 'object') return '';
  const fullName = leader.fullName || leader.full_name;
  if (fullName) return String(fullName).trim();
  return [leader.Name || leader.name, leader.Surname || leader.surname]
    .filter(Boolean)
    .join(' ')
    .trim();
};

const getLeaderEntries = (person) => {
  const entries = new Map();

  if (Array.isArray(person?.leaders)) {
    person.leaders.forEach((leader) => {
      const level = Number(leader?.level);
      if (Number.isInteger(level) && level > 0) entries.set(level, getLeaderName(leader));
    });
  } else if (person?.leaders && typeof person.leaders === 'object') {
    Object.entries(person.leaders).forEach(([key, leader]) => {
      const normalizedKey = key.toLowerCase().replace(/[\s@_-]/g, '');
      const match = normalizedKey.match(/^leader(?:at)?(\d+)$/) || normalizedKey.match(/^(\d+)$/);
      if (match) entries.set(Number(match[1]), getLeaderName(leader));
    });
  }

  LEADER_LEVELS.forEach((level) => {
    const name = getPersonLeader(person, LEADER_KEY_ALIASES[level]);
    if (name && !entries.get(level)) entries.set(level, name);
  });

  return entries;
};

const getLeaderLevelFromRole = (role) => {
  const normalizedRole = String(role || '').toLowerCase().replace(/[\s@_-]/g, '');
  const match = normalizedRole.match(/^leader(?:at)?(\d+)$/);
  const level = Number(match?.[1]);
  return Number.isSafeInteger(level) && level > 0 ? level : null;
};

const getHierarchyLevels = (entries) => {
  const knownLevels = [...entries.keys()].filter(
    (level) => Number.isSafeInteger(level) && level > 0
  );
  const highestLevel = Math.max(144, ...knownLevels);
  const levels = new Set(knownLevels);
  for (let level = 1; level <= highestLevel; level *= 12) levels.add(level);
  return [...levels].sort((a, b) => a - b);
};

const normalizePerson = (person) => {
  const label = getPersonName(person);
  const searchText = [
    label,
    person?.Email || person?.email,
    person?.Number || person?.number || person?.phone || person?.phone_number,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return { ...person, label, searchText };
};

const hasLeaderData = (person) => LEADER_LEVELS.some(
  (level) => Boolean(getPersonLeader(person, LEADER_KEY_ALIASES[level]))
);

const mergeLeaderFields = (base, incoming) => {
  const merged = { ...base };
  const baseHasLeaderAt12 = Boolean(getPersonLeader(base, LEADER_KEY_ALIASES[12]));

  LEADER_LEVELS.forEach((level) => {
    const keys = LEADER_KEY_ALIASES[level];
    const baseValue = getPersonLeader(base, keys);
    const incomingValue = getPersonLeader(incoming, keys);
    if (!incomingValue) return;
    if (!baseValue || (level === 1 && baseHasLeaderAt12)) {
      merged[keys[0]] = incomingValue;
    }
  });

  return merged;
};

const mergePeople = (current, incoming) => {
  const merged = current.slice();
  incoming.map(normalizePerson).forEach((person) => {
    const key = person.label.toLowerCase();
    if (!person.label) return;

    const index = merged.findIndex((entry) => entry.label.toLowerCase() === key);
    if (index === -1) {
      merged.push(person);
    } else if (!hasLeaderData(merged[index]) && hasLeaderData(person)) {
      merged[index] = person;
    } else {
      merged[index] = mergeLeaderFields(merged[index], person);
    }
  });
  return merged;
};

const extractPeople = (data) => {
  if (Array.isArray(data?.people)) return data.people;
  if (Array.isArray(data?.users)) return data.users;
  if (Array.isArray(data?.results)) return data.results;
  return Array.isArray(data) ? data : [];
};

const buildLeadershipLine = (person, leaderAt1Override = '') => {
  const empty = { steps: [], leader12: '', leader144: '', leader1728: '' };
  if (!person) return empty;

  const entries = getLeaderEntries(person);
  const inviterName = getPersonName(person);
  if (leaderAt1Override) entries.set(1, leaderAt1Override);

  const roleLevel = getLeaderLevelFromRole(person.Role || person.role);
  const nameLevel = [...entries.entries()].find(([, name]) => name === inviterName)?.[0];
  const inviterLevel = roleLevel || nameLevel || 144;
  let targetLevel = inviterLevel;

  if (entries.get(targetLevel) && entries.get(targetLevel) !== inviterName) {
    targetLevel = LEADER_LEVELS.find(
      (level) => level >= inviterLevel && !entries.get(level)
    ) || targetLevel;
  }

  if (inviterName) entries.set(targetLevel, `${inviterName} (Invited by)`);

  const steps = getHierarchyLevels(entries).map((level) => ({
    level,
    label: `Leader@${level}`,
    value: entries.get(level) || 'Not assigned yet',
  }));

  const valueAt = (level) => {
    const value = entries.get(level) || '';
    return value === `${inviterName} (Invited by)` ? inviterName : value;
  };

  return {
    steps,
    leader12: valueAt(12),
    leader144: valueAt(144),
    leader1728: valueAt(1728),
  };
};

const NewUserModal = ({
  open,
  onClose,
  onUserCreated,
  loading = false,
  organizations = [],
  defaultOrganization = '',
  isSupremeAdmin = false,
}) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const { authFetch } = useContext(AuthContext);
  
  const [newUser, setNewUser] = useState({
    name: '',
    surname: '',
    email: '',
    password: '',
    phone_number: '',
    date_of_birth: '',
    address: '',
    invitedBy: '',
    leader12: '',
    leader144: '',
    leader1728: '',
    stage: 'Win',
    role: 'user',
    organization: defaultOrganization
  });

  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [peopleList, setPeopleList] = useState([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleSearchLoading, setPeopleSearchLoading] = useState(false);
  const [leaderSteps, setLeaderSteps] = useState([]);
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [resolvedLeaderAt1, setResolvedLeaderAt1] = useState(null);
  const [addressOptions, setAddressOptions] = useState([]);
  const [addressLoading, setAddressLoading] = useState(false);
  const [addressError, setAddressError] = useState('');

  useEffect(() => {
    if (open) {
      setPeopleList([]);
      setPeopleLoading(true);

      let active = true;
      const controller = new AbortController();
      // The people list can be slow on a cold backend, so give it room before
      // aborting — an early abort used to wipe the list ("0 people loaded").
      const timeoutId = setTimeout(() => controller.abort(), 30000);

      (async () => {
        const load = async (url) => {
          try {
            const response = await authFetch(url, { signal: controller.signal });
            if (!response.ok) return [];
            return extractPeople(await response.json());
          } catch (error) {
            if (!controller.signal.aborted) {
              console.error('NewUserModal: failed to load people', error);
            }
            return [];
          }
        };

        try {
          // Fetch both sources independently: one slow or failing source must
          // not discard the other one.
          const [people, users] = await Promise.all([
            load(`${BASE_URL}/people/all-minimal`),
            load(`${BASE_URL}/users?limit=1000`),
          ]);
          if (active) setPeopleList(mergePeople([], [...people, ...users]));
        } finally {
          clearTimeout(timeoutId);
          if (active) setPeopleLoading(false);
        }
      })();

      setNewUser({
        name: '',
        surname: '',
        email: '',
        password: '',
        phone_number: '',
        date_of_birth: '',
        address: '',
        invitedBy: '',
        leader12: '',
        leader144: '',
        leader1728: '',
        stage: 'Win',
        role: 'user',
        organization: defaultOrganization
      });
      setConfirmPassword('');
      setFormErrors({});
      setLeaderSteps([]);
      setSelectedPerson(null);
      setResolvedLeaderAt1(null);
      setAddressOptions([]);
      setAddressError('');

      return () => {
        active = false;
        controller.abort();
        clearTimeout(timeoutId);
      };
    }
  }, [open, defaultOrganization, authFetch]);

  useEffect(() => {
    if (!open) return;

    if (!GEOAPIFY_API_KEY) {
      setAddressError('Geoapify API key missing. Add VITE_GEOAPIFY_API_KEY to your .env.');
      return;
    }

    const query = (newUser.address || '').trim();
    if (query.length < 3) {
      setAddressOptions([]);
      setAddressError('');
      return;
    }

    let active = true;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setAddressLoading(true);
        setAddressError('');

        const url =
          'https://api.geoapify.com/v1/geocode/autocomplete' +
          `?text=${encodeURIComponent(query)}&limit=10&lang=en` +
          `&filter=countrycode:${GEOAPIFY_COUNTRY_CODE}` +
          `&format=json&apiKey=${GEOAPIFY_API_KEY}`;

        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Address lookup failed');

        const data = await response.json();
        if (!active) return;

        setAddressOptions(
          (data?.results ?? [])
            .map((result) => ({
              label: result.formatted || '',
              formatted: result.formatted || '',
              suburb: result.suburb || '',
              city: result.city || result.town || result.village || '',
              state: result.state || '',
              postcode: result.postcode || '',
              lat: result.lat,
              lon: result.lon,
            }))
            .filter((option) => option.label)
        );
      } catch (error) {
        if (error?.name === 'AbortError') return;
        setAddressError('Could not load address suggestions. Please type manually.');
        setAddressOptions([]);
      } finally {
        if (active) setAddressLoading(false);
      }
    }, 350);

    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [newUser.address, open]);

  useEffect(() => {
    if (!open) return;

    const term = newUser.invitedBy.trim();
    if (term.length < 2) {
      setPeopleSearchLoading(false);
      return;
    }

    let active = true;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setPeopleSearchLoading(true);
        const [peopleResponse, usersResponse] = await Promise.all([
          authFetch(
            `${BASE_URL}/people/search-fast?query=${encodeURIComponent(term)}&limit=25`,
            { signal: controller.signal }
          ),
          authFetch(
            `${BASE_URL}/users?query=${encodeURIComponent(term)}&limit=25`,
            { signal: controller.signal }
          ),
        ]);

        const peopleData = peopleResponse.ok ? await peopleResponse.json() : {};
        const usersData = usersResponse.ok ? await usersResponse.json() : {};
        const results = [...extractPeople(peopleData), ...extractPeople(usersData)];
        if (!active) return;

        setPeopleList((current) => mergePeople(current, results));
      } catch (error) {
        if (error?.name !== 'AbortError' && !controller.signal.aborted) {
          console.error('NewUserModal: people search failed', error);
        }
      } finally {
        if (active) setPeopleSearchLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [newUser.invitedBy, open, authFetch]);

  useEffect(() => {
    if (!selectedPerson) {
      setResolvedLeaderAt1(null);
      return undefined;
    }

    const leaderAt12 = getPersonLeader(selectedPerson, LEADER_KEY_ALIASES[12]);
    if (!leaderAt12) {
      setResolvedLeaderAt1('');
      return undefined;
    }

    let active = true;
    const controller = new AbortController();
    setResolvedLeaderAt1(null);

    (async () => {
      try {
        const response = await authFetch(
          `${BASE_URL}/people/leader-at-1?leader12=${encodeURIComponent(leaderAt12)}`,
          { signal: controller.signal }
        );
        const data = response.ok ? await response.json() : {};
        if (active) setResolvedLeaderAt1(data.leader_at_1 || '');
      } catch (error) {
        if (error?.name !== 'AbortError' && !controller.signal.aborted) {
          console.error('NewUserModal: leader at 1 lookup failed', error);
        }
        if (active) setResolvedLeaderAt1('');
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedPerson, authFetch]);

  useEffect(() => {
    if (!selectedPerson) return;

    const hierarchy = buildLeadershipLine(selectedPerson, resolvedLeaderAt1 || '');
    setNewUser(prev => ({
      ...prev,
      leader12: hierarchy.leader12,
      leader144: hierarchy.leader144,
      leader1728: hierarchy.leader1728,
    }));
    setLeaderSteps(hierarchy.steps);
  }, [selectedPerson, resolvedLeaderAt1]);

  const validateForm = () => {
    const errors = {};
    
    if (!newUser.name?.trim()) errors.name = 'Name is required';
    if (!newUser.surname?.trim()) errors.surname = 'Surname is required';
    if (!newUser.email?.trim()) errors.email = 'Email is required';
    if (!newUser.password?.trim()) errors.password = 'Password is required';
    else if (!isPasswordValid(newUser.password)) errors.password = 'Password does not meet all requirements';
    if (newUser.password !== confirmPassword) errors.confirmPassword = 'Passwords do not match';
    if (!newUser.phone_number?.trim()) errors.phone_number = 'Phone number is required';
    if (!newUser.date_of_birth?.trim()) errors.date_of_birth = 'Date of birth is required';
    if (!newUser.address?.trim()) errors.address = 'Home address is required';
    if (!newUser.invitedBy?.trim()) errors.invitedBy = 'Invited by is required';
    if (!newUser.organization?.trim()) errors.organization = 'Organization is required';
    if (!newUser.role?.trim()) errors.role = 'Role is required';
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleInvitedByChange = (value) => {
    const label = typeof value === 'string' ? value : value?.label || '';
    const person = value?.person || (label.trim()
      ? peopleList.find(p => getPersonName(p) === label.trim())
      : null);
    setSelectedPerson(person);
    setResolvedLeaderAt1(null);
    setLeaderSteps([]);

    setNewUser(prev => ({
      ...prev,
      invitedBy: label,
      leader12: '',
      leader144: '',
      leader1728: '',
    }));
    setFormErrors(prev => ({ ...prev, invitedBy: '' }));
  };

  const handleCreateUser = () => {
    if (!validateForm()) {
      return;
    }
    onUserCreated(newUser);
  };

  const handleClose = () => {
    if (!loading) {
      onClose();
    }
  };

  const peopleOptions = peopleList.map(person => ({
    label: getPersonName(person),
    searchText: person.searchText || '',
    person
  }));

  const invitedByTerm = newUser.invitedBy.trim().toLowerCase();
  const visiblePeopleOptions = invitedByTerm
    ? peopleOptions.filter((option) => option.searchText?.includes(invitedByTerm)).slice(0, 30)
    : peopleOptions;

  const inputStyles = {
    '& .MuiOutlinedInput-root': {
      borderRadius: '25px',
      bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#fafafa',
      '&:hover': { 
        bgcolor: isDark ? 'rgba(255,255,255,0.08)' : 'white' 
      }
    }
  };

  return (
    <Dialog 
      open={open} 
      onClose={handleClose}
      maxWidth="sm" 
      fullWidth
      PaperProps={{ 
        sx: { 
          borderRadius: 2,
          boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
          bgcolor: theme.palette.background.paper
        } 
      }}
    >
      <DialogContent sx={{ p: { xs: 3, sm: 4, md: 5 }, position: 'relative' }}>
        <IconButton
          onClick={handleClose}
          disabled={loading}
          sx={{
            position: 'absolute',
            right: 16,
            top: 16,
            color: 'grey.400',
            '&:hover': {
              color: theme.palette.text.primary
            }
          }}
        >
          <Close />
        </IconButton>

        <Typography 
          variant="h6" 
          fontWeight="bold" 
          sx={{ 
            mb: { xs: 3, sm: 4 }, 
            mt: 1, 
            color: theme.palette.text.primary 
          }}
        >
          CREATE NEW USER
        </Typography>
        
        <Stack spacing={{ xs: 2, sm: 2.5 }}>
          <TextField
            label="Name"
            value={newUser.name}
            onChange={(e) => { 
              setNewUser({...newUser, name: e.target.value}); 
              setFormErrors({...formErrors, name: ''}); 
            }}
            fullWidth
            size="small"
            error={!!formErrors.name}
            helperText={formErrors.name}
            disabled={loading}
            sx={inputStyles}
          />

          <TextField
            label="Surname"
            value={newUser.surname}
            onChange={(e) => { 
              setNewUser({...newUser, surname: e.target.value}); 
              setFormErrors({...formErrors, surname: ''}); 
            }}
            fullWidth
            size="small"
            error={!!formErrors.surname}
            helperText={formErrors.surname}
            disabled={loading}
            sx={inputStyles}
          />

          <TextField
            label="Date of Birth"
            type="date"
            value={newUser.date_of_birth}
            onChange={(e) => { 
              setNewUser({...newUser, date_of_birth: e.target.value}); 
              setFormErrors({...formErrors, date_of_birth: ''}); 
            }}
            fullWidth
            size="small"
            error={!!formErrors.date_of_birth}
            helperText={formErrors.date_of_birth}
            disabled={loading}
            InputLabelProps={{ shrink: true }}
            sx={inputStyles}
          />

          <Autocomplete
            freeSolo
            options={addressOptions}
            inputValue={newUser.address}
            disabled={loading}
            loading={addressLoading}
            filterOptions={(options) => options}
            getOptionLabel={(option) => typeof option === 'string' ? option : option.label || ''}
            onInputChange={(e, value) => {
              setNewUser(prev => ({ ...prev, address: value }));
              setFormErrors(prev => ({ ...prev, address: '' }));
            }}
            onChange={(e, value) => {
              const formatted = typeof value === 'string' ? value : value?.formatted || value?.label || '';
              setNewUser(prev => ({ ...prev, address: formatted }));
              setFormErrors(prev => ({ ...prev, address: '' }));
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Home Address"
                size="small"
                error={!!formErrors.address}
                helperText={formErrors.address || addressError || 'Start typing your address…'}
                disabled={loading}
                sx={inputStyles}
                InputProps={{
                  ...params.InputProps,
                  endAdornment: (
                    <>
                      {addressLoading ? <CircularProgress color="inherit" size={18} /> : null}
                      {params.InputProps.endAdornment}
                    </>
                  ),
                }}
              />
            )}
            renderOption={(props, option) => (
              <li {...props} key={`${option.lon}-${option.lat}-${option.label}`}>
                <div>
                  <Typography variant="body2">{option.label}</Typography>
                  {(option.suburb || option.city || option.state || option.postcode) && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {[option.suburb, option.city, option.state, option.postcode]
                        .filter(Boolean)
                        .join(' • ')}
                    </Typography>
                  )}
                </div>
              </li>
            )}
          />

          <TextField
            label="Phone Number"
            value={newUser.phone_number}
            onChange={(e) => { 
              setNewUser({...newUser, phone_number: e.target.value}); 
              setFormErrors({...formErrors, phone_number: ''}); 
            }}
            fullWidth
            size="small"
            error={!!formErrors.phone_number}
            helperText={formErrors.phone_number}
            disabled={loading}
            sx={inputStyles}
          />

          <Autocomplete
            freeSolo
            autoHighlight
            disabled={loading}
            loading={peopleLoading || peopleSearchLoading}
            options={visiblePeopleOptions}
            getOptionLabel={(option) => typeof option === 'string' ? option : option.label}
            isOptionEqualToValue={(option, value) =>
              option.label === (typeof value === 'string' ? value : value?.label)
            }
            onChange={(e, newValue) => handleInvitedByChange(newValue)}
            onInputChange={(e, newInputValue, reason) => {
              if (reason === 'input') {
                setNewUser(prev => ({
                  ...prev,
                  invitedBy: newInputValue,
                  leader12: '',
                  leader144: '',
                  leader1728: '',
                }));
                setLeaderSteps([]);
                setFormErrors(prev => ({ ...prev, invitedBy: '' }));
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && visiblePeopleOptions.length > 0) {
                event.preventDefault();
                handleInvitedByChange(visiblePeopleOptions[0]);
              }
            }}
            noOptionsText={peopleLoading || peopleSearchLoading ? 'Searching people…' : 'No matches found'}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Invited By"
                size="small"
                error={!!formErrors.invitedBy}
                helperText={
                  formErrors.invitedBy ||
                  (peopleLoading || peopleSearchLoading
                    ? `Searching ${peopleOptions.length.toLocaleString()} loaded people…`
                    : invitedByTerm
                      ? `${visiblePeopleOptions.length.toLocaleString()} match${visiblePeopleOptions.length === 1 ? '' : 'es'}`
                      : `${peopleOptions.length.toLocaleString()} people loaded`)
                }
                sx={inputStyles}
              />
            )}
            renderOption={(props, option) => (
              <li
                {...props}
                key={option.person?._id || option.label}
                onClick={(event) => {
                  props.onClick?.(event);
                  handleInvitedByChange(option);
                }}
              >
                <div>
                  <Typography variant="body2">{option.label}</Typography>
                  {(option.person?.Email || option.person?.email) && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {option.person.Email || option.person.email}
                    </Typography>
                  )}
                </div>
              </li>
            )}
          />

          {leaderSteps.length > 0 && (
            <Box
              sx={{
                p: 1.25,
                borderRadius: '12px',
                bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#f5f7fb',
                border: `1px solid ${isDark ? 'rgba(255,255,255,0.12)' : '#e1e5ee'}`,
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                Leadership line
              </Typography>
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, mt: 0.75 }}>
                {leaderSteps.map((step, index) => (
                  <Box
                    component="li"
                    key={step.label}
                    sx={{ position: 'relative', pl: 3, pb: index < leaderSteps.length - 1 ? 1.5 : 0 }}
                  >
                    <Box
                      sx={{
                        position: 'absolute',
                        left: 0,
                        top: 4,
                        width: 12,
                        height: 12,
                        borderRadius: '50%',
                        border: `2px solid ${theme.palette.primary.main}`,
                        bgcolor: isDark ? '#121826' : '#fff',
                      }}
                    />
                    {index < leaderSteps.length - 1 && (
                      <Box
                        sx={{
                          position: 'absolute',
                          left: 5,
                          top: 16,
                          bottom: -1,
                          width: 2,
                          bgcolor: isDark ? 'rgba(255,255,255,0.18)' : '#dce2ec',
                        }}
                      />
                    )}
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {step.label}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: step.value.includes('(Invited by)') ? 700 : 400,
                        color: step.value === 'Not assigned yet' ? 'text.secondary' : 'text.primary',
                      }}
                    >
                      {step.value}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          )}

          <TextField
            label="Email Address"
            type="email"
            placeholder="example@gmail.com"
            value={newUser.email}
            onChange={(e) => { 
              setNewUser({...newUser, email: e.target.value}); 
              setFormErrors({...formErrors, email: ''}); 
            }}
            fullWidth
            size="small"
            error={!!formErrors.email}
            helperText={formErrors.email}
            disabled={loading}
            sx={inputStyles}
          />

          <PasswordField
            label="Password"
            value={newUser.password}
            onChange={(password) => {
              setNewUser({...newUser, password});
              setFormErrors({...formErrors, password: ''});
            }}
            size="small"
            error={!!formErrors.password}
            helperText={formErrors.password || "Must include upper/lowercase, a number, a symbol, and be 8-72 characters."}
            disabled={loading}
            sx={inputStyles}
          />

          <TextField
            label="Confirm Password"
            type={showConfirmPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => { 
              setConfirmPassword(e.target.value); 
              setFormErrors({...formErrors, confirmPassword: ''}); 
            }}
            fullWidth
            size="small"
            error={!!formErrors.confirmPassword}
            helperText={formErrors.confirmPassword}
            disabled={loading}
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    edge="end"
                    size="small"
                  >
                    {showConfirmPassword ? <VisibilityOff /> : <Visibility />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
            sx={inputStyles}
          />

          {isSupremeAdmin ? (
            <TextField
              label="Organization"
              select
              value={newUser.organization || ''}
              onChange={(e) => {
                setNewUser({...newUser, organization: e.target.value});
                setFormErrors({...formErrors, organization: ''});
              }}
              fullWidth
              size="small"
              error={!!formErrors.organization}
              helperText={formErrors.organization}
              disabled={loading}
              sx={inputStyles}
            >
              {(organizations.length ? organizations : [newUser.organization].filter(Boolean)).map(org => (
                <MenuItem key={org} value={org}>{org}</MenuItem>
              ))}
            </TextField>
          ) : (
            <TextField
              label="Organization"
              value={newUser.organization || ''}
              InputProps={{ readOnly: true }}
              fullWidth
              size="small"
              error={!!formErrors.organization}
              helperText={formErrors.organization || 'New users are created in your organization'}
              disabled={loading}
              sx={inputStyles}
            />
          )}

          <TextField
            label="Role"
            select
            value={newUser.role}
            onChange={(e) => { 
              setNewUser({...newUser, role: e.target.value}); 
              setFormErrors({...formErrors, role: ''}); 
            }}
            fullWidth
            size="small"
            error={!!formErrors.role}
            helperText={formErrors.role}
            disabled={loading}
            sx={inputStyles}
          >
            <MenuItem value="user">User</MenuItem>
            <MenuItem value="leader">Leader</MenuItem>
            <MenuItem value="leaderAt12">Leader at 12</MenuItem>
            <MenuItem value="registrant">Registrant</MenuItem>
            {isSupremeAdmin && <MenuItem value="admin">Admin</MenuItem>}
          </TextField>

          <Button 
            variant="contained" 
            onClick={handleCreateUser}
            disabled={loading}
            fullWidth
            sx={{ 
              mt: { xs: 2, sm: 3 },
              py: { xs: 1.25, sm: 1.5 },
              bgcolor: '#000',
              color: '#fff',
              fontWeight: 'bold',
              fontSize: '0.9rem',
              textTransform: 'uppercase',
              borderRadius: '25px',
              '&:hover': {
                bgcolor: '#222',
              },
              '&:disabled': {
                bgcolor: isDark ? '#555' : '#ccc',
                color: isDark ? '#888' : '#999'
              }
            }}
          >
            {loading ? 'Creating User...' : 'Create User'}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};

export default NewUserModal;