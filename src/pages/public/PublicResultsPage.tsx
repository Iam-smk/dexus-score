import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Award, CalendarDays, Download, FileJson, MapPin, Printer, Trophy } from 'lucide-react';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  downloadTextFile,
  exportResultsToCsv,
  formatDate,
  formatDateTime,
} from '@/lib/utils';
import { isFirebaseConfigured } from '@/services/firebase/config';
import { listPublishedEvents } from '@/services/firestore/eventsService';
import { listPublicResults } from '@/services/firestore/judgingService';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import type { CompetitionEvent, PublicResultEntry, TeamEntry } from '@/types/domain';
import { buildStandardEventResultPayload } from '@/utils/resultPayload';

export function PublicResultsPage() {
  const { eventId: routeEventId } = useParams();
  const navigate = useNavigate();

  const [events, setEvents] = useState<CompetitionEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState(routeEventId ?? '');
  const [results, setResults] = useState<PublicResultEntry[]>([]);
  const [teams, setTeams] = useState<TeamEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const firebaseReady = isFirebaseConfigured();

  useEffect(() => {
    if (!firebaseReady) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const list = await listPublishedEvents();
        setEvents(list);
        const initialId =
          routeEventId && list.some((e) => e.id === routeEventId)
            ? routeEventId
            : list[0]?.id ?? '';
        setSelectedEventId(initialId);
        if (initialId) {
          const [rows, teamList] = await Promise.all([
            listPublicResults(initialId),
            listTeamsByEvent(initialId),
          ]);
          setResults(rows);
          setTeams(teamList);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [firebaseReady, routeEventId]);

  const selectedEvent = events.find((e) => e.id === selectedEventId);

  const handleSelectEvent = async (evId: string) => {
    setSelectedEventId(evId);
    navigate(`/results/${evId}`);
    const [rows, teamList] = await Promise.all([
      listPublicResults(evId),
      listTeamsByEvent(evId),
    ]);
    setResults(rows);
    setTeams(teamList);
  };

  const winner = results.find((r) => r.isWinner);
  const runnerUp = results.find((r) => r.isRunnerUp);

  if (!firebaseReady) {
    return (
      <Card className="border-slate-800 bg-slate-900 text-slate-100">
        <CardContent className="py-14 text-center space-y-3">
          <Trophy className="mx-auto h-10 w-10 text-amber-400" />
          <h2 className="font-display text-xl font-bold">Published Results Portal</h2>
          <p className="text-sm text-slate-300">
            Connect your Firebase project in <code>.env</code> to display live published results.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between no-print">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-300">
            <Trophy className="h-3.5 w-3.5" />
            Verified Competition Standings
          </span>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Official Event Results
          </h1>
        </div>

        {events.length > 0 && (
          <div className="w-full sm:w-72">
            <Select value={selectedEventId} onValueChange={handleSelectEvent}>
              <SelectTrigger className="border-slate-700 bg-slate-900 text-white">
                <SelectValue placeholder="Choose published event" />
              </SelectTrigger>
              <SelectContent>
                {events.map((ev) => (
                  <SelectItem key={ev.id} value={ev.id}>
                    {ev.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full bg-slate-800" />
          <Skeleton className="h-64 w-full bg-slate-800" />
        </div>
      ) : events.length === 0 ? (
        <Card className="border-slate-800 bg-slate-900/90 text-slate-100">
          <CardContent className="py-16 text-center space-y-2">
            <Award className="mx-auto h-12 w-12 text-amber-400/70" />
            <h2 className="font-display text-xl font-bold">No Results Published Yet</h2>
            <p className="text-sm text-slate-400">
              Official winners and score tables will appear here once an administrator publishes
              an event&apos;s final results.
            </p>
          </CardContent>
        </Card>
      ) : (
        selectedEvent && (
          <div className="space-y-6">
            {/* Event Info & Export Actions */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-bold text-white">
                  {selectedEvent.name}
                </h2>
                <p className="text-sm text-slate-300">{selectedEvent.description}</p>
                <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {formatDate(selectedEvent.date)}
                  </span>
                  {selectedEvent.venue && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {selectedEvent.venue}
                    </span>
                  )}
                  {selectedEvent.publishedAt && (
                    <span>Published: {formatDateTime(selectedEvent.publishedAt)}</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 no-print">
                <Button
                  size="sm"
                  variant="outline"
                  className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
                  onClick={() => window.print()}
                >
                  <Printer className="h-4 w-4" />
                  Print
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
                  onClick={() => exportResultsToCsv(selectedEvent.name, results)}
                >
                  <Download className="h-4 w-4" />
                  CSV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
                  onClick={() => {
                    const payload =
                      selectedEvent.resultPayload ??
                      buildStandardEventResultPayload({
                        event: selectedEvent,
                        results,
                        teams,
                      });
                    downloadTextFile(
                      `${payload.eventId}-results.json`,
                      JSON.stringify(payload, null, 2),
                      'application/json',
                    );
                  }}
                >
                  <FileJson className="h-4 w-4" />
                  JSON
                </Button>
              </div>
            </div>

            {/* Podium Highlights */}
            <div className="grid gap-5 md:grid-cols-2">
              {winner && (
                <Card className="border-amber-400/50 bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-900 text-white shadow-xl print-container">
                  <CardHeader>
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-slate-950">
                      <Trophy className="h-3.5 w-3.5" />
                      Winner
                    </span>
                    <div className="flex items-center gap-3.5 pt-2">
                      <TeamLogo teamName={winner.teamName} size={56} glow />
                      <div>
                        <CardTitle className="text-3xl text-white">{winner.teamName}</CardTitle>
                        <CardDescription className="text-amber-100/90">
                          Participants: {winner.participants.join(', ')}
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex items-baseline justify-between border-t border-white/10 pt-4">
                    <div>
                      <span className="text-xs uppercase tracking-wider text-slate-400">
                        Average Score
                      </span>
                      <p className="font-mono text-2xl font-bold text-amber-300">
                        {winner.averageScore} / {winner.maxPossibleScore}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs uppercase tracking-wider text-slate-400">
                        Rank Points
                      </span>
                      <p className="font-mono text-2xl font-bold text-white">
                        {winner.rankingPoints}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {runnerUp && (
                <Card className="border-slate-500/50 bg-gradient-to-br from-slate-700/30 via-slate-900 to-slate-900 text-white shadow-xl print-container">
                  <CardHeader>
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-200 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-slate-950">
                      <Award className="h-3.5 w-3.5" />
                      Runner-Up
                    </span>
                    <div className="flex items-center gap-3.5 pt-2">
                      <TeamLogo teamName={runnerUp.teamName} size={56} glow />
                      <div>
                        <CardTitle className="text-3xl text-white">
                          {runnerUp.teamName}
                        </CardTitle>
                        <CardDescription className="text-slate-300">
                          Participants: {runnerUp.participants.join(', ')}
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex items-baseline justify-between border-t border-white/10 pt-4">
                    <div>
                      <span className="text-xs uppercase tracking-wider text-slate-400">
                        Average Score
                      </span>
                      <p className="font-mono text-2xl font-bold text-sky-300">
                        {runnerUp.averageScore} / {runnerUp.maxPossibleScore}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs uppercase tracking-wider text-slate-400">
                        Rank Points
                      </span>
                      <p className="font-mono text-2xl font-bold text-white">
                        {runnerUp.rankingPoints}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Full Results Table */}
            <Card className="border-white/10 bg-white text-slate-900 print-container">
              <CardHeader>
                <CardTitle>Full Results Table</CardTitle>
                <CardDescription>
                  Final standings calculated from all verified judge submissions.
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
                        <th className="py-3 pr-4">Rank Points</th>
                        <th className="py-3">Award</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {results.map((row) => (
                        <tr key={row.entryId} className="hover:bg-slate-50">
                          <td className="py-3.5 pr-4 font-display text-base font-bold">
                            {row.rank}
                          </td>
                          <td className="py-3.5 pr-4 font-semibold text-slate-900">
                            <div className="flex items-center gap-2.5">
                              <TeamLogo teamName={row.teamName} size={32} />
                              <span>{row.teamName}</span>
                            </div>
                          </td>
                          <td className="py-3.5 pr-4 text-slate-600">
                            {row.participants.join(', ')}
                          </td>
                          <td className="py-3.5 pr-4 font-mono font-semibold">
                            {row.averageScore} / {row.maxPossibleScore}
                          </td>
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
          </div>
        )
      )}
    </div>
  );
}
