import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Edit3, FileJson, Lock, Play, Plus, Search, Sparkles, Trash2, Trophy, Users } from 'lucide-react';
import { toast } from 'sonner';
import { ImportEventJsonDialog } from '@/components/admin/ImportEventJsonDialog';
import { OFFICIAL_COMPETITION_EVENTS } from '@/data/officialEvents';
import { EventStatusBadge } from '@/components/shared/StatusBadge';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/auth-context';
import { formatDate } from '@/lib/utils';
import {
  deleteEvent,
  ensureOfficialEvents,
  subscribeAllEvents,
  updateEventStatus,
} from '@/services/firestore/eventsService';
import type { CompetitionEvent, EventStatus } from '@/types/domain';

export function AdminEventsPage() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<CompetitionEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EventStatus>('ALL');
  const [deleteTarget, setDeleteTarget] = useState<CompetitionEvent | null>(null);
  const [importJsonOpen, setImportJsonOpen] = useState(false);

  useEffect(() => {
    const unsub = subscribeAllEvents((list) => {
      setEvents(list);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const filtered = events.filter((ev) => {
    const matchesSearch =
      ev.name.toLowerCase().includes(search.toLowerCase()) ||
      ev.venue.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || ev.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleStatusChange = async (
    ev: CompetitionEvent,
    nextStatus: Exclude<EventStatus, 'PUBLISHED'>,
  ) => {
    if (!profile) return;
    try {
      await updateEventStatus({ eventId: ev.id, actorUid: profile.uid, status: nextStatus });
      toast.success(`"${ev.name}" marked as ${nextStatus}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteEvent(deleteTarget.id);
      toast.success(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete event.');
    }
  };

  const missingOfficialEvents = OFFICIAL_COMPETITION_EVENTS.some(
    (preset) => !events.some((e) => e.id === preset.eventId || e.externalEventId === preset.eventId),
  );

  const handleInitOfficialEvents = async () => {
    if (!profile) return;
    try {
      const created = await ensureOfficialEvents(profile.uid);
      toast.success(
        created > 0
          ? `Initialized ${created} official event(s): PIXEL PERFECT & HUMAN VS AI.`
          : 'Official events already exist.',
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to initialize official events.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Events Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Control event lifecycle from draft configuration through active judging and publication.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {missingOfficialEvents && (
            <Button variant="secondary" onClick={handleInitOfficialEvents}>
              <Sparkles className="h-4 w-4" />
              Setup PIXEL PERFECT &amp; HUMAN VS AI
            </Button>
          )}
          <Button variant="outline" onClick={() => setImportJsonOpen(true)}>
            <FileJson className="h-4 w-4" />
            Import Event JSON
          </Button>
          <Button asChild>
            <Link to="/admin/scoresheet/new">
              <Plus className="h-4 w-4" />
              Create Event
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search events or venues..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'DRAFT', 'ACTIVE', 'CLOSED', 'PUBLISHED'] as const).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant={statusFilter === status ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(status)}
                >
                  {status}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
              No events match your current filters.
            </div>
          ) : (
            <div className="grid gap-4">
              {filtered.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border bg-white p-5 transition-shadow hover:shadow-sm md:flex-row md:items-center"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <CardTitle className="text-lg">{ev.name}</CardTitle>
                      <EventStatusBadge status={ev.status} />
                      {ev.structureLocked && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          <Lock className="h-3 w-3" /> Rubric Locked
                        </span>
                      )}
                    </div>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{ev.description}</p>
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3.5 w-3.5" />
                        {formatDate(ev.date)}
                      </span>
                      {ev.venue && <span>Venue: {ev.venue}</span>}
                      <span>
                        {ev.criteria.length} Criteria ({ev.maxTotalMarks} pts)
                      </span>
                      <span>{ev.judgeUids.length} Assigned Judges</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ev.status === 'DRAFT' && (
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => handleStatusChange(ev, 'ACTIVE')}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Start Judging
                      </Button>
                    )}
                    {ev.status === 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleStatusChange(ev, 'CLOSED')}
                      >
                        Close Judging
                      </Button>
                    )}
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/admin/teams/${ev.id}`}>
                        <Users className="h-3.5 w-3.5" />
                        Teams
                      </Link>
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/admin/results/${ev.id}`}>
                        <Trophy className="h-3.5 w-3.5" />
                        Results
                      </Link>
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/admin/events/${ev.id}/edit`}>
                        <Edit3 className="h-3.5 w-3.5" />
                        Scoresheet
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-destructive/30 text-destructive hover:bg-destructive/10"
                      onClick={() => setDeleteTarget(ev)}
                      aria-label={`Delete ${ev.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete event &quot;{deleteTarget?.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the event ({deleteTarget?.status}), its teams, judge
              scoresheets, and published results. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white" onClick={handleDelete}>
              Delete Event
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ImportEventJsonDialog open={importJsonOpen} onOpenChange={setImportJsonOpen} />
    </div>
  );
}
