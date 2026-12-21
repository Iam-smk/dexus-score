import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  FileJson,
  Loader2,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ImportEventJsonDialog } from '@/components/admin/ImportEventJsonDialog';
import { OFFICIAL_COMPETITION_EVENTS } from '@/data/officialEvents';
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
import { generateId } from '@/lib/utils';
import { eventSchema } from '@/schemas/validation';
import {
  createEvent,
  deleteEvent,
  getEventById,
  reopenEventStructure,
  updateEventDetailsAndCriteria,
} from '@/services/firestore/eventsService';
import type { EventStatus } from '@/types/domain';
import { calculateMaxTotalMarks } from '@/utils/scoring';

type EventFormValues = z.infer<typeof eventSchema>;

const PRESET_CRITERIA = [
  { name: 'Creativity', description: 'Originality of concept and approach', maxMarks: 20 },
  { name: 'Accuracy', description: 'Correctness and factual alignment', maxMarks: 20 },
  { name: 'Prompt Quality', description: 'Clarity, structure, and engineering depth', maxMarks: 30 },
  { name: 'Execution', description: 'Implementation quality and reliability', maxMarks: 20 },
  { name: 'Presentation', description: 'Demo clarity and communication', maxMarks: 10 },
];

export function AdminScoresheetBuilderPage() {
  const { eventId } = useParams();
  const isEditing = Boolean(eventId);
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [structureLocked, setStructureLocked] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<EventStatus>('DRAFT');
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');
  const [needsCriteriaSetup, setNeedsCriteriaSetup] = useState(false);
  const [importJsonOpen, setImportJsonOpen] = useState(false);
  const [preferredEventId, setPreferredEventId] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<EventFormValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      name: '',
      description: '',
      date: new Date().toISOString().slice(0, 10),
      venue: '',
      instructions: '',
      judgingDeadline: '',
      status: 'DRAFT',
      criteria: [
        {
          id: generateId('crit'),
          name: '',
          description: '',
          maxMarks: 20,
          order: 0,
        },
      ],
    },
  });

  const { fields, append, remove, swap, replace } = useFieldArray({
    control,
    name: 'criteria',
  });

  const watchedCriteria = watch('criteria');
  const watchedStatus = watch('status');
  const maxTotalMarks = calculateMaxTotalMarks(
    watchedCriteria.map((c, idx) => ({
      id: c.id,
      name: c.name,
      description: c.description ?? '',
      maxMarks: Number(c.maxMarks) || 0,
      order: idx,
    })),
  );

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    (async () => {
      try {
        const ev = await getEventById(eventId);
        if (!active) return;
        if (!ev) {
          toast.error('Event not found.');
          navigate('/admin/events');
          return;
        }
        setStructureLocked(ev.structureLocked || ev.status !== 'DRAFT');
        setCurrentStatus(ev.status);
        setNeedsCriteriaSetup(ev.criteria.length === 0);
        const loadedCriteria =
          ev.criteria.length > 0
            ? ev.criteria.map((c, idx) => ({ ...c, order: idx }))
            : [
                {
                  id: generateId('crit'),
                  name: '',
                  description: '',
                  maxMarks: 20,
                  order: 0,
                },
              ];
        reset({
          name: ev.name,
          description: ev.description,
          date: ev.date,
          venue: ev.venue,
          instructions: ev.instructions,
          judgingDeadline: ev.judgingDeadline ?? '',
          status: ev.status,
          criteria: loadedCriteria,
        });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [eventId, navigate, reset]);

  const applySampleTemplate = () => {
    if (structureLocked) return;
    replace(
      PRESET_CRITERIA.map((item, idx) => ({
        id: generateId('crit'),
        name: item.name,
        description: item.description,
        maxMarks: item.maxMarks,
        order: idx,
      })),
    );
    toast.info('Loaded sample 100-mark rubric. Customize any criterion before saving.');
  };

  const handleUnlockStructure = async () => {
    if (!eventId || !profile) return;
    if (unlockReason.trim().length < 5) {
      toast.error('Enter an audit reason (min 5 characters) to unlock scoring structure.');
      return;
    }
    try {
      await reopenEventStructure({
        eventId,
        actorUid: profile.uid,
        reason: unlockReason.trim(),
      });
      setStructureLocked(false);
      setCurrentStatus('DRAFT');
      setValue('status', 'DRAFT');
      setUnlockModalOpen(false);
      setUnlockReason('');
      toast.success('Scoring structure unlocked and event returned to DRAFT.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to unlock structure.');
    }
  };

  const onSubmit = async (values: EventFormValues) => {
    if (!profile) return;
    setSaving(true);
    try {
      const normalizedCriteria = values.criteria.map((c, idx) => ({
        id: c.id || generateId('crit'),
        name: c.name.trim(),
        description: (c.description ?? '').trim(),
        maxMarks: Number(c.maxMarks),
        order: idx,
      }));

      if (isEditing && eventId) {
        await updateEventDetailsAndCriteria({
          eventId,
          actorUid: profile.uid,
          updates: {
            name: values.name,
            description: values.description,
            date: values.date,
            venue: values.venue ?? '',
            instructions: values.instructions ?? '',
            judgingDeadline: values.judgingDeadline || null,
            status: values.status,
            criteria: normalizedCriteria,
          },
        });
        toast.success('Event and scoresheet updated.');
        navigate('/admin/events');
      } else {
        const createdStatus = values.status === 'PUBLISHED' ? 'DRAFT' : values.status;
        const newId = await createEvent({
          preferredEventId: preferredEventId.trim() || undefined,
          name: values.name,
          description: values.description,
          date: values.date,
          venue: values.venue ?? '',
          instructions: values.instructions ?? '',
          judgingDeadline: values.judgingDeadline || null,
          status: createdStatus,
          criteria: normalizedCriteria,
          createdBy: profile.uid,
        });
        toast.success('Event and scoring rubric created.');
        navigate(`/admin/teams/${newId}`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save event.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-muted-foreground">Loading event...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {isEditing ? 'Edit Event & Scoring Rubric' : 'Create Event & Scoresheet'}
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure event metadata and dynamically define weighted scoring criteria.
          </p>
        </div>

        {!isEditing && (
          <Button type="button" variant="outline" onClick={() => setImportJsonOpen(true)}>
            <FileJson className="h-4 w-4" />
            Import Event &amp; Teams JSON
          </Button>
        )}

        {isEditing && (
          <div className="flex flex-wrap gap-2">
            {structureLocked && currentStatus !== 'PUBLISHED' && (
              <Button variant="outline" onClick={() => setUnlockModalOpen(true)}>
                <Unlock className="h-4 w-4" />
                Unlock Scoring Structure
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="border-destructive/30 text-destructive hover:bg-destructive/10"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              Delete Event
            </Button>
          </div>
        )}
      </div>

      {needsCriteriaSetup && (
        <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
          <div>
            <p className="font-semibold">Event &amp; Teams Imported — Manual Marks Allotment Required</p>
            <p className="mt-0.5 text-sky-800">
              All teams and participants from your JSON file have been created. Enter your scoring
              criteria and maximum marks below, then save (or set status to ACTIVE when ready for
              judges).
            </p>
          </div>
        </div>
      )}

      {structureLocked && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Scoring structure is locked</p>
            <p className="mt-0.5 text-amber-800">
              Because this event is no longer in DRAFT status, criterion fields are locked to protect
              in-progress or submitted judge scores.{' '}
              {currentStatus !== 'PUBLISHED' &&
                'Use "Unlock Scoring Structure" above if an audited change is required.'}
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Event Details</CardTitle>
            <CardDescription>
              Displayed to assigned judges and on published competition pages.
            </CardDescription>
            {!isEditing && (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <span className="text-xs font-semibold text-muted-foreground">
                  Official Event Presets:
                </span>
                {OFFICIAL_COMPETITION_EVENTS.map((preset) => (
                  <Button
                    key={preset.eventId}
                    type="button"
                    size="sm"
                    variant={preferredEventId === preset.eventId ? 'default' : 'outline'}
                    onClick={() => {
                      setPreferredEventId(preset.eventId);
                      setValue('name', preset.eventName);
                      setValue('description', preset.description);
                    }}
                  >
                    {preset.eventName} ({preset.eventId})
                  </Button>
                ))}
              </div>
            )}
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {!isEditing && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="preferredEventId">Event ID (for API &amp; JSON sync)</Label>
                <Input
                  id="preferredEventId"
                  placeholder="pixel-perfect or human-vs-ai (leave blank for auto ID)"
                  className="font-mono text-xs"
                  value={preferredEventId}
                  onChange={(e) => setPreferredEventId(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="name">Event Name *</Label>
              <Input id="name" placeholder="e.g., Prompt Wars 2026" {...register('name')} />
              {errors.name && (
                <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="description">Event Description *</Label>
              <Textarea
                id="description"
                placeholder="Describe the competition format, goals, and evaluation focus..."
                {...register('description')}
              />
              {errors.description && (
                <p className="text-xs font-medium text-destructive">{errors.description.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="date">Event Date *</Label>
              <Input id="date" type="date" {...register('date')} />
              {errors.date && (
                <p className="text-xs font-medium text-destructive">{errors.date.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="venue">Venue (Optional)</Label>
              <Input id="venue" placeholder="Main Auditorium / Virtual Track A" {...register('venue')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="judgingDeadline">Judging Deadline (Optional)</Label>
              <Input id="judgingDeadline" type="datetime-local" {...register('judgingDeadline')} />
            </div>

            <div className="space-y-1.5">
              <Label>Event Status</Label>
              <Select
                value={watchedStatus}
                disabled={currentStatus === 'PUBLISHED'}
                onValueChange={(val) => setValue('status', val as EventStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DRAFT">DRAFT — Configuring teams &amp; criteria</SelectItem>
                  <SelectItem value="ACTIVE">ACTIVE — Open for judges to score</SelectItem>
                  <SelectItem value="CLOSED">CLOSED — Judging ended, ready to review</SelectItem>
                  {currentStatus === 'PUBLISHED' && (
                    <SelectItem value="PUBLISHED">PUBLISHED</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="instructions">Judge Instructions (Optional)</Label>
              <Textarea
                id="instructions"
                placeholder="Guidance for judges on rubric weighting, tie-breaks, or timing..."
                {...register('instructions')}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Scoring Criteria Builder</CardTitle>
              <CardDescription>
                Add as many criteria as needed. Total maximum marks update automatically.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!structureLocked && (
                <Button type="button" variant="outline" size="sm" onClick={applySampleTemplate}>
                  <Sparkles className="h-3.5 w-3.5" />
                  Load 100-Mark Preset
                </Button>
              )}
              <div className="rounded-lg border bg-slate-900 px-3 py-1.5 text-sm font-bold text-white">
                Max Total: <span className="font-mono text-sky-300">{maxTotalMarks}</span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {fields.map((field, index) => (
              <div
                key={field.id}
                className="grid gap-3 rounded-xl border bg-slate-50/70 p-4 sm:grid-cols-12 sm:items-start"
              >
                <div className="space-y-1 sm:col-span-4">
                  <Label className="text-xs">Criterion Name *</Label>
                  <Input
                    disabled={structureLocked}
                    placeholder="e.g., Creativity"
                    {...register(`criteria.${index}.name`)}
                  />
                  {errors.criteria?.[index]?.name && (
                    <p className="text-xs text-destructive">
                      {errors.criteria[index]?.name?.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1 sm:col-span-5">
                  <Label className="text-xs">Description</Label>
                  <Input
                    disabled={structureLocked}
                    placeholder="What should judges look for?"
                    {...register(`criteria.${index}.description`)}
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Max Marks *</Label>
                  <Input
                    type="number"
                    min={1}
                    max={1000}
                    disabled={structureLocked}
                    className="font-mono"
                    {...register(`criteria.${index}.maxMarks`, { valueAsNumber: true })}
                  />
                  {errors.criteria?.[index]?.maxMarks && (
                    <p className="text-xs text-destructive">
                      {errors.criteria[index]?.maxMarks?.message}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1 pt-5 sm:col-span-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={structureLocked || index === 0}
                    onClick={() => swap(index, index - 1)}
                    aria-label="Move criterion up"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={structureLocked || index === fields.length - 1}
                    onClick={() => swap(index, index + 1)}
                    aria-label="Move criterion down"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10"
                    disabled={structureLocked || fields.length <= 1}
                    onClick={() => remove(index)}
                    aria-label="Delete criterion"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}

            {errors.criteria?.message && (
              <p className="text-sm font-medium text-destructive">{errors.criteria.message}</p>
            )}

            {!structureLocked && (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  append({
                    id: generateId('crit'),
                    name: '',
                    description: '',
                    maxMarks: 10,
                    order: fields.length,
                  })
                }
              >
                <Plus className="h-4 w-4" />
                Add Criterion
              </Button>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => navigate('/admin/events')}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || currentStatus === 'PUBLISHED'}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {isEditing ? 'Save Event Changes' : 'Create Event & Add Teams'}
          </Button>
        </div>
      </form>

      <Dialog open={unlockModalOpen} onOpenChange={setUnlockModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unlock Scoring Structure</DialogTitle>
            <DialogDescription>
              Reopening scoring criteria sets the event status back to DRAFT and records an audit
              log entry. Existing judge drafts referencing deleted criteria IDs may need review.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="unlock-reason">Administrative Reason *</Label>
            <Textarea
              id="unlock-reason"
              placeholder="Explain why the scoring structure must be modified..."
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUnlockModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleUnlockStructure}>
              Unlock &amp; Revert to DRAFT
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportEventJsonDialog open={importJsonOpen} onOpenChange={setImportJsonOpen} />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this event?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the event, its teams, judge scoresheets, and published
              results. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              onClick={async () => {
                if (!eventId) return;
                try {
                  await deleteEvent(eventId);
                  toast.success('Event deleted.');
                  navigate('/admin/events');
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : 'Failed to delete event.');
                }
              }}
            >
              Delete Event
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
