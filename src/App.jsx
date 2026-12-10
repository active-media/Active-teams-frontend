import React from "react";
import { useMemo, useState, useEffect, useContext, useRef, useCallback } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { createTheme, ThemeProvider, CssBaseline } from "@mui/material";

import { AuthContext } from "./contexts/AuthContext";
import { UserContext } from "./contexts/UserContext";
import { PushNotificationContext } from "./contexts/PushNotificationContext";
import { API_BASE } from "./api/config";

import Sidebar from "./components/Sidebar";
import TopbarProfile from "./components/TopbarProfile";

import Home from "./Pages/Home";
import Profile from "./Pages/Profile";
import { PeopleSection as People } from "./Pages/People";
import Events from "./Pages/Events";
import Stats from "./Pages/Stats";
import Reports from "./Pages/Reports";
import CellsDrilldown from "./Pages/CellsDrilldown";
import ScheduledReports from "./Pages/ScheduledReports";
import ReportingDashboard from "./Pages/ReportingDashboard";
import ReportingDashboardLegacy from "./features/reporting/_legacy/ReportingDashboardLegacy";
import ReportHistory from "./Pages/ReportHistory";
import ServiceCheckIn from "./Pages/ServiceCheckIn";
import DailyTasks from "./Pages/DailyTasks";
import CreateEvents from "./Pages/CreateEvents";
import AttendanceModal from "./Pages/AttendanceModal";
import EventDetails from "./Pages/EventDetails";
import Login from "./Pages/Login";
import Signup from "./Pages/Signup";
import AuthLayout from "./components/AuthLayout"; // shared shell for /login + /signup
import ForgotPassword from "./components/ForgotPassword";
import ResetPassword from "./components/ResetPassword";
import EventRegistrationForm from "./components/EventRegistrationForm";
import SplashScreen from "./components/SplashScreen";

import withAuthCheck from "./components/withAuthCheck";
import Admin from "./Pages/Admin";
import NotFound from "./Pages/NotFound";

// Wrap protected pages WITH ROLES - UPDATED WITH leaderAt12
const ProtectedHome = withAuthCheck(Home, ['admin', 'leader', 'leaderAt12', 'user', 'registrant']);
const ProtectedProfile = withAuthCheck(Profile, ['admin', 'leader', 'leaderAt12', 'user', 'registrant']);
const ProtectedPeople = withAuthCheck(People, ['admin', 'leader', 'leaderAt12']);
const ProtectedEvents = withAuthCheck(Events, ['admin', 'leader', 'leaderAt12', 'registrant'], true); 
const ProtectedStats = withAuthCheck(Stats, ['admin','leader','leaderAt12']);
const ReportingRoles = ['admin', 'super_admin', 'leader', 'leaderAt12'];
const ProtectedReports = withAuthCheck(Reports, ReportingRoles, false, true);
const ProtectedCellsLeader = withAuthCheck(() => <CellsDrilldown mode="leader" />, ReportingRoles, false, true);
const ProtectedCellsCell = withAuthCheck(() => <CellsDrilldown mode="cell" />, ReportingRoles, false, true);
const ProtectedScheduledReports = withAuthCheck(ScheduledReports, ReportingRoles, false, true);
const ProtectedReportingDashboard = withAuthCheck(ReportingDashboard, ReportingRoles, false, true);
const ProtectedReportHistory = withAuthCheck(ReportHistory, ReportingRoles, false, true);
const ProtectedReportingDashboardLegacy = withAuthCheck(ReportingDashboardLegacy, ReportingRoles, false, true);
const ProtectedCheckIn = withAuthCheck(ServiceCheckIn, ['admin', 'registrant', 'leaderAt12']);
const ProtectedDailyTasks = withAuthCheck(DailyTasks, ['admin', 'leader', 'leaderAt12', 'user', 'registrant']);
const ProtectedAdmin = withAuthCheck(Admin, ['admin'], false, true);
const ProtectedCreateEvents = withAuthCheck(CreateEvents, ['admin', 'leader', 'leaderat12']);
const ProtectedAttendance = withAuthCheck(AttendanceModal, ['admin', 'leader', 'leaderat12']);
const ProtectedEventDetails = withAuthCheck(EventDetails, ['admin', 'leader', 'leaderat12', 'user', 'registrant']);

