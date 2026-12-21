import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseServices } from '@/services/firebase/config';
import { OFFICIAL_COMPETITION_EVENTS } from '@/data/officialEvents';
import type { ParsedEventRoster } from '@/schemas/validation';
import type {
  AuditLogEntry,
  CompetitionEvent,
  EventStatus,
  ScoringCriterion,
  StandardEventResultPayload,
  TieResolution,
} from '@/types/domain';
import { calculateMaxTotalMarks } from '@/utils/scoring';
import { timestampToIso, timestampToNullableIso } from './mappers';

function requireDb() {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured. Add credentials to .env first.');
  }
  return services.db;
}

function mapEventDoc(id: string, data: Record<string, unknown>): CompetitionEvent {
  const criteria = Array.isArray(data.criteria)
    ? (data.criteria as ScoringCriterion[]).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : [];

  return {
    id,
    name: String(data.name ?? ''),
    description: String(data.description ?? ''),
    date: String(data.date ?? ''),
    venue: String(data.venue ?? ''),
    instructions: String(data.instructions ?? ''),
    judgingDeadline: (data.judgingDeadline as string | null) ?? null,
    status: (data.status as EventStatus) ?? 'DRAFT',
    criteria,
    maxTotalMarks: Number(data.maxTotalMarks ?? calculateMaxTotalMarks(criteria)),
    judgeUids: Array.isArray(data.judgeUids) ? (data.judgeUids as string[]) : [],
    structureLocked: Boolean(data.structureLocked),
    tieResolution: (data.tieResolution as TieResolution | null) ?? null,
    publishOverrideReason: (data.publishOverrideReason as string | null) ?? null,
    createdBy: String(data.createdBy ?? ''),
    externalEventId: data.externalEventId ? String(data.externalEventId) : null,
    resultPayload: (data.resultPayload as StandardEventResultPayload | null) ?? null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    publishedAt: timestampToNullableIso(data.publishedAt),
  };
}

export async function listAllEvents(): Promise<CompetitionEvent[]> {
  const db = requireDb();
  const snap = await getDocs(collection(db, 'events'));
  return snap.docs
    .map((d) => mapEventDoc(d.id, d.data()))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function subscribeAllEvents(
  onData: (events: CompetitionEvent[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    collection(db, 'events'),
    (snap) => {
      const list = snap.docs
        .map((d) => mapEventDoc(d.id, d.data()))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (error) => onError?.(error),
  );
}

export async function listPublishedEvents(): Promise<CompetitionEvent[]> {
  const db = requireDb();
  const q = query(collection(db, 'events'), where('status', '==', 'PUBLISHED'));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapEventDoc(d.id, d.data()))
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
}

export async function listAssignedEvents(judgeUid: string): Promise<CompetitionEvent[]> {
  const db = requireDb();
  const q = query(collection(db, 'events'), where('judgeUids', 'array-contains', judgeUid));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapEventDoc(d.id, d.data()))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

export async function getEventById(eventId: string): Promise<CompetitionEvent | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'events', eventId));
  if (!snap.exists()) return null;
  return mapEventDoc(snap.id, snap.data());
}

export interface CreateEventInput {
  preferredEventId?: string;
  name: string;
  description: string;
  date: string;
  venue: string;
  instructions: string;
  judgingDeadline: string | null;
  status: Exclude<EventStatus, 'PUBLISHED'>;
  criteria: ScoringCriterion[];
  createdBy: string;
}

export async function createEvent(input: CreateEventInput): Promise<string> {
  const db = requireDb();
  let eventRef = doc(collection(db, 'events'));
  const cleanPreferredId = input.preferredEventId?.trim();
  if (cleanPreferredId && /^[a-zA-Z0-9_-]{3,80}$/.test(cleanPreferredId)) {
    const candidateRef = doc(db, 'events', cleanPreferredId);
    const candidateSnap = await getDoc(candidateRef);
    if (!candidateSnap.exists()) {
      eventRef = candidateRef;
    }
  }
  const maxTotalMarks = calculateMaxTotalMarks(input.criteria);

  const batch = writeBatch(db);
  batch.set(eventRef, {
    name: input.name.trim(),
    description: input.description.trim(),
    date: input.date,
    venue: input.venue.trim(),
    instructions: input.instructions.trim(),
    judgingDeadline: input.judgingDeadline || null,
    status: input.status,
    criteria: input.criteria,
    maxTotalMarks,
    judgeUids: [],
    structureLocked: input.status !== 'DRAFT',
    tieResolution: null,
    publishOverrideReason: null,
    externalEventId: cleanPreferredId || eventRef.id,
    createdBy: input.createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: null,
  });

  const auditRef = doc(collection(db, 'events', eventRef.id, 'auditLogs'));
  batch.set(auditRef, {
    action: 'ADMIN_CREATED_EVENT',
    actorUid: input.createdBy,
    timestamp: serverTimestamp(),
    details: {
      name: input.name.trim(),
      status: input.status,
      criteriaCount: input.criteria.length,
      maxTotalMarks,
    },
  });

  await batch.commit();
  return eventRef.id;
}

