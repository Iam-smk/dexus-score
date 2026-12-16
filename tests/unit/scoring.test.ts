import { describe, expect, it } from 'vitest';
import type { JudgeFullScoresheet, ScoringCriterion, TeamEntry } from '@/types/domain';
import { aggregateEventResults, validateScoresheetForSubmission } from '@/utils/scoring';

const CRITERIA: ScoringCriterion[] = [
  { id: 'c1', name: 'Creativity', description: '', maxMarks: 50, order: 0 },
  { id: 'c2', name: 'Execution', description: '', maxMarks: 50, order: 1 },
];

const TEAMS: TeamEntry[] = [
  {
    id: 'alpha',
    eventId: 'ev1',
    teamName: 'Team Alpha',
    participants: ['Arun', 'Kumar'],
    participantCount: 2,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'beta',
    eventId: 'ev1',
    teamName: 'Team Beta',
    participants: ['Priya'],
    participantCount: 1,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'gamma',
    eventId: 'ev1',
    teamName: 'Team Gamma',
    participants: ['Ram', 'Ravi', 'Karthik'],
    participantCount: 3,
    createdAt: '',
    updatedAt: '',
  },
];

function makeSubmission(params: {
  judgeUid: string;
  status: 'IN_PROGRESS' | 'SUBMITTED';
  firstPlaceEntryId: string | null;
  secondPlaceEntryId: string | null;
  totals: Record<string, [number, number]>;
}): JudgeFullScoresheet {
  const scoresByEntry: JudgeFullScoresheet['scoresByEntry'] = {};
  for (const [entryId, [s1, s2]] of Object.entries(params.totals)) {
    scoresByEntry[entryId] = {
      entryId,
      criterionScores: { c1: s1, c2: s2 },
      totalScore: s1 + s2,
      updatedAt: null,
    };
  }
  return {
    submission: {
      judgeUid: params.judgeUid,
      status: params.status,
      firstPlaceEntryId: params.firstPlaceEntryId,
      secondPlaceEntryId: params.secondPlaceEntryId,
      startedAt: null,
      submittedAt: params.status === 'SUBMITTED' ? '2026-12-16T10:00:00Z' : null,
      updatedAt: null,
    },
    scoresByEntry,
  };
}

describe('Scoresheet Submission Completeness', () => {
  it('prevents submission when any team has incomplete marks', () => {
    const check = validateScoresheetForSubmission({
      teams: TEAMS,
      criteria: CRITERIA,
      scoresByEntry: {
        alpha: { criterionScores: { c1: 45, c2: 45 } },
        beta: { criterionScores: { c1: 40 } }, // missing c2
        gamma: { criterionScores: { c1: 42, c2: 44 } },
      },
      firstPlaceEntryId: 'alpha',
      secondPlaceEntryId: 'gamma',
    });

    expect(check.valid).toBe(false);
    expect(check.errors.some((e) => e.includes('Team Beta'))).toBe(true);
  });
});