const decodeVapidPublicKey = (key) => {
  const padding = "=".repeat((4 - (key.length % 4)) % 4);
  const base64 = `${key}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from(rawData, (character) => character.charCodeAt(0));
};

function App() {
  const { user, loading, authFetch } = useContext(AuthContext);
  const { loadUserProfile, setUserProfile, setProfilePic } = useContext(UserContext);
  const location = useLocation();
  const profileRefreshDone = useRef(false);
  const [mode, setMode] = useState(() => localStorage.getItem("themeMode") || "light");
  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode,
          primary: {
            main: mode === "dark" ? "#90caf9" : "#1565c0",
          },
          background: {
            default: mode === "dark" ? "#121212" : "#f5f7fa",
            paper: mode === "dark" ? "#1e1e1e" : "#ffffff",
          },
        },
        shape: {
          borderRadius: 10,
        },
        typography: {
          fontFamily: "'DM Sans', sans-serif",
        },
        components: {
          MuiButton: {
            defaultProps: {
              disableElevation: true,
            },
          },
          MuiCard: {
            defaultProps: {
              elevation: 0,
            },
          },
        },
      }),
    [mode],
  );

  const [showSplash, setShowSplash] = useState(true);
  const [splashFinished, setSplashFinished] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPromptEvent(event);
    };
    const handleAppInstalled = () => setInstallPromptEvent(null);

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const enablePushNotifications = useCallback(async () => {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      throw new Error("Push notifications are not supported by this browser.");
    }

    const permission =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    if (permission !== "granted") {
      throw new Error("Notification permission was not granted.");
    }

    const response = await authFetch(`${API_BASE}/push/public-key`);
    if (!response.ok) {
      throw new Error("Could not load the push notification configuration.");
    }
    const { publicKey } = await response.json();
    if (!publicKey) {
      throw new Error("Push notifications are not configured on the server.");
    }

    const registration = await navigator.serviceWorker.ready;
    const subscription =
      (await registration.pushManager.getSubscription()) ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidPublicKey(publicKey),
      }));

    const saveResponse = await authFetch(`${API_BASE}/push/subscribe`, {
      method: "POST",
      body: JSON.stringify(subscription.toJSON()),
    });
    if (!saveResponse.ok) {
      throw new Error("Could not save this device's push subscription.");
    }

    return subscription;
  }, [authFetch]);

  const disablePushNotifications = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      throw new Error("Push notifications are not supported by this browser.");
    }

    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return false;

    const response = await authFetch(`${API_BASE}/push/subscribe`, {
      method: "DELETE",
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    if (!response.ok) {
      throw new Error("Could not remove this device's push subscription from the server.");
    }

    return subscription.unsubscribe();
  }, [authFetch]);

  const sendPushNotification = useCallback(async ({ recipientEmails, title, body, url = "/" }) => {
    const response = await authFetch(`${API_BASE}/push/send`, {
      method: "POST",
      body: JSON.stringify({ recipient_emails: recipientEmails, title, body, url }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.detail || "Could not send the push notification.");
    }
    return response.json();
  }, [authFetch]);

  const pushNotificationActions = useMemo(
    () => ({
      enablePushNotifications,
      disablePushNotifications,
      sendPushNotification,
    }),
    [enablePushNotifications, disablePushNotifications, sendPushNotification],
  );

  const noLayoutRoutes = ["/login", "/signup", "/forgot-password", "/reset-password"];
  const hideLayout = noLayoutRoutes.includes(location.pathname);

  useEffect(() => {
    console.log(' Debug Info:', {
      user: !!user,
      userRole: user?.role,
      loading,
      showSplash,
      splashFinished,
      currentPath: location.pathname,
      shouldRedirect: !loading && !user && !showSplash
    });
  }, [user, loading, showSplash, splashFinished, location.pathname]);


  const handleSplashFinish = () => {
    console.log(' Splash animation finished');
    setSplashFinished(true);
  };


  useEffect(() => {
    if (splashFinished && !loading) {
      console.log(' Both splash and auth complete, hiding splash screen');
      setShowSplash(false);
    }
  }, [splashFinished, loading]);

  useEffect(() => {
    if (!loading && user && loadUserProfile) {
      loadUserProfile();
    }
  }, [loading, user, loadUserProfile]);

  useEffect(() => {
    const refreshProfile = async () => {
      if (!authFetch || !user) return;

      const token =
        localStorage.getItem("access_token") ||
        localStorage.getItem("token") ||
        localStorage.getItem("accessToken");
      if (!token) return;

      let userId = user?.user_id || user?.id || user?.sub;
      if (!userId) {
        try {
          const payload = JSON.parse(atob(token.split(".")[1]));
          userId = payload.user_id || payload.sub || payload.id;
        } catch {
          return;
        }
      }

      if (!userId) return;

      try {
        const backendUrl = import.meta.env.VITE_BACKEND_URL;
        const response = await authFetch(`${backendUrl}/profile/${userId}`, {}, { retryOnUnauthorized: false });
        if (!response.ok) return;

        const profileData = await response.json();

        const defaultAvatars = {
          female: "https://cdn-icons-png.flaticon.com/512/6997/6997662.png",
          male: "https://cdn-icons-png.flaticon.com/512/6997/6997675.png",
          neutral: "https://cdn-icons-png.flaticon.com/512/147/147144.png",
        };
        const isDefaultAvatar = (url) =>
          !!url && Object.values(defaultAvatars).includes(url);
        const getDefaultAvatarUrl = (gender) => {
          if (!gender) return defaultAvatars.neutral;
          const normalized = String(gender).trim().toLowerCase();
          if (normalized === "female") return defaultAvatars.female;
          if (normalized === "male") return defaultAvatars.male;
          return defaultAvatars.neutral;
        };

        const candidatePic =
          profileData.profile_picture ||
          profileData.avatarUrl ||
          profileData.profilePicUrl ||
          "";
        const finalProfilePic =
          candidatePic && !isDefaultAvatar(candidatePic)
            ? candidatePic
            : getDefaultAvatarUrl(profileData.gender);

        const finalProfile = {
          ...profileData,
          profile_picture: finalProfilePic,
          avatarUrl: finalProfilePic,
          profilePicUrl: finalProfilePic,
        };

        if (setUserProfile) setUserProfile(finalProfile);
        if (setProfilePic) setProfilePic(finalProfilePic);
      } catch (error) {
        console.error("App profile refresh error:", error);
      }
    };

    if (!loading && user && !profileRefreshDone.current) {
      profileRefreshDone.current = true;
      refreshProfile();
    }
  }, [loading, user, authFetch, setUserProfile, setProfilePic]);

  useEffect(() => {
    if (!user) {
      profileRefreshDone.current = false;
    }
  }, [user]);

  if (showSplash || loading) {
    return (
      <SplashScreen
        onFinish={handleSplashFinish}
        duration={2000}
      />
    );
  }

  return (
    <PushNotificationContext.Provider value={pushNotificationActions}>
      <ThemeProvider theme={theme}>
        <CssBaseline />

        {user && !hideLayout && <TopbarProfile />}
      
      <div style={{ display: "flex" }}>
        {user && !hideLayout && (
          <Sidebar
            mode={mode}
            setMode={setMode}
            installPromptEvent={installPromptEvent}
            onInstallPromptConsumed={() => setInstallPromptEvent(null)}
          />
        )}
        
        <div style={{ flexGrow: 1, minWidth: 0 }}>
          <Routes>
            {/* Public routes */}
<Route element={<AuthLayout mode={mode} setMode={setMode} />}>
  <Route
    path="/login"
    element={!user ? <Login mode={mode} /> : <Navigate to="/" replace />}
  />
  <Route
    path="/signup"
    element={!user ? <Signup mode={mode} /> : <Navigate to="/" replace />}
  />
</Route>
            <Route path="/forgot-password" element={<ForgotPassword mode={mode} />} />
            <Route path="/reset-password" element={<ResetPassword mode={mode} />} />

            {/* Protected routes with role restrictions - normalized roles (lowercase) */}
            <Route path="/" element={<ProtectedHome />} />
            <Route path="/admin" element={<ProtectedAdmin />} />
            <Route path="/profile" element={<ProtectedProfile title="Profile" />} />
            <Route path="/people" element={<ProtectedPeople title="People" />} />
            <Route path="/events" element={<ProtectedEvents title="Events" />} />
            <Route path="/stats" element={<ProtectedStats title="Stats" />} />
            <Route path="/reports" element={<ProtectedReports title="Reports" />} />
            <Route path="/reports/cells_graph/leader/:leaderId" element={<ProtectedCellsLeader title="Reports" />} />
            <Route path="/reports/cells_graph/cell/:cellId" element={<ProtectedCellsCell title="Reports" />} />
            <Route path="/reports/:reportType" element={<ProtectedReports title="Reports" />} />
            <Route path="/reporting/history" element={<ProtectedReportHistory title="Report History" />} />
            <Route path="/reporting/scheduled" element={<ProtectedScheduledReports title="Scheduled Reports" />} />
            <Route path="/reporting/dashboard" element={<ProtectedReportingDashboard title="Reporting Dashboard" />} />
            <Route path="/reporting/dashboard/:section" element={<ProtectedReportingDashboardLegacy title="Reporting Dashboard" />} />
            <Route path="/reporting/dashboard/:section/:leaderId" element={<ProtectedReportingDashboardLegacy title="Reporting Dashboard" />} />
            <Route path="/reporting/dashboard/:section/:leaderId/:cellId" element={<ProtectedReportingDashboardLegacy title="Reporting Dashboard" />} />
            <Route path="/create-events" element={<ProtectedCreateEvents title="Create Events" />} />
            <Route path="/edit-event/:id" element={<ProtectedCreateEvents title="Create Events Edit" />} />
            <Route path="/attendance" element={<ProtectedAttendance title="Attendance Modal" />} />
            <Route path="/event-details" element={<ProtectedEventDetails title="event-details-screen" />} />
            <Route path="/service-check-in" element={<ProtectedCheckIn title="Service Check-in" />} />
            <Route path="/daily-tasks" element={<ProtectedDailyTasks title="Daily Tasks" />} />
            <Route path="/event-payment/:eventId" element={<EventRegistrationForm title="Event register" />} />
            <Route path="/reporting/*" element={<Navigate to="/reporting/dashboard" replace />} />
            <Route path="*" element={<NotFound />} />

          </Routes>

          
        </div>
        </div>
      </ThemeProvider>
    </PushNotificationContext.Provider>
  );
}

export default App;