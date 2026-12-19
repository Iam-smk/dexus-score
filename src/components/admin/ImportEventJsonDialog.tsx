import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FileJson, Loader2, Upload, Users } from 'lucide-react';
import { toast } from 'sonner';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/auth-context';
import { parseEventRosterJson } from '@/schemas/validation';
import { importEventFromRosterJson } from '@/services/firestore/eventsService';

interface ImportEventJsonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported?: (eventId: string) => void;
}

export function ImportEventJsonDialog({
  open,
  onOpenChange,
  onImported,
}: ImportEventJsonDialogProps) {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [jsonText, setJsonText] = useState('');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [venue, setVenue] = useState('');
  const [description, setDescription] = useState('');
  const [importing, setImporting] = useState(false);

  const parsed = useMemo(() => {
    if (!jsonText.trim()) return null;
    return parseEventRosterJson(jsonText);
  }, [jsonText]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setJsonText(text);

    const check = parseEventRosterJson(text);
    if (check.data?.exportedAt) {
      const isoDate = check.data.exportedAt.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        setEventDate(isoDate);
      }
    }
  };

  const handleImport = async () => {
    if (!profile || !parsed?.data) return;
    setImporting(true);
    try {
      const result = await importEventFromRosterJson({
        roster: parsed.data,
        date: eventDate,
        venue,
        description,
        actorUid: profile.uid,
      });
      if (result.mergedIntoExisting) {
        toast.success(
          `Synced "${parsed.data.eventName}" (${result.eventId}): ${result.teamsCreated} added, ${result.teamsUpdated} updated.`,
        );
      } else {
        toast.success(
          `Created "${parsed.data.eventName}" (${result.eventId}) with ${result.teamsCreated} team(s). Now set your marks allotment.`,
        );
      }
      onOpenChange(false);
      setJsonText('');
      setVenue('');
      setDescription('');
      if (onImported) {
        onImported(result.eventId);
      } else if (result.hasCriteria) {
        navigate(`/admin/teams/${result.eventId}`);
      } else {
        navigate(`/admin/events/${result.eventId}/edit`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to import event JSON.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-primary" />
            Import Event &amp; Teams from JSON
          </DialogTitle>
          <DialogDescription>
            Upload a registration export JSON containing <code>eventName</code>, <code>teams</code>,
            and <code>participants</code>. The event, teams, and participants will be created in
            DRAFT status so you can manually enter the marks allotment next.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="json-file-upload">Upload JSON File</Label>
            <div className="flex items-center gap-2">
              <Input
                id="json-file-upload"
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="json-raw-text">Or Paste Event Roster JSON</Label>
            <Textarea
              id="json-raw-text"
              rows={6}
              className="font-mono text-xs"
              placeholder='{ "eventId": "innovator-auction", "eventName": "INNOVATOR AUCTION", "teams": [...] }'
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
            />
          </div>

          {parsed && parsed.errors.length > 0 && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive space-y-1">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Validation Errors
              </p>
              <ul className="list-disc pl-5 space-y-0.5">
                {parsed.errors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {parsed?.data && (
            <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="font-display text-base font-bold text-slate-900">
                    {parsed.data.eventName}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-200">
                  <Users className="h-3.5 w-3.5" />
                  {parsed.data.teams.length} Teams • {parsed.data.totalParticipants} Participants
                </span>
              </div>

              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {parsed.data.teams.map((t, idx) => (
                  <div key={idx} className="flex items-start gap-3 rounded-lg border bg-white p-2.5 text-xs">
                    <TeamLogo teamName={t.teamName} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{t.teamName}</span>
                        <span className="text-muted-foreground">
                          {t.participants.length} participant(s)
                        </span>
                      </div>
                      {(t.college || t.programme) && (
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {[t.college, t.programme].filter(Boolean).join(' • ')}
                        </p>
                      )}
                      <p className="mt-1 text-slate-700">{t.participants.join(', ')}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="import-event-date" className="text-xs">
                    Event Date
                  </Label>
                  <Input
                    id="import-event-date"
                    type="date"
                    className="bg-white"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="import-event-venue" className="text-xs">
                    Venue (Optional)
                  </Label>
                  <Input
                    id="import-event-venue"
                    placeholder="e.g., Main Auditorium"
                    className="bg-white"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="import-event-desc" className="text-xs">
                    Description (Optional — auto-filled if blank)
                  </Label>
                  <Input
                    id="import-event-desc"
                    placeholder="Competition guidelines or summary..."
                    className="bg-white"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!parsed?.data || importing} onClick={handleImport}>
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            Create Event &amp; Set Marks Allotment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
