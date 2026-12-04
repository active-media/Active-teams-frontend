import React, { createContext, useState, useEffect, useCallback, useContext } from "react";
import { AuthContext } from "./AuthContext";

export const UserContext = createContext();

const DEFAULT_AVATARS = {
  female:  "https://cdn-icons-png.flaticon.com/512/6997/6997662.png",
  male:    "https://cdn-icons-png.flaticon.com/512/6997/6997675.png",
  neutral: "https://cdn-icons-png.flaticon.com/512/147/147144.png",
};

const getDefaultAvatar = (userDataOrGender) => {
  if (!userDataOrGender) return DEFAULT_AVATARS.neutral;
  const gender = typeof userDataOrGender === "string"
    ? userDataOrGender
    : userDataOrGender?.gender;
  if (!gender) return DEFAULT_AVATARS.neutral;
  const normalized = String(gender).trim().toLowerCase();
  if (normalized === "female") return DEFAULT_AVATARS.female;
  if (normalized === "male")   return DEFAULT_AVATARS.male;
  return DEFAULT_AVATARS.neutral;
};

const isDefaultAvatar = (url) =>
  !!url && Object.values(DEFAULT_AVATARS).includes(url);

const getProfilePictureFromUser = (userData) => {
  if (!userData) return DEFAULT_AVATARS.neutral;
  const candidate =
    userData.profile_picture ||
    userData.avatarUrl ||
    userData.profilePicUrl ||
    "";
  if (candidate && !isDefaultAvatar(candidate)) return candidate;
  return getDefaultAvatar(userData);
};

const normalizeUserProfile = (userData) => {
  if (!userData) return null;
  const profilePicture = getProfilePictureFromUser(userData);
  return {
    ...userData,
    profile_picture: profilePicture,
    avatarUrl:       profilePicture,
    profilePicUrl:   profilePicture,
  };
};

export const UserProvider = ({ children }) => {
  const [profilePic,   setProfilePicState]   = useState(DEFAULT_AVATARS.neutral);
  const [userProfile,  setUserProfileState]  = useState(null);
  const authContext = useContext(AuthContext);

  // ── Sync from AuthContext.user (source of truth) ──────────────────────────
  useEffect(() => {
    if (authContext?.user) {
      const normalized = normalizeUserProfile(authContext.user);
      setUserProfileState(normalized);
      setProfilePicState(normalized.profile_picture);
    } else {
      // AuthContext not ready yet — hydrate from localStorage
      try {
        const saved = localStorage.getItem("userProfile");
        if (saved) {
          const normalized = normalizeUserProfile(JSON.parse(saved));
          setUserProfileState(normalized);
          setProfilePicState(normalized.profile_picture);
        } else {
          setProfilePicState(DEFAULT_AVATARS.neutral);
        }
      } catch (e) {
        console.error("UserContext hydration error:", e);
      }
    }
  }, [authContext?.user]);

  // ── setProfilePic ─────────────────────────────────────────────────────────
  const setProfilePic = useCallback((newPic) => {
    setProfilePicState(newPic);

    if (userProfile) {
      const updated = {
        ...userProfile,
        profile_picture: newPic,
        avatarUrl:       newPic,
        profilePicUrl:   newPic,
      };
      setUserProfileState(updated);
      localStorage.setItem("userProfile", JSON.stringify(updated));
    }

    // Profile picture is persisted via user profile / Supabase, not a separate localStorage key.
  }, [userProfile]);

  // ── setUserProfile ────────────────────────────────────────────────────────
  const setUserProfile = useCallback((newProfile) => {
    if (!newProfile) {
      setUserProfileState(null);
      setProfilePicState(DEFAULT_AVATARS.neutral);
      localStorage.removeItem("userProfile");
      return;
    }
    const normalized = normalizeUserProfile(newProfile);
    setUserProfileState(normalized);
    setProfilePicState(normalized.profile_picture);
    localStorage.setItem("userProfile",  JSON.stringify(normalized));
  }, []);

  const loadUserProfile = useCallback(() => {
    if (authContext?.user) {
      const normalized = normalizeUserProfile(authContext.user);
      setUserProfileState(normalized);
      setProfilePicState(normalized.profile_picture);
    }
  }, [authContext?.user]);

  const clearUserData = useCallback(() => {
    setUserProfileState(null);
    setProfilePicState(DEFAULT_AVATARS.neutral);
    localStorage.removeItem("userProfile");
  }, []);

  return (
    <UserContext.Provider value={{
      profilePic,
      setProfilePic,
      userProfile,
      setUserProfile,
      loadUserProfile,
      clearUserData,
    }}>
      {children}
    </UserContext.Provider>
  );
};