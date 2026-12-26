import { describe, it, expect } from 'vitest';
import {
  filterCoachGroups,
  filterAthletesByGroups,
  getTodayCoachSessions,
  computeWeeklySessionStats,
} from '../src/utils/coachHelpers.js';

describe('coachHelpers — Module Entraîneur', () => {
  const groupes = [
    { id: 'g1', nom: 'École', entraineur_id: 'coach-1' },
    { id: 'g2', nom: 'Perf', entraineur_id: 'coach-2' },
    { id: 'g3', nom: 'Élite', entraineur_id: 'coach-1' },
  ];

  const athletes = [
    { id: 'a1', nom: 'ALI', groupe_id: 'g1' },
    { id: 'a2', nom: 'BEN', groupe_id: 'g2' },
    { id: 'a3', nom: 'SID', groupe: 'Élite' },
  ];

  it('filterCoachGroups limite aux groupes assignés sauf mode remplacement ou admin', () => {
    expect(filterCoachGroups(groupes, 'coach-1').map((g) => g.id)).toEqual(['g1', 'g3']);
    expect(filterCoachGroups(groupes, 'coach-1', { showAll: true })).toHaveLength(3);
    expect(filterCoachGroups(groupes, 'coach-1', { role: 'admin' })).toHaveLength(3);
  });

  it('filterAthletesByGroups filtre par groupe_id ou nom de groupe', () => {
    const mine = filterCoachGroups(groupes, 'coach-1');
    expect(filterAthletesByGroups(athletes, mine).map((a) => a.id)).toEqual(['a1', 'a3']);
    expect(filterAthletesByGroups(athletes, [])).toEqual([]);
  });

  it('getTodayCoachSessions filtre par jour et groupes puis trie par heure', () => {
    const schedule = [
      { id: 's1', dayOfWeek: 1, startTime: '18:00', groupId: 'g3' },
      { id: 's2', dayOfWeek: 1, startTime: '16:00', groupId: 'g1' },
      { id: 's3', dayOfWeek: 1, startTime: '17:00', groupId: 'g2' },
      { id: 's4', dayOfWeek: 2, startTime: '15:00', groupId: 'g1' },
    ];
    const mine = filterCoachGroups(groupes, 'coach-1');
    expect(getTodayCoachSessions(schedule, 1, mine).map((s) => s.id)).toEqual(['s2', 's1']);
  });

  it('computeWeeklySessionStats calcule séances et volume en km sur 7 jours', () => {
    const ref = new Date('2026-12-26T12:00:00Z');
    const sessions = [
      { date_seance: '2026-12-26', distance_metres: 2000, statut: 'REALISEE' },
      { date_seance: '2026-12-22', distance_metres: 1500, statut: 'REALISEE' },
      { date_seance: '2026-12-24', distance_metres: 3000, statut: 'ANNULEE' },
      { date_seance: '2026-12-10', distance_metres: 5000, statut: 'REALISEE' },
    ];
    expect(computeWeeklySessionStats(sessions, ref)).toEqual({
      count: 2,
      totalMeters: 3500,
      totalKm: 3.5,
    });
  });
});
