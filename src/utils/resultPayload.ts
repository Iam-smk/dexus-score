import { resolveTeamIdentity } from '@/data/teamIdentities';
import type {
  CompetitionEvent,
  PublicResultEntry,
  StandardEventResultPayload,
  TeamEntry,
} from '@/types/domain';

function toTeamKey(teamName: string): string {
  const identity = resolveTeamIdentity(teamName);
  if (identity.matched) {
    return identity.id;
  }
  return teamName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildStandardEventResultPayload(params: {
  event: Pick<CompetitionEvent, 'id' | 'name' | 'maxTotalMarks' | 'publishedAt' | 'externalEventId'>;
  results: PublicResultEntry[];
  teams?: TeamEntry[];
  exportedAt?: string;
}): StandardEventResultPayload {
  const { event, results, teams = [], exportedAt = new Date().toISOString() } = params;
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const confirmedAt = event.publishedAt || exportedAt;

  return {
    schemaVersion: 1,
    eventId: event.externalEventId || event.id,
    eventName: event.name,
    organizer: 'DEXUS',
    resultStatus: 'confirmed',
    exportedAt,
    competition: {
      totalTeams: results.length,
      maximumJudgeScore: event.maxTotalMarks,
      prizes: {
        first: 20,
        second: 10,
        others: 0,
      },
    },
    teams: results.map((row) => {
      const teamDoc = teamById.get(row.entryId);
      const prizePosition = row.isWinner ? 'first' : row.isRunnerUp ? 'second' : null;
      const overallPoints = prizePosition === 'first' ? 20 : prizePosition === 'second' ? 10 : 0;
      const winnerConfirmed = Boolean(prizePosition);

      const members = row.participants.map((name, idx) => {
        const detail = teamDoc?.participantDetails?.[idx];
        return {
          name,
          email: null, // Never expose participant personal emails in public result payloads
          programme: detail?.individualProgramme ?? teamDoc?.programme ?? null,
          role: null,
        };
      });

      return {
        teamName: row.teamName,
        teamKey: toTeamKey(row.teamName),
        registration: {
          collegeName: teamDoc?.college ?? '',
          department: teamDoc?.programme ?? '',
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
