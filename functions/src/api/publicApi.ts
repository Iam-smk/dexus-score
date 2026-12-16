import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { onRequest } from 'firebase-functions/v2/https';
import { db } from '../auth/guards';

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
        const data = doc.data();
        const publicResultsSnap = await doc.ref.collection('publicResults').get();
        return {
          id: doc.id,
          name: data.name,
          description: data.description ?? '',
          date: data.date ?? null,
          venue: data.venue ?? '',
          status: 'PUBLISHED',
          maxTotalMarks: data.maxTotalMarks ?? 0,
          totalTeams: publicResultsSnap.size,
          publishedAt: toIsoString(data.publishedAt),
          resultsEndpoint: `/api/v1/events/${doc.id}/results`,
        };
      }),
    );

    events.sort((a, b) => {
      const ta = a.publishedAt ?? '';
      const tb = b.publishedAt ?? '';
      return tb.localeCompare(ta);
    });

    res.status(200).json({
      success: true,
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

    const eventRef = db.collection('events').doc(eventId);
    const eventSnap = await eventRef.get();

    if (!eventSnap.exists) {
      res.status(404).json({
        success: false,
        error: {
          code: 'EVENT_NOT_FOUND',
          message: 'No event exists with the provided identifier.',
        },
      });
      return;
    }

    const eventData = eventSnap.data() as {
      name: string;
      status: string;
      date?: string;
      venue?: string;
      publishedAt?: unknown;
      judgeUids?: string[];
    };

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

    const [resultsSnap, submissionsSnap] = await Promise.all([
      eventRef.collection('publicResults').orderBy('rank', 'asc').get(),
      eventRef.collection('judgeSubmissions').where('status', '==', 'SUBMITTED').get(),
    ]);

    const results = resultsSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        rank: d.rank,
        teamName: d.teamName,
        participants: d.participants ?? [],
        participantCount: d.participantCount ?? (d.participants?.length ?? 0),
        score: {
          average: d.averageScore,
          maxPossible: d.maxPossibleScore,
          percentage: d.percentage,
          judgesCounted: d.judgesCounted,
        },
        firstPlaceVotes: d.firstPlaceVotes,
        secondPlaceVotes: d.secondPlaceVotes,
        rankingPoints: d.rankingPoints,
        winner: Boolean(d.isWinner),
        runnerUp: Boolean(d.isRunnerUp),
        award: d.award,
      };
    });

    res.status(200).json({
      success: true,
      event: {
        id: eventSnap.id,
        name: eventData.name,
        status: 'PUBLISHED',
        date: eventData.date ?? null,
        venue: eventData.venue ?? '',
        publishedAt: toIsoString(eventData.publishedAt),
      },
      results,
      meta: {
        assignedJudges: Array.isArray(eventData.judgeUids) ? eventData.judgeUids.length : 0,
        submittedJudges: submissionsSnap.size,
        totalTeams: results.length,
      },
    });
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
