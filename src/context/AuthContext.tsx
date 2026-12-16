import React, { useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { AuthContext, type AuthContextValue } from '@/context/auth-context';
import { getFirebaseServices, isFirebaseConfigured } from '@/services/firebase/config';
import { mapUserDoc } from '@/services/firestore/usersService';
import type { UserProfile } from '@/types/domain';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const firebaseReady = isFirebaseConfigured();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(firebaseReady);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const services = getFirebaseServices();
    if (!services) {
      setLoading(false);
      return;
    }

    let unsubscribeProfile: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(services.auth, (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }

      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      const userRef = doc(services.db, 'users', user.uid);
      unsubscribeProfile = onSnapshot(
        userRef,
        async (snap) => {
          if (snap.exists()) {
            setProfile(mapUserDoc(snap.id, snap.data()));
            setLoading(false);
          } else {
            try {
              await setDoc(userRef, {
                uid: user.uid,
                displayName: user.displayName || user.email?.split('@')[0] || 'Participant',
                email: user.email || '',
                role: 'pending',
                assignedEventIds: [],
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              setAuthError(
                err instanceof Error ? err.message : 'Unable to initialize user profile.',
              );
              setLoading(false);
            }
          }
        },
        (err) => {
          setAuthError(err.message);
          setLoading(false);
        },
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseReady,
      firebaseUser,
      profile,
      loading,
      authError,
      signIn: async (email, password) => {
        const services = getFirebaseServices();
        if (!services) throw new Error('Firebase is not configured.');
        await signInWithEmailAndPassword(services.auth, email.trim(), password);
      },
      register: async (displayName, email, password) => {
        const services = getFirebaseServices();
        if (!services) throw new Error('Firebase is not configured.');
        const cred = await createUserWithEmailAndPassword(services.auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        await setDoc(doc(services.db, 'users', cred.user.uid), {
          uid: cred.user.uid,
          displayName: displayName.trim(),
          email: email.trim().toLowerCase(),
          role: 'pending',
          assignedEventIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      },
      logout: async () => {
        const services = getFirebaseServices();
        if (!services) return;
        await signOut(services.auth);
      },
    }),
    [firebaseReady, firebaseUser, profile, loading, authError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
