import { describe, expect, it } from 'vitest';
import type { PublicResultEntry, TeamEntry } from '@/types/domain';
import {
  applyMailJsonToResultPayload,
  buildStandardEventResultPayload,
} from '@/utils/resultPayload';

describe('Standardized Main-App Result Payload Builder', () => {
  it('generates schemaVersion 1 payload with prizes, teamKey, registration, judging, and award', () => {
    const teams: TeamEntry[] = [
      {
        id: 't1',
        eventId: 'python-clash',
        teamName: 'PHOENIX',
        participants: ['harish'],
        participantCount: 1,
        college: 'ANJAC',
        programme: 'M.Sc CS',
        participantDetails: [{ name: 'harish', individualProgramme: 'M.Sc CS' }],
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 't2',
        eventId: 'python-clash',
        teamName: 'METEORS',
        participants: ['ciri'],
        participantCount: 1,
        college: 'ANJAC',
        programme: 'BCA',
        participantDetails: [{ name: 'ciri', individualProgramme: 'BCA' }],
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 't3',
        eventId: 'python-clash',
        teamName: 'HYDRAS',
        participants: ['geralt'],
        participantCount: 1,
        college: 'ANJAC',
        programme: 'B.Sc IT - Self',
        participantDetails: [{ name: 'geralt', individualProgramme: 'B.Sc IT - Self' }],
        createdAt: '',
        updatedAt: '',
      },
    ];

    const results: PublicResultEntry[] = [
      {
        entryId: 't1',
        teamName: 'PHOENIX',
        participants: ['harish'],
        participantCount: 1,
        rank: 1,
        averageScore: 97,
        maxPossibleScore: 100,
        percentage: 97,
        judgesCounted: 2,
        firstPlaceVotes: 2,
        secondPlaceVotes: 0,
        rankingPoints: 4,
        isWinner: true,
        isRunnerUp: false,
        award: 'winner',
        criteriaAverages: { TestCases: 50, Explanation: 47 },
      },
      {
        entryId: 't2',
        teamName: 'METEORS',
        participants: ['ciri'],
        participantCount: 1,
        rank: 2,
        averageScore: 95,
        maxPossibleScore: 100,
        percentage: 95,
        judgesCounted: 2,
        firstPlaceVotes: 0,
        secondPlaceVotes: 2,
        rankingPoints: 2,
        isWinner: false,
        isRunnerUp: true,
        award: 'runner_up',
      },
      {
        entryId: 't3',
        teamName: 'HYDRAS',
        participants: ['geralt'],
        participantCount: 1,
        rank: 3,
        averageScore: 90,
        maxPossibleScore: 100,
        percentage: 90,
        judgesCounted: 2,
        firstPlaceVotes: 0,
        secondPlaceVotes: 0,
        rankingPoints: 0,
        isWinner: false,
        isRunnerUp: false,
        award: 'participant',
      },
    ];

    const payload = buildStandardEventResultPayload({
      event: {
        id: 'doc_123',
        externalEventId: 'python-clash',
        name: 'Python Clash',
        maxTotalMarks: 100,
        publishedAt: '2026-12-18T05:26:14.236Z',
      },
      results,
      teams,
      exportedAt: '2026-12-18T05:35:18.964Z',
    });

    expect(payload.schemaVersion).toBe(1);
    expect(payload.eventId).toBe('python-clash');
    expect(payload.eventName).toBe('Python Clash');
    expect(payload.organizer).toBe('DEXUS');
    expect(payload.resultStatus).toBe('confirmed');
    expect(payload.competition).toEqual({
      totalTeams: 3,
      maximumJudgeScore: 100,
      prizes: { first: 20, second: 10, others: 0 },
    });

    expect(payload.teams[0].award).toEqual({
      prizePosition: 'first',
      overallPoints: 20,
      winnerConfirmed: true,
      confirmedAt: '2026-12-18T05:26:14.236Z',
    });
    expect(payload.teams[1].award).toEqual({
      prizePosition: 'second',
      overallPoints: 10,
      winnerConfirmed: true,
      confirmedAt: '2026-12-18T05:26:14.236Z',
    });
    expect(payload.teams[2].award).toEqual({
      prizePosition: null,
      overallPoints: 0,
      winnerConfirmed: false,
      confirmedAt: null,
    });
  });

  it('fills members[].email from uploaded mail reference JSON file', () => {
    const basePayload = buildStandardEventResultPayload({
      event: {
        id: 'human-vs-ai',
        externalEventId: 'human-vs-ai',
        name: 'HUMAN VS AI',
        maxTotalMarks: 100,
        publishedAt: '2026-12-21T06:10:00.000Z',
      },
      results: [
        {
          entryId: 'e1',
          teamName: 'STORMBREAKERS',
          participants: ['poornima'],
          participantCount: 1,
          rank: 1,
          averageScore: 95,
          maxPossibleScore: 100,
          percentage: 95,
          judgesCounted: 1,
          firstPlaceVotes: 1,
          secondPlaceVotes: 0,
          rankingPoints: 2,
          isWinner: true,
          isRunnerUp: false,
          award: 'winner',
        },
        {
          entryId: 'e2',
          teamName: 'TITANS',
          participants: ['monolisha'],
          participantCount: 1,
          rank: 2,
          averageScore: 90,
          maxPossibleScore: 100,
          percentage: 90,
          judgesCounted: 1,
          firstPlaceVotes: 0,
          secondPlaceVotes: 1,
          rankingPoints: 1,
          isWinner: false,
          isRunnerUp: true,
          award: 'runner_up',
        },
      ],
    });

    expect(basePayload.teams[0].members[0].email).toBeNull();

    const mailJson = JSON.stringify({
      eventId: 'human-vs-ai',
      eventName: 'HUMAN VS AI',
      teams: [
        {
          teamId: '25uds142__bsc-ds-self',
          teamName: 'STORMBREAKERS',
          email: '25uds142@anjac.edu.in',
          college: '25uds142',
          programme: 'B.Sc DS - Self',
          participants: [{ name: 'poornima' }],
        },
        {
          teamId: 'ayya-nadar-janaki-ammal-collage__bsc-ds-self',
          teamName: 'TITANS',
          email: '26uds136@anjac.edu.in',
          college: 'ayya nadar janaki ammal collage',
          programme: 'B.Sc DS - Self',
          participants: [{ name: 'monolisha' }],
        },
      ],
    });

    const enriched = applyMailJsonToResultPayload(basePayload, mailJson);
    expect(enriched.error).toBeNull();
    expect(enriched.matchedTeams).toBe(2);
    expect(enriched.payload.teams[0].members[0].email).toBe('25uds142@anjac.edu.in');
    expect(enriched.payload.teams[1].members[0].email).toBe('26uds136@anjac.edu.in');
  });
});
