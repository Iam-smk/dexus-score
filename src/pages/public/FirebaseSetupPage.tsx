import { AlertTriangle, CheckCircle2, Database, KeyRound, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { isFirebaseConfigured } from '@/services/firebase/config';

export function FirebaseSetupPage() {
  const configured = isFirebaseConfigured();

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-12 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Firebase Environment Setup
          </span>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            Configure JUDGEBOARD Firebase Connection
          </h1>
          <p className="text-slate-300">
            {configured
              ? 'Firebase environment variables are detected. You can proceed to login.'
              : 'No Firebase project credentials were found in .env yet. Follow the steps below to connect your Firebase project or local Firebase Emulator Suite.'}
          </p>
        </div>

        <Card className="border-slate-800 bg-slate-900 text-slate-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <KeyRound className="h-5 w-5 text-sky-400" />
              Step 1: Populate Environment Variables
            </CardTitle>
            <CardDescription className="text-slate-400">
              Copy <code>.env.example</code> to <code>.env</code> in the project root and insert your
              Firebase Web App keys from Firebase Console → Project Settings.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-sky-300">
{`VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890
VITE_FIREBASE_APP_ID=1:1234567890:web:abcdef

# Or enable local emulators:
VITE_USE_FIREBASE_EMULATORS=true`}
            </pre>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900 text-slate-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Database className="h-5 w-5 text-emerald-400" />
              Step 2: Enable Services &amp; Bootstrap First Admin
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-300">
            <p>1. Enable Email/Password authentication in Firebase Authentication.</p>
            <p>2. Create a Cloud Firestore database and deploy <code>firestore.rules</code>.</p>
            <p>3. Deploy Cloud Functions v2 (<code>functions/</code>) for judging, publishing, and REST API.</p>
            <p>
              4. Register your first user in the app, then run the Admin SDK bootstrap script or set{' '}
              <code>role: &quot;admin&quot;</code> on <code>users/&#123;uid&#125;</code> in Firebase Console:
            </p>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-emerald-300">
{`cd functions && npm run build
node lib/scripts/bootstrapAdmin.js admin@your-org.edu`}
            </pre>
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-3">
          {configured && (
            <Button asChild>
              <Link to="/login">
                <CheckCircle2 className="h-4 w-4" />
                Go to Sign In
              </Link>
            </Button>
          )}
          <Button variant="outline" className="border-slate-700 bg-slate-900 text-slate-100" asChild>
            <Link to="/api-docs">
              <Terminal className="h-4 w-4" />
              View REST API Documentation
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
