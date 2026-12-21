import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileJson, Mail } from 'lucide-react';
import { toast } from 'sonner';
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
import { downloadTextFile } from '@/lib/utils';
import type { StandardEventResultPayload } from '@/types/domain';
import { applyMailJsonToResultPayload } from '@/utils/resultPayload';

interface ExportResultJsonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  basePayload: StandardEventResultPayload | null;
  onExported?: (formattedJson: string, eventId: string) => void;
}

export function ExportResultJsonDialog({
  open,
  onOpenChange,
  basePayload,
  onExported,
}: ExportResultJsonDialogProps) {
  const [mailJsonText, setMailJsonText] = useState('');

  const enrichment = useMemo(() => {
    if (!basePayload) return null;
    if (!mailJsonText.trim()) {
      const existingEmailCount = basePayload.teams.filter((t) =>
        t.members.some((m) => Boolean(m.email)),
      ).length;
      return {
        payload: basePayload,
        matchedTeams: existingEmailCount,
        totalTeams: basePayload.teams.length,
        matchedPreview: basePayload.teams
          .map((t) => ({
            teamName: t.teamName,
            email: t.members.find((m) => Boolean(m.email))?.email ?? '',
          }))
          .filter((item) => Boolean(item.email)),
        error: null,
      };
    }
    return applyMailJsonToResultPayload(basePayload, mailJsonText);
  }, [basePayload, mailJsonText]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMailJsonText(await file.text());
  };

  const handleDownload = () => {
    if (!enrichment || enrichment.error) return;
    const formatted = JSON.stringify(enrichment.payload, null, 2);
    const filename = `${enrichment.payload.eventId}-results.json`;
    downloadTextFile(filename, formatted, 'application/json');
    toast.success(`Downloaded ${filename}`);
    onExported?.(formatted, enrichment.payload.eventId);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-primary" />
            Export Result JSON — Attach Mail JSON
          </DialogTitle>
          <DialogDescription>
            Upload your team registration / mail JSON file (containing <code>teams[].teamName</code>{' '}
            and <code>teams[].email</code>) to fill <code>members[].email</code> in the exported
            result JSON.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="mail-json-upload" className="flex items-center gap-1.5">
              <Mail className="h-4 w-4 text-primary" />
              Upload Mail Reference JSON File
            </Label>
            <Input
              id="mail-json-upload"
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mail-json-text">Or Paste Mail JSON Content (Optional)</Label>
            <Textarea
              id="mail-json-text"
              rows={6}
              className="font-mono text-xs"
              placeholder='{ "eventId": "human-vs-ai", "teams": [{ "teamName": "STORMBREAKERS", "email": "25uds142@anjac.edu.in" }] }'
              value={mailJsonText}
              onChange={(e) => setMailJsonText(e.target.value)}
            />
          </div>

          {enrichment?.error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{enrichment.error}</span>
            </div>
          )}

          {enrichment && !enrichment.error && (
            <div className="space-y-2 rounded-xl border bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Emails populated: {enrichment.matchedTeams} / {enrichment.totalTeams} teams
                </span>
                {mailJsonText.trim() && (
                  <button
                    type="button"
                    className="text-xs font-medium text-muted-foreground hover:underline"
                    onClick={() => setMailJsonText('')}
                  >
                    Clear file
                  </button>
                )}
              </div>

              {enrichment.matchedPreview.length > 0 ? (
                <div className="max-h-36 space-y-1 overflow-y-auto pt-1">
                  {enrichment.matchedPreview.map((item) => (
                    <div
                      key={item.teamName}
                      className="flex items-center justify-between rounded bg-white px-2.5 py-1 border"
                    >
                      <span className="font-semibold text-slate-800">{item.teamName}</span>
                      <span className="font-mono text-emerald-700">{item.email}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">
                  No mail JSON uploaded yet. Upload a file above to populate team emails, or export
                  now with current values.
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!enrichment || Boolean(enrichment.error)}
            onClick={handleDownload}
          >
            <Download className="h-4 w-4" />
            Download Result JSON
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
