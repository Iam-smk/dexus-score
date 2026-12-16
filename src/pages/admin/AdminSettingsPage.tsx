import { useState } from 'react';
import { Loader2, Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/auth-context';
import { getFirebaseEnvConfig } from '@/services/firebase/config';
import { updateOwnDisplayName } from '@/services/firestore/usersService';

export function AdminSettingsPage() {
  const { profile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const envCfg = getFirebaseEnvConfig();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || displayName.trim().length < 2) {
      toast.error('Display name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await updateOwnDisplayName(profile.uid, displayName);
      toast.success('Profile updated.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          System Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage your administrator profile and inspect Firebase environment bindings.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Administrator Profile</CardTitle>
            <CardDescription>
              Your role is protected by Firestore Security Rules and Firebase Auth Custom Claims.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="admin-name">Display Name</Label>
                <Input
                  id="admin-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input disabled value={profile?.email ?? ''} />
              </div>
              <div className="space-y-1.5">
                <Label>UID</Label>
                <Input disabled value={profile?.uid ?? ''} className="font-mono text-xs" />
              </div>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Profile
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              Firebase Deployment Status
            </CardTitle>
            <CardDescription>Active environment variables bound to this frontend build.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Project ID</span>
              <span className="font-mono font-semibold">{envCfg.projectId || 'Emulator / Unset'}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Auth Domain</span>
              <span className="font-mono text-xs">{envCfg.authDomain || 'Default'}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Emulator Mode</span>
              <span className="font-mono font-semibold">
                {import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' ? 'ENABLED' : 'PRODUCTION'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground pt-2">
              Remember to deploy <code>firestore.rules</code>, <code>firestore.indexes.json</code>,
              and Cloud Functions (<code>functions/</code>) whenever updating backend rules or
              endpoints.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
