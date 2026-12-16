import { Timestamp } from 'firebase/firestore';

export function timestampToIso(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as { toDate: () => Date }).toDate;
    return fn().toISOString();
  }
  return '';
}

export function timestampToNullableIso(value: unknown): string | null {
  const iso = timestampToIso(value);
  return iso || null;
}