describe('Final Result Aggregation & Tie-Breaking', () => {
  it('calculates ranking points and average scores strictly from SUBMITTED judges', () => {
    const submissions: JudgeFullScoresheet[] = [
      makeSubmission({
        judgeUid: 'j1',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'alpha',
        secondPlaceEntryId: 'gamma',
        totals: { alpha: [46, 46], beta: [40, 42], gamma: [44, 45] },
      }),
      makeSubmission({
        judgeUid: 'j2',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'alpha',
        secondPlaceEntryId: 'gamma',
        totals: { alpha: [47, 45], beta: [41, 43], gamma: [45, 44] },
      }),
      // Incomplete draft must be ignored!
      makeSubmission({
        judgeUid: 'j3',
        status: 'IN_PROGRESS',
        firstPlaceEntryId: 'beta',
        secondPlaceEntryId: 'gamma',
        totals: { alpha: [10, 10], beta: [50, 50], gamma: [20, 20] },
      }),
    ];

    const agg = aggregateEventResults({
      teams: TEAMS,
      criteria: CRITERIA,
      assignedJudgeUids: ['j1', 'j2', 'j3'],
      submissions,
    });

    expect(agg.submittedJudges).toBe(2);
    expect(agg.missingJudgeUids).toEqual(['j3']);
    expect(agg.hasUnresolvedTie).toBe(false);

    const [first, second, third] = agg.results;
    expect(first.entryId).toBe('alpha');
    expect(first.rankingPoints).toBe(4);
    expect(first.averageScore).toBe(92);
    expect(first.isWinner).toBe(true);

    expect(second.entryId).toBe('gamma');
    expect(second.rankingPoints).toBe(2);
    expect(second.averageScore).toBe(89);
    expect(second.isRunnerUp).toBe(true);

    expect(third.entryId).toBe('beta');
    expect(third.rankingPoints).toBe(0);
    expect(third.averageScore).toBe(83);
  });

  it('uses 1st-place votes as the primary tie-breaker when ranking points tie', () => {
    // Alpha: 1 first-place vote + 0 second = 2 pts
    // Gamma: 0 first-place votes + 2 second = 2 pts
    const submissions: JudgeFullScoresheet[] = [
      makeSubmission({
        judgeUid: 'j1',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'alpha',
        secondPlaceEntryId: 'gamma',
        totals: { alpha: [45, 45], beta: [48, 48], gamma: [44, 44] },
      }),
      makeSubmission({
        judgeUid: 'j2',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'beta',
        secondPlaceEntryId: 'gamma',
        totals: { alpha: [45, 45], beta: [48, 48], gamma: [46, 46] },
      }),
    ];

    const agg = aggregateEventResults({
      teams: TEAMS,
      criteria: CRITERIA,
      assignedJudgeUids: ['j1', 'j2'],
      submissions,
    });

    // All three have 2 ranking points (1*2, 1*2, 2*1)
    // Alpha & Beta have 1 first-place vote each; Beta has higher average (96 vs 90)
    expect(agg.results.map((r) => r.entryId)).toEqual(['beta', 'alpha', 'gamma']);
    expect(agg.hasUnresolvedTie).toBe(false);
  });

  it('uses average score as the next tie-breaker when ranking points and 1st votes tie', () => {
    const submissions: JudgeFullScoresheet[] = [
      makeSubmission({
        judgeUid: 'j1',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'alpha',
        secondPlaceEntryId: 'gamma',
        totals: { alpha: [45, 45], beta: [48, 48], gamma: [40, 40] },
      }),
      makeSubmission({
        judgeUid: 'j2',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'beta',
        secondPlaceEntryId: 'gamma',
        totals: { alpha: [45, 45], beta: [48, 48], gamma: [40, 40] },
      }),
    ];

    const agg = aggregateEventResults({
      teams: TEAMS,
      criteria: CRITERIA,
      assignedJudgeUids: ['j1', 'j2'],
      submissions,
    });

    expect(agg.results[0].entryId).toBe('beta'); // Avg 96 beats Alpha avg 90
    expect(agg.results[1].entryId).toBe('alpha');
    expect(agg.hasUnresolvedTie).toBe(false);
  });

  it('flags an unresolved tie when ranking points, 1st votes, and average score are identical', () => {
    const submissions: JudgeFullScoresheet[] = [
      makeSubmission({
        judgeUid: 'j1',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'alpha',
        secondPlaceEntryId: 'beta',
        totals: { alpha: [45, 45], beta: [45, 45], gamma: [40, 40] },
      }),
      makeSubmission({
        judgeUid: 'j2',
        status: 'SUBMITTED',
        firstPlaceEntryId: 'beta',
        secondPlaceEntryId: 'alpha',
        totals: { alpha: [45, 45], beta: [45, 45], gamma: [40, 40] },
      }),
    ];

    const unresolved = aggregateEventResults({
      teams: TEAMS,
      criteria: CRITERIA,
      assignedJudgeUids: ['j1', 'j2'],
      submissions,
    });

    expect(unresolved.hasUnresolvedTie).toBe(true);
    expect(unresolved.tiedTopEntryIds).toEqual(expect.arrayContaining(['alpha', 'beta']));
    expect(unresolved.results.every((r) => !r.isWinner && !r.isRunnerUp)).toBe(true);

    // Resolving tie via administrative decision clears unresolved flag
    const resolved = aggregateEventResults({
      teams: TEAMS,
      criteria: CRITERIA,
      assignedJudgeUids: ['j1', 'j2'],
      submissions,
      tieResolution: {
        resolvedByUid: 'admin1',
        resolvedAt: '2026-12-16T11:00:00Z',
        winnerEntryId: 'alpha',
        runnerUpEntryId: 'beta',
        reason: 'Jury consensus favored Team Alpha live demonstration.',
      },
    });

    expect(resolved.hasUnresolvedTie).toBe(false);
    expect(resolved.results[0].entryId).toBe('alpha');
    expect(resolved.results[0].isWinner).toBe(true);
    expect(resolved.results[1].entryId).toBe('beta');
    expect(resolved.results[1].isRunnerUp).toBe(true);
  });
});
