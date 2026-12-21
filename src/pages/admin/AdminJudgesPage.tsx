import { useEffect, useState } from 'react';
import { Gavel, RotateCcw, Shield, Trash2, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import {
  EventStatusBadge,
  JudgeSubmissionBadge,
  RoleBadge,
} from '@/components/shared/StatusBadge';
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
import { useAuth } from '@/context/auth-context';
import { formatDateTime } from '@/lib/utils';
import {
  assignJudgeToEvent,
  listAllEvents,
  removeJudgeFromEvent,
} from '@/services/firestore/eventsService';
import {
  listAllJudgeSubmissionsForEvent,
  reopenJudgeSubmissionViaBackend,
} from '@/services/firestore/judgingService';
import {
  deleteUserProfileAndAssignments,
  listAllUsers,
  setUserRoleViaBackend,
} from '@/services/firestore/usersService';
import type { CompetitionEvent, JudgeFullScoresheet, UserProfile, UserRole } from '@/types/domain';

export function AdminJudgesPage() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<CompetitionEvent[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [submissions, setSubmissions] = useState<JudgeFullScoresheet[]>([]);
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');

  const [reopenTarget, setReopenTarget] = useState<UserProfile | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [roleTarget, setRoleTarget] = useState<{ user: UserProfile; nextRole: UserRole } | null>(
    null,
  );
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshData = async (eventId?: string) => {
    const [evList, userList] = await Promise.all([listAllEvents(), listAllUsers()]);
    setEvents(evList);
    setUsers(userList);

    const activeEventId = eventId || selectedEventId || evList[0]?.id || '';
    setSelectedEventId(activeEventId);
    if (activeEventId) {
      const subs = await listAllJudgeSubmissionsForEvent(activeEventId);
      setSubmissions(subs);
    }
  };

  useEffect(() => {
    refreshData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedEventId) {
      listAllJudgeSubmissionsForEvent(selectedEventId).then(setSubmissions);
    }
  }, [selectedEventId]);

  const selectedEvent = events.find((e) => e.id === selectedEventId);
  const judges = users.filter((u) => u.role === 'judge');
  const assignedJudges = judges.filter((j) => selectedEvent?.judgeUids.includes(j.uid));
  const unassignedJudges = judges.filter((j) => !selectedEvent?.judgeUids.includes(j.uid));

  const submissionByUid = new Map(submissions.map((s) => [s.submission.judgeUid, s.submission]));

  const handleAssignJudge = async (judgeUid: string) => {
    if (!profile || !selectedEventId) return;
    try {
      await assignJudgeToEvent({ eventId: selectedEventId, judgeUid, actorUid: profile.uid });
      toast.success('Judge assigned to event.');
      await refreshData(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to assign judge.');
    }
  };

  const handleRemoveJudge = async (judgeUid: string) => {
    if (!profile || !selectedEventId) return;
    try {
      await removeJudgeFromEvent({ eventId: selectedEventId, judgeUid, actorUid: profile.uid });
      toast.success('Judge removed from event.');
      await refreshData(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove judge.');
    }
  };

  const handleReopenSubmission = async () => {
    if (!reopenTarget || !selectedEventId) return;
    if (reopenReason.trim().length < 5) {
      toast.error('Please enter a reason (min 5 characters).');
      return;
    }
    setBusy(true);
    try {
      await reopenJudgeSubmissionViaBackend({
        eventId: selectedEventId,
        judgeUid: reopenTarget.uid,
        reason: reopenReason.trim(),
      });
      toast.success(`Reopened ${reopenTarget.displayName}'s scoresheet.`);
      setReopenTarget(null);
      setReopenReason('');
      await refreshData(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to reopen submission.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!roleTarget) return;
    setBusy(true);
    try {
      await setUserRoleViaBackend({
        targetUid: roleTarget.user.uid,
        role: roleTarget.nextRole,
      });
      toast.success(
        `Updated ${roleTarget.user.displayName}'s role to ${roleTarget.nextRole.toUpperCase()}.`,
      );
      setRoleTarget(null);
      await refreshData(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update user role.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setBusy(true);
    try {
      await deleteUserProfileAndAssignments(deleteUserTarget.uid);
      toast.success(`Deleted "${deleteUserTarget.displayName}" and cleared event assignments.`);
      setDeleteUserTarget(null);
      await refreshData(selectedEventId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete user.');
    } finally {
      setBusy(false);
    }
  };

  const filteredUsers = users.filter((u) => roleFilter === 'ALL' || u.role === roleFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Judges &amp; User Access Control
        </h1>
        <p className="text-sm text-muted-foreground">
          Approve pending registrations, assign judges to events, and monitor scoresheet progress.
        </p>
      </div>

      <Tabs defaultValue="assignments">
        <TabsList>
          <TabsTrigger value="assignments">Event Judge Assignments</TabsTrigger>
          <TabsTrigger value="directory">
            User Directory &amp; Roles ({users.filter((u) => u.role === 'pending').length} pending)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="assignments" className="space-y-6">
          <Card>
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="w-full space-y-1.5 sm:max-w-md">
                <Label>Select Competition Event</Label>
                <Select value={selectedEventId} onValueChange={setSelectedEventId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose an event" />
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
              {selectedEvent && <EventStatusBadge status={selectedEvent.status} />}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Assigned Judges & Submission Status */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Assigned Judges ({assignedJudges.length})</CardTitle>
                <CardDescription>
                  Track live progress and reopen locked submissions if corrections are authorized.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {assignedJudges.length === 0 ? (
                  <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                    No judges assigned to this event yet. Select available judges from the right
                    panel.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {assignedJudges.map((judge) => {
                      const sub = submissionByUid.get(judge.uid);
                      const status = sub?.status ?? 'NOT_STARTED';
                      return (
                        <div
                          key={judge.uid}
                          className="flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">
                                {judge.displayName}
                              </span>
                              <JudgeSubmissionBadge status={status} />
                            </div>
                            <p className="text-xs text-muted-foreground">{judge.email}</p>
                            {sub?.submittedAt && (
                              <p className="text-xs text-emerald-700">
                                Submitted: {formatDateTime(sub.submittedAt)}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {status === 'SUBMITTED' && selectedEvent?.status !== 'PUBLISHED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setReopenTarget(judge)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Reopen
                              </Button>
                            )}
                            {selectedEvent?.status !== 'PUBLISHED' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-destructive hover:bg-destructive/10"
                                onClick={() => handleRemoveJudge(judge.uid)}
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                Remove
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Available Judges */}
            <Card>
              <CardHeader>
                <CardTitle>Available Judges</CardTitle>
                <CardDescription>Users with the Judge role not yet assigned here.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {unassignedJudges.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {judges.length === 0
                      ? 'No users have been promoted to Judge yet. Open User Directory to promote pending users.'
                      : 'All registered judges are already assigned to this event.'}
                  </p>
                ) : (
                  unassignedJudges.map((judge) => (
                    <div
                      key={judge.uid}
                      className="flex items-center justify-between gap-2 rounded-lg border p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{judge.displayName}</p>
                        <p className="truncate text-xs text-muted-foreground">{judge.email}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="sm"
                          disabled={!selectedEventId || selectedEvent?.status === 'PUBLISHED'}
                          onClick={() => handleAssignJudge(judge.uid)}
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Assign
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10"
                          onClick={() => setDeleteUserTarget(judge)}
                          aria-label={`Delete ${judge.displayName}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="directory" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Registered Accounts</CardTitle>
                <CardDescription>
                  Role updates are executed exclusively via the trusted <code>setUserRole</code>{' '}
                  Cloud Function.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['ALL', 'pending', 'judge', 'admin'] as const).map((r) => (
                  <Button
                    key={r}
                    size="sm"
                    variant={roleFilter === r ? 'default' : 'outline'}
                    onClick={() => setRoleFilter(r)}
                  >
                    {r.toUpperCase()}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="py-3 pr-4">Name</th>
                      <th className="py-3 pr-4">Email</th>
                      <th className="py-3 pr-4">Current Role</th>
                      <th className="py-3 pr-4">Assigned Events</th>
                      <th className="py-3 text-right">Change Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredUsers.map((user) => (
                      <tr key={user.uid}>
                        <td className="py-3 pr-4 font-semibold">{user.displayName}</td>
                        <td className="py-3 pr-4 text-muted-foreground">{user.email}</td>
                        <td className="py-3 pr-4">
                          <RoleBadge role={user.role} />
                        </td>
                        <td className="py-3 pr-4">{user.assignedEventIds.length}</td>
                        <td className="py-3 text-right">
                          <div className="flex justify-end gap-1.5">
                            {user.role !== 'judge' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setRoleTarget({ user, nextRole: 'judge' })}
                              >
                                <Gavel className="h-3.5 w-3.5" />
                                Make Judge
                              </Button>
                            )}
                            {user.role !== 'admin' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setRoleTarget({ user, nextRole: 'admin' })}
                              >
                                <Shield className="h-3.5 w-3.5" />
                                Make Admin
                              </Button>
                            )}
                            {user.role !== 'pending' && user.uid !== profile?.uid && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-muted-foreground"
                                onClick={() => setRoleTarget({ user, nextRole: 'pending' })}
                              >
                                Revoke
                              </Button>
                            )}
                            {user.uid !== profile?.uid && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-destructive/30 text-destructive hover:bg-destructive/10"
                                onClick={() => setDeleteUserTarget(user)}
                                aria-label={`Delete ${user.displayName}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Reopen Submission Dialog */}
      <Dialog open={Boolean(reopenTarget)} onOpenChange={() => setReopenTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen Judge Scoresheet</DialogTitle>
            <DialogDescription>
              Unlocking {reopenTarget?.displayName}&apos;s submitted scoresheet sets it back to IN
              PROGRESS and logs an audit entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reopen-reason">Audit Reason *</Label>
            <Textarea
              id="reopen-reason"
              placeholder="Explain why the judge needs to amend their scoresheet..."
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenTarget(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={handleReopenSubmission}>
              Confirm Reopen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Role Confirmation Dialog */}
      <Dialog open={Boolean(roleTarget)} onOpenChange={() => setRoleTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-primary" />
              Confirm Role Assignment
            </DialogTitle>
            <DialogDescription>
              Assign <strong>{roleTarget?.user.displayName}</strong> ({roleTarget?.user.email}) the{' '}
              <strong>{roleTarget?.nextRole.toUpperCase()}</strong> role?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleTarget(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={handleConfirmRoleChange}>
              Update Role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Judge / User Confirmation */}
      <AlertDialog open={Boolean(deleteUserTarget)} onOpenChange={() => setDeleteUserTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteUserTarget?.role === 'judge' ? 'judge' : 'user'} &quot;
              {deleteUserTarget?.displayName}&quot;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes their user profile ({deleteUserTarget?.email}) and removes
              them from all assigned events. If they ever sign in again via Firebase Auth, they
              will have no access (PENDING role).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              disabled={busy}
              onClick={handleConfirmDeleteUser}
            >
              {busy ? 'Deleting...' : 'Delete Judge'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