export async function updateEventDetailsAndCriteria(params: {
  eventId: string;
  actorUid: string;
  updates: {
    name: string;
    description: string;
    date: string;
    venue: string;
    instructions: string;
    judgingDeadline: string | null;
    status: EventStatus;
    criteria: ScoringCriterion[];
  };
}): Promise<void> {
  const db = requireDb();
  const { eventId, actorUid, updates } = params;
  const eventRef = doc(db, 'events', eventId);
  const maxTotalMarks = calculateMaxTotalMarks(updates.criteria);

  const batch = writeBatch(db);
  batch.update(eventRef, {
    name: updates.name.trim(),
    description: updates.description.trim(),
    date: updates.date,
    venue: updates.venue.trim(),
    instructions: updates.instructions.trim(),
    judgingDeadline: updates.judgingDeadline || null,
    status: updates.status,
    criteria: updates.criteria,
    maxTotalMarks,
    structureLocked: updates.status !== 'DRAFT',
    updatedAt: serverTimestamp(),
  });

  const auditRef = doc(collection(db, 'events', eventId, 'auditLogs'));
  batch.set(auditRef, {
    action: 'ADMIN_UPDATED_EVENT',
    actorUid,
    timestamp: serverTimestamp(),
    details: {
      status: updates.status,
      criteriaCount: updates.criteria.length,
      maxTotalMarks,
    },
  });

  await batch.commit();
}

export async function updateEventStatus(params: {
  eventId: string;
  actorUid: string;
  status: Exclude<EventStatus, 'PUBLISHED'>;
}): Promise<void> {
  const db = requireDb();
  const { eventId, actorUid, status } = params;
  const eventRef = doc(db, 'events', eventId);

  const batch = writeBatch(db);
  batch.update(eventRef, {
    status,
    structureLocked: status !== 'DRAFT',
    updatedAt: serverTimestamp(),
  });

  const auditRef = doc(collection(db, 'events', eventId, 'auditLogs'));
  batch.set(auditRef, {
    action: 'ADMIN_CHANGED_EVENT_STATUS',
    actorUid,
    timestamp: serverTimestamp(),
    details: { status },
  });

  await batch.commit();
}

export async function reopenEventStructure(params: {
  eventId: string;
  actorUid: string;
  reason: string;
}): Promise<void> {
  const db = requireDb();
  const { eventId, actorUid, reason } = params;
  const eventRef = doc(db, 'events', eventId);

  const batch = writeBatch(db);
  batch.update(eventRef, {
    structureLocked: false,
    status: 'DRAFT',
    updatedAt: serverTimestamp(),
  });

  const auditRef = doc(collection(db, 'events', eventId, 'auditLogs'));
  batch.set(auditRef, {
    action: 'ADMIN_UNLOCKED_STRUCTURE',
    actorUid,
    timestamp: serverTimestamp(),
    details: { reason },
  });

  await batch.commit();
}

export async function assignJudgeToEvent(params: {
  eventId: string;
  judgeUid: string;
  actorUid: string;
}): Promise<void> {
  const db = requireDb();
  const { eventId, judgeUid, actorUid } = params;

  const batch = writeBatch(db);
  batch.update(doc(db, 'events', eventId), {
    judgeUids: arrayUnion(judgeUid),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', judgeUid), {
    assignedEventIds: arrayUnion(eventId),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'events', eventId, 'auditLogs')), {
    action: 'ADMIN_ASSIGNED_JUDGE',
    actorUid,
    timestamp: serverTimestamp(),
    details: { judgeUid },
  });

  await batch.commit();
}

export async function removeJudgeFromEvent(params: {
  eventId: string;
  judgeUid: string;
  actorUid: string;
}): Promise<void> {
  const db = requireDb();
  const { eventId, judgeUid, actorUid } = params;

  const batch = writeBatch(db);
  batch.update(doc(db, 'events', eventId), {
    judgeUids: arrayRemove(judgeUid),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', judgeUid), {
    assignedEventIds: arrayRemove(eventId),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'events', eventId, 'auditLogs')), {
    action: 'ADMIN_REMOVED_JUDGE',
    actorUid,
    timestamp: serverTimestamp(),
    details: { judgeUid },
  });

  await batch.commit();
}

