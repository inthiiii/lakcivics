"use client";

import {
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
} from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type Lang, type Profile, type Role } from "@/lib/api";
import { firebaseConfigured, getFirebaseAuth, googleProvider } from "@/lib/firebase";
import { useI18n } from "@/lib/i18n";

export type AuthStatus = "loading" | "signed-out" | "needs-profile" | "ready" | "unconfigured";

type ProfileInput = { role: Role; language: Lang; district: string | null; invite_code?: string };

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  profile: Profile | null;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  startDemo: (role: Role) => Promise<Profile>;
  saveProfile: (input: ProfileInput) => Promise<Profile>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang, lang } = useI18n();
  const [status, setStatus] = useState<AuthStatus>(firebaseConfigured ? "loading" : "unconfigured");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  // True while startDemo is creating the demo profile, so the auth listener doesn't race it.
  const demoPending = useRef(false);

  const loadProfile = useCallback(async () => {
    try {
      const p = await api<Profile>("/me");
      setProfile(p);
      setLang(p.language);
      setStatus("ready");
      setError(null);
      return p;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        const current = getFirebaseAuth().currentUser;
        if (current?.isAnonymous) {
          // A demo session never has a real profile step: wait for startDemo, or drop an orphaned session.
          if (!demoPending.current) await fbSignOut(getFirebaseAuth());
          return null;
        }
        setProfile(null);
        setStatus("needs-profile");
        return null;
      }
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setStatus("signed-out");
      return null;
    }
  }, [setLang]);

  useEffect(() => {
    if (!firebaseConfigured) return;
    return onAuthStateChanged(getFirebaseAuth(), async (u) => {
      setUser(u);
      if (!u) {
        setProfile(null);
        setStatus("signed-out");
        return;
      }
      setStatus("loading");
      await loadProfile();
    });
  }, [loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    const auth = getFirebaseAuth();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "auth/popup-blocked") return signInWithRedirect(auth, googleProvider);
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
      setError("Google sign-in didn't finish. Try again.");
    }
  }, []);

  const startDemo = useCallback(
    async (role: Role) => {
      setError(null);
      const auth = getFirebaseAuth();
      demoPending.current = true;
      try {
        if (!auth.currentUser?.isAnonymous) await signInAnonymously(auth);
        const p = await api<Profile>("/me/demo", { method: "POST", body: JSON.stringify({ role, language: lang }) });
        setProfile(p);
        setStatus("ready");
        return p;
      } finally {
        demoPending.current = false;
      }
    },
    [lang],
  );

  const saveProfile = useCallback(
    async (input: ProfileInput) => {
      const p = await api<Profile>("/me", { method: "POST", body: JSON.stringify(input) });
      setProfile(p);
      setLang(p.language);
      setStatus("ready");
      return p;
    },
    [setLang],
  );

  const signOut = useCallback(async () => {
    await fbSignOut(getFirebaseAuth());
  }, []);

  return (
    <AuthContext.Provider value={{ status, user, profile, error, signInWithGoogle, startDemo, saveProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
