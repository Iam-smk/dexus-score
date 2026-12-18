import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Award,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileJson,
  Gavel,
  Plus,
  Users,
} from 'lucide-react';
import { ImportEventJsonDialog } from '@/components/admin/ImportEventJsonDialog';
import { EventStatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/utils';
import { subscribeAllEvents } from '@/services/firestore/eventsService';
import { listAllJudgeSubmissionsForEvent } from '@/services/firestore/judgingService';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import { listAllUsers } from '@/services/firestore/usersService';
import type { CompetitionEvent, UserProfile } from '@/types/domain';

interface EventRowMetrics {
  teamCount: number;
  participantCount: number;
  submittedCount: number;
}

export function AdminDashboardPage() {
  const [events, setEvents] = useState<CompetitionEvent[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [metricsByEvent, setMetricsByEvent] = useState<Record<string, EventRowMetrics>>({});
  const [loading, setLoading] = useState(true);
  const [importJsonOpen, setImportJsonOpen] = useState(false);

  useEffect(() => {
    let active = true;

    const unsub = subscribeAllEvents(async (eventList) => {
      if (!active) return;
      setEvents(eventList);

      try {
        const [allUsers, perEventEntries] = await Promise.all([
          listAllUsers(),
          Promise.all(
            eventList.map(async (ev) => {
              const [teams, submissions] = await Promise.all([
                listTeamsByEvent(ev.id),
                listAllJudgeSubmissionsForEvent(ev.id),
              ]);
              const participantCount = teams.reduce((sum, t) => sum + t.participantCount, 0);
              const submittedCount = submissions.filter(
                (s) => s.submission.status === 'SUBMITTED',
              ).length;
              return [
                ev.id,
                { teamCount: teams.length, participantCount, submittedCount },
              ] as const;
            }),
          ),
        ]);

        if (!active) return;
        setUsers(allUsers);
        setMetricsByEvent(Object.fromEntries(perEventEntries));
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const totalEvents = events.length;
  const activeEvents = events.filter((e) => e.status === 'ACTIVE').length;
  const completedEvents = events.filter(
    (e) => e.status === 'CLOSED' || e.status === 'PUBLISHED',
  ).length;
  const publishedResults = events.filter((e) => e.status === 'PUBLISHED').length;

  const totalTeams = Object.values(metricsByEvent).reduce((acc, m) => acc + m.teamCount, 0);
  const totalParticipants = Object.values(metricsByEvent).reduce(
    (acc, m) => acc + m.participantCount,
    0,
  );
  const totalJudges = users.filter((u) => u.role === 'judge').length;

  const pendingJudgeSubmissions = events.reduce((acc, ev) => {
    if (ev.status !== 'ACTIVE' && ev.status !== 'CLOSED') return acc;
    const submitted = metricsByEvent[ev.id]?.submittedCount ?? 0;
    const pending = Math.max(0, ev.judgeUids.length - submitted);
    return acc + pending;
  }, 0);

  const stats = [
    { label: 'Total Events', value: totalEvents, icon: CalendarDays, tone: 'text-primary bg-primary/10' },
    { label: 'Active Events', value: activeEvents, icon: Activity, tone: 'text-emerald-700 bg-emerald-100' },
    { label: 'Completed Events', value: completedEvents, icon: CheckCircle2, tone: 'text-indigo-700 bg-indigo-100' },
    { label: 'Total Teams', value: totalTeams, icon: Users, tone: 'text-sky-700 bg-sky-100' },
    { label: 'Total Participants', value: totalParticipants, icon: Users, tone: 'text-violet-700 bg-violet-100' },
    { label: 'Total Judges', value: totalJudges, icon: Gavel, tone: 'text-slate-700 bg-slate-200' },
    { label: 'Pending Submissions', value: pendingJudgeSubmissions, icon: Clock, tone: 'text-amber-800 bg-amber-100' },
    { label: 'Published Results', value: publishedResults, icon: Award, tone: 'text-cyan-800 bg-cyan-100' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Operations Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            Monitor competitions, scoresheet submissions, and published results in real time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setImportJsonOpen(true)}>
            <FileJson className="h-4 w-4" />
            Import Event JSON
          </Button>
          <Button variant="outline" asChild>
            <Link to="/admin/judges">Manage Judges</Link>
          </Button>
          <Button asChild>
            <Link to="/admin/scoresheet/new">
              <Plus className="h-4 w-4" />
              Create Event &amp; Scoresheet
            </Link>
          </Button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {item.label}
                  </p>
                  {loading ? (
                    <Skeleton className="mt-2 h-8 w-14" />
                  ) : (
                    <p className="mt-1 font-display text-2xl font-bold text-slate-900">
                      {item.value}
                    </p>
                  )}
                </div>
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${item.tone}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Recent Events Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Events</CardTitle>
            <CardDescription>
              Live status of scoring progress across all configured competitions.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin/events">View All</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-xl border border-dashed py-12 text-center">
              <ClipboardCheck className="mx-auto h-10 w-10 text-muted-foreground/60" />
              <h3 className="mt-3 font-display text-base font-semibold">No events created yet</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Start by creating your first competition event and scoring rubric.
              </p>
              <Button className="mt-4" asChild>
                <Link to="/admin/scoresheet/new">Create First Event</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 pr-4">Event Name</th>
                    <th className="py-3 pr-4">Date</th>
                    <th className="py-3 pr-4">Teams</th>
                    <th className="py-3 pr-4">Assigned Judges</th>
                    <th className="py-3 pr-4">Submitted</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {events.slice(0, 8).map((ev) => {
                    const m = metricsByEvent[ev.id] ?? {
                      teamCount: 0,
                      participantCount: 0,
                      submittedCount: 0,
                    };
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50/80">
                        <td className="py-3.5 pr-4 font-semibold text-slate-900">
                          <div>{ev.name}</div>
                          <div className="text-xs font-normal text-muted-foreground">
                            {ev.criteria.length} criteria • {ev.maxTotalMarks} max marks
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-slate-600">{formatDate(ev.date)}</td>
                        <td className="py-3.5 pr-4 font-medium">{m.teamCount}</td>
                        <td className="py-3.5 pr-4 font-medium">{ev.judgeUids.length}</td>
                        <td className="py-3.5 pr-4">
                          <span className="font-mono text-xs font-semibold">
                            {m.submittedCount} / {ev.judgeUids.length}
                          </span>
                        </td>
                        <td className="py-3.5 pr-4">
                          <EventStatusBadge status={ev.status} />
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="outline" asChild>
                              <Link to={`/admin/teams/${ev.id}`}>Teams</Link>
                            </Button>
                            <Button size="sm" variant="outline" asChild>
                              <Link to={`/admin/results/${ev.id}`}>Results</Link>
                            </Button>
                            <Button size="sm" variant="ghost" asChild>
                              <Link to={`/admin/events/${ev.id}/edit`}>Edit</Link>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ImportEventJsonDialog open={importJsonOpen} onOpenChange={setImportJsonOpen} />
    </div>
  );
}
