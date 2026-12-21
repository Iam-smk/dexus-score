import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  FileJson,
  History,
  Loader2,
  Printer,
  Scale,
  Send,
  Trash2,
  Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
import { EventStatusBadge, JudgeSubmissionBadge } from '@/components/shared/StatusBadge';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { ExportResultJsonDialog } from '@/components/admin/ExportResultJsonDialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { exportResultsToCsv, formatDateTime } from '@/lib/utils';
import { tieResolutionSchema } from '@/schemas/validation';
import { deleteEvent, listAllEvents, listAuditLogs } from '@/services/firestore/eventsService';
import {
  listAllJudgeSubmissionsForEvent,
  listPublicResults,
  publishEventResultsViaBackend,
} from '@/services/firestore/judgingService';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import { listAllUsers } from '@/services/firestore/usersService';
import type {
  AuditLogEntry,
  CompetitionEvent,
  JudgeFullScoresheet,
  PublicResultEntry,
  StandardEventResultPayload,
  TeamEntry,
  TieResolution,
  UserProfile,
} from '@/types/domain';
import { buildStandardEventResultPayload } from '@/utils/resultPayload';
import { aggregateEventResults } from '@/utils/scoring';

export function AdminResultsPage() {
  const { eventId: routeEventId } = useParams();
  const navigate = useNavigate();

  const [events, setEvents] = useState<CompetitionEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState(routeEventId ?? '');
  const [teams, setTeams] = useState<TeamEntry[]>([]);
  const [submissions, setSubmissions] = useState<JudgeFullScoresheet[]>([]);
  const [publishedResults, setPublishedResults] = useState<PublicResultEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [tieWinnerId, setTieWinnerId] = useState('');
  const [tieRunnerUpId, setTieRunnerUpId] = useState('');
  const [tieReason, setTieReason] = useState('');
  const [localTieResolution, setLocalTieResolution] = useState<TieResolution | null>(null);

  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [overrideIncomplete, setOverrideIncomplete] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exportPayload, setExportPayload] = useState<StandardEventResultPayload | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const loadEventBundle = async (evId: string, evObj?: CompetitionEvent) => {
    if (!evId) return;
    const [teamList, subList, logs, pubRows] = await Promise.all([
      listTeamsByEvent(evId),
      listAllJudgeSubmissionsForEvent(evId),
      listAuditLogs(evId),
      evObj?.status === 'PUBLISHED' ? listPublicResults(evId) : Promise.resolve([]),
    ]);
    setTeams(teamList);
    setSubmissions(subList);
    setAuditLogs(logs);
    setPublishedResults(pubRows);
    setLocalTieResolution(evObj?.tieResolution ?? null);
  };

  useEffect(() => {
    (async () => {
      const [evList, userList] = await Promise.all([listAllEvents(), listAllUsers()]);
      setEvents(evList);
      setUsers(userList);
      const targetId = routeEventId || evList[0]?.id || '';
      setSelectedEventId(targetId);
      const targetEv = evList.find((e) => e.id === targetId);
      if (targetId) {
        await loadEventBundle(targetId, targetEv);
      }
      setLoading(false);
    })();
  }, [routeEventId]);

  const selectedEvent = events.find((e) => e.id === selectedEventId);
  const userByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const aggregation = useMemo(() => {
    if (!selectedEvent) return null;
    return aggregateEventResults({
      teams,
      criteria: selectedEvent.criteria,
      assignedJudgeUids: selectedEvent.judgeUids,
      submissions,
      tieResolution: localTieResolution ?? selectedEvent.tieResolution,
    });
  }, [selectedEvent, teams, submissions, localTieResolution]);

  const displayResults =
    selectedEvent?.status === 'PUBLISHED' && publishedResults.length > 0
      ? publishedResults
      : aggregation?.results ?? [];

  const handleApplyTieResolution = () => {
    const parsed = tieResolutionSchema.safeParse({
      winnerEntryId: tieWinnerId,
      runnerUpEntryId: tieRunnerUpId,
      reason: tieReason,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Invalid tie resolution input.');
      return;
    }

    setLocalTieResolution({
      resolvedByUid: 'pending-publish',
      resolvedAt: new Date().toISOString(),
      winnerEntryId: parsed.data.winnerEntryId,
      runnerUpEntryId: parsed.data.runnerUpEntryId,
      reason: parsed.data.reason,
    });
    toast.success('Tie resolution applied to preview. Click Publish Results to finalize.');
  };

  const handlePublish = async () => {
    if (!selectedEvent || !aggregation) return;

    if (aggregation.hasUnresolvedTie) {
      toast.error('Resolve the unresolved podium tie before publishing.');
      return;
    }

    if (aggregation.missingJudgeUids.length > 0) {
      if (!overrideIncomplete || overrideReason.trim().length < 10) {
        toast.error(
          'Not all assigned judges have submitted. Check override and enter a detailed reason (min 10 chars).',
        );
        return;
      }
    }

    setPublishing(true);
    try {
      const effectiveTie = localTieResolution ?? selectedEvent.tieResolution;
      await publishEventResultsViaBackend({
        eventId: selectedEvent.id,
        overrideIncomplete: aggregation.missingJudgeUids.length > 0 ? overrideIncomplete : false,
        overrideReason:
          aggregation.missingJudgeUids.length > 0 ? overrideReason.trim() : undefined,
        tieResolution: effectiveTie
          ? {
              winnerEntryId: effectiveTie.winnerEntryId,
              runnerUpEntryId: effectiveTie.runnerUpEntryId,
              reason: effectiveTie.reason,
            }
          : null,
      });

      toast.success('Final results published! Public REST API is now live for this event.');
      setPublishDialogOpen(false);
      const refreshedEvents = await listAllEvents();
      setEvents(refreshedEvents);
      const updatedEv = refreshedEvents.find((e) => e.id === selectedEvent.id);
      await loadEventBundle(selectedEvent.id, updatedEv);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to publish results.');
    } finally {
      setPublishing(false);
    }
  };

  const handleExportJson = () => {
    if (!selectedEvent) return;
    const payload = buildStandardEventResultPayload({
      event: selectedEvent,
      results: displayResults,
      teams,
      includeStoredEmails: true,
    });
    setExportPayload(payload);
    setExportDialogOpen(true);
  };

  const handleDeleteSelectedEvent = async () => {
    if (!selectedEvent) return;
    setDeleting(true);
    try {
      await deleteEvent(selectedEvent.id);
      toast.success(`Deleted event "${selectedEvent.name}".`);
      setDeleteDialogOpen(false);
      const refreshed = await listAllEvents();
      setEvents(refreshed);
      const nextEv = refreshed[0];
      setSelectedEventId(nextEv?.id ?? '');
      if (nextEv) {
        navigate(`/admin/results/${nextEv.id}`);
        await loadEventBundle(nextEv.id, nextEv);
      } else {
        setTeams([]);
        setSubmissions([]);
        setPublishedResults([]);
        setAuditLogs([]);
        navigate('/admin/results');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete event.');
    } finally {
      setDeleting(false);
    }
  };

  const winner = displayResults.find((r) => r.isWinner);
  const runnerUp = displayResults.find((r) => r.isRunnerUp);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between no-print">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Results Review &amp; Publication
          </h1>
          <p className="text-sm text-muted-foreground">
            Inspect judge submissions, resolve ties, and publish verified results to the public API.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedEvent || displayResults.length === 0}
            onClick={() => selectedEvent && exportResultsToCsv(selectedEvent.name, displayResults)}
          >
            <Download className="h-4 w-4" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedEvent || displayResults.length === 0}
            onClick={handleExportJson}
          >
            <FileJson className="h-4 w-4" />
            Export JSON
          </Button>
          {selectedEvent && selectedEvent.status !== 'DRAFT' && (
            <Button
              variant="success"
              disabled={
                !aggregation ||
                aggregation.submittedJudges === 0 ||
                aggregation.hasUnresolvedTie
              }
              onClick={() => setPublishDialogOpen(true)}
            >
              <Send className="h-4 w-4" />
              {selectedEvent.status === 'PUBLISHED' ? 'Republish Results' : 'Publish Final Results'}
            </Button>
          )}
          {selectedEvent && (
            <Button
              variant="outline"
              size="sm"
              className="border-destructive/30 text-destructive hover:bg-destructive/10"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              Delete Event
            </Button>
          )}
        </div>
      </div>

      {/* Event selector */}
      <Card className="no-print">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full space-y-1.5 sm:max-w-md">
            <Label>Select Event</Label>
            <Select
              value={selectedEventId}
              onValueChange={async (val) => {
                setSelectedEventId(val);
                navigate(`/admin/results/${val}`);
                const ev = events.find((e) => e.id === val);
                await loadEventBundle(val, ev);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={loading ? 'Loading...' : 'Select event'} />
              </SelectTrigger>
              <SelectContent>
                {events.map((ev) => (
                  <SelectItem key={ev.id} value={ev.id}>
                    {ev.name} ({ev.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedEvent && aggregation && (
            <div className="flex flex-wrap items-center gap-3">
              <EventStatusBadge status={selectedEvent.status} />
              <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                Submissions: {aggregation.submittedJudges} / {aggregation.assignedJudges} Judges
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedEvent && aggregation && (
        <>
          {/* Completeness & Tie Warning Banners */}
          {aggregation.missingJudgeUids.length > 0 && selectedEvent.status !== 'PUBLISHED' && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 no-print">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  Waiting on {aggregation.missingJudgeUids.length} assigned judge(s)
                </p>
                <p className="text-amber-800">
                  By default, all assigned judges must submit before publishing. Missing:{' '}
                  {aggregation.missingJudgeUids
                    .map((uid) => userByUid.get(uid)?.displayName || uid)
                    .join(', ')}
                  .
                </p>
              </div>
            </div>
          )}

          {aggregation.hasUnresolvedTie && (
            <Card className="border-rose-300 bg-rose-50/70 no-print">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-rose-900">
                  <Scale className="h-5 w-5 text-rose-700" />
                  Unresolved Tie Detected — Administrative Resolution Required
                </CardTitle>
                <CardDescription className="text-rose-800">
                  Multiple teams are tied on Ranking Points, 1st-Place Votes, and Average Score.
                  Select the official Winner and Runner-up with a mandatory audit explanation.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Official Winner (1st Place)</Label>
                  <Select value={tieWinnerId} onValueChange={setTieWinnerId}>
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder="Choose Winner" />
                    </SelectTrigger>
                    <SelectContent>
                      {teams.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.teamName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Official Runner-up (2nd Place)</Label>
                  <Select value={tieRunnerUpId} onValueChange={setTieRunnerUpId}>
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder="Choose Runner-up" />
                    </SelectTrigger>
                    <SelectContent>
                      {teams.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.teamName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Tie-Break Explanation *</Label>
                  <Textarea
                    className="bg-white"
                    placeholder="Document the jury consensus or criteria tie-break rationale..."
                    value={tieReason}
                    onChange={(e) => setTieReason(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-2 flex justify-end">
                  <Button variant="destructive" onClick={handleApplyTieResolution}>
                    Apply Tie Resolution
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Winner & Runner-up Podium */}
          {(winner || runnerUp) && (
            <div className="grid gap-4 md:grid-cols-2">
              {winner && (
                <Card className="border-amber-300 bg-gradient-to-br from-amber-50 via-white to-amber-100/50 print-container">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-900">
                        <Trophy className="h-3.5 w-3.5 text-amber-600" />
                        Winner • 1st Place
                      </span>
                      <span className="font-mono text-sm font-bold text-amber-800">
                        {winner.rankingPoints} Rank Pts
                      </span>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      <TeamLogo teamName={winner.teamName} size={52} glow />
                      <div>
                        <h2 className="font-display text-2xl font-bold text-slate-900">
                          {winner.teamName}
                        </h2>
                        <p className="mt-0.5 text-sm text-slate-600">
                          Participants: {winner.participants.join(', ')}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 font-mono text-lg font-bold text-slate-900">
                      Average Score: {winner.averageScore} / {winner.maxPossibleScore} (
                      {winner.percentage}%)
                    </p>
                  </CardContent>
                </Card>
              )}

              {runnerUp && (
                <Card className="border-slate-300 bg-gradient-to-br from-slate-50 via-white to-slate-100 print-container">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 px-3 py-1 text-xs font-bold uppercase tracking-wider text-slate-800">
                        <Award className="h-3.5 w-3.5 text-slate-600" />
                        Runner-up • 2nd Place
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-700">
                        {runnerUp.rankingPoints} Rank Pts
                      </span>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      <TeamLogo teamName={runnerUp.teamName} size={52} glow />
                      <div>
                        <h2 className="font-display text-2xl font-bold text-slate-900">
                          {runnerUp.teamName}
                        </h2>
                        <p className="mt-0.5 text-sm text-slate-600">
                          Participants: {runnerUp.participants.join(', ')}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 font-mono text-lg font-bold text-slate-900">
                      Average Score: {runnerUp.averageScore} / {runnerUp.maxPossibleScore} (
                      {runnerUp.percentage}%)
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          <Tabs defaultValue="standings">
            <TabsList className="no-print">
              <TabsTrigger value="standings">Aggregated Standings</TabsTrigger>
              <TabsTrigger value="judges">Individual Judge Submissions</TabsTrigger>
              <TabsTrigger value="audit">Audit Log ({auditLogs.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="standings">
              <Card className="print-container">
                <CardHeader>
                  <CardTitle>
                    {selectedEvent.name} — Standings Table
                  </CardTitle>
                  <CardDescription>
                    Ranked by Ranking Points (1st=2, 2nd=1), then 1st-Place Votes, then Average
                    Score.
                    {selectedEvent.publishedAt &&
                      ` Published: ${formatDateTime(selectedEvent.publishedAt)}`}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          <th className="py-3 pr-4">Rank</th>
                          <th className="py-3 pr-4">Team</th>
                          <th className="py-3 pr-4">Participants</th>
                          <th className="py-3 pr-4">Average Score</th>
                          <th className="py-3 pr-4">1st Votes</th>
                          <th className="py-3 pr-4">2nd Votes</th>
                          <th className="py-3 pr-4">Rank Points</th>
                          <th className="py-3">Award</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {displayResults.map((row) => (
                          <tr key={row.entryId}>
                            <td className="py-3.5 pr-4 font-display text-base font-bold">
                              #{row.rank}
                            </td>
                            <td className="py-3.5 pr-4 font-semibold text-slate-900">
                              <div className="flex items-center gap-2.5">
                                <TeamLogo teamName={row.teamName} size={32} />
                                <div>
                                  <span>{row.teamName}</span>
                                  {row.tieBreakNote && (
                                    <p className="text-xs font-normal text-amber-700">
                                      {row.tieBreakNote}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 pr-4 text-slate-600">
                              {row.participants.join(', ')}
                            </td>
                            <td className="py-3.5 pr-4 font-mono font-semibold">
                              {row.averageScore} / {row.maxPossibleScore}
                            </td>
                            <td className="py-3.5 pr-4 font-mono">{row.firstPlaceVotes}</td>
                            <td className="py-3.5 pr-4 font-mono">{row.secondPlaceVotes}</td>
                            <td className="py-3.5 pr-4 font-mono font-bold text-primary">
                              {row.rankingPoints}
                            </td>
                            <td className="py-3.5 font-semibold">
                              {row.award === 'winner'
                                ? 'Winner'
                                : row.award === 'runner_up'
                                  ? 'Runner-up'
                                  : 'Participant'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="judges">
              <div className="grid gap-4 md:grid-cols-2">
                {selectedEvent.judgeUids.map((judgeUid) => {
                  const judge = userByUid.get(judgeUid);
                  const bundle = submissions.find((s) => s.submission.judgeUid === judgeUid);
                  const status = bundle?.submission.status ?? 'NOT_STARTED';
                  const firstTeam = bundle?.submission.firstPlaceEntryId
                    ? teamById.get(bundle.submission.firstPlaceEntryId)?.teamName
                    : '—';
                  const secondTeam = bundle?.submission.secondPlaceEntryId
                    ? teamById.get(bundle.submission.secondPlaceEntryId)?.teamName
                    : '—';

                  return (
                    <Card key={judgeUid}>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-base">
                            {judge?.displayName || judgeUid}
                          </CardTitle>
                          <JudgeSubmissionBadge status={status} />
                        </div>
                        <CardDescription>{judge?.email}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3 text-sm">
                        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
                          <div>
                            <span className="text-xs text-muted-foreground">1st Place Pick</span>
                            <p className="font-semibold text-slate-900">{firstTeam}</p>
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">2nd Place Pick</span>
                            <p className="font-semibold text-slate-900">{secondTeam}</p>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {teams.map((t) => {
                            const rec = bundle?.scoresByEntry[t.id];
                            return (
                              <div
                                key={t.id}
                                className="flex items-center justify-between border-b pb-1 text-xs last:border-none"
                              >
                                <span className="font-medium">{t.teamName}</span>
                                <span className="font-mono font-semibold">
                                  {rec ? `${rec.totalScore} / ${selectedEvent.maxTotalMarks}` : '—'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </TabsContent>

            <TabsContent value="audit">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <History className="h-5 w-5" />
                    Immutable Event Audit Trail
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col justify-between gap-1 rounded-lg border p-3 text-xs sm:flex-row sm:items-center"
                    >
                      <div>
                        <span className="font-mono font-bold text-primary">{log.action}</span>
                        <span className="ml-2 text-muted-foreground">
                          by {log.actorEmail || log.actorUid}
                        </span>
                      </div>
                      <span className="text-muted-foreground">{formatDateTime(log.timestamp)}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}

      {/* Publish Confirmation Dialog */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Publish Final Results
            </DialogTitle>
            <DialogDescription>
              Publishing freezes standings and exposes final results on the public results page and
              JSON REST API.
            </DialogDescription>
          </DialogHeader>

          {aggregation && aggregation.missingJudgeUids.length > 0 && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
              <label className="flex items-start gap-2 font-semibold text-amber-900">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={overrideIncomplete}
                  onChange={(e) => setOverrideIncomplete(e.target.checked)}
                />
                <span>
                  Override incomplete judge submissions ({aggregation.missingJudgeUids.length}{' '}
                  missing)
                </span>
              </label>
              <Textarea
                className="bg-white"
                placeholder="Mandatory audit reason for publishing without all assigned judges (min 10 chars)..."
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="success" disabled={publishing} onClick={handlePublish}>
              {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm &amp; Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete event &quot;{selectedEvent?.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the event ({selectedEvent?.status}), its teams, judge
              scoresheets, and published results. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              disabled={deleting}
              onClick={handleDeleteSelectedEvent}
            >
              {deleting ? 'Deleting...' : 'Delete Event'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ExportResultJsonDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        basePayload={exportPayload}
      />
    </div>
  );
}
