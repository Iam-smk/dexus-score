# JUDGEBOARD — Event Judging & Scoresheet Management Platform

## 1. Project Overview

**JUDGEBOARD** is a production-grade competition management, judging, and public results publishing platform built with React, TypeScript, Tailwind CSS, Cloud Firestore, Firebase Authentication, Firebase Cloud Functions (2nd Generation), and Firebase Hosting.

### Core Workflow

1. **Administrators** create competition events and configure weighted dynamic scoring criteria.
2. **Administrators** register participating teams (1 to 3 participants per team) individually or via CSV import.
3. **Administrators** approve registered users, assign judge roles, and assign judges to specific events.
4. **Judges** log into a dedicated mobile-friendly portal, enter marks per criterion with automatic draft saving, and select **1st Place** and **2nd Place** teams.
5. **Cloud Functions (`submitJudgeScores`)** validate completeness, enforce score bounds, and permanently lock submitted scoresheets.
6. **System Aggregation** ranks teams by Ranking Points (`1st = 2 pts`, `2nd = 1 pt`), then 1st-place votes, then average score, flagging any unresolved top-2 ties for audited administrative resolution.
7. **Cloud Functions (`publishEventResults`)** verify judge completeness, write finalized standings into `publicResults`, and mark the event `PUBLISHED`.
8. **Public Results & REST API (`publicApi`)** expose verified results cleanly on the web and over CORS-enabled JSON endpoints.

---

## 2. Technologies Used

- **Frontend:** React 19, TypeScript, Vite, React Router v7, Tailwind CSS, Radix UI / shadcn-style components, Lucide React, React Hook Form, Zod, Sonner
- **Backend & Security:** Firebase Authentication (Email/Password + Custom Claims), Cloud Firestore, Firestore Security Rules, Firebase Cloud Functions (2nd Generation), Firebase Admin SDK, Express + CORS
- **Testing & Tooling:** Vitest, React Testing Library, `@firebase/rules-unit-testing`, ESLint, Prettier, Firebase Emulator Suite

---

## 3. Installation Instructions

```bash
# 1. Install frontend and root test dependencies
npm install

# 2. Install Cloud Functions dependencies
npm --prefix functions install
```

---

## 4. Firebase Project Creation

1. Open the [Firebase Console](https://console.firebase.google.com/) and click **Add project**.
2. Name your project (e.g., `judgeboard-prod`).
3. Register a **Web App** inside Project Settings to obtain your Firebase SDK configuration keys (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
4. Upgrade to the **Blaze (pay-as-you-go)** plan if deploying Cloud Functions (2nd generation).

---

## 5. Firebase Authentication Configuration

1. In Firebase Console → **Authentication → Sign-in method**, enable **Email/Password**.
2. Newly registered users automatically receive `role: "pending"` in `users/{uid}` and cannot access admin or judge portals until promoted by an administrator.

---

## 6. Firestore Database Setup

1. In Firebase Console → **Firestore Database**, create a database in **Production mode**.
2. Collection hierarchy:
   - `users/{uid}`
   - `events/{eventId}`
   - `events/{eventId}/entries/{entryId}`
   - `events/{eventId}/judgeSubmissions/{judgeUid}`
   - `events/{eventId}/judgeSubmissions/{judgeUid}/scores/{entryId}`
   - `events/{eventId}/publicResults/{entryId}`
   - `events/{eventId}/auditLogs/{logId}`

---

## 7. Environment Variable Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in the variables from Firebase Console → Project Settings → Your Apps:

```env
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
VITE_FIREBASE_APP_ID=your-app-id
VITE_USE_FIREBASE_EMULATORS=false
```

Never commit `.env` or service account JSON files.

---

## 8. First Administrator Setup

Security rules prevent any user from self-escalating to `admin`. Bootstrap your first administrator using **either** method:

### Option A: Secure Admin SDK Script (Recommended)

1. Register your initial admin user via the `/register` page in the app.
2. Download a Firebase Service Account JSON key (keep it outside Git).
3. Run:

```bash
cd functions
npm run build
set GOOGLE_APPLICATION_CREDENTIALS=C:\path\to\service-account.json
node lib/scripts/bootstrapAdmin.js admin@your-org.edu
```

### Option B: Firebase Console

1. Register your initial user via `/register`.
2. In Firebase Console → **Firestore Database → `users/{uid}`**, edit the `role` field from `"pending"` to `"admin"`.

Once one administrator exists, all subsequent user promotions (`pending` → `judge` or `admin`) are performed inside **Admin → Judges → User Directory & Roles** via the `setUserRole` Cloud Function.

---

## 9. Running Locally

```bash
# Start Vite development server
npm run dev
```

For TypeScript checks, linting, unit/integration tests, and production build:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## 10. Running Firebase Emulator Suite

Ensure **Java (JDK 17+)** is installed and available on `PATH` for the Firestore Emulator, and set `VITE_USE_FIREBASE_EMULATORS=true` in `.env` (plus a `VITE_FIREBASE_PROJECT_ID`).

```bash
# Build Cloud Functions first
npm --prefix functions run build

# Start Auth, Firestore, Functions, and Hosting emulators
firebase emulators:start
```

To run the automated Firestore security rules test suite against the Firestore Emulator:

```bash
firebase emulators:exec --only firestore "npm run test:security"
```

---

## 11. Firestore Security Rules Deployment

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

---

## 12. Cloud Functions Deployment

```bash
npm --prefix functions run lint
npm --prefix functions run build
firebase deploy --only functions
```

Deployed Cloud Functions:
- `setUserRole` (callable — Admin-only role assignment + Auth custom claims)
- `submitJudgeScores` (callable — Server-side validation & submission lock)
- `reopenJudgeSubmission` (callable — Audited admin reopening)
- `publishEventResults` (callable — Server-side aggregation, tie verification, & publication)
- `publicApi` (HTTPS Express API — Public published events & results)

---

## 13. Firebase Hosting Deployment

```bash
npm run build
firebase deploy --only hosting
```

`firebase.json` automatically rewrites `/api/**` to the `publicApi` Cloud Function so your REST API shares the same origin as your deployed app.

---

## 14. JSON API Endpoint Documentation

### Base URL
- **Production (Firebase Hosting):** `https://<your-domain>/api/v1`
- **Local Emulator:** `http://127.0.0.1:5001/<project-id>/us-central1/publicApi/api/v1`

### `GET /api/v1/events`
Lists all events with status `PUBLISHED`.

### `GET /api/v1/events/{eventId}/results`
Returns the finalized rankings and scores for a published event.

- `200 OK`: Published event & results JSON
- `403 Forbidden`: Event exists but is not yet published (`EVENT_NOT_PUBLISHED`)
- `404 Not Found`: Invalid or nonexistent `eventId` (`EVENT_NOT_FOUND`)

---

## 15. Git Commands and GitHub Setup

```bash
git status
git add .
git commit -m "Implement JUDGEBOARD platform"
git remote add origin https://github.com/<org>/<repo>.git
git push -u origin main
```