export async function saveTieResolutionDraft(params: {
  eventId: string;
  actorUid: string;
  winnerEntryId: string;
  runnerUpEntryId: string;
  reason: string;
}): Promise<void> {
  const db = requireDb();
  const { eventId, actorUid, winnerEntryId, runnerUpEntryId, reason } = params;
  const resolution: TieResolution = {
    resolvedByUid: actorUid,
    resolvedAt: new Date().toISOString(),
    winnerEntryId,
    runnerUpEntryId,
    reason: reason.trim(),
  };

  await updateDoc(doc(db, 'events', eventId), {
    tieResolution: resolution,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteEvent(eventId: string): Promise<void> {
  const db = requireDb();
  const eventRef = doc(db, 'events', eventId);
  const eventSnap = await getDoc(eventRef);

  const refsToDelete: Array<ReturnType<typeof doc>> = [];

  const [entriesSnap, publicSnap, subsSnap] = await Promise.all([
    getDocs(collection(db, 'events', eventId, 'entries')),
    getDocs(collection(db, 'events', eventId, 'publicResults')),
    getDocs(collection(db, 'events', eventId, 'judgeSubmissions')),
  ]);

  for (const d of entriesSnap.docs) refsToDelete.push(d.ref);
  for (const d of publicSnap.docs) refsToDelete.push(d.ref);

  for (const subDoc of subsSnap.docs) {
    const scoresSnap = await getDocs(collection(subDoc.ref, 'scores'));
    for (const sDoc of scoresSnap.docs) {
      refsToDelete.push(sDoc.ref);
    }
    refsToDelete.push(subDoc.ref);
  }

  // Delete subcollections in batches (max 450 ops per batch)
  for (let i = 0; i < refsToDelete.length; i += 450) {
    const batch = writeBatch(db);
    for (const ref of refsToDelete.slice(i, i + 450)) {
      batch.delete(ref);
    }
    await batch.commit();
  }

  // Clean up assignedEventIds on any assigned judge profiles that exist
  if (eventSnap.exists()) {
    const judgeUids = Array.isArray(eventSnap.data().judgeUids)
      ? (eventSnap.data().judgeUids as string[])
      : [];
    if (judgeUids.length > 0) {
      const userBatch = writeBatch(db);
      let hasUpdates = false;
      for (const judgeUid of judgeUids) {
        const userRef = doc(db, 'users', judgeUid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          userBatch.update(userRef, {
            assignedEventIds: arrayRemove(eventId),
            updatedAt: serverTimestamp(),
          });
          hasUpdates = true;
        }
      }
      if (hasUpdates) {
        await userBatch.commit();
      }
    }
  }

  await deleteDoc(eventRef);
}

export async function listAuditLogs(eventId: string): Promise<AuditLogEntry[]> {
  const db = requireDb();
  const q = query(
    collection(db, 'events', eventId, 'auditLogs'),
    orderBy('timestamp', 'desc'),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      action: String(data.action ?? ''),
      actorUid: String(data.actorUid ?? ''),
      actorEmail: data.actorEmail ? String(data.actorEmail) : undefined,
      timestamp: timestampToIso(data.timestamp),
      details: (data.details as Record<string, unknown>) ?? {},
    };
  });
}

export async function ensureOfficialEvents(actorUid: string): Promise<number> {
  const db = requireDb();
  const today = new Date().toISOString().slice(0, 10);
  let createdCount = 0;

  for (const preset of OFFICIAL_COMPETITION_EVENTS) {
    const ref = doc(db, 'events', preset.eventId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const batch = writeBatch(db);
      batch.set(ref, {
        name: preset.eventName,
        description: preset.description,
        date: today,
        venue: '',
        instructions: '',
        judgingDeadline: null,
        status: 'DRAFT',
        criteria: [],
        maxTotalMarks: 0,
        judgeUids: [],
        structureLocked: false,
        tieResolution: null,
        publishOverrideReason: null,
        externalEventId: preset.eventId,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        publishedAt: null,
      });
      batch.set(doc(collection(db, 'events', preset.eventId, 'auditLogs')), {
        action: 'ADMIN_INITIALIZED_OFFICIAL_EVENT',
        actorUid,
        timestamp: serverTimestamp(),
        details: { eventId: preset.eventId, eventName: preset.eventName },
      });
      await batch.commit();
      createdCount += 1;
    }
  }

  return createdCount;
}

export async function importEventFromRosterJson(params: {
  roster: ParsedEventRoster;
  date: string;
  venue: string;
  description: string;
  actorUid: string;
}): Promise<{
  eventId: string;
  teamsCreated: number;
  teamsUpdated: number;
  participantsCreated: number;
  mergedIntoExisting: boolean;
  hasCriteria: boolean;
}> {
  const db = requireDb();
  const { roster, date, venue, description, actorUid } = params;

  let existingSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
  if (roster.externalEventId && /^[a-zA-Z0-9_-]{3,80}$/.test(roster.externalEventId)) {
    const directSnap = await getDoc(doc(db, 'events', roster.externalEventId));
    if (directSnap.exists()) {
      existingSnap = directSnap;
    } else {
      const q = query(
        collection(db, 'events'),
        where('externalEventId', '==', roster.externalEventId),
      );
      const qSnap = await getDocs(q);
      if (!qSnap.empty) {
        existingSnap = qSnap.docs[0];
      }
    }
  }

  if (existingSnap && existingSnap.exists()) {
    const targetEventId = existingSnap.id;
    const existingData = existingSnap.data() as { criteria?: ScoringCriterion[] };
    const hasCriteria = Array.isArray(existingData.criteria) && existingData.criteria.length > 0;

    const existingEntriesSnap = await getDocs(collection(db, 'events', targetEventId, 'entries'));
    const existingByName = new Map<string, string>();
    for (const entryDoc of existingEntriesSnap.docs) {
      const name = String(entryDoc.data().teamName ?? '').trim().toLowerCase();
      if (name) existingByName.set(name, entryDoc.id);
    }

    const batch = writeBatch(db);
    let teamsCreated = 0;
    let teamsUpdated = 0;

    for (const team of roster.teams) {
      const payload = {
        teamName: team.teamName,
        participants: team.participants,
        participantCount: team.participants.length,
        ...(team.externalTeamId ? { externalTeamId: team.externalTeamId } : {}),
        ...(team.college ? { college: team.college } : {}),
        ...(team.programme ? { programme: team.programme } : {}),
        ...(team.email ? { email: team.email } : {}),
        participantDetails: team.participantDetails,
        updatedAt: serverTimestamp(),
      };

      const existingEntryId = existingByName.get(team.teamName.trim().toLowerCase());
      if (existingEntryId) {
        batch.update(doc(db, 'events', targetEventId, 'entries', existingEntryId), payload);
        teamsUpdated += 1;
      } else {
        const entryRef = doc(collection(db, 'events', targetEventId, 'entries'));
        batch.set(entryRef, {
          ...payload,
          createdAt: serverTimestamp(),
        });
        teamsCreated += 1;
      }
    }

    batch.set(doc(collection(db, 'events', targetEventId, 'auditLogs')), {
      action: 'ADMIN_SYNCED_EVENT_JSON',
      actorUid,
      timestamp: serverTimestamp(),
      details: {
        eventName: roster.eventName,
        teamsCreated,
        teamsUpdated,
        participantsProcessed: roster.totalParticipants,
      },
    });

    await batch.commit();
    return {
      eventId: targetEventId,
      teamsCreated,
      teamsUpdated,
      participantsCreated: roster.totalParticipants,
      mergedIntoExisting: true,
      hasCriteria,
    };
  }

  // Create new event using roster.externalEventId as document ID when valid
  const eventRef =
    roster.externalEventId && /^[a-zA-Z0-9_-]{3,80}$/.test(roster.externalEventId)
      ? doc(db, 'events', roster.externalEventId)
      : doc(collection(db, 'events'));

  const batch = writeBatch(db);
  batch.set(eventRef, {
    name: roster.eventName,
    description:
      description.trim() ||
      `Imported competition roster (${roster.teams.length} teams, ${roster.totalParticipants} participants). Set scoring criteria manually before starting judging.`,
    date: date || new Date().toISOString().slice(0, 10),
    venue: venue.trim(),
    instructions: '',
    judgingDeadline: null,
    status: 'DRAFT',
    criteria: [],
    maxTotalMarks: 0,
    judgeUids: [],
    structureLocked: false,
    tieResolution: null,
    publishOverrideReason: null,
    externalEventId: roster.externalEventId ?? eventRef.id,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: null,
  });

  for (const team of roster.teams) {
    const entryRef = doc(collection(db, 'events', eventRef.id, 'entries'));
    batch.set(entryRef, {
      teamName: team.teamName,
      participants: team.participants,
      participantCount: team.participants.length,
      ...(team.externalTeamId ? { externalTeamId: team.externalTeamId } : {}),
      ...(team.college ? { college: team.college } : {}),
      ...(team.programme ? { programme: team.programme } : {}),
      ...(team.email ? { email: team.email } : {}),
      participantDetails: team.participantDetails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(collection(db, 'events', eventRef.id, 'auditLogs')), {
    action: 'ADMIN_IMPORTED_EVENT_JSON',
    actorUid,
    timestamp: serverTimestamp(),
    details: {
      eventName: roster.eventName,
      externalEventId: roster.externalEventId ?? null,
      teamsCreated: roster.teams.length,
      participantsCreated: roster.totalParticipants,
    },
  });

  await batch.commit();
  return {
    eventId: eventRef.id,
    teamsCreated: roster.teams.length,
    teamsUpdated: 0,
    participantsCreated: roster.totalParticipants,
    mergedIntoExisting: false,
    hasCriteria: false,
  };
}
