import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, ClipboardCheck, Clock, MapPin, Users } from 'lucide-react';
import { EventStatusBadge, JudgeSubmissionBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/auth-context';
import { formatDate, formatDateTime } from '@/lib/utils';
import { listAssignedEvents } from '@/services/firestore/eventsService';
import { getJudgeFullScoresheet } from '@/services/firestore/judgingService';
import { listTeamsByEvent } from '@/services/firestore/teamsService';
import type { CompetitionEvent, JudgeSubmissionStatus } from '@/types/domain';

interface AssignedEventCardData {
  event: CompetitionEvent;
  teamCount: number;
  submissionStatus: JudgeSubmissionStatus;
  submittedAt: string | null;
}

export function JudgeDashboardPage() {
  const { profile } = useAuth();
  const [items, setItems] = useState<AssignedEventCardData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    let active = true;

    (async () => {
      try {
        const assignedEvents = await listAssignedEvents(profile.uid);
        const enriched = await Promise.all(
          assignedEvents.map(async (event) => {
            const [teams, fullSheet] = await Promise.all([
              listTeamsByEvent(event.id),
              getJudgeFullScoresheet(event.id, profile.uid),
            ]);
            return {
              event,
              teamCount: teams.length,
              submissionStatus: fullSheet.submission.status,
              submittedAt: fullSheet.submission.submittedAt,
            };
          }),
        );
        if (active) setItems(enriched);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [profile]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Welcome, {profile?.displayName}
        </h1>
        <p className="text-sm text-slate-600">
          Select an assigned event below to score participating teams and submit your final 1st
          and 2nd place rankings.
        </p>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : items.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-14 text-center">
            <ClipboardCheck className="mx-auto h-10 w-10 text-indigo-400" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
              No Events Assigned Yet
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              You currently have no assigned competitions. An administrator will assign you to an
              event when judging opens.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map(({ event, teamCount, submissionStatus, submittedAt }) => (
            <Card
              key={event.id}
              className="flex flex-col justify-between border-indigo-100 transition-shadow hover:shadow-md"
            >
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <EventStatusBadge status={event.status} />
                  <JudgeSubmissionBadge status={submissionStatus} />
                </div>
                <CardTitle className="pt-2 text-xl">{event.name}</CardTitle>
                <CardDescription className="line-clamp-2">{event.description}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <div className="flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-indigo-600" />
                    <span className="font-semibold">{teamCount} Teams</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CalendarDays className="h-4 w-4 text-indigo-600" />
                    <span>{formatDate(event.date)}</span>
                  </div>
                  {event.venue && (
                    <div className="flex items-center gap-1.5 col-span-2">
                      <MapPin className="h-4 w-4 text-indigo-600" />
                      <span>{event.venue}</span>
                    </div>
                  )}
                  {event.judgingDeadline && (
                    <div className="flex items-center gap-1.5 col-span-2 text-amber-800">
                      <Clock className="h-4 w-4" />
                      <span>Deadline: {formatDateTime(event.judgingDeadline)}</span>
                    </div>
                  )}
                </div>

                {submittedAt && (
                  <p className="text-xs font-medium text-emerald-700">
                    Submitted on {formatDateTime(submittedAt)}
                  </p>
                )}

                <Button
                  className="w-full bg-indigo-600 hover:bg-indigo-700"
                  asChild
                >
                  <Link to={`/judge/events/${event.id}/scoresheet`}>
                    {submissionStatus === 'SUBMITTED'
                      ? 'View Submitted Scoresheet'
                      : submissionStatus === 'IN_PROGRESS'
                        ? 'Resume Scoresheet'
                        : 'Open Scoresheet'}
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
