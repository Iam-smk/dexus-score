export interface CriterionDoc {
  id: string;
  name: string;
  description?: string;
  maxMarks: number;
  order: number;
}

export interface EntryDoc {
  id: string;
  teamName: string;
  participants: string[];
  participantCount: number;
  college?: string;
  programme?: string;
  participantDetails?: Array<{
    participantId?: string;
    name: string;
    individualProgramme?: string;
  }>;
}

export interface SubmissionScoreDoc {
  entryId: string;
  criterionScores: Record<string, number>;
  totalScore: number;
}

export interface JudgeSubmissionBundle {
  judgeUid: string;
  status: string;
  firstPlaceEntryId: string | null;
  secondPlaceEntryId: string | null;
  scoresByEntry: Record<string, SubmissionScoreDoc>;
}

export interface TieResolutionInput {
  resolvedByUid: string;
  resolvedAt: string;
  winnerEntryId: string;
  runnerUpEntryId: string;
  reason: string;
}

export interface AggregatedResultDoc {
  entryId: string;
  teamName: string;
  participants: string[];
  participantCount: number;
  rank: number;
  averageScore: number;
  maxPossibleScore: number;
  percentage: number;
  judgesCounted: number;
  firstPlaceVotes: number;
  secondPlaceVotes: number;
  rankingPoints: number;
  isWinner: boolean;
  isRunnerUp: boolean;
  award: 'winner' | 'runner_up' | 'participant';
  criteriaAverages?: Record<string, number>;
  tieBreakNote?: string;
}

function roundToTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isScoreComplete(
  criterionScores: Record<string, number> | undefined,
  criteria: CriterionDoc[],
): boolean {
  if (!criterionScores || criteria.length === 0) return false;
  return criteria.every((c) => {
    const val = criterionScores[c.id];
    return typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= c.maxMarks;
  });
}

export function computeServerAggregation(params: {
  entries: EntryDoc[];
  criteria: CriterionDoc[];
  assignedJudgeUids: string[];
  submissions: JudgeSubmissionBundle[];
  tieResolution?: TieResolutionInput | null;
}): {
  results: AggregatedResultDoc[];
  hasUnresolvedTie: boolean;
  submittedJudgesCount: number;
  missingJudgeUids: string[];
} {
  const { entries, criteria, assignedJudgeUids, submissions, tieResolution } = params;
  const maxPossibleScore = criteria.reduce((sum, c) => sum + c.maxMarks, 0);

  const validSubmitted = submissions.filter(
    (s) =>
      s.status === 'SUBMITTED' &&
      Boolean(s.firstPlaceEntryId) &&
      Boolean(s.secondPlaceEntryId),
  );

  const submittedUids = new Set(validSubmitted.map((s) => s.judgeUid));
  const missingJudgeUids = assignedJudgeUids.filter((uid) => !submittedUids.has(uid));

  const rows = entries.map((entry) => {
    let scoreSum = 0;
    let judgesCounted = 0;
    let firstPlaceVotes = 0;
    let secondPlaceVotes = 0;
    const critSums: Record<string, number> = {};

    for (const sub of validSubmitted) {
      const score = sub.scoresByEntry[entry.id];
      if (score && isScoreComplete(score.criterionScores, criteria)) {
        const computedTotal = criteria.reduce(
          (acc, c) => acc + score.criterionScores[c.id],
          0,
        );
        for (const c of criteria) {
          critSums[c.name] = (critSums[c.name] ?? 0) + (score.criterionScores[c.id] ?? 0);
        }
        scoreSum += computedTotal;
        judgesCounted += 1;
      }

      if (sub.firstPlaceEntryId === entry.id) {
        firstPlaceVotes += 1;
      } else if (sub.secondPlaceEntryId === entry.id) {
        secondPlaceVotes += 1;
      }
    }

    const criteriaAverages: Record<string, number> = {};
    for (const c of criteria) {
      criteriaAverages[c.name] =
        judgesCounted > 0 ? roundToTwo((critSums[c.name] ?? 0) / judgesCounted) : 0;
    }

    const rankingPoints = firstPlaceVotes * 2 + secondPlaceVotes;
    const averageScore = judgesCounted > 0 ? roundToTwo(scoreSum / judgesCounted) : 0;
    const percentage =
      maxPossibleScore > 0 ? roundToTwo((averageScore / maxPossibleScore) * 100) : 0;

    return {
      entry,
      averageScore,
      percentage,
      judgesCounted,
      firstPlaceVotes,
      secondPlaceVotes,
      rankingPoints,
      criteriaAverages,
    };
  });

  const sorted = [...rows].sort((a, b) => {
    if (tieResolution) {
      if (a.entry.id === tieResolution.winnerEntryId) return -1;
      if (b.entry.id === tieResolution.winnerEntryId) return 1;
      if (a.entry.id === tieResolution.runnerUpEntryId) return -1;
      if (b.entry.id === tieResolution.runnerUpEntryId) return 1;
    }

    if (b.rankingPoints !== a.rankingPoints) return b.rankingPoints - a.rankingPoints;
    if (b.firstPlaceVotes !== a.firstPlaceVotes) return b.firstPlaceVotes - a.firstPlaceVotes;
    if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
    return a.entry.teamName.localeCompare(b.entry.teamName);
  });

  const buckets = new Map<string, number>();
  for (const row of sorted) {
    const key = `${row.rankingPoints}|${row.firstPlaceVotes}|${row.averageScore}`;
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  let hasUnresolvedTie = false;
  if (!tieResolution && validSubmitted.length > 0) {
    for (let i = 0; i < Math.min(2, sorted.length); i++) {
      const row = sorted[i];
      const key = `${row.rankingPoints}|${row.firstPlaceVotes}|${row.averageScore}`;
      if ((buckets.get(key) ?? 0) > 1) {
        hasUnresolvedTie = true;
      }
    }
  }

  const results: AggregatedResultDoc[] = sorted.map((row, idx) => {
    const rank = idx + 1;
    const isWinner = rank === 1 && !hasUnresolvedTie && validSubmitted.length > 0;
    const isRunnerUp = rank === 2 && !hasUnresolvedTie && validSubmitted.length > 0;
    const award = isWinner ? 'winner' : isRunnerUp ? 'runner_up' : 'participant';

    const result: AggregatedResultDoc = {
      entryId: row.entry.id,
      teamName: row.entry.teamName,
      participants: row.entry.participants,
      participantCount: row.entry.participantCount,
      rank,
      averageScore: row.averageScore,
      maxPossibleScore,
      percentage: row.percentage,
      judgesCounted: row.judgesCounted,
      firstPlaceVotes: row.firstPlaceVotes,
      secondPlaceVotes: row.secondPlaceVotes,
      rankingPoints: row.rankingPoints,
      isWinner,
      isRunnerUp,
      award,
      criteriaAverages: row.criteriaAverages,
    };

    if (
      tieResolution &&
      (row.entry.id === tieResolution.winnerEntryId ||
        row.entry.id === tieResolution.runnerUpEntryId)
    ) {
      result.tieBreakNote = `Resolved by admin: ${tieResolution.reason}`;
    }

    return result;
  });

  return {
    results,
    hasUnresolvedTie,
    submittedJudgesCount: validSubmitted.length,
    missingJudgeUids,
  };
}
