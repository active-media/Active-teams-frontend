import {
  Drawer,
  List,
  ListItemButton,
  ListItemText,
  ListItemIcon,
  IconButton,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Switch,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { Link, useLocation } from 'react-router-dom';
import MenuIcon from '@mui/icons-material/Menu';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';

import {
  Home,
  Person,
  Group,
  Event,
  BarChart,
  Assessment,
  Assignment,
  HowToReg,
  AdminPanelSettings,
  Description,
  AccessTime
} from '@mui/icons-material';
import { useState, useEffect, useContext, useRef } from 'react';
import { AuthContext } from '../contexts/AuthContext';
import { normalizeRole, SYSTEM_ROLES, ROLE_HIERARCHY } from '../utils/roleNormalizer';
import { API_BASE } from '../api/config';
import { isSupremeAdminUser } from '../utils/roleAccess';
import logo from "../assets/active-teams.png"

const BODY = "'Figtree', system-ui, sans-serif";

const allMenuItems = [
  { 
    label: 'Home', 
    path: '/', 
    icon: Home, 
    roles: ['admin', 'leader', 'leaderat12', 'user', 'registrant'],
    level: 1 
  },
  { 
    label: 'Profile', 
    path: '/profile', 
    icon: Person, 
    roles: ['admin', 'leader', 'leaderat12', 'user', 'registrant'],
    level: 1
  },
  { 
    label: 'People', 
    path: '/people', 
    icon: Group, 
    roles: ['admin', 'leader', 'leaderat12'],
    level: 3
  },
  { 
    label: 'Events', 
    path: '/events', 
    icon: Event, 
    roles: ['admin', 'leader', 'leaderat12', 'user', 'registrant'],
    requiresCell: true,
    level: 1
  },
  { 
    label: 'Stats', 
    path: '/stats', 
    icon: BarChart, 
    roles: ['admin', 'leader', 'leaderat12'],
    level: 3
  },
  { 
    label: 'Service Check-in', 
    path: '/service-check-in', 
    icon: HowToReg, 
    roles: ['admin', 'registrant', 'leaderat12'],
    level: 1
  },
  { 
    label: 'Daily Tasks', 
    path: '/daily-tasks', 
    icon: Assignment, 
    roles: ['admin', 'leader', 'leaderat12', 'user', 'registrant'],
    level: 1
  },
  { 
    label: 'Admin', 
    path: '/admin', 
    icon: AdminPanelSettings, 
    roles: ['admin'],
    level: 5
  },
  { 
    label: 'REPORTING', 
    divider: true, 
    roles: ['admin', 'leader', 'leaderat12'] 
  },
  { 
    label: 'Reports', 
    path: '/reports', 
    icon: Description, 
    roles: ['admin', 'leader', 'leaderat12'],
    level: 3
  },
  { 
    label: 'Scheduled Reports', 
    path: '/reporting/scheduled', 
    icon: AccessTime, 
    roles: ['admin'],
    level: 5
  },
  { 
    label: 'Reporting Dashboard', 
    path: '/reporting/dashboard', 
    icon: BarChart, 
    roles: ['admin', 'leader', 'leaderat12'],
    level: 3
  },
  {
    label: 'Report History',
    path: '/reporting/history',
    icon: AccessTime,
    roles: ['admin', 'leader', 'leaderat12'],
    level: 3
  },
  { 
    label: 'Help & Support', 
    path: 'https://activemediahelpdesk.netlify.app/', 
    icon: SupportAgentIcon, 
    external: true, 
    roles: ['admin', 'leader', 'leaderat12', 'user', 'registrant'],
    level: 1
  },
];

export default function Sidebar({ mode, setMode, installPromptEvent, onInstallPromptConsumed }) {
  const theme = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [installDialogOpen, setInstallDialogOpen] = useState(false);
  const [installError, setInstallError] = useState('');
  const isMobile = useMediaQuery('(max-width:900px)');
  const location = useLocation();
  const { user, authFetch } = useContext(AuthContext);
  const [, setUserHasCell] = useState(true);
  const [menuItems, setMenuItems] = useState([]);
  const [orgLogo, setOrgLogo] = useState(logo);
  const [hasCustomLogo, setHasCustomLogo] = useState(false);
  const [isVerticalLogo, setIsVerticalLogo] = useState(false);
  const displayedOrgNameRef = useRef('');

  const isDark = mode === 'dark';
  const line = isDark ? '#2a2a38' : '#e3e1ec';
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  useEffect(() => {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches
      || navigator.standalone === true;
    if (
      isMobile
      && !isStandalone
      && sessionStorage.getItem('activeTeamsInstallPromptDismissed') !== 'true'
    ) {
      setInstallDialogOpen(true);
    }
  }, [isMobile]);

  const closeInstallDialog = () => {
    sessionStorage.setItem('activeTeamsInstallPromptDismissed', 'true');
    setInstallDialogOpen(false);
    setInstallError('');
  };

  const handleInstallApp = async () => {
    if (!installPromptEvent) return;

    try {
      await installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      onInstallPromptConsumed?.();
      if (choice?.outcome === 'accepted') {
        closeInstallDialog();
      }
    } catch (error) {
      console.error('Could not open the app install prompt:', error);
      setInstallError('The install prompt could not be opened. Use your browser menu to install the app.');
      onInstallPromptConsumed?.();
    }
  };

  useEffect(() => {
    let cancelled = false;
    const orgName = (user?.Organization || user?.organization || '').trim();
    const orgId = (user?.org_id || '').trim().toLowerCase();
    const storedSelection = user?.is_supreme_admin
      ? (localStorage.getItem('selectedOrganization') || '').trim()
      : '';
    const targetOrgName = storedSelection || orgName;

    const applyLogo = (name, logoUrl) => {
      displayedOrgNameRef.current = (name || '').trim().toLowerCase();
      const customLogo = logoUrl || '';
      setOrgLogo(customLogo || logo);
      setHasCustomLogo(Boolean(customLogo));
    };

    if (!targetOrgName && !orgId) {
      applyLogo('', '');
    } else {
      const loadOrganizationLogo = async () => {
        try {
          const res = await authFetch(`${API_BASE}/organizations`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' },
            cache: 'no-store',
          });
          if (!res.ok) return;
          const data = await res.json();
          const orgs = data.organizations || [];
          const findByName = (name) => orgs.find(
            (org) => (org.name || '').trim().toLowerCase() === name.toLowerCase()
          );
          let match = targetOrgName ? findByName(targetOrgName) : null;
          if (!match && storedSelection && orgName) match = findByName(orgName);
          if (!match && orgId) {
            match = orgs.find((org) => (org.org_id || '').trim().toLowerCase() === orgId);
          }
          if (!cancelled) applyLogo(match?.name || targetOrgName || orgName, match?.logo);
        } catch {
          // Keep the default logo when the lookup fails.
        }
      };

      loadOrganizationLogo();
    }

    const handleLogoUpdate = (event) => {
      const detail = event.detail || {};
      const name = (detail.name || '').trim().toLowerCase();
      if (!name || name !== displayedOrgNameRef.current) return;
      applyLogo(detail.name, detail.logo);
    };

    const handleOrganizationSelected = (event) => {
      const detail = event.detail || {};
      if (user?.is_supreme_admin && detail.name) {
        localStorage.setItem('selectedOrganization', detail.name);
      }
      applyLogo(detail.name, detail.logo);
    };

    window.addEventListener('organization-logo-updated', handleLogoUpdate);
    window.addEventListener('organization-selected', handleOrganizationSelected);
    return () => {
      cancelled = true;
      window.removeEventListener('organization-logo-updated', handleLogoUpdate);
      window.removeEventListener('organization-selected', handleOrganizationSelected);
    };
  }, [user, authFetch]);

  useEffect(() => {
    const savedMode = localStorage.getItem('themeMode');
    if (savedMode) setMode(savedMode);
  }, [setMode]);

  // Access logic unchanged (only the debug console.log lines were removed)
  useEffect(() => {
    const checkUserAccess = async () => {
      if (!user) {
        setMenuItems([]);
        return;
      }

      const userRole = normalizeRole(user?.role);
      const isSupremeAdmin = isSupremeAdminUser(user);
      const isCustomRole = !SYSTEM_ROLES.includes(normalizeRole(userRole));

      if (isSupremeAdmin) {
        setMenuItems(allMenuItems);
        return;
      }
      let hasCell = true;
      if (userRole === 'user') {
        try {
          const response = await authFetch(`${import.meta.env.VITE_BACKEND_URL}/check-leader-status`);
          const data = await response.json();
          hasCell = data.hasCell || false;
          setUserHasCell(hasCell);
        } catch (error) {
          console.error('Error checking user cell:', error);
          hasCell = false;
          setUserHasCell(false);
        }
      } else {
        setUserHasCell(true);
      }
      const filteredItems = allMenuItems.filter(item => {
        if (userRole === 'admin' ) {
          return true;
        }
        if (item.divider) {
          // Dividers have roles property; let the role check below handle visibility
          // This will correctly hide dividers for users without the required role
        }

        if (isCustomRole) {
          const userLevel = ROLE_HIERARCHY['user'] || 2;
          if (item.level > userLevel) return false;
          if (item.path === '/events' && userRole === 'user' && !hasCell) return false;
          return true;
        } else {
          const normalizedUserRole = normalizeRole(userRole);
          const normalizedItemRoles = item.roles.map(normalizeRole);
          
          if (!normalizedItemRoles.includes(normalizedUserRole)) {
            console.log(` ${item.label}: System role ${userRole} (normalized: ${normalizedUserRole}) not in ${item.roles} (normalized: ${normalizedItemRoles})`);
            return false;
          }
          
          if (item.path === '/events' && userRole === 'user' && !hasCell) {
            console.log(` ${item.label}: User has no cell`);
            return false;
          }
          if (item.roles.includes(userRole)) {
            console.log(`${item.label}: System role ${userRole} granted access`);
            return true
          }
          return true;
        }
      });
      setMenuItems(filteredItems);
    };

    checkUserAccess();
  }, [authFetch, user]);

  const handleToggleMode = () => {
    setMode((prev) => {
      const newMode = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('themeMode', newMode);
      return newMode;
    });
  };

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  // Flatter, truer black in dark mode to match the design
  const textColor = mode === 'dark' ? '#ffffff' : '#000000';
  const activeTextColor = mode === 'dark' ? '#ffffff' : '#000000';
  const activeBackground = mode === 'dark' ? '#263238' : '#e8eef2';
  const activeAccent = mode === 'dark' ? '#ffffff' : '#263238';

  if (location.pathname === "/signup" || location.pathname === "/login") {
    return null;
  }

  const drawerContent = (
    <Box
      sx={{
        // width: 240,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflowY: 'auto',
        // overflowX: 'hidden !important',
        backgroundColor: theme.palette.background.paper,
        borderRight: `1px solid ${line}`,
        fontFamily: BODY,
      }}
    >
      <Box sx={{ padding: 2, display: 'flex', justifyContent: 'center', mt: "15px" }}>
        <Box
          sx={{
            width: '100%',
            minHeight: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 2,
            px: 1,
            py: 0.5,
          }}
        >
          <img
            src={orgLogo}
            alt={`${user?.Organization || user?.organization || 'Active Church'} Logo`}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              setIsVerticalLogo(naturalHeight > naturalWidth);
            }}
            style={{
              maxWidth: '100%',
              maxHeight: '100px',
              width: isVerticalLogo ? '100%' : 'auto',
              height: isVerticalLogo ? '100px' : 'auto',
              objectFit: 'contain',
              filter: isDark && !hasCustomLogo ? 'invert(1)' : 'none',
              transition: 'filter 0.3s ease-in-out',
              borderRadius: 8,
              display: 'block',
            }}
          />
        </Box>
      </Box>

      <List sx={{ flexGrow: 1 }}>
        {menuItems.map(({ label, path, icon, external, divider }) => {
          const Icon = icon;
          if (divider) {
            return (
              <Box
                key={label}
                sx={{
                  px: 1,
                  pt: 2,
                  pb: 0.75,
                  textTransform: 'uppercase',
                  color: mode === 'dark' ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  letterSpacing: '0.05em',
                }}
              >
                {label}
              </Box>
            );
          }
          const isActive = !external && location.pathname === path;
          return (
            <ListItemButton
              key={label}
              component={external ? 'a' : Link}
              to={external ? undefined : path}
              href={external ? path : undefined}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
              selected={isActive}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => isMobile && setMobileOpen(false)}
              sx={{
                mb: 0.5,
                borderRadius: 1.5,
                color: textColor,
                borderLeft: isActive ? `3px solid ${activeAccent}` : '3px solid transparent',
                backgroundColor: isActive ? activeBackground : 'transparent',
                '&:hover': {
                  backgroundColor:
                    mode === 'dark'
                      ? 'rgba(255,255,255,0.10)'
                      : 'rgba(0,0,0,0.08)',
                  color: activeTextColor,
                  '& .MuiListItemIcon-root': { color: activeTextColor },
                },
                '&.Mui-selected': {
                  backgroundColor: activeBackground,
                },
                '&.Mui-selected:hover': {
                  backgroundColor:
                    mode === 'dark'
                      ? '#303f46'
                      : '#dce5eb',
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 40, color: 'inherit' }}>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={label}
                primaryTypographyProps={{
                  fontSize: '0.9rem',
                  fontWeight: isActive ? 600 : 400,
                  fontFamily: BODY,
                }}
              />
            </ListItemButton>
          );
        })}
      </List>

      {/* Bottom-left settings/theme control, matching the gear icon in the design */}
      <Box sx={{ p: 2, display: 'flex', justifyContent: 'center', }}>
        <IconButton
          onClick={handleToggleMode}
          size="small"
          title={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          sx={{
            color: mode === 'dark' ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.7)',
            backgroundColor: 'transparent',
            border: `1px solid ${mode === 'dark' ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)'}`,
            '&:hover': {
              backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
            },
          }}
        >
          {mode === 'dark' ? (
            <Brightness7Icon fontSize="small" />
          ) : (
            <Brightness4Icon fontSize="small" />
          )}
        </IconButton>
      </Box>
    </Box>
  );

  return (
    <>
      {isMobile && (
        <IconButton
          color="inherit"
          aria-label="Open navigation menu"
          onClick={handleDrawerToggle}
          sx={{
            position: 'fixed', top: 12, left: 12, zIndex: 1300,
            bgcolor: theme.palette.background.paper, border: `1px solid ${line}`, borderRadius: '12px',
            '&:hover': { bgcolor: theme.palette.background.paper },
          }}
        >
          <MenuIcon />
        </IconButton>
      )}

      <Drawer
        variant={isMobile ? 'temporary' : 'permanent'}
        open={isMobile ? mobileOpen : true}
        onClose={handleDrawerToggle}
        sx={{
          width: 240,
          flexShrink: 0,
          
          '& .MuiDrawer-paper': {
            width: 240,
            boxSizing: 'border-box',
            height: '100vh',
            backgroundColor: theme.palette.background.paper,
            borderRight: `1px solid ${line}`,

          },
        }}
      >
        {drawerContent}
      </Drawer>

      <Dialog
        open={isMobile && installDialogOpen}
        onClose={closeInstallDialog}
        aria-labelledby="install-app-title"
        aria-describedby="install-app-description"
      >
        <DialogTitle id="install-app-title">Get the Active Teams app</DialogTitle>
        <DialogContent>
          <DialogContentText id="install-app-description">
            {installPromptEvent
              ? 'Install Active Teams on your device for quick access.'
              : isIOS
                ? 'To add Active Teams to your home screen, tap Share, then choose “Add to Home Screen”.'
                : 'To add Active Teams to your home screen, open your browser menu and choose “Install app” or “Add to Home screen”.'}
          </DialogContentText>
          {installError && (
            <DialogContentText role="alert" sx={{ mt: 2, color: 'error.main' }}>
              {installError}
            </DialogContentText>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeInstallDialog}>Not now</Button>
          {installPromptEvent && (
            <Button onClick={handleInstallApp} variant="contained">
              Install app
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}