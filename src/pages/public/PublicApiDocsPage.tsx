import { Code2, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getPublicApiBaseUrl } from '@/services/firebase/config';

export function PublicApiDocsPage() {
  const apiBase = getPublicApiBaseUrl();

  return (
    <div className="space-y-6 text-slate-100">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-sky-300">
          <Code2 className="h-3.5 w-3.5" />
          REST API v1 Reference
        </span>
        <h1 className="font-display text-3xl font-bold text-white">
          JUDGEBOARD Public JSON API
        </h1>
        <p className="text-sm text-slate-300">
          Read-only CORS-enabled endpoints exposing published competition standings without exposing
          private judge identities, emails, or unpublished marks.
        </p>
      </div>

      <Card className="border-slate-800 bg-slate-900 text-slate-100">
        <CardHeader>
          <CardTitle className="text-white">Endpoints</CardTitle>
          <CardDescription className="text-slate-400">Base URL: {apiBase}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
            <p className="break-all font-mono text-xs font-bold text-emerald-400">
              GET {apiBase}/events
            </p>
            <p className="text-slate-300">
              Lists all events whose status is <code>PUBLISHED</code>.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
            <p className="break-all font-mono text-xs font-bold text-emerald-400">
              GET {apiBase}/events/&#123;eventId&#125;/results
            </p>
            <p className="text-slate-300">
              Returns the finalized results for a single published event via Cloud Functions (Blaze
              plan). Returns <code>404</code> for unknown IDs and <code>403</code> for unpublished
              events.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-sky-500/30 bg-sky-950/30 p-4">
            <p className="break-all font-mono text-xs font-bold text-sky-300">
              GET https://firestore.googleapis.com/v1/projects/
              {import.meta.env.VITE_FIREBASE_PROJECT_ID || 'dexus-score'}
              /databases/(default)/documents/events/&#123;eventId&#125;/publicResults
            </p>
            <p className="text-slate-300">
              Spark-plan compatible public JSON endpoint served directly by Cloud Firestore REST
              API. Returns <code>200</code> only when the parent event status is{' '}
              <code>PUBLISHED</code>.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Example Response (200 OK — schemaVersion 1)
            </p>
            <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-sky-300">
{`{
  "schemaVersion": 1,
  "eventId": "python-clash",
  "eventName": "Python Clash",
  "organizer": "DEXUS",
  "resultStatus": "confirmed",
  "exportedAt": "2026-12-18T05:35:18.964Z",
  "competition": {
    "totalTeams": 3,
    "maximumJudgeScore": 100,
    "prizes": { "first": 20, "second": 10, "others": 0 }
  },
  "teams": [
    {
      "teamName": "PHOENIX",
      "teamKey": "phoenix",
      "registration": {
        "collegeName": "ANJAC",
        "department": "M.Sc CS",
        "registrationStatus": "registered"
      },
      "members": [
        { "name": "harish", "email": null, "programme": "M.Sc CS", "role": null }
      ],
      "judging": {
        "judgeScore": 97,
        "maximumJudgeScore": 100,
        "rank": 1,
        "scoringStatus": "completed",
        "detailsAvailable": true,
        "criteriaScores": { "Execution": 50, "Presentation": 47 },
        "completionTimestamp": "2026-12-18T05:22:17.607Z"
      },
      "award": {
        "prizePosition": "first",
        "overallPoints": 20,
        "winnerConfirmed": true,
        "confirmedAt": "2026-12-18T05:26:14.236Z"
      }
    }
  ]
}`}
            </pre>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Security Guarantee: Unpublished events, judge emails, draft scores, and individual
              judge breakdown sheets are never exposed by the public API.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
