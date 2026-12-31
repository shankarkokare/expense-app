import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot, updateDoc, deleteDoc } from 'firebase/firestore';
import { markLoggedOut } from '../services/appLock';
import { auth, db } from '../firebase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);

  useEffect(() => {
    let unsubProfile = null;
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      setUser(u);
      setEmailVerified(!!u?.emailVerified);
      if (!u) {
        setProfile(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      // Live profile: approval by admin unlocks the app instantly
      unsubProfile = onSnapshot(
        doc(db, 'users', u.uid),
        (snap) => {
          setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null);
          setLoading(false);
        },
        () => {
          setProfile(null);
          setLoading(false);
        }
      );
    });
    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  // Re-reads the account from Firebase (after OTP or link verification) and refreshes the
  // login token so the database rules see email_verified = true.
  const refreshVerification = async () => {
    const u = auth.currentUser;
    if (!u) return false;
    await u.reload();
    await u.getIdToken(true);
    const ok = !!auth.currentUser.emailVerified;
    setEmailVerified(ok);
    if (ok && profile && !profile.emailVerified) {
      updateDoc(doc(db, 'users', u.uid), { emailVerified: true }).catch(() => {});
    }
    return ok;
  };

  // Log out: this phone stops getting call notifications for the account, then the session ends.
  const logout = async () => {
    markLoggedOut();
    const u = auth.currentUser;
    if (u) {
      try {
        await Promise.race([deleteDoc(doc(db, 'pushTokens', u.uid)), new Promise((r) => setTimeout(r, 3000))]);
      } catch {}
    }
    try {
      await signOut(auth);
    } catch {
      setUser(null);
      setProfile(null);
    }
  };

  const value = { user, profile, loading, emailVerified, refreshVerification, logout };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
