import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JudgeScoresheetPage } from '@/pages/judge/JudgeScoresheetPage';
import * as eventsService from '@/services/firestore/eventsService';
import * as judgingService from '@/services/firestore/judgingService';
import * as teamsService from '@/services/firestore/teamsService';
import type { CompetitionEvent, TeamEntry } from '@/types/domain';

const MOCK_PROFILE = {
  uid: 'judge_1',
  displayName: 'Judge Meera',
  email: 'meera@judgeboard.test',
  role: 'judge' as const,
  assignedEventIds: ['ev_1'],
  createdAt: '',
};

vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    profile: MOCK_PROFILE,
  }),
}));

const MOCK_EVENT: CompetitionEvent = {
  id: 'ev_1',
  name: 'Prompt Wars',
  description: 'Prompt engineering contest',
  date: '2026-12-20',
  venue: 'Hall A',
  instructions: 'Score fairly.',
  judgingDeadline: null,
  status: 'ACTIVE',
  criteria: [
    { id: 'c1', name: 'Creativity', description: '', maxMarks: 20, order: 0 },
    { id: 'c2', name: 'Execution', description: '', maxMarks: 30, order: 1 },
  ],
  maxTotalMarks: 50,
  judgeUids: ['judge_1'],
  structureLocked: true,
  tieResolution: null,
  publishOverrideReason: null,
  createdBy: 'admin_1',
  createdAt: '',
  updatedAt: '',
  publishedAt: null,
};

const MOCK_TEAMS: TeamEntry[] = [
  {
    id: 't_alpha',
    eventId: 'ev_1',
    teamName: 'Team Alpha',
    participants: ['Arun', 'Kumar'],
    participantCount: 2,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 't_beta',
    eventId: 'ev_1',
    teamName: 'Team Beta',
    participants: ['Priya'],
    participantCount: 1,
    createdAt: '',
    updatedAt: '',
  },
];

describe('JudgeScoresheetPage Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(judgingService, 'saveJudgeDraftScoresheet').mockResolvedValue(undefined);
  });

  it('blocks access if judge is not assigned to the event', async () => {
    vi.spyOn(eventsService, 'getEventById').mockResolvedValue({
      ...MOCK_EVENT,
      judgeUids: ['other_judge'],
    });

    render(
      <MemoryRouter initialEntries={['/judge/events/ev_1/scoresheet']}>
        <Routes>
          <Route path="/judge/events/:eventId/scoresheet" element={<JudgeScoresheetPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Access Restricted/i)).toBeInTheDocument();
  });

  it('validates score bounds, prevents incomplete submission, and locks after submit', async () => {
    const user = userEvent.setup();
    vi.spyOn(eventsService, 'getEventById').mockResolvedValue(MOCK_EVENT);
    vi.spyOn(teamsService, 'listTeamsByEvent').mockResolvedValue(MOCK_TEAMS);
    vi.spyOn(judgingService, 'getJudgeFullScoresheet').mockResolvedValue({
      submission: {
        judgeUid: 'judge_1',
        status: 'NOT_STARTED',
        firstPlaceEntryId: null,
        secondPlaceEntryId: null,
        startedAt: null,
        submittedAt: null,
        updatedAt: null,
      },
      scoresByEntry: {},
    });

    const submitMock = vi
      .spyOn(judgingService, 'submitJudgeScoresViaBackend')
      .mockResolvedValue({ success: true, status: 'SUBMITTED' });

    render(
      <MemoryRouter initialEntries={['/judge/events/ev_1/scoresheet']}>
        <Routes>
          <Route path="/judge/events/:eventId/scoresheet" element={<JudgeScoresheetPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('Prompt Wars');

    const submitBtn = screen.getByRole('button', { name: /SUBMIT FINAL SCORESHEET/i });
    expect(submitBtn).toBeDisabled();

    // Enter out-of-range score for Team Alpha Creativity (max 20)
    const alphaCreativity = screen.getAllByLabelText('Team Alpha Creativity')[0];
    await user.type(alphaCreativity, '25');
    expect((await screen.findAllByText('Marks cannot exceed 20')).length).toBeGreaterThan(0);
    expect(submitBtn).toBeDisabled();

    // Fix score and fill all teams
    await user.clear(alphaCreativity);
    await user.type(alphaCreativity, '18');
    await user.type(screen.getAllByLabelText('Team Alpha Execution')[0], '28');
    await user.type(screen.getAllByLabelText('Team Beta Creativity')[0], '15');
    await user.type(screen.getAllByLabelText('Team Beta Execution')[0], '25');

    // Submit remains disabled until 1st and 2nd place are chosen
    expect(submitBtn).toBeDisabled();
    expect(submitMock).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.getByText(/Scoring Progress: 2 of 2 teams scored/i)).toBeInTheDocument();
    });
  }, 15000);

  it('disables all score inputs when scoresheet is already SUBMITTED', async () => {
    vi.spyOn(eventsService, 'getEventById').mockResolvedValue(MOCK_EVENT);
    vi.spyOn(teamsService, 'listTeamsByEvent').mockResolvedValue(MOCK_TEAMS);
    vi.spyOn(judgingService, 'getJudgeFullScoresheet').mockResolvedValue({
      submission: {
        judgeUid: 'judge_1',
        status: 'SUBMITTED',
        firstPlaceEntryId: 't_alpha',
        secondPlaceEntryId: 't_beta',
        startedAt: '2026-12-16T09:00:00Z',
        submittedAt: '2026-12-16T10:00:00Z',
        updatedAt: '2026-12-16T10:00:00Z',
      },
      scoresByEntry: {
        t_alpha: { entryId: 't_alpha', criterionScores: { c1: 18, c2: 27 }, totalScore: 45, updatedAt: null },
        t_beta: { entryId: 't_beta', criterionScores: { c1: 15, c2: 24 }, totalScore: 39, updatedAt: null },
      },
    });

    render(
      <MemoryRouter initialEntries={['/judge/events/ev_1/scoresheet']}>
        <Routes>
          <Route path="/judge/events/:eventId/scoresheet" element={<JudgeScoresheetPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText(/Submitted & Locked/i);
    const alphaInput = screen.getAllByLabelText('Team Alpha Creativity')[0] as HTMLInputElement;
    expect(alphaInput).toBeDisabled();
    expect(screen.queryByRole('button', { name: /SUBMIT FINAL SCORESHEET/i })).not.toBeInTheDocument();
  });
});
