/**
 * =====================================================
 * OVIA SPORT — Générateur Fiche Entraîneur PDF (A4)
 * =====================================================
 * Produit une fiche officielle complète (DJS / FANA / RH)
 * avec photo, contact, diplômes, conformité bassin, contrat
 * et charge d'encadrement.
 */

import { loadClubLogoBase64 } from './pdfHelpers';
import { saveOrSharePdf } from './pdfExportHelper';
import { formatDA } from './formatters';
import { CURRENT_SEASON } from '../config/constants';
import { COACH_STATUS_META, CONTRACT_TYPES, evaluateCoachCompliance } from './coachProfileHelpers';

const fmtDate = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR');
};

export async function generateCoachProfilePDF(coach, workload = null) {
  if (!coach) return;

  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoBase64 = await loadClubLogoBase64();
  const compliance = evaluateCoachCompliance(coach);

  const statusLabel = COACH_STATUS_META[coach.statut]?.label || coach.statut || 'Actif';
  const contractLabel = CONTRACT_TYPES.find((c) => c.id === coach.type_contrat)?.label || coach.type_contrat || '-';
  const fullName = `${(coach.nom || '').toUpperCase()} ${coach.prenom || ''}`.trim() || 'ENTRAÎNEUR';

  // Bandeau haut
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 6, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 6, 210, 2, 'F');

  let headerX = 16;
  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'JPEG', 16, 12, 19, 19);
      headerX = 39;
    } catch {}
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('OVIA SPORT', headerX, 18.5);
  doc.setFontSize(8.5);
  doc.setTextColor(14, 165, 233);
  doc.text('FICHE OFFICIELLE ENTRAÎNEUR & ENCADREMENT', headerX, 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Saison ${CURRENT_SEASON} · Éditée le ${new Date().toLocaleDateString('fr-FR')}`, headerX, 29);

  // Encadré Statut / Conformité
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(142, 12, 52, 20, 2.5, 2.5, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(142, 12, 52, 20, 2.5, 2.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`STATUT : ${statusLabel.toUpperCase()}`, 168, 19, { align: 'center' });
  doc.setFontSize(8);
  const compColor = compliance.status === 'CONFORME' ? [5, 150, 105] : compliance.status === 'NON_CONFORME' ? [225, 29, 72] : [217, 119, 6];
  doc.setTextColor(...compColor);
  doc.text(`Conformité : ${compliance.score}%`, 168, 26, { align: 'center' });

  doc.setDrawColor(226, 232, 240);
  doc.line(16, 36, 194, 36);

  // Section 1 : Identité & Photo
  let y = 42;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(16, y, 178, 38, 3, 3, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(16, y, 178, 38, 3, 3, 'S');

  let infoX = 22;
  if (coach.photo && String(coach.photo).startsWith('data:image')) {
    try {
      const fmt = coach.photo.includes('png') ? 'PNG' : 'JPEG';
      doc.addImage(coach.photo, fmt, 21, y + 4, 26, 30);
      infoX = 52;
    } catch {}
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(fullName, infoX, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Spécialité : ${coach.specialite || '-'}`, infoX, y + 16.5);
  doc.text(`Tél / WhatsApp : ${coach.telephone || '-'}   ·   Email : ${coach.email || '-'}`, infoX, y + 22);
  doc.text(`Né(e) le : ${fmtDate(coach.date_naissance)}   ·   Sexe : ${coach.sexe || '-'}   ·   Wilaya : ${coach.wilaya || '-'}`, infoX, y + 27.5);
  doc.text(`Urgence : ${coach.contact_urgence_nom || '-'} (${coach.contact_urgence_tel || '-'})`, infoX, y + 33);

  y += 45;

  // Helper section header
  const drawSectionTitle = (title) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(16, y, 3, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(title, 22, y + 4.6);
    y += 10;
  };

  const drawRow = (label, value, xLeft = 18, width = 176) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(71, 85, 105);
    doc.text(label, xLeft, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(value || '-'), xLeft + 58, y);
    doc.setDrawColor(241, 245, 249);
    doc.line(xLeft, y + 2, xLeft + width, y + 2);
    y += 7;
  };

  // Section 2 : Diplômes & Conformité Bassin
  drawSectionTitle('DIPLÔMES FANA / DJS & SÉCURITÉ BASSIN');
  drawRow('Diplôme principal', coach.diplome_principal || 'Non renseigné');
  drawRow('N° Licence Encadrant FANA', coach.numero_licence_fana || 'Non renseigné');
  drawRow('N° Carte Professionnelle / DJS', coach.numero_carte_pro || 'Non renseigné');
  drawRow(
    'Sauvetage aquatique / BNSSA',
    coach.bnssa_valide ? `Valide (exp. ${fmtDate(coach.bnssa_expiration)})` : 'Non validé / manquant'
  );
  drawRow(
    'Secourisme (PSC1 / Premiers soins)',
    coach.secourisme_valide ? `Valide (exp. ${fmtDate(coach.secourisme_expiration)})` : 'Non validé / manquant'
  );
  drawRow("Certificat médical d'aptitude", fmtDate(coach.certificat_medical_expiration));

  y += 4;

  // Section 3 : Contrat & Rémunération
  drawSectionTitle('CONTRAT, AFFECTATION & RÉMUNÉRATION');
  drawRow('Type de contrat', contractLabel);
  drawRow("Date d'embauche", fmtDate(coach.date_embauche));
  drawRow('Taux horaire / Salaire fixe', `${formatDA(coach.taux_horaire || 0)}/h  ·  Mensuel : ${formatDA(coach.salaire_mensuel || 0)}`);
  drawRow('RIB / Compte CCP', coach.rib_ccp || 'Non renseigné');

  if (workload) {
    y += 4;
    drawSectionTitle('CHARGE & ACTIVITÉ ENREGISTRÉE');
    const groupNames = (workload.groups || []).map((g) => g.nom).join(', ') || 'Aucun groupe lié';
    drawRow('Groupes encadrés', `${workload.groupsCount} (${groupNames})`);
    drawRow('Nageurs suivis', `${workload.athletesCount} athlète(s)`);
    drawRow('Cahier de séances', `${workload.sessionsCount} séance(s) · ${workload.totalKm} km cumulés`);
    drawRow('Vacations pointées', `${workload.totalHours} h · Dû : ${formatDA(workload.totalDue)} · Payé : ${formatDA(workload.totalPaid)}`);
  }

  if (coach.competences || coach.notes) {
    y += 4;
    drawSectionTitle('COMPÉTENCES & OBSERVATIONS');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    const notesText = [coach.competences, coach.notes].filter(Boolean).join('\n');
    const lines = doc.splitTextToSize(notesText, 174);
    doc.text(lines, 18, y);
    y += lines.length * 4.5 + 4;
  }

  // Signatures
  const sigY = Math.max(y + 8, 240);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(16, sigY, 82, 26, 2, 2, 'S');
  doc.roundedRect(112, sigY, 82, 26, 2, 2, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text("Visa Direction Ovia Sport", 57, sigY + 6, { align: 'center' });
  doc.text("Signature de l'Entraîneur", 153, sigY + 6, { align: 'center' });

  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(`Document confidentiel RH — Club Sportif Ovia Sport · Saison ${CURRENT_SEASON}`, 105, 286, { align: 'center' });

  const fileName = `Fiche_Entraineur_${(coach.nom || 'Coach').replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
  await saveOrSharePdf(doc, fileName);
  return fileName;
}
