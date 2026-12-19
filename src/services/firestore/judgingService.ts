import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getFirebaseServices } from '@/services/firebase/config';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import { isFunctionsUnavailable } from '@/services/firestore/usersService';
import type {
  JudgeFullScoresheet,
  JudgeSubmission,
  JudgeSubmissionStatus,
  PublicResultEntry,
  ScoringCriterion,
  TeamScoreRecord,
  TieResolution,
} from '@/types/domain';
import {
  aggregateEventResults,
  calculateMaxTotalMarks,
  calculateTeamTotalScore,
  validateScoresheetForSubmission,
} from '@/utils/scoring';
import { buildStandardEventResultPayload } from '@/utils/resultPayload';
import { timestampToNullableIso } from './mappers';

function requireServices() {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }
  return services;
}

function mapSubmissionDoc(judgeUid: string, data: Record<string, unknown>): JudgeSubmission {
  return {
    judgeUid: String(data.judgeUid ?? judgeUid),
    judgeName: data.judgeName ? String(data.judgeName) : undefined,
    status: (data.status as JudgeSubmissionStatus) ?? 'NOT_STARTED',
    firstPlaceEntryId: (data.firstPlaceEntryId as string | null) ?? null,
    secondPlaceEntryId: (data.secondPlaceEntryId as string | null) ?? null,
    startedAt: timestampToNullableIso(data.startedAt),
    submittedAt: timestampToNullableIso(data.submittedAt),
    updatedAt: timestampToNullableIso(data.updatedAt),
    reopenedAt: timestampToNullableIso(data.reopenedAt),
    reopenedBy: data.reopenedBy ? String(data.reopenedBy) : null,
  };
}

export async function getJudgeFullScoresheet(
  eventId: string,
  judgeUid: string,
): Promise<JudgeFullScoresheet> {
  const { db } = requireServices();
  const subRef = doc(db, 'events', eventId, 'judgeSubmissions', judgeUid);
  const subSnap = await getDoc(subRef);

  if (!subSnap.exists()) {
    return {
      submission: {
        judgeUid,
        status: 'NOT_STARTED',
        firstPlaceEntryId: null,
        secondPlaceEntryId: null,
        startedAt: null,
        submittedAt: null,
        updatedAt: null,
      },
      scoresByEntry: {},
    };
  }

  const scoresSnap = await getDocs(collection(subRef, 'scores'));
  const scoresByEntry: Record<string, TeamScoreRecord> = {};
  for (const sDoc of scoresSnap.docs) {
    const s = sDoc.data();
    scoresByEntry[sDoc.id] = {
      entryId: String(s.entryId ?? sDoc.id),
      criterionScores: (s.criterionScores as Record<string, number>) ?? {},
      totalScore: Number(s.totalScore ?? 0),
      updatedAt: timestampToNullableIso(s.updatedAt),
    };
  }

  return {
    submission: mapSubmissionDoc(judgeUid, subSnap.data()),
    scoresByEntry,
  };
}

export async function listAllJudgeSubmissionsForEvent(
  eventId: string,
): Promise<JudgeFullScoresheet[]> {
  const { db } = requireServices();
  const subsSnap = await getDocs(collection(db, 'events', eventId, 'judgeSubmissions'));

  const bundles = await Promise.all(
    subsSnap.docs.map(async (subDoc) => {
      const scoresSnap = await getDocs(collection(subDoc.ref, 'scores'));
      const scoresByEntry: Record<string, TeamScoreRecord> = {};
      for (const sDoc of scoresSnap.docs) {
        const s = sDoc.data();
        scoresByEntry[sDoc.id] = {
          entryId: String(s.entryId ?? sDoc.id),
          criterionScores: (s.criterionScores as Record<string, number>) ?? {},
          totalScore: Number(s.totalScore ?? 0),
          updatedAt: timestampToNullableIso(s.updatedAt),
        };
      }
      return {
        submission: mapSubmissionDoc(subDoc.id, subDoc.data()),
        scoresByEntry,
      };
    }),
  );

  return bundles;
}

