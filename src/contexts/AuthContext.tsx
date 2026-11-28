import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  ensureVerifiedUserProfile,
  logoutCurrentUser,
  resendVerificationEmail,
  subscribeUserProfile,
} from '../services/firebaseLedgerService';
import type { UserProfile } from '../types/ledger';

const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

export interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authLoading: boolean;
  authError: string | null;
  needsEmailVerification: boolean;
  refreshVerification: () => Promise<boolean>;
  resendVerification: () => Promise<void>;
  retryProfileLoad?: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: React.ReactNode;
  overrideValue?: AuthContextValue;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children, overrideValue }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(!overrideValue);
  const [authError, setAuthError] = useState<string | null>(null);
  const profileUnsubRef = useRef<(() => void) | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (overrideValue) return;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
        profileUnsubRef.current = null;
      }

      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      if (!user.emailVerified) {
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        const ensured = await ensureVerifiedUserProfile(user);
        setProfile(ensured);
        profileUnsubRef.current = subscribeUserProfile(
          user.uid,
          (liveProfile) => {
            if (liveProfile) setProfile(liveProfile);
          },
          (err) => {
            setAuthError(err.message);
          },
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Could not load account profile.');
      } finally {
        setAuthLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
        profileUnsubRef.current = null;
      }
    };
  }, [overrideValue]);

  // 30-minute inactivity session timeout
  useEffect(() => {
    if (overrideValue || !firebaseUser) return;

    const resetTimer = () => {
      if (inactivityTimerRef.current !== null) {
        window.clearTimeout(inactivityTimerRef.current);
      }
      inactivityTimerRef.current = window.setTimeout(() => {
        void logoutCurrentUser();
      }, INACTIVITY_TIMEOUT_MS);
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
      if (inactivityTimerRef.current !== null) {
        window.clearTimeout(inactivityTimerRef.current);
        inactivityTimerRef.current = null;
      }
    };
  }, [overrideValue, firebaseUser]);

  const loadProfileForUser = useCallback(async (user: User): Promise<void> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const ensured = await ensureVerifiedUserProfile(user);
      setProfile(ensured);
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
      }
      profileUnsubRef.current = subscribeUserProfile(
        user.uid,
        (liveProfile) => {
          if (liveProfile) setProfile(liveProfile);
        },
        (err) => {
          setAuthError(err.message);
        },
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not load account profile.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const refreshVerification = useCallback(async (): Promise<boolean> => {
    const curr = auth.currentUser;
    if (!curr) return false;
    await curr.reload();
    const reloaded = auth.currentUser;
    setFirebaseUser(reloaded);
    if (reloaded?.emailVerified) {
      if (typeof reloaded.getIdToken === 'function') {
        await reloaded.getIdToken(true);
      }
      await loadProfileForUser(reloaded);
      return true;
    }
    return false;
  }, [loadProfileForUser]);

  const retryProfileLoad = useCallback(async (): Promise<void> => {
    const curr = auth.currentUser;
    if (!curr) return;
    await curr.reload();
    if (typeof curr.getIdToken === 'function') {
      await curr.getIdToken(true);
    }
    setFirebaseUser(auth.currentUser);
    if (auth.currentUser?.emailVerified) {
      await loadProfileForUser(auth.currentUser);
    }
  }, [loadProfileForUser]);

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    await resendVerificationEmail(auth.currentUser);
  }, []);

  const signOutUser = useCallback(async () => {
    setProfile(null);
    setAuthError(null);
    await logoutCurrentUser();
  }, []);

  if (overrideValue) {
    return <AuthContext.Provider value={overrideValue}>{children}</AuthContext.Provider>;
  }

  const needsEmailVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authLoading,
        authError,
        needsEmailVerification,
        refreshVerification,
        resendVerification,
        retryProfileLoad,
        signOutUser,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
