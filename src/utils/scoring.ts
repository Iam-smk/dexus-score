import type {
  AggregationResult,
  AwardType,
  JudgeFullScoresheet,
  PublicResultEntry,
  ScoringCriterion,
  TeamEntry,
  TieResolution,
} from '@/types/domain';

export function calculateMaxTotalMarks(criteria: ScoringCriterion[]): number {
  return criteria.reduce((sum, criterion) => sum + (Number(criterion.maxMarks) || 0), 0);
}

export function calculateTeamTotalScore(
  criterionScores: Record<string, number>,
  criteria: ScoringCriterion[],
): number {
  return criteria.reduce((sum, criterion) => {
    const raw = criterionScores[criterion.id];
    if (typeof raw !== 'number' || Number.isNaN(raw) || !Number.isFinite(raw)) {
      return sum;
    }
    return sum + raw;
  }, 0);
}

export function isTeamScoreComplete(
  criterionScores: Record<string, number> | undefined,
  criteria: ScoringCriterion[],
): boolean {
  if (!criterionScores || criteria.length === 0) return false;
  return criteria.every((criterion) => {
    const val = criterionScores[criterion.id];
    return (
      typeof val === 'number' &&
      Number.isFinite(val) &&
      !Number.isNaN(val) &&
      val >= 0 &&
      val <= criterion.maxMarks
    );
  });
}

export function validateScoresheetForSubmission(params: {
  teams: TeamEntry[];
  criteria: ScoringCriterion[];
  scoresByEntry: Record<string, { criterionScores: Record<string, number> }>;
  firstPlaceEntryId: string | null;
  secondPlaceEntryId: string | null;
}): { valid: boolean; errors: string[] } {
  const { teams, criteria, scoresByEntry, firstPlaceEntryId, secondPlaceEntryId } = params;
  const errors: string[] = [];

  if (teams.length < 2) {
    errors.push('At least 2 participating teams are required to submit rankings.');
  }

  if (criteria.length === 0) {
    errors.push('Event has no configured scoring criteria.');
  }

  for (const team of teams) {
    const record = scoresByEntry[team.id];
    if (!record || !isTeamScoreComplete(record.criterionScores, criteria)) {
      errors.push(`Incomplete or invalid marks for team "${team.teamName}".`);
    }
  }

  const teamIdSet = new Set(teams.map((t) => t.id));
  if (!firstPlaceEntryId || !teamIdSet.has(firstPlaceEntryId)) {
    errors.push('Please select a valid 1st-place team.');
  }
  if (!secondPlaceEntryId || !teamIdSet.has(secondPlaceEntryId)) {
    errors.push('Please select a valid 2nd-place team.');
  }
  if (firstPlaceEntryId && secondPlaceEntryId && firstPlaceEntryId === secondPlaceEntryId) {
    errors.push('1st-place and 2nd-place teams must be different.');
  }

  return { valid: errors.length === 0, errors };
}

function roundToTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Aggregates final event results strictly from SUBMITTED judge scoresheets.
 *
 * Ranking rules:
 * 1. Highest total ranking points (1st place = 2 pts, 2nd place = 1 pt, others = 0).
 * 2. Highest first-place votes.
 * 3. Highest average score across submitted judges.
 * 4. If still tied on all three metrics, flags tie for administrative resolution.
 */
