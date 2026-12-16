import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { auth, db, requireAdmin } from './guards';

const setUserRoleSchema = z.object({
  targetUid: z.string().min(1),
  role: z.enum(['admin', 'judge', 'pending']),
});

export const setUserRole = onCall({ region: 'us-central1' }, async (request) => {
  const actor = await requireAdmin(request);

  const parsed = setUserRoleSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid targetUid or role.');
  }

  const { targetUid, role } = parsed.data;

  if (targetUid === actor.uid && role !== 'admin') {
    throw new HttpsError(
      'failed-precondition',
      'Administrators cannot remove their own admin privileges.',
    );
  }

  const userRef = db.collection('users').doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'Target user does not exist.');
  }

  const previousRole = (userSnap.data()?.role as string) ?? 'pending';

  await db.runTransaction(async (tx) => {
    tx.update(userRef, {
      role,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  await auth.setCustomUserClaims(targetUid, { role });

  return {
    success: true,
    targetUid,
    previousRole,
    role,
  };
});
