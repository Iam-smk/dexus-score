export type UserRole = 'admin' | 'judge' | 'pending';

export type EventStatus = 'DRAFT' | 'ACTIVE' | 'CLOSED' | 'PUBLISHED';

export type JudgeSubmissionStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED';

export type AwardType = 'winner' | 'runner_up' | 'participant';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  assignedEventIds: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface ScoringCriterion {
  id: string;
  name: string;
  description: string;
  maxMarks: number;
  order: number;
}

export interface TieResolution {
  resolvedByUid: string;
  resolvedAt: string;
  winnerEntryId: string;
  runnerUpEntryId: string;
  reason: string;
}

export interface CompetitionEvent {
  id: string;
  name: string;
  description: string;
  date: string;
  venue: string;
  instructions: string;
  judgingDeadline: string | null;
  status: EventStatus;
  criteria: ScoringCriterion[];
  maxTotalMarks: number;
  judgeUids: string[];
  structureLocked: boolean;
  tieResolution: TieResolution | null;
  publishOverrideReason: string | null;
  createdBy: string;
  externalEventId?: string | null;
  resultPayload?: StandardEventResultPayload | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface ParticipantDetail {
  participantId?: string;
  name: string;
  mobile?: string;
  individualProgramme?: string;
}

export interface TeamEntry {
  id: string;
  eventId: string;
  teamName: string;
  participants: string[];
  participantCount: number;
  externalTeamId?: string;
  college?: string;
  programme?: string;
  email?: string;
  participantDetails?: ParticipantDetail[];
  createdAt: string;
  updatedAt: string;
}

export interface JudgeSubmission {
  judgeUid: string;
  judgeName?: string;
  status: JudgeSubmissionStatus;
  firstPlaceEntryId: string | null;
  secondPlaceEntryId: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  updatedAt: string | null;
  reopenedAt?: string | null;
  reopenedBy?: string | null;
}

export interface TeamScoreRecord {
  entryId: string;
  criterionScores: Record<string, number>;
  totalScore: number;
  updatedAt: string | null;
}

export interface JudgeFullScoresheet {
  submission: JudgeSubmission;
  scoresByEntry: Record<string, TeamScoreRecord>;
}

export interface PublicResultEntry {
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
  award: AwardType;
  criteriaAverages?: Record<string, number>;
  tieBreakNote?: string;
}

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

export interface AggregationResult {
  results: PublicResultEntry[];
  hasUnresolvedTie: boolean;
  tiedTopEntryIds: string[];
  tiedPositions: Array<{ rank: number; entryIds: string[] }>;
  assignedJudges: number;
  submittedJudges: number;
  missingJudgeUids: string[];
  totalTeams: number;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actorUid: string;
  actorEmail?: string;
  timestamp: string;
  details: Record<string, unknown>;
}
