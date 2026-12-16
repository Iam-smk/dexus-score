import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db, requireJudge } from '../auth/guards';
import type { CriterionDoc } from '../results/aggregation';

const submitScoresSchema = z.object({
  eventId: z.string().min(1),
  firstPlaceEntryId: z.string().min(1),
  secondPlaceEntryId: z.string().min(1),
  scoresByEntry: z.record(
    z.string().min(1),
    z.record(z.string().min(1), z.number().finite().min(0)),
  ),
});

export const submitJudgeScores = onCall({ region: 'us-central1' }, async (request) => {
  const judge = await requireJudge(request);

  const parsed = submitScoresSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Malformed scoresheet submission payload.');
  }

  const { eventId, firstPlaceEntryId, secondPlaceEntryId, scoresByEntry } = parsed.data;

  if (firstPlaceEntryId === secondPlaceEntryId) {
    throw new HttpsError(
      'invalid-argument',
      'First-place and second-place teams cannot be the same.',
    );
  }

  const eventRef = db.collection('events').doc(eventId);
  const entriesSnap = await eventRef.collection('entries').get();
  const entryIds = entriesSnap.docs.map((doc) => doc.id);

  if (entryIds.length < 2) {
    throw new HttpsError(
      'failed-precondition',
      'At least 2 participating teams are required before judging can be submitted.',
    );
  }

  const entryIdSet = new Set(entryIds);
  if (!entryIdSet.has(firstPlaceEntryId) || !entryIdSet.has(secondPlaceEntryId)) {
    throw new HttpsError(
      'invalid-argument',
      'Selected 1st and 2nd place teams must belong to this event.',
    );
  }

  const submissionRef = eventRef.collection('judgeSubmissions').doc(judge.uid);

  await db.runTransaction(async (tx) => {
    const eventSnap = await tx.get(eventRef);
    if (!eventSnap.exists) {
      throw new HttpsError('not-found', 'Event not found.');
    }

    const eventData = eventSnap.data() as {
      status?: string;
      judgeUids?: string[];
      criteria?: CriterionDoc[];
      structureLocked?: boolean;
    };

    if (eventData.status !== 'ACTIVE') {
      throw new HttpsError(
        'failed-precondition',
        'Scoresheets can only be submitted while the event status is ACTIVE.',
      );
    }

    const judgeUids = eventData.judgeUids ?? [];
    if (!judgeUids.includes(judge.uid)) {
      throw new HttpsError('permission-denied', 'You are not assigned to judge this event.');
    }

    const criteria = eventData.criteria ?? [];
    if (criteria.length === 0) {
      throw new HttpsError('failed-precondition', 'Event has no configured scoring criteria.');
    }

    const existingSubSnap = await tx.get(submissionRef);
    if (existingSubSnap.exists && existingSubSnap.data()?.status === 'SUBMITTED') {
      throw new HttpsError(
        'already-exists',
        'Your scoresheet has already been submitted and locked.',
      );
    }

    // Validate every team has complete, bounded marks for every criterion
    for (const entryId of entryIds) {
      const teamScores = scoresByEntry[entryId];
      if (!teamScores) {
        throw new HttpsError('invalid-argument', `Missing marks for team ${entryId}.`);
      }

      let totalScore = 0;
      const cleanScores: Record<string, number> = {};

      for (const criterion of criteria) {
        const val = teamScores[criterion.id];
        if (
          typeof val !== 'number' ||
          !Number.isFinite(val) ||
          val < 0 ||
          val > criterion.maxMarks
        ) {
          throw new HttpsError(
            'invalid-argument',
            `Invalid score for criterion "${criterion.name}" (must be between 0 and ${criterion.maxMarks}).`,
          );
        }
        cleanScores[criterion.id] = val;
        totalScore += val;
      }

      const scoreDocRef = submissionRef.collection('scores').doc(entryId);
      tx.set(scoreDocRef, {
        entryId,
        criterionScores: cleanScores,
        totalScore,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const existingStartedAt = existingSubSnap.exists
      ? existingSubSnap.data()?.startedAt ?? FieldValue.serverTimestamp()
      : FieldValue.serverTimestamp();

    tx.set(
      submissionRef,
      {
        judgeUid: judge.uid,
        judgeName: judge.displayName,
        status: 'SUBMITTED',
        firstPlaceEntryId,
        secondPlaceEntryId,
        startedAt: existingStartedAt,
        submittedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    if (!eventData.structureLocked) {
      tx.update(eventRef, {
        structureLocked: true,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const auditRef = eventRef.collection('auditLogs').doc();
    tx.set(auditRef, {
      action: 'JUDGE_SUBMITTED_SCORESHEET',
      actorUid: judge.uid,
      actorEmail: judge.email,
      timestamp: FieldValue.serverTimestamp(),
      details: {
        firstPlaceEntryId,
        secondPlaceEntryId,
        teamsScored: entryIds.length,
      },
    });
  });

  return {
    success: true,
    eventId,
    judgeUid: judge.uid,
    status: 'SUBMITTED',
  };
});
