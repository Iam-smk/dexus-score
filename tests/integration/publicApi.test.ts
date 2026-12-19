import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { computeServerAggregation } from '../../functions/src/results/aggregation';

const mockEvents: Record<string, Record<string, unknown>> = {
  ev_pub: {
    name: 'Python Clash',
    externalEventId: 'python-clash',
    description: 'Coding showdown',
    date: '2026-12-20',
    venue: 'Hall A',
    status: 'PUBLISHED',
    maxTotalMarks: 100,
    judgeUids: ['j1', 'j2'],
    publishedAt: '2026-12-18T05:26:14.236Z',
  },
  ev_draft: {
    name: 'Secret Event',
    description: 'Unpublished draft',
    date: '2026-12-21',
    status: 'ACTIVE',
    judgeUids: ['j1'],
  },
};

const mockEntries: Record<string, Array<{ id: string; data: Record<string, unknown> }>> = {
  ev_pub: [
    {
      id: 't1',
      data: {
        teamName: 'PHOENIX',
        college: 'ANJAC',
        programme: 'M.Sc CS',
        participants: ['harish'],
        participantCount: 1,
        participantDetails: [{ name: 'harish', individualProgramme: 'M.Sc CS' }],
      },
    },
  ],
};

const mockPublicResults: Record<string, Array<Record<string, unknown>>> = {
  ev_pub: [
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
      criteriaAverages: { Execution: 50, Explanation: 47 },
    },
  ],
};

function makeDocSnapshot(id: string, data: Record<string, unknown>) {
  return {
    exists: true,
    id,
    data: () => data,
    ref: {
      collection: (sub: string) => {
        if (sub === 'publicResults') {
          return {
            orderBy: () => ({
              get: async () => ({
                docs: (mockPublicResults[id] ?? []).map((row) => ({
                  data: () => row,
                })),
              }),
            }),
          };
        }
        if (sub === 'entries') {
          return {
            get: async () => ({
              docs: (mockEntries[id] ?? []).map((e) => ({
                id: e.id,
                data: () => e.data,
              })),
            }),
          };
        }
        return { get: async () => ({ size: 0, docs: [] }) };
      },
    },
  };
}

vi.mock('../../functions/src/auth/guards', () => ({
  db: {
    collection: (name: string) => {
      if (name !== 'events') throw new Error(`Unexpected collection ${name}`);
      return {
        where: (field: string, _op: string, val: string) => ({
          limit: () => ({
            get: async () => {
              const found = Object.entries(mockEvents).filter(([, data]) => data[field] === val);
              return {
                empty: found.length === 0,
                docs: found.map(([id, data]) => makeDocSnapshot(id, data)),
              };
            },
          }),
          get: async () => ({
            docs: Object.entries(mockEvents)
              .filter(([, data]) => data[field] === val)
              .map(([id, data]) => makeDocSnapshot(id, data)),
          }),
        }),
        doc: (eventId: string) => ({
          get: async () =>
            mockEvents[eventId]
              ? makeDocSnapshot(eventId, mockEvents[eventId])
              : { exists: false, id: eventId, data: () => undefined },
        }),
      };
    },
  },
}));

describe('Public REST API Express Endpoints', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const { publicApiApp } = await import('../../functions/src/api/publicApi');
    server = http.createServer(publicApiApp);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 30000);

  afterAll(async () => {
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET /api/v1/events returns only PUBLISHED events in schemaVersion 1 format', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      schemaVersion: number;
      organizer: string;
      count: number;
      events: Array<{ eventId: string; eventName: string; resultStatus: string }>;
    };
    expect(body.schemaVersion).toBe(1);
    expect(body.organizer).toBe('DEXUS');
    expect(body.count).toBe(1);
    expect(body.events[0]).toMatchObject({
      eventId: 'python-clash',
      eventName: 'Python Clash',
      resultStatus: 'confirmed',
    });
    expect(JSON.stringify(body)).not.toContain('Secret Event');
  });

  it('GET /api/v1/events/:eventId/results returns 403 for unpublished events', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events/ev_draft/results`);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('EVENT_NOT_PUBLISHED');
  });

  it('GET /api/v1/events/:eventId/results returns 404 for invalid event IDs', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events/non_existent/results`);
    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('EVENT_NOT_FOUND');
  });

  it('GET /api/v1/events/:eventId/results returns exact schemaVersion 1 contract by externalEventId', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events/python-clash/results`);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const body = (await res.json()) as {
      schemaVersion: number;
      eventId: string;
      eventName: string;
      organizer: string;
      resultStatus: string;
      competition: {
        totalTeams: number;
        maximumJudgeScore: number;
        prizes: { first: number; second: number; others: number };
      };
      teams: Array<{
        teamName: string;
        teamKey: string;
        registration: { collegeName: string; department: string; registrationStatus: string };
        members: Array<{ name: string; email: string | null; programme: string | null; role: string | null }>;
        judging: { judgeScore: number; maximumJudgeScore: number; rank: number; scoringStatus: string; detailsAvailable: boolean };
        award: { prizePosition: string | null; overallPoints: number; winnerConfirmed: boolean };
      }>;
    };

    expect(body).toMatchObject({
      schemaVersion: 1,
      eventId: 'python-clash',
      eventName: 'Python Clash',
      organizer: 'DEXUS',
      resultStatus: 'confirmed',
      competition: {
        totalTeams: 1,
        maximumJudgeScore: 100,
        prizes: { first: 20, second: 10, others: 0 },
      },
    });
    expect(body.teams[0]).toMatchObject({
      teamName: 'PHOENIX',
      teamKey: 'phoenix',
      registration: {
        collegeName: 'ANJAC',
        department: 'M.Sc CS',
        registrationStatus: 'registered',
      },
      members: [{ name: 'harish', email: null, programme: 'M.Sc CS', role: null }],
      judging: {
        judgeScore: 97,
        maximumJudgeScore: 100,
        rank: 1,
        scoringStatus: 'completed',
        detailsAvailable: true,
      },
      award: {
        prizePosition: 'first',
        overallPoints: 20,
        winnerConfirmed: true,
      },
    });
  });

  it('computes server aggregation cleanly without exposing judge identities', () => {
    const agg = computeServerAggregation({
      entries: [
        { id: 'e1', teamName: 'Team Alpha', participants: ['Arun', 'Kumar'], participantCount: 2 },
        { id: 'e2', teamName: 'Team Gamma', participants: ['Ram', 'Ravi', 'Karthik'], participantCount: 3 },
      ],
      criteria: [{ id: 'c1', name: 'Overall', maxMarks: 100, order: 0 }],
      assignedJudgeUids: ['judge_secret_uid_1'],
      submissions: [
        {
          judgeUid: 'judge_secret_uid_1',
          status: 'SUBMITTED',
          firstPlaceEntryId: 'e1',
          secondPlaceEntryId: 'e2',
          scoresByEntry: {
            e1: { entryId: 'e1', criterionScores: { c1: 94 }, totalScore: 94 },
            e2: { entryId: 'e2', criterionScores: { c1: 88 }, totalScore: 88 },
          },
        },
      ],
    });

    expect(JSON.stringify(agg.results)).not.toContain('judge_secret_uid');
  });
});
