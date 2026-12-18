import { describe, expect, it } from 'vitest';
import { parseEventRosterJson } from '@/schemas/validation';

const SAMPLE_JSON = JSON.stringify({
  eventId: 'innovator-auction',
  eventName: 'INNOVATOR AUCTION',
  exportedAt: '2026-12-17T13:30:00.000Z',
  totalTeams: 3,
  totalParticipants: 8,
  teams: [
    {
      teamId: 'ayya-nadar-janaki-ammal-college__computer-science',
      teamName: 'PHOENIX',
      email: 'phoenix.cs@anjac-demo.edu.in',
      college: 'Ayya Nadar Janaki Ammal College, Sivakasi',
      programme: 'Computer Science (B.Sc CS and M.Sc CS)',
      participants: [
        {
          participantId: 'PRT-IA1001',
          name: 'Karthik Raja S',
          mobile: '9842156701',
          individualProgramme: 'B.Sc CS',
        },
        {
          participantId: 'PRT-IA1002',
          name: 'Divya Bharathi M',
          mobile: '9842156702',
          individualProgramme: 'M.Sc CS',
        },
        {
          participantId: 'PRT-IA1003',
          name: 'Sanjay Kumar V',
          mobile: '9842156703',
          individualProgramme: 'B.Sc CS',
        },
      ],
    },
    {
      teamId: 'fatima-college-madurai__data-science',
      teamName: 'DRAGONS',
      email: 'dragons.ds@fatima-demo.edu.in',
      college: 'Fatima College, Madurai',
      programme: 'Data Science (B.Sc DS and M.Sc DS)',
      participants: [
        {
          participantId: 'PRT-IA2001',
          name: 'Nandhini Devi R',
          mobile: '9443218901',
          individualProgramme: 'B.Sc DS',
        },
        {
          participantId: 'PRT-IA2002',
          name: 'Aishwarya Lakshmi P',
          mobile: '9443218902',
          individualProgramme: 'M.Sc DS',
        },
      ],
    },
    {
      teamId: 'thiagarajar-college-madurai__computer-applications',
      teamName: 'TITANS',
      email: 'titans.ca@tce-demo.edu.in',
      college: 'Thiagarajar College, Madurai',
      programme: 'Computer Applications (BCA and MCA)',
      participants: [
        {
          participantId: 'PRT-IA3001',
          name: 'Praveen Kumar K',
          mobile: '9789045121',
          individualProgramme: 'BCA',
        },
        {
          participantId: 'PRT-IA3002',
          name: 'Harini Priya T',
          mobile: '9789045122',
          individualProgramme: 'MCA',
        },
        {
          participantId: 'PRT-IA3003',
          name: 'Gokulakrishnan N',
          mobile: '9789045123',
          individualProgramme: 'MCA',
        },
      ],
    },
  ],
});

describe('Event & Team Roster JSON Importer', () => {
  it('parses eventName, teams, and participant details from the competition JSON format', () => {
    const result = parseEventRosterJson(SAMPLE_JSON);
    expect(result.errors).toEqual([]);
    expect(result.data).not.toBeNull();
    expect(result.data?.externalEventId).toBe('innovator-auction');
    expect(result.data?.eventName).toBe('INNOVATOR AUCTION');
    expect(result.data?.teams).toHaveLength(3);
    expect(result.data?.totalParticipants).toBe(8);

    expect(result.data?.teams[0].teamName).toBe('PHOENIX');
    expect(result.data?.teams[0].participants).toEqual([
      'Karthik Raja S',
      'Divya Bharathi M',
      'Sanjay Kumar V',
    ]);
    expect(result.data?.teams[0].college).toBe('Ayya Nadar Janaki Ammal College, Sivakasi');
    expect(result.data?.teams[1].participants).toHaveLength(2);
  });

  it('rejects a team with 4 participants in JSON import', () => {
    const invalid = JSON.stringify({
      eventName: 'Overflow Event',
      teams: [
        {
          teamName: 'Too Big',
          participants: [
            { name: 'P1' },
            { name: 'P2' },
            { name: 'P3' },
            { name: 'P4' },
          ],
        },
      ],
    });
    const result = parseEventRosterJson(invalid);
    expect(result.data).toBeNull();
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('rejects duplicate team names inside the same JSON file', () => {
    const dup = JSON.stringify({
      eventName: 'Duplicate Check',
      teams: [
        { teamName: 'PHOENIX', participants: [{ name: 'A' }] },
        { teamName: 'phoenix', participants: [{ name: 'B' }] },
      ],
    });
    const result = parseEventRosterJson(dup);
    expect(result.data).toBeNull();
    expect(result.errors[0]).toContain('Duplicate team name');
  });

  it('rejects malformed JSON syntax cleanly', () => {
    const result = parseEventRosterJson('{ bad json');
    expect(result.data).toBeNull();
    expect(result.errors[0]).toContain('Invalid JSON syntax');
  });
});
