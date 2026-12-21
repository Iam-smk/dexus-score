import {
  arrayRemove,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getFirebaseServices } from '@/services/firebase/config';
import type { UserProfile, UserRole } from '@/types/domain';
import { timestampToIso } from './mappers';

function requireServices() {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }
  return services;
}

export function isFunctionsUnavailable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code ?? '';
  const message = (error as { message?: string }).message ?? '';
  return (
    code === 'functions/not-found' ||
    code === 'functions/unavailable' ||
    code === 'functions/internal' ||
    message.includes('Failed to fetch') ||
    message.includes('CORS') ||
    message.includes('network')
  );
}

export function mapUserDoc(uid: string, data: Record<string, unknown>): UserProfile {
  return {
    uid,
    displayName: String(data.displayName ?? ''),
    email: String(data.email ?? ''),
    role: (data.role as UserRole) ?? 'pending',
    assignedEventIds: Array.isArray(data.assignedEventIds)
      ? (data.assignedEventIds as string[])
      : [],
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const { db } = requireServices();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  return mapUserDoc(snap.id, snap.data());
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const { db } = requireServices();
  const snap = await getDocs(collection(db, 'users'));
  return snap.docs
    .map((d) => mapUserDoc(d.id, d.data()))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function updateOwnDisplayName(uid: string, displayName: string): Promise<void> {
  const { db } = requireServices();
  await updateDoc(doc(db, 'users', uid), {
    displayName: displayName.trim(),
    updatedAt: serverTimestamp(),
  });
}

export async function setUserRoleViaBackend(params: {
  targetUid: string;
  role: UserRole;
}): Promise<{ success: boolean; role: UserRole }> {
  const { db, functions } = requireServices();
  try {
    const callable = httpsCallable<
      { targetUid: string; role: UserRole },
      { success: boolean; role: UserRole }
    >(functions, 'setUserRole');
    const result = await callable(params);
    return result.data;
  } catch (error) {
    if (!isFunctionsUnavailable(error)) {
      throw error;
    }
    // Spark plan fallback: Firestore Rules strictly require isAdmin() for role updates
    await updateDoc(doc(db, 'users', params.targetUid), {
      role: params.role,
      updatedAt: serverTimestamp(),
    });
    return { success: true, role: params.role };
  }
}

export async function deleteUserProfileAndAssignments(targetUid: string): Promise<void> {
  const { db } = requireServices();

  const assignedEventsSnap = await getDocs(
    query(collection(db, 'events'), where('judgeUids', 'array-contains', targetUid)),
  );

  const batch = writeBatch(db);
  for (const eventDoc of assignedEventsSnap.docs) {
    batch.update(eventDoc.ref, {
      judgeUids: arrayRemove(targetUid),
      updatedAt: serverTimestamp(),
    });
  }

  batch.delete(doc(db, 'users', targetUid));
  await batch.commit();
}
