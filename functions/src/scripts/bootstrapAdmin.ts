/**
 * First Administrator Bootstrap Script (Admin SDK)
 *
 * Usage:
 *   1. Set GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *      (or set FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST for emulator)
 *   2. Run via npx ts-node / compiled js:
 *      node lib/scripts/bootstrapAdmin.js <USER_EMAIL_OR_UID>
 */
import * as admin from 'firebase-admin';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

async function main() {
  const identifier = process.argv[2]?.trim();
  if (!identifier) {
    console.error('Usage: node lib/scripts/bootstrapAdmin.js <email-or-uid>');
    process.exit(1);
  }

  const auth = admin.auth();
  const db = admin.firestore();

  const userRecord = identifier.includes('@')
    ? await auth.getUserByEmail(identifier)
    : await auth.getUser(identifier);

  await auth.setCustomUserClaims(userRecord.uid, { role: 'admin' });

  const userRef = db.collection('users').doc(userRecord.uid);
  const existing = await userRef.get();

  if (existing.exists) {
    await userRef.update({
      role: 'admin',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } else {
    await userRef.set({
      uid: userRecord.uid,
      displayName: userRecord.displayName || 'Lead Administrator',
      email: userRecord.email || '',
      role: 'admin',
      assignedEventIds: [],
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  console.log(`Promoted user ${userRecord.email ?? userRecord.uid} (uid: ${userRecord.uid}) to ADMIN.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Bootstrap admin failed:', err);
  process.exit(1);
});
