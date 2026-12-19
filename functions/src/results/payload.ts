import type { AggregatedResultDoc, EntryDoc } from './aggregation';

export interface StandardResultTeamPayload {
  teamName: string;
  teamKey: string;
  registration: {
    collegeName: string;
    department: string;
    registrationStatus: string;
  };
  members: Array<{
    name: string;
    email: string | null;
    programme: string | null;
    role: string | null;
  }>;
  judging: {
    judgeScore: number;
    maximumJudgeScore: number;
    rank: number;
    scoringStatus: 'completed';
    detailsAvailable: boolean;
    criteriaScores: Record<string, number>;
    completionTimestamp: string | null;
  };
  award: {
    prizePosition: 'first' | 'second' | null;
    overallPoints: number;
    winnerConfirmed: boolean;
    confirmedAt: string | null;
  };
}

export interface StandardEventResultPayload {
  schemaVersion: 1;
  eventId: string;
  eventName: string;
  organizer: string;
  resultStatus: 'confirmed';
  exportedAt: string;
  competition: {
    totalTeams: number;
    maximumJudgeScore: number;
    prizes: {
      first: number;
      second: number;
      others: number;
    };
  };
  teams: StandardResultTeamPayload[];
}

function toTeamKey(teamName: string): string {
  return teamName
    .trim()
    .toLowerCase()
    .replace(/^team\s+/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildServerResultPayload(params: {
  eventId: string;
  externalEventId?: string | null;
  eventName: string;
  maxPossibleScore: number;
  publishedAt: string | null;
  results: AggregatedResultDoc[];
  entries?: EntryDoc[];
  exportedAt?: string;
}): StandardEventResultPayload {
  const {
    eventId,
    externalEventId,
    eventName,
    maxPossibleScore,
    publishedAt,
    results,
    entries = [],
    exportedAt = new Date().toISOString(),
  } = params;

  const entryById = new Map(entries.map((e) => [e.id, e]));
  const confirmedAt = publishedAt || exportedAt;

  return {
    schemaVersion: 1,
    eventId: externalEventId || eventId,
    eventName,
    organizer: 'DEXUS',
    resultStatus: 'confirmed',
    exportedAt,
    competition: {
      totalTeams: results.length,
      maximumJudgeScore: maxPossibleScore,
      prizes: {
        first: 20,
        second: 10,
        others: 0,
      },
    },
    teams: results.map((row) => {
      const entry = entryById.get(row.entryId);
      const prizePosition = row.isWinner ? 'first' : row.isRunnerUp ? 'second' : null;
      const overallPoints = prizePosition === 'first' ? 20 : prizePosition === 'second' ? 10 : 0;
      const winnerConfirmed = Boolean(prizePosition);

      const members = row.participants.map((name, idx) => {
        const detail = entry?.participantDetails?.[idx];
        return {
          name,
          email: null,
          programme: detail?.individualProgramme ?? entry?.programme ?? null,
          role: null,
        };
      });

      return {
        teamName: row.teamName,
        teamKey: toTeamKey(row.teamName),
        registration: {
          collegeName: entry?.college ?? '',
          department: entry?.programme ?? '',
          registrationStatus: 'registered',
        },
        members,
        judging: {
          judgeScore: row.averageScore,
          maximumJudgeScore: row.maxPossibleScore,
          rank: row.rank,
          scoringStatus: 'completed',
          detailsAvailable: true,
          criteriaScores: row.criteriaAverages ?? {},
          completionTimestamp: confirmedAt,
        },
        award: {
          prizePosition,
          overallPoints,
          winnerConfirmed,
          confirmedAt: winnerConfirmed ? confirmedAt : null,
        },
      };
    }),
  };
}
