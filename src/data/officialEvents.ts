export interface OfficialEventPreset {
  eventId: string;
  eventName: string;
  description: string;
}

export const OFFICIAL_COMPETITION_EVENTS: OfficialEventPreset[] = [
  {
    eventId: 'pixel-perfect',
    eventName: 'PIXEL PERFECT',
    description: 'Official PIXEL PERFECT competition event.',
  },
  {
    eventId: 'human-vs-ai',
    eventName: 'HUMAN VS AI',
    description: 'Official HUMAN VS AI competition event.',
  },
];
