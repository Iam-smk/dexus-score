import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db, requireAdmin } from '../auth/guards';
import {
  computeServerAggregation,
  type CriterionDoc,
  type EntryDoc,
  type JudgeSubmissionBundle,
  type SubmissionScoreDoc,
  type TieResolutionInput,
} from './aggregation';
import { buildServerResultPayload } from './payload';

const publishSchema = z.object({
  eventId: z.string().min(1),
  overrideIncomplete: z.boolean().optional().default(false),
  overrideReason: z.string().trim().optional(),
  tieResolution: z
    .object({
      winnerEntryId: z.string().min(1),
      runnerUpEntryId: z.string().min(1),
      reason: z.string().trim().min(10, 'Tie resolution explanation must be at least 10 characters.'),
    })
    .optional()
    .nullable(),
});

export const publishEventResults = onCall({ region: 'us-central1' }, async (request) => {
  const adminActor = await requireAdmin(request);

  const parsed = publishSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid publish results payload.');
  }

  const { eventId, overrideIncomplete, overrideReason, tieResolution } = parsed.data;
  const eventRef = db.collection('events').doc(eventId);
  const eventSnap = await eventRef.get();

  if (!eventSnap.exists) {
    throw new HttpsError('not-found', 'Event not found.');
  }

  const eventData = eventSnap.data() as {
    name?: string;
    status: string;
    criteria?: CriterionDoc[];
    judgeUids?: string[];
    maxTotalMarks?: number;
    externalEventId?: string | null;
  };

  if (eventData.status === 'DRAFT') {
    throw new HttpsError(
      'failed-precondition',
      'Cannot publish a DRAFT event. Activate and complete judging first.',
    );
  }

  const criteria = eventData.criteria ?? [];
  const assignedJudgeUids = eventData.judgeUids ?? [];

  const entriesSnap = await eventRef.collection('entries').get();
  const entries: EntryDoc[] = entriesSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      teamName: d.teamName,
      participants: d.participants ?? [],
      participantCount: d.participantCount ?? (d.participants?.length ?? 0),
      ...(d.college ? { college: d.college } : {}),
      ...(d.programme ? { programme: d.programme } : {}),
      ...(Array.isArray(d.participantDetails) ? { participantDetails: d.participantDetails } : {}),
    };
  });

  if (entries.length < 2) {
    throw new HttpsError('failed-precondition', 'At least 2 teams are required to publish results.');
  }

  const submissionsSnap = await eventRef.collection('judgeSubmissions').get();
  const submissions: JudgeSubmissionBundle[] = await Promise.all(
    submissionsSnap.docs.map(async (subDoc) => {
      const subData = subDoc.data();
      const scoresSnap = await subDoc.ref.collection('scores').get();
      const scoresByEntry: Record<string, SubmissionScoreDoc> = {};
      for (const scoreDoc of scoresSnap.docs) {
        const s = scoreDoc.data();
        scoresByEntry[scoreDoc.id] = {
          entryId: s.entryId ?? scoreDoc.id,
          criterionScores: s.criterionScores ?? {},
          totalScore: s.totalScore ?? 0,
        };
      }
      return {
        judgeUid: subData.judgeUid ?? subDoc.id,
        status: subData.status ?? 'NOT_STARTED',
        firstPlaceEntryId: subData.firstPlaceEntryId ?? null,
        secondPlaceEntryId: subData.secondPlaceEntryId ?? null,
        scoresByEntry,
      };
    }),
  );

  const submittedUids = new Set(
    submissions.filter((s) => s.status === 'SUBMITTED').map((s) => s.judgeUid),
  );
  const missingJudgeUids = assignedJudgeUids.filter((uid) => !submittedUids.has(uid));

  if (submittedUids.size === 0) {
    throw new HttpsError(
      'failed-precondition',
      'At least one submitted judge scoresheet is required before publishing.',
    );
  }

  if (missingJudgeUids.length > 0) {
    if (!overrideIncomplete || !overrideReason || overrideReason.trim().length < 10) {
      throw new HttpsError(
        'failed-precondition',
        `${missingJudgeUids.length} assigned judge(s) have not submitted yet. Confirm override with a detailed reason (min 10 characters).`,
      );
    }
  }

  let normalizedTieResolution: TieResolutionInput | null = null;
  if (tieResolution) {
    if (tieResolution.winnerEntryId === tieResolution.runnerUpEntryId) {
      throw new HttpsError(
        'invalid-argument',
        'Winner and Runner-up must be distinct teams.',
      );
    }
    const validIds = new Set(entries.map((e) => e.id));
    if (
      !validIds.has(tieResolution.winnerEntryId) ||
      !validIds.has(tieResolution.runnerUpEntryId)
    ) {
      throw new HttpsError('invalid-argument', 'Tie resolution teams must belong to this event.');
    }
    normalizedTieResolution = {
      resolvedByUid: adminActor.uid,
      resolvedAt: new Date().toISOString(),
      winnerEntryId: tieResolution.winnerEntryId,
      runnerUpEntryId: tieResolution.runnerUpEntryId,
      reason: tieResolution.reason.trim(),
    };
  }

  const aggregation = computeServerAggregation({
    entries,
    criteria,
    assignedJudgeUids,
    submissions,
    tieResolution: normalizedTieResolution,
  });

  if (aggregation.hasUnresolvedTie) {
    throw new HttpsError(
      'failed-precondition',
      'An unresolved tie exists in the top rankings. Resolve the tie with an official explanation before publishing.',
    );
  }

  const existingPublicSnap = await eventRef.collection('publicResults').get();
  const batch = db.batch();

  const newIds = new Set(aggregation.results.map((r) => r.entryId));
  for (const oldDoc of existingPublicSnap.docs) {
    if (!newIds.has(oldDoc.id)) {
      batch.delete(oldDoc.ref);
    }
  }

  for (const result of aggregation.results) {
    const publicRef = eventRef.collection('publicResults').doc(result.entryId);
    batch.set(publicRef, {
      ...result,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  const publishedAtIso = new Date().toISOString();
  const maxPossibleScore =
    eventData.maxTotalMarks ?? criteria.reduce((sum, c) => sum + c.maxMarks, 0);

  const resultPayload = buildServerResultPayload({
    eventId,
    externalEventId: eventData.externalEventId ?? null,
    eventName: eventData.name ?? eventId,
    maxPossibleScore,
    publishedAt: publishedAtIso,
    results: aggregation.results,
    entries,
    exportedAt: publishedAtIso,
  });

  batch.update(eventRef, {
    status: 'PUBLISHED',
    publishedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    structureLocked: true,
    tieResolution: normalizedTieResolution,
    publishOverrideReason:
      missingJudgeUids.length > 0 && overrideIncomplete ? overrideReason?.trim() ?? null : null,
    resultPayload,
  });

  const auditRef = eventRef.collection('auditLogs').doc();
  batch.set(auditRef, {
    action: 'ADMIN_PUBLISHED_RESULTS',
    actorUid: adminActor.uid,
    actorEmail: adminActor.email,
    timestamp: FieldValue.serverTimestamp(),
    details: {
      totalTeams: entries.length,
      assignedJudges: assignedJudgeUids.length,
      submittedJudges: aggregation.submittedJudgesCount,
      overrideUsed: missingJudgeUids.length > 0,
      overrideReason: overrideReason ?? null,
      tieResolved: Boolean(normalizedTieResolution),
    },
  });

  await batch.commit();

  return {
    success: true,
    eventId,
    publishedCount: aggregation.results.length,
    submittedJudges: aggregation.submittedJudgesCount,
    assignedJudges: assignedJudgeUids.length,
  };
});
