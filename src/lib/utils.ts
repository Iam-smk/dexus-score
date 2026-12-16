import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { PublicResultEntry } from '@/types/domain';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportResultsToCsv(eventName: string, results: PublicResultEntry[]): string {
  const header = [
    'Rank',
    'Team Name',
    'Participants',
    'Participant Count',
    'Average Score',
    'Max Possible Score',
    'Percentage',
    'Judges Counted',
    '1st Place Votes',
    '2nd Place Votes',
    'Ranking Points',
    'Award',
  ];

  const rows = results.map((row) => [
    row.rank,
    row.teamName,
    row.participants.join('; '),
    row.participantCount,
    row.averageScore,
    row.maxPossibleScore,
    `${row.percentage}%`,
    row.judgesCounted,
    row.firstPlaceVotes,
    row.secondPlaceVotes,
    row.rankingPoints,
    row.award === 'winner' ? 'Winner' : row.award === 'runner_up' ? 'Runner-up' : 'Participant',
  ]);

  const csvLines = [header, ...rows].map((line) => line.map(escapeCsvCell).join(','));
  const content = csvLines.join('\n');
  const slug = eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  downloadTextFile(`${slug || 'event'}-results.csv`, content, 'text/csv;charset=utf-8;');
  return content;
}

export interface ParsedCsvTeam {
  teamName: string;
  participants: string[];
}

/**
 * Parses CSV lines in format:
 *   teamName,participant1,participant2,participant3
 * Optional header row starting with "team" is skipped automatically.
 */
export function parseTeamsCsv(csvText: string): {
  teams: ParsedCsvTeam[];
  errors: string[];
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const teams: ParsedCsvTeam[] = [];
  const errors: string[] = [];

  lines.forEach((line, index) => {
    const cells = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (index === 0 && cells[0]?.toLowerCase().includes('team')) {
      return;
    }

    const teamName = cells[0] ?? '';
    const participants = cells.slice(1).filter((name) => name.length > 0);

    if (teamName.length < 2) {
      errors.push(`Row ${index + 1}: Team name "${teamName}" must be at least 2 characters.`);
      return;
    }
    if (participants.length < 1 || participants.length > 3) {
      errors.push(
        `Row ${index + 1} (${teamName}): Must have 1 to 3 participants (found ${participants.length}).`,
      );
      return;
    }

    teams.push({ teamName, participants });
  });

  return { teams, errors };
}