export async function saveJudgeDraftScoresheet(params: {
  eventId: string;
  judgeUid: string;
  judgeName: string;
  criteria: ScoringCriterion[];
  scoresByEntry: Record<string, Record<string, number>>;
  firstPlaceEntryId: string | null;
  secondPlaceEntryId: string | null;
  hasExistingStartedAt: boolean;
}): Promise<void> {
  const { db } = requireServices();
  const {
    eventId,
    judgeUid,
    judgeName,
    criteria,
    scoresByEntry,
    firstPlaceEntryId,
    secondPlaceEntryId,
    hasExistingStartedAt,
  } = params;

  const subRef = doc(db, 'events', eventId, 'judgeSubmissions', judgeUid);
  const batch = writeBatch(db);

  const submissionPayload: Record<string, unknown> = {
    judgeUid,
    judgeName,
    status: 'IN_PROGRESS',
    firstPlaceEntryId: firstPlaceEntryId || null,
    secondPlaceEntryId: secondPlaceEntryId || null,
    updatedAt: serverTimestamp(),
  };

  if (!hasExistingStartedAt) {
    submissionPayload.startedAt = serverTimestamp();
  }

  batch.set(subRef, submissionPayload, { merge: true });

  for (const [entryId, criterionScores] of Object.entries(scoresByEntry)) {
    const cleanScores: Record<string, number> = {};
    for (const [cId, val] of Object.entries(criterionScores)) {
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        cleanScores[cId] = val;
      }
    }
    const totalScore = calculateTeamTotalScore(cleanScores, criteria);
    const scoreRef = doc(db, 'events', eventId, 'judgeSubmissions', judgeUid, 'scores', entryId);
    batch.set(
      scoreRef,
      {
        entryId,
        criterionScores: cleanScores,
        totalScore,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }

  await batch.commit();
}

export async function submitJudgeScoresViaBackend(params: {
  eventId: string;
  firstPlaceEntryId: string;
  secondPlaceEntryId: string;
  scoresByEntry: Record<string, Record<string, number>>;
}): Promise<{ success: boolean; status: string }> {
  const { auth, db, functions } = requireServices();
  try {
    const callable = httpsCallable<typeof params, { success: boolean; status: string }>(
      functions,
      'submitJudgeScores',
    );
    const res = await callable(params);
    return res.data;
  } catch (error) {
    if (!isFunctionsUnavailable(error)) {
      throw error;
    }

    // Spark plan fallback: transactional submission enforced by Firestore Security Rules
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Authentication required.');
    }

    const teams = await listTeamsByEvent(params.eventId);
    const eventRef = doc(db, 'events', params.eventId);
    const subRef = doc(db, 'events', params.eventId, 'judgeSubmissions', currentUser.uid);

    await runTransaction(db, async (tx) => {
      const eventSnap = await tx.get(eventRef);
      if (!eventSnap.exists()) throw new Error('Event not found.');
      const eventData = eventSnap.data() as {
        status?: string;
        judgeUids?: string[];
        criteria?: ScoringCriterion[];
      };

      if (eventData.status !== 'ACTIVE') {
        throw new Error('Scoresheets can only be submitted while the event is ACTIVE.');
      }
      if (!eventData.judgeUids?.includes(currentUser.uid)) {
        throw new Error('You are not assigned to this event.');
      }

      const criteria = eventData.criteria ?? [];
      const wrapped: Record<string, { criterionScores: Record<string, number> }> = {};
      for (const team of teams) {
        wrapped[team.id] = { criterionScores: params.scoresByEntry[team.id] ?? {} };
      }

      const check = validateScoresheetForSubmission({
        teams,
        criteria,
        scoresByEntry: wrapped,
        firstPlaceEntryId: params.firstPlaceEntryId,
        secondPlaceEntryId: params.secondPlaceEntryId,
      });

      if (!check.valid) {
        throw new Error(check.errors[0] ?? 'Scoresheet validation failed.');
      }

      const existingSub = await tx.get(subRef);
      if (existingSub.exists() && existingSub.data()?.status === 'SUBMITTED') {
        throw new Error('Your scoresheet has already been submitted and locked.');
      }

      for (const team of teams) {
        const cleanScores: Record<string, number> = {};
        for (const crit of criteria) {
          cleanScores[crit.id] = params.scoresByEntry[team.id][crit.id];
        }
        const totalScore = calculateTeamTotalScore(cleanScores, criteria);
        const scoreRef = doc(
          db,
          'events',
          params.eventId,
          'judgeSubmissions',
          currentUser.uid,
          'scores',
          team.id,
        );
        tx.set(scoreRef, {
          entryId: team.id,
          criterionScores: cleanScores,
          totalScore,
          updatedAt: serverTimestamp(),
        });
      }

      const existingStartedAt = existingSub.exists()
        ? existingSub.data()?.startedAt ?? serverTimestamp()
        : serverTimestamp();

      tx.set(
        subRef,
        {
          judgeUid: currentUser.uid,
          judgeName: currentUser.displayName || currentUser.email || 'Judge',
          status: 'SUBMITTED',
          firstPlaceEntryId: params.firstPlaceEntryId,
          secondPlaceEntryId: params.secondPlaceEntryId,
          startedAt: existingStartedAt,
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });

    return { success: true, status: 'SUBMITTED' };
  }
}

export async function reopenJudgeSubmissionViaBackend(params: {
  eventId: string;
  judgeUid: string;
  reason: string;
}): Promise<{ success: boolean }> {
  const { auth, db, functions } = requireServices();
  try {
    const callable = httpsCallable<typeof params, { success: boolean }>(
      functions,
      'reopenJudgeSubmission',
    );
    const res = await callable(params);
    return res.data;
  } catch (error) {
    if (!isFunctionsUnavailable(error)) {
      throw error;
    }

    const actor = auth.currentUser;
    if (!actor) throw new Error('Authentication required.');

    const batch = writeBatch(db);
    batch.update(doc(db, 'events', params.eventId, 'judgeSubmissions', params.judgeUid), {
      status: 'IN_PROGRESS',
      reopenedAt: serverTimestamp(),
      reopenedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(collection(db, 'events', params.eventId, 'auditLogs')), {
      action: 'ADMIN_REOPENED_SUBMISSION',
      actorUid: actor.uid,
      actorEmail: actor.email ?? '',
      timestamp: serverTimestamp(),
      details: {
        judgeUid: params.judgeUid,
        reason: params.reason.trim(),
      },
    });
    await batch.commit();
    return { success: true };
  }
}

export async function publishEventResultsViaBackend(params: {
  eventId: string;
  overrideIncomplete?: boolean;
  overrideReason?: string;
  tieResolution?: {
    winnerEntryId: string;
    runnerUpEntryId: string;
    reason: string;
  } | null;
}): Promise<{
  success: boolean;
  eventId: string;
  publishedCount: number;
  submittedJudges: number;
  assignedJudges: number;
}> {
  const { auth, db, functions } = requireServices();
  try {
    const callable = httpsCallable<
      typeof params,
      {
        success: boolean;
        eventId: string;
        publishedCount: number;
        submittedJudges: number;
        assignedJudges: number;
      }
    >(functions, 'publishEventResults');
    const res = await callable(params);
    return res.data;
  } catch (error) {
    if (!isFunctionsUnavailable(error)) {
      throw error;
    }

    // Spark plan fallback: Admin-authorized Firestore batch publication
    const actor = auth.currentUser;
    if (!actor) throw new Error('Authentication required.');

    const eventRef = doc(db, 'events', params.eventId);
    const eventSnap = await getDoc(eventRef);
    if (!eventSnap.exists()) throw new Error('Event not found.');

    const eventData = eventSnap.data() as {
      name?: string;
      status: string;
      criteria?: ScoringCriterion[];
      judgeUids?: string[];
      maxTotalMarks?: number;
      externalEventId?: string | null;
    };

    if (eventData.status === 'DRAFT') {
      throw new Error('Cannot publish a DRAFT event.');
    }

    const [teams, submissions, existingPublicSnap] = await Promise.all([
      listTeamsByEvent(params.eventId),
      listAllJudgeSubmissionsForEvent(params.eventId),
      getDocs(collection(db, 'events', params.eventId, 'publicResults')),
    ]);

    if (teams.length < 2) {
      throw new Error('At least 2 teams are required to publish results.');
    }

    const assignedJudgeUids = eventData.judgeUids ?? [];
    const criteria = eventData.criteria ?? [];

    const normalizedTie: TieResolution | null = params.tieResolution
      ? {
          resolvedByUid: actor.uid,
          resolvedAt: new Date().toISOString(),
          winnerEntryId: params.tieResolution.winnerEntryId,
          runnerUpEntryId: params.tieResolution.runnerUpEntryId,
          reason: params.tieResolution.reason.trim(),
        }
      : null;

    const aggregation = aggregateEventResults({
      teams,
      criteria,
      assignedJudgeUids,
      submissions,
      tieResolution: normalizedTie,
    });

    if (aggregation.submittedJudges === 0) {
      throw new Error('At least one submitted judge scoresheet is required before publishing.');
    }

    if (aggregation.missingJudgeUids.length > 0) {
      if (
        !params.overrideIncomplete ||
        !params.overrideReason ||
        params.overrideReason.trim().length < 10
      ) {
        throw new Error(
          `${aggregation.missingJudgeUids.length} assigned judge(s) have not submitted yet. Confirm override with a detailed reason.`,
        );
      }
    }

    if (aggregation.hasUnresolvedTie) {
      throw new Error('Resolve the top-2 podium tie before publishing.');
    }

    const batch = writeBatch(db);
    const newIds = new Set(aggregation.results.map((r) => r.entryId));
    for (const oldDoc of existingPublicSnap.docs) {
      if (!newIds.has(oldDoc.id)) {
        batch.delete(oldDoc.ref);
      }
    }

    for (const result of aggregation.results) {
      batch.set(doc(db, 'events', params.eventId, 'publicResults', result.entryId), {
        ...result,
        updatedAt: serverTimestamp(),
      });
    }

    const publishedAtIso = new Date().toISOString();
    const resultPayload = buildStandardEventResultPayload({
      event: {
        id: params.eventId,
        name: eventData.name ?? params.eventId,
        maxTotalMarks: eventData.maxTotalMarks ?? calculateMaxTotalMarks(criteria),
        publishedAt: publishedAtIso,
        externalEventId: eventData.externalEventId ?? null,
      },
      results: aggregation.results,
      teams,
      exportedAt: publishedAtIso,
    });

    batch.update(eventRef, {
      status: 'PUBLISHED',
      publishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      structureLocked: true,
      tieResolution: normalizedTie,
      publishOverrideReason:
        aggregation.missingJudgeUids.length > 0 && params.overrideIncomplete
          ? params.overrideReason?.trim() ?? null
          : null,
      resultPayload,
    });

    batch.set(doc(collection(db, 'events', params.eventId, 'auditLogs')), {
      action: 'ADMIN_PUBLISHED_RESULTS',
      actorUid: actor.uid,
      actorEmail: actor.email ?? '',
      timestamp: serverTimestamp(),
      details: {
        totalTeams: teams.length,
        assignedJudges: assignedJudgeUids.length,
        submittedJudges: aggregation.submittedJudges,
        overrideUsed: aggregation.missingJudgeUids.length > 0,
        tieResolved: Boolean(normalizedTie),
      },
    });

    await batch.commit();

    return {
      success: true,
      eventId: params.eventId,
      publishedCount: aggregation.results.length,
      submittedJudges: aggregation.submittedJudges,
      assignedJudges: assignedJudgeUids.length,
    };
  }
}

export async function listPublicResults(eventId: string): Promise<PublicResultEntry[]> {
  const { db } = requireServices();
  const q = query(collection(db, 'events', eventId, 'publicResults'), orderBy('rank', 'asc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      entryId: String(data.entryId ?? d.id),
      teamName: String(data.teamName ?? ''),
      participants: Array.isArray(data.participants) ? (data.participants as string[]) : [],
      participantCount: Number(data.participantCount ?? 0),
      rank: Number(data.rank ?? 0),
      averageScore: Number(data.averageScore ?? 0),
      maxPossibleScore: Number(data.maxPossibleScore ?? 0),
      percentage: Number(data.percentage ?? 0),
      judgesCounted: Number(data.judgesCounted ?? 0),
      firstPlaceVotes: Number(data.firstPlaceVotes ?? 0),
      secondPlaceVotes: Number(data.secondPlaceVotes ?? 0),
      rankingPoints: Number(data.rankingPoints ?? 0),
      isWinner: Boolean(data.isWinner),
      isRunnerUp: Boolean(data.isRunnerUp),
      award: (data.award as PublicResultEntry['award']) ?? 'participant',
      criteriaAverages:
        data.criteriaAverages && typeof data.criteriaAverages === 'object'
          ? (data.criteriaAverages as Record<string, number>)
          : undefined,
      tieBreakNote: data.tieBreakNote ? String(data.tieBreakNote) : undefined,
    };
  });
}
