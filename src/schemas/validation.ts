import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const registerSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(80, 'Full name cannot exceed 80 characters'),
    email: z.string().trim().email('Enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password is too long'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const criterionSchema = z.object({
  id: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(2, 'Criterion name must be at least 2 characters')
    .max(60, 'Criterion name cannot exceed 60 characters'),
  description: z
    .string()
    .trim()
    .max(250, 'Description cannot exceed 250 characters'),
  maxMarks: z
    .number({ invalid_type_error: 'Maximum marks must be a number' })
    .int('Maximum marks must be a whole number')
    .min(1, 'Maximum marks must be at least 1')
    .max(1000, 'Maximum marks cannot exceed 1000'),
  order: z.number().int().min(0),
});

export const eventSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Event name must be at least 3 characters')
    .max(120, 'Event name cannot exceed 120 characters'),
  description: z
    .string()
    .trim()
    .min(10, 'Provide a concise event description (min 10 characters)')
    .max(2000, 'Description is too long'),
  date: z.string().min(1, 'Event date is required'),
  venue: z.string().trim().max(160, 'Venue cannot exceed 160 characters').optional(),
  instructions: z
    .string()
    .trim()
    .max(3000, 'Instructions cannot exceed 3000 characters')
    .optional(),
  judgingDeadline: z.string().optional().nullable(),
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED', 'PUBLISHED']),
  criteria: z.array(criterionSchema).min(1, 'Add at least one scoring criterion'),
});

export const participantNameSchema = z
  .string()
  .trim()
  .min(1, 'Participant name cannot be empty')
  .max(80, 'Participant name cannot exceed 80 characters');

export const teamSchema = z.object({
  teamName: z
    .string()
    .trim()
    .min(2, 'Team name must be at least 2 characters')
    .max(80, 'Team name cannot exceed 80 characters'),
  participants: z
    .array(participantNameSchema)
    .min(1, 'A team must have at least 1 participant')
    .max(3, 'A team can have at most 3 participants'),
});

export const rankingSelectionSchema = z
  .object({
    firstPlaceEntryId: z.string().min(1, 'Select a 1st-place team'),
    secondPlaceEntryId: z.string().min(1, 'Select a 2nd-place team'),
  })
  .refine((data) => data.firstPlaceEntryId !== data.secondPlaceEntryId, {
    message: '1st place and 2nd place cannot be the same team',
    path: ['secondPlaceEntryId'],
  });

export const tieResolutionSchema = z
  .object({
    winnerEntryId: z.string().min(1, 'Select the Winner (1st place)'),
    runnerUpEntryId: z.string().min(1, 'Select the Runner-up (2nd place)'),
    reason: z
      .string()
      .trim()
      .min(10, 'Provide an official explanation (min 10 characters)')
      .max(1000, 'Explanation cannot exceed 1000 characters'),
  })
  .refine((data) => data.winnerEntryId !== data.runnerUpEntryId, {
    message: 'Winner and Runner-up must be different teams',
    path: ['runnerUpEntryId'],
  });

export function validateCriterionScore(value: number, maxMarks: number): string | null {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    return 'Enter a valid number';
  }
  if (value < 0) {
    return 'Marks cannot be negative';
  }
  if (value > maxMarks) {
    return `Marks cannot exceed ${maxMarks}`;
  }
  return null;
}

export function isTeamNameUnique(
  teamName: string,
  existingTeams: Array<{ id: string; teamName: string }>,
  excludeTeamId?: string,
): boolean {
  const normalized = teamName.trim().toLowerCase();
  return !existingTeams.some(
    (team) => team.id !== excludeTeamId && team.teamName.trim().toLowerCase() === normalized,
  );
}
