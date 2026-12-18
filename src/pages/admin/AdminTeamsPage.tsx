import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useParams } from 'react-router-dom';
import { Edit3, FileJson, FileSpreadsheet, Plus, Trash2, Upload, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { EventStatusBadge } from '@/components/shared/StatusBadge';
import { TeamLogo } from '@/components/shared/TeamLogo';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/auth-context';
import { parseTeamsCsv } from '@/lib/utils';
import { isTeamNameUnique, parseEventRosterJson, teamSchema } from '@/schemas/validation';
import { listAllEvents } from '@/services/firestore/eventsService';
import {
  createTeamEntry,
  deleteTeamEntry,
  importTeamsBatch,
  listTeamsByEvent,
  updateTeamEntry,
} from '@/services/firestore/teamsService';
import type { CompetitionEvent, TeamEntry } from '@/types/domain';

type TeamFormValues = z.infer<typeof teamSchema>;

export function AdminTeamsPage() {
  const { eventId: routeEventId } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [events, setEvents] = useState<CompetitionEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(routeEventId ?? '');
  const [teams, setTeams] = useState<TeamEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeamEntry | null>(null);

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'teamName,participant1,participant2,participant3\nTeam Alpha,Arun,Kumar,\nTeam Beta,Priya,,\nTeam Gamma,Ram,Ravi,Karthik',
  );
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: {
      teamName: '',
      participants: [''],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'participants' as never,
  });

  useEffect(() => {
    (async () => {
      const list = await listAllEvents();
      setEvents(list);
      if (!routeEventId && list.length > 0) {
        setSelectedEventId(list[0].id);
      } else if (routeEventId) {
        setSelectedEventId(routeEventId);
      }
      setLoading(false);
    })();
  }, [routeEventId]);

  const loadTeams = async (evId: string) => {
    if (!evId) return;
    const list = await listTeamsByEvent(evId);
    setTeams(list);
  };

  useEffect(() => {
    if (selectedEventId) {
      loadTeams(selectedEventId);
    } else {
      setTeams([]);
    }
  }, [selectedEventId]);

  const selectedEvent = events.find((e) => e.id === selectedEventId);
  const canEditTeams = selectedEvent ? selectedEvent.status !== 'PUBLISHED' : false;

  const openAddDialog = () => {
    setEditingTeam(null);
    reset({ teamName: '', participants: [''] });
    setFormOpen(true);
  };

  const openEditDialog = (team: TeamEntry) => {
    setEditingTeam(team);
    reset({
      teamName: team.teamName,
      participants: [...team.participants],
    });
    setFormOpen(true);
  };

  const onSaveTeam = async (values: TeamFormValues) => {
    if (!profile || !selectedEventId) return;

    if (!isTeamNameUnique(values.teamName, teams, editingTeam?.id)) {
      toast.error(`Team name "${values.teamName}" already exists in this event.`);
      return;
    }

    try {
      if (editingTeam) {
        await updateTeamEntry({
          eventId: selectedEventId,
          entryId: editingTeam.id,
          teamName: values.teamName,
          participants: values.participants,
          actorUid: profile.uid,
        });
        toast.success(`Updated "${values.teamName}".`);
      } else {
        await createTeamEntry({
          eventId: selectedEventId,
          teamName: values.teamName,
          participants: values.participants,
          actorUid: profile.uid,
        });
        toast.success(`Added "${values.teamName}".`);
      }
      setFormOpen(false);
      await loadTeams(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save team.');
    }
  };

  const handleImportCsv = async () => {
    if (!profile || !selectedEventId) return;
    const { teams: parsedTeams, errors: parseErrors } = parseTeamsCsv(csvText);

    if (parseErrors.length > 0) {
      toast.error(parseErrors[0]);
      return;
    }
    if (parsedTeams.length === 0) {
      toast.error('No valid team rows found in CSV.');
      return;
    }

    const existingNames = new Set(teams.map((t) => t.teamName.trim().toLowerCase()));
    const duplicates = parsedTeams.filter((t) =>
      existingNames.has(t.teamName.trim().toLowerCase()),
    );
    if (duplicates.length > 0) {
      toast.error(`Duplicate team name already in event: "${duplicates[0].teamName}".`);
      return;
    }

    try {
      const count = await importTeamsBatch({
        eventId: selectedEventId,
        teams: parsedTeams,
        actorUid: profile.uid,
        source: 'CSV',
      });
      toast.success(`Imported ${count} teams.`);
      setCsvOpen(false);
      await loadTeams(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'CSV import failed.');
    }
  };

  const handleImportJsonTeams = async () => {
    if (!profile || !selectedEventId) return;
    const { data, errors: parseErrors } = parseEventRosterJson(jsonText);

    if (parseErrors.length > 0 || !data) {
      toast.error(parseErrors[0] ?? 'Invalid JSON roster.');
      return;
    }

    const existingNames = new Set(teams.map((t) => t.teamName.trim().toLowerCase()));
    const duplicates = data.teams.filter((t) => existingNames.has(t.teamName.trim().toLowerCase()));
    if (duplicates.length > 0) {
      toast.error(`Duplicate team name already in event: "${duplicates[0].teamName}".`);
      return;
    }

    try {
      const count = await importTeamsBatch({
        eventId: selectedEventId,
        teams: data.teams,
        actorUid: profile.uid,
        source: 'JSON',
      });
      toast.success(`Imported ${count} teams (${data.totalParticipants} participants) from JSON.`);
      setJsonOpen(false);
      setJsonText('');
      await loadTeams(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'JSON import failed.');
    }
  };

  const handleDeleteTeam = async () => {
    if (!deleteTarget || !selectedEventId) return;
    try {
      await deleteTeamEntry(selectedEventId, deleteTarget.id);
      toast.success(`Removed "${deleteTarget.teamName}".`);
      setDeleteTarget(null);
      await loadTeams(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete team.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Teams &amp; Participants
          </h1>
          <p className="text-sm text-muted-foreground">
            Register competing teams (1 to 3 participants per team) individually or via CSV import.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!selectedEventId || !canEditTeams}
            onClick={() => setJsonOpen(true)}
          >
            <FileJson className="h-4 w-4" />
            Import JSON
          </Button>
          <Button
            variant="outline"
            disabled={!selectedEventId || !canEditTeams}
            onClick={() => setCsvOpen(true)}
          >
            <Upload className="h-4 w-4" />
            Import CSV
          </Button>
          <Button disabled={!selectedEventId || !canEditTeams} onClick={openAddDialog}>
            <Plus className="h-4 w-4" />
            Add Team
          </Button>
        </div>
      </div>

      {/* Event Selector */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full space-y-1.5 sm:max-w-md">
            <Label>Select Competition Event</Label>
            <Select
              value={selectedEventId}
              onValueChange={(val) => {
                setSelectedEventId(val);
                navigate(`/admin/teams/${val}`);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={loading ? 'Loading events...' : 'Choose an event'} />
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
          {selectedEvent && (
            <div className="flex items-center gap-3">
              <EventStatusBadge status={selectedEvent.status} />
              <span className="text-sm font-medium text-slate-600">
                {teams.length} Teams •{' '}
                {teams.reduce((sum, t) => sum + t.participantCount, 0)} Participants
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Teams Table */}
      <Card>
        <CardHeader>
          <CardTitle>Registered Teams</CardTitle>
          <CardDescription>
            Each team must contain 1, 2, or 3 named participants and a unique name within this event.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {teams.length === 0 ? (
            <div className="rounded-xl border border-dashed py-12 text-center">
              <Users className="mx-auto h-10 w-10 text-muted-foreground/60" />
              <h3 className="mt-3 font-display text-base font-semibold">No teams registered</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Add teams manually or import a roster CSV to prepare this event for judging.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {teams.map((team) => (
                <div
                  key={team.id}
                  className="flex items-start justify-between rounded-xl border bg-slate-50/70 p-4"
                >
                  <div className="flex items-start gap-3">
                    <TeamLogo teamName={team.teamName} size={46} />
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <h4 className="font-display text-base font-bold text-slate-900">
                          {team.teamName}
                        </h4>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                          {team.participantCount} {team.participantCount === 1 ? 'member' : 'members'}
                        </span>
                      </div>
                      {(team.college || team.programme) && (
                        <p className="text-xs text-slate-500">
                          {[team.college, team.programme].filter(Boolean).join(' • ')}
                        </p>
                      )}
                      <ul className="space-y-0.5 text-sm text-slate-600">
                        {team.participants.map((p, idx) => {
                          const detail = team.participantDetails?.[idx];
                          return (
                            <li key={idx}>
                              Participant {idx + 1}:{' '}
                              <span className="font-medium text-slate-800">{p}</span>
                              {detail?.individualProgramme && (
                                <span className="ml-1.5 text-xs text-slate-500">
                                  ({detail.individualProgramme})
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>

                  {canEditTeams && (
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openEditDialog(team)}
                        aria-label={`Edit ${team.teamName}`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10"
                        onClick={() => setDeleteTarget(team)}
                        aria-label={`Remove ${team.teamName}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add/Edit Team Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTeam ? 'Edit Team' : 'Register New Team'}</DialogTitle>
            <DialogDescription>
              Teams support 1 to 3 participants. Team names must be unique within this event.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSaveTeam)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="teamName">Team Name *</Label>
              <Input id="teamName" placeholder="Team Alpha" {...register('teamName')} />
              {errors.teamName && (
                <p className="text-xs font-medium text-destructive">{errors.teamName.message}</p>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label>Participants (1–3) *</Label>
                {fields.length < 3 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => append('' as never)}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add Participant
                  </Button>
                )}
              </div>

              {fields.map((field, index) => (
                <div key={field.id} className="flex items-center gap-2">
                  <Input
                    placeholder={`Participant ${index + 1} name`}
                    {...register(`participants.${index}`)}
                  />
                  {fields.length > 1 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => remove(index)}
                      aria-label={`Remove participant ${index + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              {errors.participants && (
                <p className="text-xs font-medium text-destructive">
                  {errors.participants.message || 'Check participant names.'}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {editingTeam ? 'Update Team' : 'Add Team'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              Import Teams via CSV
            </DialogTitle>
            <DialogDescription>
              Format: <code>teamName,participant1,participant2,participant3</code> (1 to 3
              participants per row).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setCsvText(await file.text());
                }
              }}
            />
            <Textarea
              rows={7}
              className="font-mono text-xs"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCsvOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleImportCsv}>Import Valid Teams</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* JSON Import Dialog */}
      <Dialog open={jsonOpen} onOpenChange={setJsonOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileJson className="h-5 w-5 text-primary" />
              Import Teams via JSON
            </DialogTitle>
            <DialogDescription>
              Upload or paste a competition roster JSON file containing <code>teams</code> and{' '}
              <code>participants</code> (1–3 participants per team).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setJsonText(await file.text());
                }
              }}
            />
            <Textarea
              rows={8}
              className="font-mono text-xs"
              placeholder='{ "eventName": "INNOVATOR AUCTION", "teams": [...] }'
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setJsonOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleImportJsonTeams}>Import JSON Teams</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove team &quot;{deleteTarget?.teamName}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This team entry will be deleted from the selected event.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white" onClick={handleDeleteTeam}>
              Remove Team
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
