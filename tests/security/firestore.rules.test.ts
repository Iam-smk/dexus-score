/**
 * Firestore Security Rules Test Suite
 *
 * Requires Java & Firebase Firestore Emulator running:
 *   firebase emulators:exec --only firestore "npm run test:security"
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'judgeboard-security-test';

let testEnv: RulesTestEnvironment;

const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const describeRules = EMULATOR_HOST ? describe : describe.skip;

describeRules('Firestore Security Rules (Emulator Suite)', () => {
  beforeAll(async () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const [host, portStr] = (EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host,
        port: Number(portStr) || 8080,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'admin_1'), {
        uid: 'admin_1',
        displayName: 'Admin One',
        email: 'admin@test.edu',
        role: 'admin',
        assignedEventIds: [],
      });
      await setDoc(doc(db, 'users', 'judge_assigned'), {
        uid: 'judge_assigned',
        displayName: 'Assigned Judge',
        email: 'judge1@test.edu',
        role: 'judge',
        assignedEventIds: ['ev_active'],
      });
      await setDoc(doc(db, 'users', 'judge_other'), {
        uid: 'judge_other',
        displayName: 'Unassigned Judge',
        email: 'judge2@test.edu',
        role: 'judge',
        assignedEventIds: [],
      });
      await setDoc(doc(db, 'events', 'ev_active'), {
        name: 'Prompt Wars',
        status: 'ACTIVE',
        criteria: [{ id: 'c1', name: 'Creativity', maxMarks: 20, order: 0 }],
        judgeUids: ['judge_assigned'],
      });
      await setDoc(doc(db, 'events', 'ev_published'), {
        name: 'Code Sprint',
        status: 'PUBLISHED',
        criteria: [{ id: 'c1', name: 'Quality', maxMarks: 100, order: 0 }],
        judgeUids: ['judge_assigned'],
      });
      await setDoc(doc(db, 'events', 'ev_published', 'publicResults', 'team_1'), {
        entryId: 'team_1',
        teamName: 'Team Alpha',
        rank: 1,
      });
      await setDoc(doc(db, 'events', 'ev_active', 'judgeSubmissions', 'judge_assigned'), {
        judgeUid: 'judge_assigned',
        status: 'IN_PROGRESS',
      });
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('prevents users from escalating their own role to admin', async () => {
    const attackerDb = testEnv.authenticatedContext('attacker').firestore();
    await assertFails(
      setDoc(doc(attackerDb, 'users', 'attacker'), {
        uid: 'attacker',
        displayName: 'Attacker',
        email: 'attacker@test.edu',
        role: 'admin',
        assignedEventIds: [],
      }),
    );

    const judgeDb = testEnv.authenticatedContext('judge_assigned').firestore();
    await assertFails(
      updateDoc(doc(judgeDb, 'users', 'judge_assigned'), {
        role: 'admin',
      }),
    );
  });

  it('prevents unassigned judges and unauthenticated users from reading active events', async () => {
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'events', 'ev_active')));

    const otherJudgeDb = testEnv.authenticatedContext('judge_other').firestore();
    await assertFails(getDoc(doc(otherJudgeDb, 'events', 'ev_active')));

    const assignedJudgeDb = testEnv.authenticatedContext('judge_assigned').firestore();
    await assertSucceeds(getDoc(doc(assignedJudgeDb, 'events', 'ev_active')));
  });

  it('allows public reads ONLY on published events and publicResults', async () => {
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(unauthDb, 'events', 'ev_published')));
    await assertSucceeds(getDoc(doc(unauthDb, 'events', 'ev_published', 'publicResults', 'team_1')));
    await assertFails(getDoc(doc(unauthDb, 'events', 'ev_active', 'judgeSubmissions', 'judge_assigned')));
  });

  it('prevents judges from setting status to SUBMITTED directly or editing submitted scores', async () => {
    const judgeDb = testEnv.authenticatedContext('judge_assigned').firestore();

    // Draft write allowed
    await assertSucceeds(
      updateDoc(doc(judgeDb, 'events', 'ev_active', 'judgeSubmissions', 'judge_assigned'), {
        status: 'IN_PROGRESS',
        firstPlaceEntryId: 't1',
      }),
    );

    // Direct SUBMITTED flip forbidden (must go through submitJudgeScores Cloud Function)
    await assertFails(
      updateDoc(doc(judgeDb, 'events', 'ev_active', 'judgeSubmissions', 'judge_assigned'), {
        status: 'SUBMITTED',
      }),
    );

    // Once SUBMITTED by backend, judge cannot modify submission or scores
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(
        doc(ctx.firestore(), 'events', 'ev_active', 'judgeSubmissions', 'judge_assigned'),
        { status: 'SUBMITTED' },
      );
    });

    await assertFails(
      updateDoc(doc(judgeDb, 'events', 'ev_active', 'judgeSubmissions', 'judge_assigned'), {
        status: 'IN_PROGRESS',
      }),
    );
  });

  it('prevents any client (even admin) from writing publicResults directly', async () => {
    const adminDb = testEnv.authenticatedContext('admin_1').firestore();
    await assertFails(
      setDoc(doc(adminDb, 'events', 'ev_published', 'publicResults', 'fake_team'), {
        rank: 1,
        teamName: 'Fake Winner',
      }),
    );
  });
});
