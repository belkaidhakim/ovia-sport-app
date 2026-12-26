import React, { useState } from 'react';
import {
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  AlertTriangle,
  Users,
  Download,
  Edit2,
  Trash2,
  MessageCircle,
  Eye,
  Briefcase,
  Award,
  Clock,
} from 'lucide-react';
import { Modal, Button, Badge, Tabs } from '../ui';
import DocumentViewerModal from '../DocumentViewerModal';
import {
  COACH_STATUS_META,
  CONTRACT_TYPES,
  evaluateCoachCompliance,
} from '../../utils/coachProfileHelpers';
import { generateCoachProfilePDF } from '../../utils/coachProfilePdfGenerator';
import { formatDA, formatWhatsAppPhone } from '../../utils/formatters';
import { openWhatsAppChat } from '../../utils/whatsappHelper';
import toast from 'react-hot-toast';

const fmtDate = (val) => {
  if (!val) return 'Non renseigné';
  const d = new Date(val);
  return isNaN(d.getTime()) ? 'Non renseigné' : d.toLocaleDateString('fr-FR');
};

export default function CoachProfileModal({
  coach,
  workload,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  readOnly = false,
}) {
  const [tab, setTab] = useState('identite');
  const [viewerDoc, setViewerDoc] = useState(null);

  if (!isOpen || !coach) return null;

  const compliance = evaluateCoachCompliance(coach);
  const statusMeta = COACH_STATUS_META[coach.statut] || COACH_STATUS_META.ACTIF;
  const contractLabel = CONTRACT_TYPES.find((c) => c.id === coach.type_contrat)?.label || coach.type_contrat || '-';
  const waPhone = formatWhatsAppPhone(coach.telephone);
  const initials = `${(coach.prenom || '')[0] || ''}${(coach.nom || '')[0] || 'C'}`.toUpperCase();

  const handleExportPdf = async () => {
    try {
      const tid = toast.loading('Génération de la fiche PDF...');
      await generateCoachProfilePDF(coach, workload);
      toast.dismiss(tid);
      toast.success('Fiche Entraîneur PDF prête !');
    } catch (err) {
      toast.error('Erreur génération PDF : ' + (err?.message || 'inconnue'));
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Fiche Entraîneur — ${coach.nom} ${coach.prenom}`}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4 max-h-[76vh] overflow-y-auto pr-1">
          {/* En-tête fiche */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#06152e] via-[#0b254a] to-[#083a59] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {coach.photo ? (
                <img
                  src={coach.photo}
                  alt={coach.nom}
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-cyan-400/50 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-cyan-500/20 border border-cyan-300/40 text-cyan-200 font-black text-xl flex items-center justify-center shrink-0">
                  {initials}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-black m-0 truncate">
                    {coach.nom} {coach.prenom}
                  </h3>
                  <Badge status={statusMeta.badgeStatus}>{statusMeta.label}</Badge>
                </div>
                <p className="text-xs text-cyan-200 font-semibold m-0 mt-0.5 truncate">
                  {coach.specialite || 'Entraîneur Natation'} · {coach.diplome_principal || 'Diplôme à renseigner'}
                </p>
                <div className="text-[11px] text-sky-100/80 mt-1 flex flex-wrap gap-3">
                  <span>{workload?.groupsCount || 0} groupe(s)</span>
                  <span>{workload?.athletesCount || 0} nageur(s)</span>
                  <span>Conformité : {compliance.score}%</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              {waPhone && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openWhatsAppChat(waPhone, `Bonjour Coach ${coach.prenom}, `)}
                  className="bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 font-bold border-0"
                >
                  <MessageCircle size={14} /> WhatsApp
                </Button>
              )}
              <Button type="button" variant="secondary" size="sm" onClick={handleExportPdf}>
                <Download size={14} /> PDF
              </Button>
            </div>
          </div>

          <Tabs
            activeId={tab}
            onChange={setTab}
            items={[
              { id: 'identite', label: 'Identité', icon: Phone },
              { id: 'conformite', label: 'Diplômes & Sécurité', icon: ShieldCheck },
              { id: 'activite', label: 'Groupes & Séances', icon: Users },
              { id: 'contrat', label: 'Contrat & Paie', icon: Briefcase },
            ]}
          />

          {tab === 'identite' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold uppercase text-slate-500 text-[10px]">État Civil</div>
                <div><strong>Sexe :</strong> {coach.sexe || '-'}</div>
                <div><strong>Date de naissance :</strong> {fmtDate(coach.date_naissance)}</div>
                <div><strong>Wilaya / Adresse :</strong> {[coach.adresse, coach.wilaya].filter(Boolean).join(', ') || '-'}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold uppercase text-slate-500 text-[10px]">Contacts</div>
                <div className="flex items-center gap-1.5"><Phone size={12} className="text-emerald-500" /> {coach.telephone || '-'}</div>
                <div className="flex items-center gap-1.5"><Mail size={12} className="text-sky-500" /> {coach.email || '-'}</div>
                <div className="flex items-center gap-1.5"><MapPin size={12} className="text-rose-500" /> Urgence : {coach.contact_urgence_nom || '-'} ({coach.contact_urgence_tel || '-'})</div>
              </div>
              {(coach.competences || coach.notes) && (
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold uppercase text-slate-500 text-[10px]">Compétences &amp; Notes</div>
                  {coach.competences && <div><strong>Compétences :</strong> {coach.competences}</div>}
                  {coach.notes && <div className="text-slate-600 dark:text-slate-400 whitespace-pre-line">{coach.notes}</div>}
                </div>
              )}
            </div>
          )}

          {tab === 'conformite' && (
            <div className="space-y-3">
              {compliance.alerts.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle size={14} /> Points de conformité à régulariser ({compliance.alerts.length})
                  </div>
                  <ul className="m-0 pl-4 space-y-0.5">
                    {compliance.alerts.map((al, i) => <li key={i}>{al}</li>)}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-slate-500 uppercase text-[10px] flex items-center gap-1">
                    <Award size={12} /> Qualifications FANA / DJS
                  </div>
                  <div><strong>Diplôme :</strong> {coach.diplome_principal || 'Non renseigné'}</div>
                  <div><strong>Licence FANA :</strong> {coach.numero_licence_fana || 'Non renseigné'}</div>
                  <div><strong>Carte Pro DJS :</strong> {coach.numero_carte_pro || 'Non renseigné'}</div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-slate-500 uppercase text-[10px] flex items-center gap-1">
                    <ShieldCheck size={12} /> Validités Sécurité &amp; Médical
                  </div>
                  {compliance.checks.map((c) => (
                    <div key={c.key} className="flex items-center justify-between gap-2">
                      <span>{c.label}</span>
                      <Badge status={c.state === 'VALIDE' ? 'SUCCESS' : c.state === 'EXPIRE' ? 'DANGER' : 'WARNING'}>
                        {c.state === 'VALIDE' ? 'Valide' : c.state === 'EXPIRE' ? 'Expiré' : c.state === 'BIENTOT' ? 'Expire bientôt' : 'Manquant'}
                      </Badge>
                    </div>
                  ))}
                  <div className="pt-1 text-[11px] text-slate-500">
                    BNSSA : {fmtDate(coach.bnssa_expiration)} · Secourisme : {fmtDate(coach.secourisme_expiration)} · Médical : {fmtDate(coach.certificat_medical_expiration)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {coach.justificatif_diplome && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setViewerDoc({ title: `Diplôme — ${coach.nom} ${coach.prenom}`, src: coach.justificatif_diplome })}
                  >
                    <Eye size={14} /> Voir justificatif Diplôme
                  </Button>
                )}
                {coach.justificatif_secourisme && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setViewerDoc({ title: `Secourisme/BNSSA — ${coach.nom} ${coach.prenom}`, src: coach.justificatif_secourisme })}
                  >
                    <Eye size={14} /> Voir justificatif Secourisme
                  </Button>
                )}
              </div>
            </div>
          )}

          {tab === 'activite' && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Groupes</div>
                  <div className="text-xl font-black text-slate-900 dark:text-white">{workload?.groupsCount || 0}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Nageurs</div>
                  <div className="text-xl font-black text-sky-600 dark:text-sky-400">{workload?.athletesCount || 0}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Volume cahier</div>
                  <div className="text-xl font-black text-emerald-600 dark:text-emerald-400">{workload?.totalKm || 0} km</div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-slate-500 uppercase text-[10px]">Groupes assignés</div>
                {(!workload?.groups || workload.groups.length === 0) ? (
                  <p className="text-slate-500 italic m-0">Aucun groupe lié à ce compte entraîneur (assignez-le dans Groupes &amp; Couloirs).</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {workload.groups.map((g) => <Badge key={g.id} status="INFO">{g.nom}</Badge>)}
                  </div>
                )}
              </div>

              {workload?.sessions?.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-bold text-slate-500 uppercase text-[10px]">Dernières séances consignées</div>
                  {workload.sessions.slice(0, 5).map((s) => (
                    <div key={s.id} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">{s.theme}</span> · <span className="text-slate-500">{fmtDate(s.date_seance)}</span>
                      </div>
                      <span className="font-mono font-bold text-sky-600">{Number(s.distance_metres || 0)} m</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'contrat' && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-slate-500 uppercase text-[10px]">Conditions contractuelles</div>
                  <div><strong>Contrat :</strong> {contractLabel}</div>
                  <div><strong>Date d&apos;embauche :</strong> {fmtDate(coach.date_embauche)}</div>
                  <div><strong>Taux horaire :</strong> {formatDA(coach.taux_horaire || 0)} / h</div>
                  <div><strong>Salaire fixe mensuel :</strong> {formatDA(coach.salaire_mensuel || 0)}</div>
                  {!readOnly && <div><strong>RIB / CCP :</strong> <span className="font-mono">{coach.rib_ccp || 'Non renseigné'}</span></div>}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-slate-500 uppercase text-[10px] flex items-center gap-1">
                    <Clock size={12} /> Bilan vacations
                  </div>
                  <div><strong>Heures pointées :</strong> {workload?.totalHours || 0} h</div>
                  <div className="text-amber-600 dark:text-amber-400"><strong>Reste à payer :</strong> {formatDA(workload?.totalDue || 0)}</div>
                  <div className="text-emerald-600 dark:text-emerald-400"><strong>Déjà payé :</strong> {formatDA(workload?.totalPaid || 0)}</div>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div>
              {!readOnly && onDelete && (
                <Button type="button" variant="danger" size="sm" onClick={() => onDelete(coach)}>
                  <Trash2 size={14} /> Supprimer
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {!readOnly && onEdit && (
                <Button type="button" variant="primary" size="sm" onClick={() => onEdit(coach)}>
                  <Edit2 size={14} /> Modifier la fiche
                </Button>
              )}
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>Fermer</Button>
            </div>
          </div>
        </div>
      </Modal>

      {viewerDoc && (
        <DocumentViewerModal
          doc={viewerDoc}
          filePrefix="Justificatif_Entraineur"
          onClose={() => setViewerDoc(null)}
        />
      )}
    </>
  );
}
