import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { computeServerAggregation } from '../../functions/src/results/aggregation';

// Mock guards.ts db before importing publicApiApp
const mockEvents: Record<string, Record<string, unknown>> = {
  ev_pub: {
    name: 'Prompt Wars',
    description: 'AI Prompt Contest',
    date: '2026-12-20',
    venue: 'Hall A',
    status: 'PUBLISHED',
    maxTotalMarks: 100,
    judgeUids: ['j1', 'j2'],
    publishedAt: '2026-12-16T10:30:00.000Z',
  },
  ev_draft: {
    name: 'Secret Event',
    description: 'Unpublished draft',
    date: '2026-12-21',
    status: 'ACTIVE',
    judgeUids: ['j1'],
  },
};

const mockPublicResults: Record<string, Array<Record<string, unknown>>> = {
  ev_pub: [
    {
      entryId: 't1',
      teamName: 'Team Alpha',
      participants: ['Arun', 'Kumar'],
      participantCount: 2,
      rank: 1,
      averageScore: 92,
      maxPossibleScore: 100,
      percentage: 92,
      judgesCounted: 2,
      firstPlaceVotes: 2,
      secondPlaceVotes: 0,
      rankingPoints: 4,
      isWinner: true,
      isRunnerUp: false,
      award: 'winner',
    },
  ],
};

vi.mock('../../functions/src/auth/guards', () => ({
  db: {
    collection: (name: string) => {
      if (name !== 'events') throw new Error(`Unexpected collection ${name}`);
      return {
        where: (_field: string, _op: string, val: string) => ({
          get: async () => ({
            docs: Object.entries(mockEvents)
              .filter(([, data]) => data.status === val)
              .map(([id, data]) => ({
                id,
                data: () => data,
                ref: {
                  collection: () => ({
                    get: async () => ({ size: (mockPublicResults[id] ?? []).length }),
                  }),
                },
              })),
          }),
        }),
        doc: (eventId: string) => ({
          get: async () => ({
            exists: Boolean(mockEvents[eventId]),
            id: eventId,
            data: () => mockEvents[eventId],
          }),
          collection: (sub: string) => {
            if (sub === 'publicResults') {
              return {
                orderBy: () => ({
                  get: async () => ({
                    docs: (mockPublicResults[eventId] ?? []).map((row) => ({
                      data: () => row,
                    })),
                  }),
                }),
              };
            }
            if (sub === 'judgeSubmissions') {
              return {
                where: () => ({
                  get: async () => ({ size: 2 }),
                }),
              };
            }
            return { get: async () => ({ size: 0, docs: [] }) };
          },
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

  it('GET /api/v1/events returns only PUBLISHED events', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      count: number;
      events: Array<{ id: string; name: string; status: string }>;
    };
    expect(body.success).toBe(true);
    expect(body.count).toBe(1);
    expect(body.events[0].id).toBe('ev_pub');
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

  it('GET /api/v1/events/:eventId/results returns the documented JSON contract for published events', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events/ev_pub/results`);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const body = (await res.json()) as {
      success: boolean;
      event: { id: string; name: string; status: string; publishedAt: string };
      results: Array<{
        rank: number;
        teamName: string;
        participants: string[];
        participantCount: number;
        score: { average: number; maxPossible: number; percentage: number; judgesCounted: number };
        firstPlaceVotes: number;
        secondPlaceVotes: number;
        rankingPoints: number;
        winner: boolean;
        runnerUp: boolean;
        award: string;
      }>;
      meta: { assignedJudges: number; submittedJudges: number; totalTeams: number };
    };

    expect(body.success).toBe(true);
    expect(body.event).toMatchObject({
      id: 'ev_pub',
      name: 'Prompt Wars',
      status: 'PUBLISHED',
    });
    expect(body.results[0]).toMatchObject({
      rank: 1,
      teamName: 'Team Alpha',
      participants: ['Arun', 'Kumar'],
      participantCount: 2,
      score: { average: 92, maxPossible: 100, percentage: 92, judgesCounted: 2 },
      firstPlaceVotes: 2,
      secondPlaceVotes: 0,
      rankingPoints: 4,
      winner: true,
      runnerUp: false,
      award: 'winner',
    });
    expect(body.meta).toEqual({
      assignedJudges: 2,
      submittedJudges: 2,
      totalTeams: 1,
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
