import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db, requireAdmin } from '../auth/guards';

const reopenSchema = z.object({
  eventId: z.string().min(1),
  judgeUid: z.string().min(1),
  reason: z.string().trim().min(5, 'Provide a reason for reopening the submission.'),
});

export const reopenJudgeSubmission = onCall({ region: 'us-central1' }, async (request) => {
  const adminActor = await requireAdmin(request);

  const parsed = reopenSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid reopen request payload.');
  }

  const { eventId, judgeUid, reason } = parsed.data;
  const eventRef = db.collection('events').doc(eventId);
  const subRef = eventRef.collection('judgeSubmissions').doc(judgeUid);

  await db.runTransaction(async (tx) => {
    const eventSnap = await tx.get(eventRef);
    if (!eventSnap.exists) {
      throw new HttpsError('not-found', 'Event not found.');
    }

    if (eventSnap.data()?.status === 'PUBLISHED') {
      throw new HttpsError(
        'failed-precondition',
        'Cannot reopen a judge submission after results are published.',
      );
    }

    const subSnap = await tx.get(subRef);
    if (!subSnap.exists) {
      throw new HttpsError('not-found', 'Judge submission does not exist.');
    }

    tx.update(subRef, {
      status: 'IN_PROGRESS',
      reopenedAt: FieldValue.serverTimestamp(),
      reopenedBy: adminActor.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const auditRef = eventRef.collection('auditLogs').doc();
    tx.set(auditRef, {
      action: 'ADMIN_REOPENED_SUBMISSION',
      actorUid: adminActor.uid,
      actorEmail: adminActor.email,
      timestamp: FieldValue.serverTimestamp(),
      details: {
        judgeUid,
        reason,
      },
    });
  });

  return { success: true, eventId, judgeUid, status: 'IN_PROGRESS' };
});