export function aggregateEventResults(params: {
  teams: TeamEntry[];
  criteria: ScoringCriterion[];
  assignedJudgeUids: string[];
  submissions: JudgeFullScoresheet[];
  tieResolution?: TieResolution | null;
}): AggregationResult {
  const { teams, criteria, assignedJudgeUids, submissions, tieResolution } = params;
  const maxPossibleScore = calculateMaxTotalMarks(criteria);

  // Only include valid SUBMITTED judges (never drafts)
  const submitted = submissions.filter(
    (item) =>
      item.submission.status === 'SUBMITTED' &&
      Boolean(item.submission.firstPlaceEntryId) &&
      Boolean(item.submission.secondPlaceEntryId),
  );

  const submittedUidSet = new Set(submitted.map((s) => s.submission.judgeUid));
  const missingJudgeUids = assignedJudgeUids.filter((uid) => !submittedUidSet.has(uid));

  interface WorkingRow {
    team: TeamEntry;
    scoreSum: number;
    judgesCounted: number;
    firstPlaceVotes: number;
    secondPlaceVotes: number;
    rankingPoints: number;
    averageScore: number;
    percentage: number;
    criteriaAverages: Record<string, number>;
  }

  const rows: WorkingRow[] = teams.map((team) => {
    let scoreSum = 0;
    let judgesCounted = 0;
    let firstPlaceVotes = 0;
    let secondPlaceVotes = 0;
    const criterionSums: Record<string, number> = {};

    for (const judgeSheet of submitted) {
      const teamScore = judgeSheet.scoresByEntry[team.id];
      if (teamScore && isTeamScoreComplete(teamScore.criterionScores, criteria)) {
        scoreSum += calculateTeamTotalScore(teamScore.criterionScores, criteria);
        for (const crit of criteria) {
          criterionSums[crit.name] =
            (criterionSums[crit.name] ?? 0) + (teamScore.criterionScores[crit.id] ?? 0);
        }
        judgesCounted += 1;
      }

      if (judgeSheet.submission.firstPlaceEntryId === team.id) {
        firstPlaceVotes += 1;
      } else if (judgeSheet.submission.secondPlaceEntryId === team.id) {
        secondPlaceVotes += 1;
      }
    }

    const criteriaAverages: Record<string, number> = {};
    for (const crit of criteria) {
      criteriaAverages[crit.name] =
        judgesCounted > 0 ? roundToTwo((criterionSums[crit.name] ?? 0) / judgesCounted) : 0;
    }

    const rankingPoints = firstPlaceVotes * 2 + secondPlaceVotes * 1;
    const averageScore = judgesCounted > 0 ? roundToTwo(scoreSum / judgesCounted) : 0;
    const percentage =
      maxPossibleScore > 0 ? roundToTwo((averageScore / maxPossibleScore) * 100) : 0;

    return {
      team,
      scoreSum,
      judgesCounted,
      firstPlaceVotes,
      secondPlaceVotes,
      rankingPoints,
      averageScore,
      percentage,
      criteriaAverages,
    };
  });

  // Sort using deterministic cascade; manual tieResolution can elevate winner & runner-up
  const sorted = [...rows].sort((a, b) => {
    if (tieResolution) {
      if (a.team.id === tieResolution.winnerEntryId) return -1;
      if (b.team.id === tieResolution.winnerEntryId) return 1;
      if (a.team.id === tieResolution.runnerUpEntryId) return -1;
      if (b.team.id === tieResolution.runnerUpEntryId) return 1;
    }

    if (b.rankingPoints !== a.rankingPoints) return b.rankingPoints - a.rankingPoints;
    if (b.firstPlaceVotes !== a.firstPlaceVotes) return b.firstPlaceVotes - a.firstPlaceVotes;
    if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
    return a.team.teamName.localeCompare(b.team.teamName);
  });

  // Detect exact algorithmic ties on (rankingPoints, firstPlaceVotes, averageScore)
  const groupMap = new Map<string, WorkingRow[]>();
  for (const row of sorted) {
    const key = `${row.rankingPoints}|${row.firstPlaceVotes}|${row.averageScore}`;
    const bucket = groupMap.get(key) ?? [];
    bucket.push(row);
    groupMap.set(key, bucket);
  }

  const tiedPositions: Array<{ rank: number; entryIds: string[] }> = [];
  let currentIndex = 0;
  while (currentIndex < sorted.length) {
    const current = sorted[currentIndex];
    const key = `${current.rankingPoints}|${current.firstPlaceVotes}|${current.averageScore}`;
    const bucket = groupMap.get(key) ?? [current];
    if (bucket.length > 1) {
      tiedPositions.push({
        rank: currentIndex + 1,
        entryIds: bucket.map((item) => item.team.id),
      });
    }
    currentIndex += bucket.length;
  }

  // Only top-2 podium ties require admin resolution if tieResolution is not yet provided
  const podiumTies = tiedPositions.filter((pos) => pos.rank <= 2);
  const hasUnresolvedTie = !tieResolution && podiumTies.length > 0 && submitted.length > 0;
  const tiedTopEntryIds = Array.from(new Set(podiumTies.flatMap((pos) => pos.entryIds)));

  const results: PublicResultEntry[] = sorted.map((row, index) => {
    const rank = index + 1;
    const isWinner = rank === 1 && !hasUnresolvedTie && submitted.length > 0;
    const isRunnerUp = rank === 2 && !hasUnresolvedTie && submitted.length > 0;
    const award: AwardType = isWinner ? 'winner' : isRunnerUp ? 'runner_up' : 'participant';

    let tieBreakNote: string | undefined;
    if (
      tieResolution &&
      (row.team.id === tieResolution.winnerEntryId || row.team.id === tieResolution.runnerUpEntryId)
    ) {
      tieBreakNote = `Resolved by admin: ${tieResolution.reason}`;
    }

    return {
      entryId: row.team.id,
      teamName: row.team.teamName,
      participants: row.team.participants,
      participantCount: row.team.participantCount,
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
      ...(tieBreakNote ? { tieBreakNote } : {}),
    };
  });

  return {
    results,
    hasUnresolvedTie,
    tiedTopEntryIds,
    tiedPositions,
    assignedJudges: assignedJudgeUids.length,
    submittedJudges: submitted.length,
    missingJudgeUids,
    totalTeams: teams.length,
  };
}
