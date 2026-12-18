export interface TeamIdentity {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  matched: boolean;
}

const TEAM_PALETTES: Record<string, { name: string; primaryColor: string; secondaryColor: string }> = {
  phoenix: { name: 'Phoenix', primaryColor: '#F97316', secondaryColor: '#EF4444' },
  dragons: { name: 'Dragons', primaryColor: '#DC2626', secondaryColor: '#F59E0B' },
  pegasus: { name: 'Pegasus', primaryColor: '#38BDF8', secondaryColor: '#6366F1' },
  thunderbird: { name: 'Thunderbird', primaryColor: '#FACC15', secondaryColor: '#EA580C' },
  unicorns: { name: 'Unicorns', primaryColor: '#EC4899', secondaryColor: '#8B5CF6' },
  titans: { name: 'Titans', primaryColor: '#3B82F6', secondaryColor: '#06B6D4' },
  guardians: { name: 'Guardians', primaryColor: '#10B981', secondaryColor: '#0EA5E9' },
  warriors: { name: 'Warriors', primaryColor: '#EF4444', secondaryColor: '#991B1B' },
  sentinels: { name: 'Sentinels', primaryColor: '#22D3EE', secondaryColor: '#4F46E5' },
  avengers: { name: 'Avengers', primaryColor: '#60A5FA', secondaryColor: '#1D4ED8' },
  hurricanes: { name: 'Hurricanes', primaryColor: '#0EA5E9', secondaryColor: '#14B8A6' },
  glaciers: { name: 'Glaciers', primaryColor: '#67E8F9', secondaryColor: '#0284C7' },
  blaze: { name: 'Blaze', primaryColor: '#FB923C', secondaryColor: '#E11D48' },
  falcons: { name: 'Falcons', primaryColor: '#F59E0B', secondaryColor: '#B45309' },
  panthers: { name: 'Panthers', primaryColor: '#A855F7', secondaryColor: '#4C1D95' },
  griffins: { name: 'Griffins', primaryColor: '#FBBF24', secondaryColor: '#D97706' },
  'frost-wolves': { name: 'Frost Wolves', primaryColor: '#93C5FD', secondaryColor: '#1E40AF' },
  hydras: { name: 'Hydras', primaryColor: '#22C55E', secondaryColor: '#0F766E' },
  cyclops: { name: 'Cyclops', primaryColor: '#F43F5E', secondaryColor: '#7C3AED' },
  celestials: { name: 'Celestials', primaryColor: '#C084FC', secondaryColor: '#38BDF8' },
  stormbreakers: { name: 'Stormbreakers', primaryColor: '#38BDF8', secondaryColor: '#6366F1' },
  vipers: { name: 'Vipers', primaryColor: '#84CC16', secondaryColor: '#15803D' },
  beyonders: { name: 'Beyonders', primaryColor: '#E879F9', secondaryColor: '#4F46E5' },
  meteors: { name: 'Meteors', primaryColor: '#FB7185', secondaryColor: '#EA580C' },
  terminators: { name: 'Terminators', primaryColor: '#F87171', secondaryColor: '#475569' },
  asgardians: { name: 'Asgardians', primaryColor: '#FCD34D', secondaryColor: '#2563EB' },
  lightbringers: { name: 'Lightbringers', primaryColor: '#FDE047', secondaryColor: '#F97316' },
  immortals: { name: 'Immortals', primaryColor: '#34D399', secondaryColor: '#6366F1' },
  scorpions: { name: 'Scorpions', primaryColor: '#F59E0B', secondaryColor: '#9F1239' },
  defenders: { name: 'Defenders', primaryColor: '#2DD4BF', secondaryColor: '#0284C7' },
};

export function resolveTeamIdentity(teamNameOrId?: string | null): TeamIdentity {
  const raw = (teamNameOrId ?? '').trim().toLowerCase();
  if (!raw) {
    return {
      id: 'neutral-team',
      name: 'Team Identity Crest',
      primaryColor: '#22D3EE',
      secondaryColor: '#6366F1',
      matched: false,
    };
  }

  const slug = raw
    .replace(/^team\s+/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const direct = TEAM_PALETTES[slug];
  if (direct) {
    return {
      id: slug,
      ...direct,
      matched: true,
    };
  }

  // Also check if teamName contains one of the known lot names (e.g., "Team Phoenix")
  for (const [id, palette] of Object.entries(TEAM_PALETTES)) {
    const plain = id.replace(/-/g, ' ');
    if (raw === plain || raw.includes(plain) || slug.includes(id)) {
      return {
        id,
        ...palette,
        matched: true,
      };
    }
  }

  return {
    id: 'neutral-team',
    name: teamNameOrId?.trim() || 'Team Identity Crest',
    primaryColor: '#22D3EE',
    secondaryColor: '#6366F1',
    matched: false,
  };
}
