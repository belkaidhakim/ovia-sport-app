import { describe, it, expect } from 'vitest';
import {
  getExpiryState,
  evaluateCoachCompliance,
  computeCoachWorkload,
} from '../src/utils/coachProfileHelpers.js';

describe('coachProfileHelpers — Fiche & Conformité Entraîneurs', () => {
  const ref = new Date('2026-06-15T12:00:00Z');

  it('getExpiryState distingue VALIDE, BIENTOT, EXPIRE et MANQUANT', () => {
    expect(getExpiryState(null, ref)).toBe('MANQUANT');
    expect(getExpiryState('2026-06-10', ref)).toBe('EXPIRE');
    expect(getExpiryState('2026-07-05', ref, 30)).toBe('BIENTOT');
    expect(getExpiryState('2026-12-31', ref, 30)).toBe('VALIDE');
  });

  it('evaluateCoachCompliance calcule score 100% pour un coach conforme', () => {
    const res = evaluateCoachCompliance(
      {
        diplome_principal: 'Maître-Nageur Sauveteur (MNS)',
        numero_licence_fana: 'FAN-ENC-001',
        bnssa_valide: true,
        bnssa_expiration: '2027-06-01',
        secourisme_valide: true,
        secourisme_expiration: '2027-06-01',
        certificat_medical_expiration: '2027-06-01',
      },
      ref
    );
    expect(res.status).toBe('CONFORME');
    expect(res.score).toBe(100);
    expect(res.alerts).toHaveLength(0);
  });

  it('evaluateCoachCompliance passe NON_CONFORME si BNSSA ou médical expiré', () => {
    const res = evaluateCoachCompliance(
      {
        diplome_principal: 'Éducateur Sportif 1er degré',
        numero_licence_fana: 'FAN-ENC-002',
        bnssa_valide: true,
        bnssa_expiration: '2026-05-01',
        secourisme_valide: true,
        secourisme_expiration: '2027-01-01',
        certificat_medical_expiration: '2027-01-01',
      },
      ref
    );
    expect(res.status).toBe('NON_CONFORME');
    expect(res.alerts.some((a) => a.includes('BNSSA'))).toBe(true);
  });

  it('computeCoachWorkload agrège groupes, nageurs, séances et vacations', () => {
    const coach = { id: 'c1', user_id: 'u1', nom: 'BENALI', prenom: 'Karim' };
    const workload = computeCoachWorkload(coach, {
      groupes: [{ id: 'g1', nom: 'Perf', entraineur_id: 'u1' }, { id: 'g2', nom: 'Autre', entraineur_id: 'u2' }],
      athletes: [{ id: 'a1', groupe_id: 'g1' }, { id: 'a2', groupe_id: 'g1' }, { id: 'a3', groupe_id: 'g2' }],
      sessions: [{ coach_id: 'u1', distance_metres: 2500, statut: 'REALISEE' }],
      vacations: [
        { coach_id: 'u1', duree_heures: 2, taux_horaire: 1000, statut: 'A_PAYER' },
        { coach_id: 'u1', duree_heures: 1.5, taux_horaire: 1000, statut: 'PAYE' },
      ],
    });
    expect(workload.groupsCount).toBe(1);
    expect(workload.athletesCount).toBe(2);
    expect(workload.totalKm).toBe(2.5);
    expect(workload.totalHours).toBe(3.5);
    expect(workload.totalDue).toBe(2000);
    expect(workload.totalPaid).toBe(1500);
  });
});
