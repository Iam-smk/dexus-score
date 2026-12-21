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
  includeStoredEmails?: boolean;
}): StandardEventResultPayload {
  const {
    event,
    results,
    teams = [],
    exportedAt = new Date().toISOString(),
    includeStoredEmails = false,
  } = params;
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
          email: includeStoredEmails ? teamDoc?.email ?? null : null,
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

interface MailLookupRecord {
  teamId?: string;
  teamName?: string;
  email?: string;
  college?: string;
  programme?: string;
  participantEmails: Map<string, string>;
}

export interface MailEnrichmentResult {
  payload: StandardEventResultPayload;
  matchedTeams: number;
  totalTeams: number;
  matchedPreview: Array<{ teamName: string; email: string }>;
  error: string | null;
}

export function applyMailJsonToResultPayload(
  basePayload: StandardEventResultPayload,
  mailJsonText: string,
): MailEnrichmentResult {
  let raw: unknown;
  try {
    raw = JSON.parse(mailJsonText);
  } catch {
    return {
      payload: basePayload,
      matchedTeams: 0,
      totalTeams: basePayload.teams.length,
      matchedPreview: [],
      error: 'Invalid JSON syntax in mail reference file.',
    };
  }

  const teamArray: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' &&
        raw !== null &&
        Array.isArray((raw as { teams?: unknown[] }).teams)
      ? (raw as { teams: unknown[] }).teams
      : [];

  if (teamArray.length === 0) {
    return {
      payload: basePayload,
      matchedTeams: 0,
      totalTeams: basePayload.teams.length,
      matchedPreview: [],
      error: 'Mail JSON must include a "teams" array with teamName and email fields.',
    };
  }

  const byKey = new Map<string, MailLookupRecord>();

  for (const item of teamArray) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const teamName = typeof obj.teamName === 'string' ? obj.teamName.trim() : '';
    const teamId = typeof obj.teamId === 'string' ? obj.teamId.trim() : '';
    const email = typeof obj.email === 'string' ? obj.email.trim() : '';
    const college = typeof obj.college === 'string' ? obj.college.trim() : '';
    const programme = typeof obj.programme === 'string' ? obj.programme.trim() : '';

    const participantEmails = new Map<string, string>();
    if (Array.isArray(obj.participants)) {
      for (const p of obj.participants) {
        if (p && typeof p === 'object') {
          const pObj = p as Record<string, unknown>;
          const pName = typeof pObj.name === 'string' ? pObj.name.trim().toLowerCase() : '';
          const pEmail = typeof pObj.email === 'string' ? pObj.email.trim() : '';
          if (pName && pEmail) {
            participantEmails.set(pName, pEmail);
          }
        }
      }
    }

    const record: MailLookupRecord = {
      teamId: teamId || undefined,
      teamName: teamName || undefined,
      email: email || undefined,
      college: college || undefined,
      programme: programme || undefined,
      participantEmails,
    };

    if (teamName) {
      byKey.set(teamName.toLowerCase(), record);
      byKey.set(toTeamKey(teamName), record);
    }
    if (teamId) {
      byKey.set(teamId.toLowerCase(), record);
    }
  }

  let matchedTeams = 0;
  const matchedPreview: Array<{ teamName: string; email: string }> = [];

  const updatedTeams = basePayload.teams.map((team) => {
    const match =
      byKey.get(team.teamKey.toLowerCase()) ??
      byKey.get(team.teamName.trim().toLowerCase()) ??
      byKey.get(toTeamKey(team.teamName));

    if (!match) {
      return team;
    }

    let teamMatchedEmail: string | null = null;
    const updatedMembers = team.members.map((member) => {
      const individualEmail = match.participantEmails.get(member.name.trim().toLowerCase());
      const resolvedEmail = individualEmail ?? match.email ?? member.email ?? null;
      if (resolvedEmail && !teamMatchedEmail) {
        teamMatchedEmail = resolvedEmail;
      }
      return {
        ...member,
        email: resolvedEmail,
      };
    });

    if (teamMatchedEmail) {
      matchedTeams += 1;
      matchedPreview.push({ teamName: team.teamName, email: teamMatchedEmail });
    }

    return {
      ...team,
      registration: {
        ...team.registration,
        collegeName: team.registration.collegeName || match.college || '',
        department: team.registration.department || match.programme || '',
      },
      members: updatedMembers,
    };
  });

  return {
    payload: {
      ...basePayload,
      teams: updatedTeams,
    },
    matchedTeams,
    totalTeams: basePayload.teams.length,
    matchedPreview,
    error: null,
  };
}
