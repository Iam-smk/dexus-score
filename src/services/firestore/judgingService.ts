import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getFirebaseServices } from '@/services/firebase/config';
import type {
  JudgeFullScoresheet,
  JudgeSubmission,
  JudgeSubmissionStatus,
  PublicResultEntry,
  ScoringCriterion,
  TeamScoreRecord,
} from '@/types/domain';
import { calculateTeamTotalScore } from '@/utils/scoring';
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
  const { functions } = requireServices();
  const callable = httpsCallable<typeof params, { success: boolean; status: string }>(
    functions,
    'submitJudgeScores',
  );
  const res = await callable(params);
  return res.data;
}

export async function reopenJudgeSubmissionViaBackend(params: {
  eventId: string;
  judgeUid: string;
  reason: string;
}): Promise<{ success: boolean }> {
  const { functions } = requireServices();
  const callable = httpsCallable<typeof params, { success: boolean }>(
    functions,
    'reopenJudgeSubmission',
  );
  const res = await callable(params);
  return res.data;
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
  const { functions } = requireServices();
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
      tieBreakNote: data.tieBreakNote ? String(data.tieBreakNote) : undefined,
    };
  });
}
