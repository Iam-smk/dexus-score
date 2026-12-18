import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { getFirebaseServices } from '@/services/firebase/config';
import type { ParticipantDetail, TeamEntry } from '@/types/domain';
import { timestampToIso } from './mappers';

function requireDb() {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }
  return services.db;
}

export async function listTeamsByEvent(eventId: string): Promise<TeamEntry[]> {
  const db = requireDb();
  const snap = await getDocs(collection(db, 'events', eventId, 'entries'));
  return snap.docs
    .map((d) => {
      const data = d.data();
      const participants = Array.isArray(data.participants)
        ? (data.participants as string[])
        : [];
      return {
        id: d.id,
        eventId,
        teamName: String(data.teamName ?? ''),
        participants,
        participantCount: Number(data.participantCount ?? participants.length),
        ...(data.externalTeamId ? { externalTeamId: String(data.externalTeamId) } : {}),
        ...(data.college ? { college: String(data.college) } : {}),
        ...(data.programme ? { programme: String(data.programme) } : {}),
        ...(data.email ? { email: String(data.email) } : {}),
        ...(Array.isArray(data.participantDetails)
          ? { participantDetails: data.participantDetails as ParticipantDetail[] }
          : {}),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    })
    .sort((a, b) => a.teamName.localeCompare(b.teamName));
}

export async function createTeamEntry(params: {
  eventId: string;
  teamName: string;
  participants: string[];
  actorUid: string;
}): Promise<string> {
  const db = requireDb();
  const { eventId, teamName, participants, actorUid } = params;
  const cleanParticipants = participants.map((p) => p.trim()).filter(Boolean);

  if (cleanParticipants.length < 1 || cleanParticipants.length > 3) {
    throw new Error('A team must have between 1 and 3 participants.');
  }

  const entryRef = doc(collection(db, 'events', eventId, 'entries'));
  const batch = writeBatch(db);
  batch.set(entryRef, {
    teamName: teamName.trim(),
    participants: cleanParticipants,
    participantCount: cleanParticipants.length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'events', eventId, 'auditLogs')), {
    action: 'ADMIN_ADDED_TEAM',
    actorUid,
    timestamp: serverTimestamp(),
    details: {
      entryId: entryRef.id,
      teamName: teamName.trim(),
      participantCount: cleanParticipants.length,
    },
  });
  await batch.commit();
  return entryRef.id;
}

export async function updateTeamEntry(params: {
  eventId: string;
  entryId: string;
  teamName: string;
  participants: string[];
  actorUid: string;
}): Promise<void> {
  const db = requireDb();
  const { eventId, entryId, teamName, participants, actorUid } = params;
  const cleanParticipants = participants.map((p) => p.trim()).filter(Boolean);

  if (cleanParticipants.length < 1 || cleanParticipants.length > 3) {
    throw new Error('A team must have between 1 and 3 participants.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'events', eventId, 'entries', entryId), {
    teamName: teamName.trim(),
    participants: cleanParticipants,
    participantCount: cleanParticipants.length,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'events', eventId, 'auditLogs')), {
    action: 'ADMIN_UPDATED_TEAM',
    actorUid,
    timestamp: serverTimestamp(),
    details: {
      entryId,
      teamName: teamName.trim(),
      participantCount: cleanParticipants.length,
    },
  });
  await batch.commit();
}

export interface BatchImportTeamInput {
  teamName: string;
  participants: string[];
  externalTeamId?: string;
  college?: string;
  programme?: string;
  email?: string;
  participantDetails?: ParticipantDetail[];
}

export async function importTeamsBatch(params: {
  eventId: string;
  teams: BatchImportTeamInput[];
  actorUid: string;
  source?: 'CSV' | 'JSON';
}): Promise<number> {
  const db = requireDb();
  const { eventId, teams, actorUid, source = 'CSV' } = params;
  if (teams.length === 0) return 0;

  const batch = writeBatch(db);
  for (const team of teams) {
    const cleanParticipants = team.participants.map((p) => p.trim()).filter(Boolean);
    if (cleanParticipants.length < 1 || cleanParticipants.length > 3) {
      throw new Error(`Team "${team.teamName}" must have 1 to 3 participants.`);
    }
    const ref = doc(collection(db, 'events', eventId, 'entries'));
    batch.set(ref, {
      teamName: team.teamName.trim(),
      participants: cleanParticipants,
      participantCount: cleanParticipants.length,
      ...(team.externalTeamId ? { externalTeamId: team.externalTeamId } : {}),
      ...(team.college ? { college: team.college } : {}),
      ...(team.programme ? { programme: team.programme } : {}),
      ...(team.email ? { email: team.email } : {}),
      ...(team.participantDetails ? { participantDetails: team.participantDetails } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(collection(db, 'events', eventId, 'auditLogs')), {
    action: source === 'JSON' ? 'ADMIN_IMPORTED_TEAMS_JSON' : 'ADMIN_IMPORTED_TEAMS_CSV',
    actorUid,
    timestamp: serverTimestamp(),
    details: { importedCount: teams.length },
  });

  await batch.commit();
  return teams.length;
}

export async function deleteTeamEntry(eventId: string, entryId: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'events', eventId, 'entries', entryId));
}
