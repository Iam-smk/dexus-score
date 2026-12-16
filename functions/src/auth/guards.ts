import * as admin from 'firebase-admin';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

export const db = admin.firestore();
export const auth = admin.auth();

export type UserRole = 'admin' | 'judge' | 'pending';

export interface AuthenticatedActor {
  uid: string;
  email: string;
  role: UserRole;
  displayName: string;
}

export async function requireAuthenticatedUser(
  request: CallableRequest<unknown>,
): Promise<AuthenticatedActor> {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const userSnap = await db.collection('users').doc(uid).get();

  if (!userSnap.exists) {
    throw new HttpsError('permission-denied', 'User profile not found.');
  }

  const data = userSnap.data() as {
    role?: UserRole;
    email?: string;
    displayName?: string;
  };

  const claimRole = request.auth.token.role as UserRole | undefined;
  const effectiveRole: UserRole = data.role ?? claimRole ?? 'pending';

  return {
    uid,
    email: data.email ?? request.auth.token.email ?? '',
    role: effectiveRole,
    displayName: data.displayName ?? 'User',
  };
}

export async function requireAdmin(
  request: CallableRequest<unknown>,
): Promise<AuthenticatedActor> {
  const actor = await requireAuthenticatedUser(request);
  if (actor.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Administrator privileges are required.');
  }
  return actor;
}

export async function requireJudge(
  request: CallableRequest<unknown>,
): Promise<AuthenticatedActor> {
  const actor = await requireAuthenticatedUser(request);
  if (actor.role !== 'judge') {
    throw new HttpsError('permission-denied', 'Judge privileges are required.');
  }
  return actor;
}
