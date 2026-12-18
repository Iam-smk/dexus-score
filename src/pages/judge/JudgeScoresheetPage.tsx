import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  Lock,
  Medal,
  Send,
  Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
import { EventStatusBadge, JudgeSubmissionBadge } from '@/components/shared/StatusBadge';
import { TeamLogo } from '@/components/shared/TeamLogo';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/auth-context';
import { formatDateTime } from '@/lib/utils';
import { validateCriterionScore } from '@/schemas/validation';
import { getEventById } from '@/services/firestore/eventsService';
import {
  getJudgeFullScoresheet,
  saveJudgeDraftScoresheet,
  submitJudgeScoresViaBackend,
} from '@/services/firestore/judgingService';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import type { CompetitionEvent, JudgeSubmission, TeamEntry } from '@/types/domain';
import {
  calculateMaxTotalMarks,
  calculateTeamTotalScore,
  isTeamScoreComplete,
  validateScoresheetForSubmission,
} from '@/utils/scoring';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function JudgeScoresheetPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState<CompetitionEvent | null>(null);
  const [teams, setTeams] = useState<TeamEntry[]>([]);
  const [submission, setSubmission] = useState<JudgeSubmission | null>(null);
  const [scoresByEntry, setScoresByEntry] = useState<Record<string, Record<string, number>>>({});
  const [rawInputs, setRawInputs] = useState<Record<string, Record<string, string>>>({});
  const [firstPlaceEntryId, setFirstPlaceEntryId] = useState<string>('');
  const [secondPlaceEntryId, setSecondPlaceEntryId] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isHydratedRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);

  const judgeUid = profile?.uid;
  const judgeName = profile?.displayName ?? 'Judge';

  useEffect(() => {
    if (!eventId || !judgeUid) return;
    let active = true;

    (async () => {
      try {
        const ev = await getEventById(eventId);
        if (!active) return;

        if (!ev || !ev.judgeUids.includes(judgeUid)) {
          setAccessDenied(true);
          setLoading(false);
          return;
        }

        const [teamList, fullSheet] = await Promise.all([
          listTeamsByEvent(eventId),
          getJudgeFullScoresheet(eventId, judgeUid),
        ]);
        if (!active) return;

        const initialScores: Record<string, Record<string, number>> = {};
        const initialRaw: Record<string, Record<string, string>> = {};

        for (const team of teamList) {
          const existing = fullSheet.scoresByEntry[team.id]?.criterionScores ?? {};
          initialScores[team.id] = { ...existing };
          initialRaw[team.id] = {};
          for (const crit of ev.criteria) {
            if (typeof existing[crit.id] === 'number') {
              initialRaw[team.id][crit.id] = String(existing[crit.id]);
            } else {
              initialRaw[team.id][crit.id] = '';
            }
          }
        }

        setEvent(ev);
        setTeams(teamList);
        setSubmission(fullSheet.submission);
        setScoresByEntry(initialScores);
        setRawInputs(initialRaw);
        setFirstPlaceEntryId(fullSheet.submission.firstPlaceEntryId ?? '');
        setSecondPlaceEntryId(fullSheet.submission.secondPlaceEntryId ?? '');
        setLastSavedAt(fullSheet.submission.updatedAt);

        setTimeout(() => {
          isHydratedRef.current = true;
        }, 50);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Unable to load scoresheet.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [eventId, judgeUid]);

  const isLocked =
    submission?.status === 'SUBMITTED' || (event ? event.status !== 'ACTIVE' : true);

  // Debounced auto-save for unfinished drafts
  useEffect(() => {
    if (!isHydratedRef.current || !event || !judgeUid || isLocked) return;

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    setSaveState('saving');
    autoSaveTimerRef.current = window.setTimeout(async () => {
      try {
        await saveJudgeDraftScoresheet({
          eventId: event.id,
          judgeUid,
          judgeName,
          criteria: event.criteria,
          scoresByEntry,
          firstPlaceEntryId: firstPlaceEntryId || null,
          secondPlaceEntryId: secondPlaceEntryId || null,
          hasExistingStartedAt: Boolean(submission?.startedAt),
        });
        setSaveState('saved');
        setLastSavedAt(new Date().toISOString());
        setSubmission((prev) =>
          prev
            ? {
                ...prev,
                status: prev.status === 'NOT_STARTED' ? 'IN_PROGRESS' : prev.status,
                startedAt: prev.startedAt ?? new Date().toISOString(),
              }
            : prev,
        );
      } catch {
        setSaveState('error');
      }
    }, 1000);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [scoresByEntry, firstPlaceEntryId, secondPlaceEntryId, event, judgeUid, judgeName, isLocked, submission?.startedAt]);

  const maxTotalMarks = useMemo(
    () => (event ? calculateMaxTotalMarks(event.criteria) : 0),
    [event],
  );

  const handleScoreInputChange = (
    entryId: string,
    criterionId: string,
    maxMarks: number,
    rawValue: string,
  ) => {
    if (isLocked) return;

    setRawInputs((prev) => ({
      ...prev,
      [entryId]: {
        ...(prev[entryId] ?? {}),
        [criterionId]: rawValue,
      },
    }));

    if (rawValue.trim() === '') {
      setScoresByEntry((prev) => {
        const copy = { ...(prev[entryId] ?? {}) };
        delete copy[criterionId];
        return { ...prev, [entryId]: copy };
      });
      return;
    }

    const parsed = Number(rawValue);
    if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
      setScoresByEntry((prev) => ({
        ...prev,
        [entryId]: {
          ...(prev[entryId] ?? {}),
          [criterionId]: Number.NaN,
        },
      }));
      return;
    }

    setScoresByEntry((prev) => ({
      ...prev,
      [entryId]: {
        ...(prev[entryId] ?? {}),
        [criterionId]: parsed,
      },
    }));

    if (parsed < 0 || parsed > maxMarks) {
      // Keep value in state so validation flags the exact field error inline
      return;
    }
  };

  const completedTeamsCount = useMemo(() => {
    if (!event) return 0;
    return teams.filter((team) =>
      isTeamScoreComplete(scoresByEntry[team.id], event.criteria),
    ).length;
  }, [teams, scoresByEntry, event]);

  const validation = useMemo(() => {
    if (!event) return { valid: false, errors: ['Loading event...'] };
    const wrapped: Record<string, { criterionScores: Record<string, number> }> = {};
    for (const t of teams) {
      wrapped[t.id] = { criterionScores: scoresByEntry[t.id] ?? {} };
    }
    return validateScoresheetForSubmission({
      teams,
      criteria: event.criteria,
      scoresByEntry: wrapped,
      firstPlaceEntryId: firstPlaceEntryId || null,
      secondPlaceEntryId: secondPlaceEntryId || null,
    });
  }, [event, teams, scoresByEntry, firstPlaceEntryId, secondPlaceEntryId]);

  const handleOpenConfirm = () => {
    if (!validation.valid) {
      toast.error(validation.errors[0] ?? 'Complete all team scores and rankings first.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleFinalSubmit = async () => {
    if (!event || !validation.valid) return;
    setSubmitting(true);
    try {
      await submitJudgeScoresViaBackend({
        eventId: event.id,
        firstPlaceEntryId,
        secondPlaceEntryId,
        scoresByEntry,
      });
      toast.success('Final scoresheet submitted and locked.');
      setConfirmOpen(false);
      setSubmission((prev) =>
        prev
          ? {
              ...prev,
              status: 'SUBMITTED',
              firstPlaceEntryId,
              secondPlaceEntryId,
              submittedAt: new Date().toISOString(),
            }
          : prev,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to submit final scoresheet.');
    } finally {
      setSubmitting(false);
    }
  };

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (accessDenied || !event) {
    return (
      <Card className="border-destructive/30">
        <CardContent className="py-12 text-center space-y-3">
          <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="font-display text-xl font-bold">Access Restricted</h2>
          <p className="text-sm text-muted-foreground">
            You are not assigned to judge this event, or the event does not exist.
          </p>
          <Button variant="outline" onClick={() => navigate('/judge')}>
            Return to Assigned Events
          </Button>
        </CardContent>
      </Card>
    );
  }

  const progressPercentage =
    teams.length > 0 ? Math.round((completedTeamsCount / teams.length) * 100) : 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/judge">
            <ArrowLeft className="h-4 w-4" />
            Back to Events
          </Link>
        </Button>

        <div className="flex items-center gap-2 text-xs font-medium">
          {submission?.status === 'SUBMITTED' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
              <Lock className="h-3.5 w-3.5" />
              Submitted &amp; Locked
            </span>
          ) : saveState === 'saving' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-amber-800">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Saving draft...
            </span>
          ) : saveState === 'error' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-rose-800">
              <CloudOff className="h-3.5 w-3.5" />
              Auto-save paused
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200/80 px-3 py-1 text-slate-700">
              <Cloud className="h-3.5 w-3.5 text-emerald-600" />
              {lastSavedAt ? `Draft saved (${formatDateTime(lastSavedAt)})` : 'Auto-save active'}
            </span>
          )}
        </div>
      </div>

      {/* Event Banner */}
      <Card className="border-indigo-200 bg-white shadow-sm">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <EventStatusBadge status={event.status} />
              {submission && <JudgeSubmissionBadge status={submission.status} />}
            </div>
            <div className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-bold text-white">
              MAX SCORE: {maxTotalMarks} PTS
            </div>
          </div>
          <CardTitle className="pt-2 text-2xl sm:text-3xl">{event.name}</CardTitle>
          <CardDescription>{event.description}</CardDescription>
          {event.instructions && (
            <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/70 p-3.5 text-sm text-indigo-950">
              <strong className="font-semibold">Judging Instructions:</strong> {event.instructions}
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-700">
              Scoring Progress: {completedTeamsCount} of {teams.length} teams scored
            </span>
            <span className="font-mono font-bold text-indigo-600">{progressPercentage}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${progressPercentage}%` }}
            />
          </div>

          {/* Criteria Legend */}
          <div className="flex flex-wrap gap-2 pt-2">
            {event.criteria.map((c) => (
              <span
                key={c.id}
                className="rounded-md border bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                title={c.description}
              >
                {c.name}: <strong className="font-mono">{c.maxMarks}</strong>
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      {submission?.status === 'SUBMITTED' && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <p className="font-semibold">
              Scoresheet submitted on {formatDateTime(submission.submittedAt)}
            </p>
            <p className="text-emerald-800">
              Your scores and 1st/2nd place rankings are permanently locked. Contact an event
              administrator if an official reopening is required.
            </p>
          </div>
        </div>
      )}

      {event.status !== 'ACTIVE' && submission?.status !== 'SUBMITTED' && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Judging is currently {event.status}</p>
            <p className="text-amber-800">
              Scores can only be edited and submitted when the administrator sets the event status
              to ACTIVE.
            </p>
          </div>
        </div>
      )}

      {/* DESKTOP MATRIX TABLE */}
      <Card className="hidden md:block overflow-hidden">
        <CardHeader className="border-b bg-slate-50/70">
          <CardTitle className="text-lg">Team Scoring Matrix</CardTitle>
          <CardDescription>
            Enter marks for every team across each criterion. Totals calculate automatically.
          </CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <th className="p-4 min-w-[210px]">Team &amp; Participants</th>
                {event.criteria.map((c) => (
                  <th key={c.id} className="p-4 min-w-[130px]">
                    <div>{c.name}</div>
                    <div className="font-mono text-[11px] font-bold text-indigo-600">
                      Max: {c.maxMarks}
                    </div>
                  </th>
                ))}
                <th className="p-4 text-right min-w-[120px]">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {teams.map((team) => {
                const teamScores = scoresByEntry[team.id] ?? {};
                const complete = isTeamScoreComplete(teamScores, event.criteria);
                const total = calculateTeamTotalScore(teamScores, event.criteria);

                return (
                  <tr key={team.id} className="hover:bg-indigo-50/30">
                    <td className="p-4 align-top">
                      <div className="flex items-start gap-3">
                        <TeamLogo teamName={team.teamName} size={38} />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-slate-900">
                              {team.teamName}
                            </span>
                            {complete && (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                            )}
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {team.participants.join(', ')}
                          </p>
                        </div>
                      </div>
                    </td>

                    {event.criteria.map((crit) => {
                      const raw = rawInputs[team.id]?.[crit.id] ?? '';
                      const num = teamScores[crit.id];
                      const err =
                        raw !== '' ? validateCriterionScore(num, crit.maxMarks) : null;

                      return (
                        <td key={crit.id} className="p-4 align-top">
                          <div className="space-y-1">
                            <div className="relative">
                              <Input
                                type="number"
                                min={0}
                                max={crit.maxMarks}
                                step="any"
                                disabled={isLocked}
                                value={raw}
                                onChange={(e) =>
                                  handleScoreInputChange(
                                    team.id,
                                    crit.id,
                                    crit.maxMarks,
                                    e.target.value,
                                  )
                                }
                                placeholder="0"
                                className={`pr-11 font-mono font-semibold ${
                                  err ? 'border-destructive focus-visible:ring-destructive' : ''
                                }`}
                                aria-label={`${team.teamName} ${crit.name}`}
                              />
                              <span className="pointer-events-none absolute right-2.5 top-2.5 font-mono text-xs text-muted-foreground">
                                /{crit.maxMarks}
                              </span>
                            </div>
                            {err && <p className="text-[11px] font-medium text-destructive">{err}</p>}
                          </div>
                        </td>
                      );
                    })}

                    <td className="p-4 text-right align-top">
                      <div className="font-mono text-base font-bold text-slate-900">
                        {total} <span className="text-xs font-normal text-muted-foreground">/ {maxTotalMarks}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* MOBILE TEAM CARDS */}
      <div className="space-y-4 md:hidden">
        {teams.map((team) => {
          const teamScores = scoresByEntry[team.id] ?? {};
          const complete = isTeamScoreComplete(teamScores, event.criteria);
          const total = calculateTeamTotalScore(teamScores, event.criteria);

          return (
            <Card key={team.id} className={complete ? 'border-emerald-200' : ''}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <TeamLogo teamName={team.teamName} size={42} />
                    <div>
                      <CardTitle className="flex items-center gap-2 text-lg">
                        {team.teamName}
                        {complete && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                      </CardTitle>
                      <CardDescription>Participants: {team.participants.join(', ')}</CardDescription>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-sm font-bold text-white">
                    {total}/{maxTotalMarks}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {event.criteria.map((crit) => {
                  const raw = rawInputs[team.id]?.[crit.id] ?? '';
                  const num = teamScores[crit.id];
                  const err = raw !== '' ? validateCriterionScore(num, crit.maxMarks) : null;

                  return (
                    <div key={crit.id} className="space-y-1 rounded-lg bg-slate-50 p-3">
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-semibold">{crit.name}</Label>
                        <span className="font-mono text-xs font-semibold text-indigo-600">
                          Max {crit.maxMarks}
                        </span>
                      </div>
                      {crit.description && (
                        <p className="text-xs text-muted-foreground">{crit.description}</p>
                      )}
                      <div className="relative pt-1">
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={crit.maxMarks}
                          step="any"
                          disabled={isLocked}
                          value={raw}
                          onChange={(e) =>
                            handleScoreInputChange(
                              team.id,
                              crit.id,
                              crit.maxMarks,
                              e.target.value,
                            )
                          }
                          placeholder="Enter marks"
                          className={`bg-white pr-12 font-mono text-base font-semibold ${
                            err ? 'border-destructive' : ''
                          }`}
                        />
                        <span className="pointer-events-none absolute right-3 top-3.5 font-mono text-xs text-muted-foreground">
                          /{crit.maxMarks}
                        </span>
                      </div>
                      {err && <p className="text-xs font-medium text-destructive">{err}</p>}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* TEAM SCORES SUMMARY */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Score Summary Across Participating Teams</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((team) => {
              const total = calculateTeamTotalScore(scoresByEntry[team.id] ?? {}, event.criteria);
              const complete = isTeamScoreComplete(scoresByEntry[team.id], event.criteria);
              return (
                <div
                  key={team.id}
                  className="flex items-center justify-between rounded-lg border bg-slate-50/70 px-4 py-3"
                >
                  <div className="flex items-center gap-2.5">
                    <TeamLogo teamName={team.teamName} size={32} />
                    <div>
                      <p className="font-semibold text-slate-900">{team.teamName}</p>
                      <p className="text-xs text-muted-foreground">
                        {complete ? 'Complete' : 'Incomplete marks'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-base font-bold text-indigo-700">
                    {total}/{maxTotalMarks}
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* JUDGE'S FINAL RANKING (1ST & 2ND PLACE) */}
      <Card className="border-2 border-indigo-200 bg-gradient-to-br from-white via-indigo-50/30 to-amber-50/30 shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <Trophy className="h-5 w-5 text-amber-500" />
            JUDGE&apos;S FINAL RANKING
          </CardTitle>
          <CardDescription>
            Every judge must select exactly one 1st-place team and one distinct 2nd-place team.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <Label className="flex items-center gap-2 text-sm font-bold text-amber-900">
              <Trophy className="h-4 w-4 text-amber-600" />
              Select FIRST PLACE (2 Ranking Points) *
            </Label>
            <Select
              disabled={isLocked}
              value={firstPlaceEntryId}
              onValueChange={(val) => setFirstPlaceEntryId(val)}
            >
              <SelectTrigger className="bg-white">
                <SelectValue placeholder="Choose 1st Place Team" />
              </SelectTrigger>
              <SelectContent>
                {teams.map((team) => (
                  <SelectItem
                    key={team.id}
                    value={team.id}
                    disabled={team.id === secondPlaceEntryId}
                  >
                    {team.teamName} —{' '}
                    {calculateTeamTotalScore(scoresByEntry[team.id] ?? {}, event.criteria)}/
                    {maxTotalMarks}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-300 bg-slate-100/70 p-4">
            <Label className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Medal className="h-4 w-4 text-slate-600" />
              Select SECOND PLACE (1 Ranking Point) *
            </Label>
            <Select
              disabled={isLocked}
              value={secondPlaceEntryId}
              onValueChange={(val) => setSecondPlaceEntryId(val)}
            >
              <SelectTrigger className="bg-white">
                <SelectValue placeholder="Choose 2nd Place Team" />
              </SelectTrigger>
              <SelectContent>
                {teams.map((team) => (
                  <SelectItem
                    key={team.id}
                    value={team.id}
                    disabled={team.id === firstPlaceEntryId}
                  >
                    {team.teamName} —{' '}
                    {calculateTeamTotalScore(scoresByEntry[team.id] ?? {}, event.criteria)}/
                    {maxTotalMarks}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!isLocked && (
            <div className="md:col-span-2 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-muted-foreground">
                {validation.valid ? (
                  <span className="font-semibold text-emerald-700">
                    All {teams.length} teams scored and 1st/2nd rankings selected. Ready to submit.
                  </span>
                ) : (
                  <span className="text-amber-800">{validation.errors[0]}</span>
                )}
              </div>

              <Button
                size="lg"
                className="bg-indigo-600 hover:bg-indigo-700"
                disabled={!validation.valid}
                onClick={handleOpenConfirm}
              >
                <Send className="h-4 w-4" />
                SUBMIT FINAL SCORESHEET
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Final Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Award className="h-5 w-5 text-indigo-600" />
              Confirm Final Scoresheet Submission
            </DialogTitle>
            <DialogDescription>
              Once submitted, your scores and rankings for <strong>{event.name}</strong> are locked
              and cannot be edited unless reopened by an administrator.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <TeamLogo teamName={teamById.get(firstPlaceEntryId)?.teamName} size={36} />
                <div>
                  <p className="text-xs font-bold uppercase text-amber-800">First Place</p>
                  <p className="mt-0.5 font-display text-base font-bold text-slate-900">
                    {teamById.get(firstPlaceEntryId)?.teamName ?? '—'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <TeamLogo teamName={teamById.get(secondPlaceEntryId)?.teamName} size={36} />
                <div>
                  <p className="text-xs font-bold uppercase text-slate-600">Second Place</p>
                  <p className="mt-0.5 font-display text-base font-bold text-slate-900">
                    {teamById.get(secondPlaceEntryId)?.teamName ?? '—'}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-slate-50/70 p-3 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                All Team Scores
              </p>
              {teams.map((team) => {
                const total = calculateTeamTotalScore(
                  scoresByEntry[team.id] ?? {},
                  event.criteria,
                );
                return (
                  <div key={team.id} className="flex justify-between text-sm">
                    <span className="font-medium text-slate-800">{team.teamName}</span>
                    <span className="font-mono font-bold">
                      {total}/{maxTotalMarks}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Review Again
            </Button>
            <Button
              className="bg-indigo-600 hover:bg-indigo-700"
              disabled={submitting}
              onClick={handleFinalSubmit}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm &amp; Lock Submission
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
