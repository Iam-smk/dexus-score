import { useEffect, useState } from 'react';
import { Check, Code2, Copy, Download, ExternalLink, FileJson, Play } from 'lucide-react';
import { toast } from 'sonner';
import { EventStatusBadge } from '@/components/shared/StatusBadge';
import { ExportResultJsonDialog } from '@/components/admin/ExportResultJsonDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getPublicApiBaseUrl } from '@/services/firebase/config';
import { listAllEvents } from '@/services/firestore/eventsService';
import {
  listAllJudgeSubmissionsForEvent,
  listPublicResults,
} from '@/services/firestore/judgingService';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import type { CompetitionEvent, StandardEventResultPayload } from '@/types/domain';
import { buildStandardEventResultPayload } from '@/utils/resultPayload';
import { aggregateEventResults } from '@/utils/scoring';

export function AdminApiPage() {
  const apiBase = getPublicApiBaseUrl();
  const [allEvents, setAllEvents] = useState<CompetitionEvent[]>([]);
  const [testEventId, setTestEventId] = useState('');
  const [responseBody, setResponseBody] = useState<string>('');
  const [testing, setTesting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [exportPayload, setExportPayload] = useState<StandardEventResultPayload | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  useEffect(() => {
    listAllEvents().then((list) => {
      setAllEvents(list);
      const firstPub = list.find((e) => e.status === 'PUBLISHED') ?? list[0];
      if (firstPub) setTestEventId(firstPub.externalEventId || firstPub.id);
    });
  }, []);

  const publishedEvents = allEvents.filter((e) => e.status === 'PUBLISHED');

  const copyValue = async (value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedUrl(value);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopiedUrl(null), 1500);
  };

  const buildPayloadForEvent = async (
    ev: CompetitionEvent,
  ): Promise<StandardEventResultPayload> => {
    const teams = await listTeamsByEvent(ev.id);
    if (ev.status === 'PUBLISHED') {
      const results = await listPublicResults(ev.id);
      if (results.length > 0) {
        return buildStandardEventResultPayload({
          event: ev,
          results,
          teams,
          includeStoredEmails: true,
        });
      }
      if (ev.resultPayload) {
        return ev.resultPayload;
      }
    }

    const submissions = await listAllJudgeSubmissionsForEvent(ev.id);
    const agg = aggregateEventResults({
      teams,
      criteria: ev.criteria,
      assignedJudgeUids: ev.judgeUids,
      submissions,
      tieResolution: ev.tieResolution,
    });
    return buildStandardEventResultPayload({
      event: ev,
      results: agg.results,
      teams,
      includeStoredEmails: true,
    });
  };

  const handleDownloadEventJson = async (ev: CompetitionEvent) => {
    setTesting(true);
    try {
      const payload = await buildPayloadForEvent(ev);
      setExportPayload(payload);
      setExportDialogOpen(true);
      setTestEventId(payload.eventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to prepare result JSON.');
    } finally {
      setTesting(false);
    }
  };

  const handlePreviewEventJson = async (ev: CompetitionEvent) => {
    setTesting(true);
    try {
      const payload = await buildPayloadForEvent(ev);
      setResponseBody(JSON.stringify(payload, null, 2));
      setExportPayload(payload);
      setTestEventId(payload.eventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to build JSON preview.');
    } finally {
      setTesting(false);
    }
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

  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'dexus-score';
  const firestoreRestUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/events/${testEventId || '{eventId}'}/publicResults`;
  const eventsUrl = `${apiBase}/events`;
  const resultsUrl = `${apiBase}/events/${testEventId || '{eventId}'}/results`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Public JSON REST API &amp; Result Exports
        </h1>
        <p className="text-sm text-muted-foreground">
          Download standardized <code>schemaVersion: 1</code> JSON result files for any event or
          connect external applications via Firebase endpoints.
        </p>
      </div>

      {/* Direct JSON File Export Card */}
      <Card className="border-primary/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-primary" />
            Export Event Results as JSON File
          </CardTitle>
          <CardDescription>
            Download a ready-to-import <code>schemaVersion: 1</code> JSON result file for your main
            application (works immediately on the Spark plan).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {allEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No events created yet. Create or import an event first.
            </p>
          ) : (
            <div className="space-y-3">
              {allEvents.map((ev) => {
                const slug = ev.externalEventId || ev.id;
                return (
                  <div
                    key={ev.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border bg-slate-50/70 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-base font-bold text-slate-900">
                          {ev.name}
                        </span>
                        <EventStatusBadge status={ev.status} />
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">
                        eventId: {slug} • {ev.maxTotalMarks} max marks
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={testing}
                        onClick={() => void handlePreviewEventJson(ev)}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Preview JSON
                      </Button>
                      <Button
                        size="sm"
                        disabled={testing}
                        onClick={() => void handleDownloadEventJson(ev)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Result JSON
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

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
            <p className="text-xs text-muted-foreground">
              Published events available:{' '}
              {publishedEvents.map((e) => `${e.name} (${e.externalEventId || e.id})`).join(', ')}
            </p>
          )}

          {responseBody && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  JSON Preview
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => copyValue(responseBody)}>
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (exportPayload) {
                        setExportDialogOpen(true);
                      } else {
                        try {
                          const parsed = JSON.parse(responseBody) as StandardEventResultPayload;
                          setExportPayload(parsed);
                          setExportDialogOpen(true);
                        } catch {
                          toast.error('Preview is not a valid result JSON object.');
                        }
                      }
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download JSON
                  </Button>
                </div>
              </div>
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

      <ExportResultJsonDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        basePayload={exportPayload}
        onExported={(formatted) => setResponseBody(formatted)}
      />
    </div>
  );
}
