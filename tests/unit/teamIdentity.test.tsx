import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { resolveTeamIdentity } from '@/data/teamIdentities';

describe('Team Logo & Identity Resolution', () => {
  it('assigns exact emblem IDs for PHOENIX, DRAGONS, TITANS, and multi-word teams', () => {
    expect(resolveTeamIdentity('PHOENIX')).toMatchObject({ id: 'phoenix', matched: true });
    expect(resolveTeamIdentity('DRAGONS')).toMatchObject({ id: 'dragons', matched: true });
    expect(resolveTeamIdentity('TITANS')).toMatchObject({ id: 'titans', matched: true });
    expect(resolveTeamIdentity('Frost Wolves')).toMatchObject({ id: 'frost-wolves', matched: true });
    expect(resolveTeamIdentity('Team Avengers')).toMatchObject({ id: 'avengers', matched: true });
  });

  it('falls back to neutral team crest for custom team names', () => {
    expect(resolveTeamIdentity('Team Alpha')).toMatchObject({
      id: 'neutral-team',
      matched: false,
    });
  });

  it('renders SVG emblem with accessible aria-label', () => {
    render(<TeamLogo teamName="PHOENIX" size={48} />);
    expect(screen.getByLabelText('Phoenix official emblem')).toBeInTheDocument();
  });
});
