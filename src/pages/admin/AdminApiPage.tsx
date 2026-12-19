import { useEffect, useState } from 'react';
import { Check, Code2, Copy, ExternalLink, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getPublicApiBaseUrl } from '@/services/firebase/config';
import { listPublishedEvents } from '@/services/firestore/eventsService';
import { listPublicResults } from '@/services/firestore/judgingService';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import type { CompetitionEvent } from '@/types/domain';
import { buildStandardEventResultPayload } from '@/utils/resultPayload';

export function AdminApiPage() {
  const apiBase = getPublicApiBaseUrl();
  const [publishedEvents, setPublishedEvents] = useState<CompetitionEvent[]>([]);
  const [testEventId, setTestEventId] = useState('');
  const [responseBody, setResponseBody] = useState<string>('');
  const [testing, setTesting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    listPublishedEvents().then((list) => {
      setPublishedEvents(list);
      if (list[0]) setTestEventId(list[0].id);
    });
  }, []);

  const copyValue = async (value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedUrl(value);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopiedUrl(null), 1500);
  };

  const runLiveTest = async (url: string) => {
    setTesting(true);
    try {
      const res = await fetch(url);
      const text = await res.text();
      try {
        setResponseBody(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setResponseBody(text);
      }
    } catch (error) {
      setResponseBody(
        JSON.stringify(
          {
            error: 'Request failed',
            message: error instanceof Error ? error.message : 'Unable to reach API endpoint.',
            note: 'Deploy Firebase Cloud Functions & Hosting rewrites or start the Firebase Emulator Suite.',
          },
          null,
          2,
        ),
      );
    } finally {
      setTesting(false);
    }
  };

  const runStandardPayloadPreview = async (ev: CompetitionEvent) => {
    setTesting(true);
    try {
      if (ev.resultPayload) {
        setResponseBody(JSON.stringify(ev.resultPayload, null, 2));
      } else {
        const [results, teams] = await Promise.all([
          listPublicResults(ev.id),
          listTeamsByEvent(ev.id),
        ]);
        const payload = buildStandardEventResultPayload({ event: ev, results, teams });
        setResponseBody(JSON.stringify(payload, null, 2));
      }
    } finally {
      setTesting(false);
    }
  };

  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'dexus-score';
  const firestoreRestUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/events/${testEventId || '{eventId}'}/publicResults`;
  const eventsUrl = `${apiBase}/events`;
  const resultsUrl = `${apiBase}/events/${testEventId || '{eventId}'}/results`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Public JSON REST API
        </h1>
        <p className="text-sm text-muted-foreground">
          Powered by Firebase Cloud Functions (2nd Gen) &amp; Firebase Hosting rewrites. Exposes
          only published competition results.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Code2 className="h-5 w-5 text-primary" />
            Configured API Base URL
          </CardTitle>
          <CardDescription>
            External websites, digital scoreboards, and partner portals can consume these CORS-enabled
            GET endpoints directly.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input readOnly value={apiBase} className="font-mono text-xs" />
            <Button variant="outline" onClick={() => copyValue(apiBase)}>
              {copiedUrl === apiBase ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              Copy Base URL
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800">
                  GET
                </span>
                <Button size="sm" variant="outline" disabled={testing} onClick={() => runLiveTest(eventsUrl)}>
                  <Play className="h-3.5 w-3.5" />
                  Test Endpoint
                </Button>
              </div>
              <p className="font-mono text-xs font-semibold text-slate-900 break-all">{eventsUrl}</p>
              <p className="text-xs text-muted-foreground">
                Returns all PUBLISHED events and their summary metadata. Draft, active, and closed
                events are omitted.
              </p>
            </div>

            <div className="rounded-xl border p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800">
                  GET
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={testing || !testEventId}
                  onClick={() => runLiveTest(resultsUrl)}
                >
                  <Play className="h-3.5 w-3.5" />
                  Test Endpoint
                </Button>
              </div>
              <p className="font-mono text-xs font-semibold text-slate-900 break-all">{resultsUrl}</p>
              <div className="flex items-center gap-2 pt-1">
                <Input
                  placeholder="Enter published eventId"
                  className="h-8 font-mono text-xs"
                  value={testEventId}
                  onChange={(e) => setTestEventId(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-900">
                Spark-Plan Compatible Firestore Public REST Endpoint (GET)
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={testing || !testEventId}
                onClick={() => runLiveTest(firestoreRestUrl)}
              >
                <Play className="h-3.5 w-3.5" />
                Test Spark REST
              </Button>
            </div>
            <p className="font-mono text-xs text-sky-950 break-all">{firestoreRestUrl}</p>
            <p className="text-xs text-sky-800">
              Works immediately on the Firebase Spark (free) plan for any PUBLISHED event because{' '}
              <code>firestore.rules</code> allows public reads only after publication.
            </p>
          </div>

          {publishedEvents.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">
                Published Events — Click to preview standardized <code>schemaVersion: 1</code> JSON
                result payload:
              </p>
              <div className="flex flex-wrap gap-2">
                {publishedEvents.map((e) => (
                  <Button
                    key={e.id}
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setTestEventId(e.externalEventId || e.id);
                      void runStandardPayloadPreview(e);
                    }}
                  >
                    {e.name} ({e.externalEventId || e.id})
                  </Button>
                ))}
              </div>
            </div>
          )}

          {responseBody && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Live API Response
              </p>
              <pre className="max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-sky-300">
                {responseBody}
              </pre>
            </div>
          )}

          <div className="pt-2">
            <Button variant="link" className="px-0" asChild>
              <a href="/api-docs" target="_blank" rel="noreferrer">
                Open Public API Documentation Page <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
