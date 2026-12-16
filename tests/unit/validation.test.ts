import { describe, expect, it } from 'vitest';
import {
  eventSchema,
  isTeamNameUnique,
  rankingSelectionSchema,
  teamSchema,
  validateCriterionScore,
} from '@/schemas/validation';

describe('Event and Criteria Validation', () => {
  it('allows an admin to create a valid event with dynamic scoring criteria', () => {
    const result = eventSchema.safeParse({
      name: 'Prompt Wars 2026',
      description: 'Intercollegiate AI prompt engineering championship.',
      date: '2026-12-20',
      venue: 'Main Auditorium',
      instructions: 'Evaluate originality and prompt reliability.',
      judgingDeadline: null,
      status: 'DRAFT',
      criteria: [
        { id: 'c1', name: 'Creativity', description: 'Original thinking', maxMarks: 20, order: 0 },
        { id: 'c2', name: 'Accuracy', description: 'Factuality', maxMarks: 20, order: 1 },
        { id: 'c3', name: 'Prompt Quality', description: 'Structure', maxMarks: 30, order: 2 },
        { id: 'c4', name: 'Execution', description: 'Reliability', maxMarks: 20, order: 3 },
        { id: 'c5', name: 'Presentation', description: 'Clarity', maxMarks: 10, order: 4 },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('rejects an event with zero scoring criteria', () => {
    const result = eventSchema.safeParse({
      name: 'Empty Rubric Event',
      description: 'An event missing scoring criteria.',
      date: '2026-12-20',
      status: 'DRAFT',
      criteria: [],
    });

    expect(result.success).toBe(false);
  });
});

describe('Team & Participant Validation', () => {
  it('accepts a team with 1 participant', () => {
    const res = teamSchema.safeParse({
      teamName: 'Team Beta',
      participants: ['Priya'],
    });
    expect(res.success).toBe(true);
  });

  it('accepts a team with 2 participants', () => {
    const res = teamSchema.safeParse({
      teamName: 'Team Alpha',
      participants: ['Arun', 'Kumar'],
    });
    expect(res.success).toBe(true);
  });

  it('accepts a team with 3 participants', () => {
    const res = teamSchema.safeParse({
      teamName: 'Team Gamma',
      participants: ['Ram', 'Ravi', 'Karthik'],
    });
    expect(res.success).toBe(true);
  });

  it('rejects a team with 4 participants', () => {
    const res = teamSchema.safeParse({
      teamName: 'Team Overflow',
      participants: ['A', 'B', 'C', 'D'],
    });
    expect(res.success).toBe(false);
  });

  it('rejects empty participant names', () => {
    const res = teamSchema.safeParse({
      teamName: 'Team Blank',
      participants: ['Arun', '   '],
    });
    expect(res.success).toBe(false);
  });

  it('enforces unique team names within an event (case-insensitive)', () => {
    const existing = [{ id: 't1', teamName: 'Team Alpha' }];
    expect(isTeamNameUnique('team alpha', existing)).toBe(false);
    expect(isTeamNameUnique('Team Alpha', existing, 't1')).toBe(true);
    expect(isTeamNameUnique('Team Delta', existing)).toBe(true);
  });
});

describe('Judge Score Bounds & Ranking Validation', () => {
  it('rejects marks exceeding criterion maximum or negative marks', () => {
    expect(validateCriterionScore(21, 20)).toBe('Marks cannot exceed 20');
    expect(validateCriterionScore(-1, 20)).toBe('Marks cannot be negative');
    expect(validateCriterionScore(Number.NaN, 20)).toBe('Enter a valid number');
    expect(validateCriterionScore(18, 20)).toBeNull();
  });

  it('rejects selecting the same team for 1st and 2nd place', () => {
    const res = rankingSelectionSchema.safeParse({
      firstPlaceEntryId: 'team_alpha',
      secondPlaceEntryId: 'team_alpha',
    });
    expect(res.success).toBe(false);
  });

  it('accepts two distinct teams for 1st and 2nd place', () => {
    const res = rankingSelectionSchema.safeParse({
      firstPlaceEntryId: 'team_alpha',
      secondPlaceEntryId: 'team_gamma',
    });
    expect(res.success).toBe(true);
  });
});
