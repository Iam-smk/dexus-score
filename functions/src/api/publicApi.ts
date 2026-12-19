import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { onRequest } from 'firebase-functions/v2/https';
import { db } from '../auth/guards';
import type { AggregatedResultDoc, EntryDoc } from '../results/aggregation';
import { buildServerResultPayload, type StandardEventResultPayload } from '../results/payload';

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

function toIsoString(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const ts = value as { toDate: () => Date };
    return ts.toDate().toISOString();
  }
  return null;
}

async function resolveEventDoc(eventIdParam: string) {
  const directRef = db.collection('events').doc(eventIdParam);
  const directSnap = await directRef.get();
  if (directSnap.exists) {
    return directSnap;
  }

  const byExternal = await db
    .collection('events')
    .where('externalEventId', '==', eventIdParam)
    .limit(1)
    .get();

  if (!byExternal.empty) {
    return byExternal.docs[0];
  }
  return null;
}

async function buildEventPayloadFromSnap(
  eventSnap: FirebaseFirestore.DocumentSnapshot,
): Promise<StandardEventResultPayload> {
  const eventData = eventSnap.data() as {
    name: string;
    maxTotalMarks?: number;
    publishedAt?: unknown;
    externalEventId?: string | null;
    resultPayload?: StandardEventResultPayload | null;
  };

  if (eventData.resultPayload && eventData.resultPayload.schemaVersion === 1) {
    return eventData.resultPayload;
  }

  const [resultsSnap, entriesSnap] = await Promise.all([
    eventSnap.ref.collection('publicResults').orderBy('rank', 'asc').get(),
    eventSnap.ref.collection('entries').get(),
  ]);

  const entries: EntryDoc[] = entriesSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      teamName: d.teamName,
      participants: d.participants ?? [],
      participantCount: d.participantCount ?? (d.participants?.length ?? 0),
      ...(d.college ? { college: d.college } : {}),
      ...(d.programme ? { programme: d.programme } : {}),
      ...(Array.isArray(d.participantDetails) ? { participantDetails: d.participantDetails } : {}),
    };
  });

  const results: AggregatedResultDoc[] = resultsSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      entryId: d.entryId ?? doc.id,
      teamName: d.teamName,
      participants: d.participants ?? [],
      participantCount: d.participantCount ?? (d.participants?.length ?? 0),
      rank: d.rank,
      averageScore: d.averageScore,
      maxPossibleScore: d.maxPossibleScore,
      percentage: d.percentage,
      judgesCounted: d.judgesCounted,
      firstPlaceVotes: d.firstPlaceVotes,
      secondPlaceVotes: d.secondPlaceVotes,
      rankingPoints: d.rankingPoints,
      isWinner: Boolean(d.isWinner),
      isRunnerUp: Boolean(d.isRunnerUp),
      award: d.award ?? 'participant',
      ...(d.criteriaAverages ? { criteriaAverages: d.criteriaAverages } : {}),
    };
  });

  const publishedAtIso = toIsoString(eventData.publishedAt);
  return buildServerResultPayload({
    eventId: eventSnap.id,
    externalEventId: eventData.externalEventId ?? null,
    eventName: eventData.name,
    maxPossibleScore: eventData.maxTotalMarks ?? results[0]?.maxPossibleScore ?? 100,
    publishedAt: publishedAtIso,
    results,
    entries,
    exportedAt: publishedAtIso ?? new Date().toISOString(),
  });
}

app.get('/api/v1/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    service: 'judgeboard-public-api',
    version: 'v1',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/v1/events', async (_req: Request, res: Response) => {
  try {
    const snapshot = await db
      .collection('events')
      .where('status', '==', 'PUBLISHED')
      .get();

    const events = await Promise.all(
      snapshot.docs.map(async (doc) => {
        const payload = await buildEventPayloadFromSnap(doc);
        return {
          ...payload,
          resultsEndpoint: `/api/v1/events/${payload.eventId}/results`,
        };
      }),
    );

    events.sort((a, b) => (b.exportedAt ?? '').localeCompare(a.exportedAt ?? ''));

    res.status(200).json({
      schemaVersion: 1,
      organizer: 'DEXUS',
      count: events.length,
      events,
    });
  } catch (error) {
    console.error('GET /api/v1/events failed:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Failed to retrieve published events.',
      },
    });
  }
});

app.get('/api/v1/events/:eventId/results', async (req: Request, res: Response) => {
  try {
    const rawEventId = req.params.eventId;
    const eventId = (Array.isArray(rawEventId) ? rawEventId[0] : rawEventId)?.trim();
    if (!eventId) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_EVENT_ID',
          message: 'A valid eventId path parameter is required.',
        },
      });
      return;
    }

    const eventSnap = await resolveEventDoc(eventId);
    if (!eventSnap || !eventSnap.exists) {
      res.status(404).json({
        success: false,
        error: {
          code: 'EVENT_NOT_FOUND',
          message: 'No event exists with the provided identifier.',
        },
      });
      return;
    }

    const eventData = eventSnap.data() as { status: string };
    if (eventData.status !== 'PUBLISHED') {
      res.status(403).json({
        success: false,
        error: {
          code: 'EVENT_NOT_PUBLISHED',
          message: 'Results for this event are not publicly available yet.',
        },
      });
      return;
    }

    const payload = await buildEventPayloadFromSnap(eventSnap);
    res.status(200).json(payload);
  } catch (error) {
    console.error('GET /api/v1/events/:eventId/results failed:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Failed to retrieve event results.',
      },
    });
  }
});

app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ENDPOINT_NOT_FOUND',
      message: 'Requested API route does not exist.',
    },
  });
});

export const publicApiApp = app;
export const publicApi = onRequest({ region: 'us-central1', cors: true }, app);
