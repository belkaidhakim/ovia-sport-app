import React, { useState, useEffect } from 'react';
import { Camera, Upload, Trash2, ShieldCheck, User, Briefcase, Phone } from 'lucide-react';
import { Modal, Button, Field, Input, Select } from '../ui';
import { compressImageFile } from '../../utils/imageCompressor';
import {
  DIPLOME_OPTIONS,
  SPECIALITE_OPTIONS,
  CONTRACT_TYPES,
} from '../../utils/coachProfileHelpers';
import toast from 'react-hot-toast';

const EMPTY_FORM = {
  user_id: '',
  nom: '',
  prenom: '',
  sexe: 'Homme',
  date_naissance: '',
  photo: null,
  telephone: '',
  email: '',
  adresse: '',
  wilaya: 'Bouira',
  contact_urgence_nom: '',
  contact_urgence_tel: '',
  statut: 'ACTIF',
  type_contrat: 'VACATAIRE',
  specialite: 'École de Natation',
  date_embauche: '',
  taux_horaire: '1000',
  salaire_mensuel: '0',
  rib_ccp: '',
  diplome_principal: '',
  numero_licence_fana: '',
  numero_carte_pro: '',
  bnssa_valide: false,
  bnssa_expiration: '',
  secourisme_valide: false,
  secourisme_expiration: '',
  certificat_medical_expiration: '',
  justificatif_diplome: null,
  justificatif_secourisme: null,
  competences: '',
  notes: '',
};

export default function CoachFormModal({ isOpen, onClose, initialCoach = null, profiles = [], onSave, saving = false }) {
  const [form, setForm] = useState(EMPTY_FORM);

  useEffect(() => {
    if (!isOpen) return;
    if (initialCoach) {
      setForm({
        ...EMPTY_FORM,
        ...initialCoach,
        user_id: initialCoach.user_id || '',
        date_naissance: initialCoach.date_naissance ? String(initialCoach.date_naissance).split('T')[0] : '',
        date_embauche: initialCoach.date_embauche ? String(initialCoach.date_embauche).split('T')[0] : '',
        bnssa_expiration: initialCoach.bnssa_expiration ? String(initialCoach.bnssa_expiration).split('T')[0] : '',
        secourisme_expiration: initialCoach.secourisme_expiration ? String(initialCoach.secourisme_expiration).split('T')[0] : '',
        certificat_medical_expiration: initialCoach.certificat_medical_expiration ? String(initialCoach.certificat_medical_expiration).split('T')[0] : '',
        taux_horaire: String(initialCoach.taux_horaire ?? 0),
        salaire_mensuel: String(initialCoach.salaire_mensuel ?? 0),
        bnssa_valide: Boolean(initialCoach.bnssa_valide),
        secourisme_valide: Boolean(initialCoach.secourisme_valide),
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [isOpen, initialCoach]);

  if (!isOpen) return null;

  const setField = (key, val) => setForm((p) => ({ ...p, [key]: val }));

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, { maxWidth: 420, maxHeight: 500, quality: 0.78 });
      if (compressed) setField('photo', compressed);
    } catch {
      toast.error('Impossible de lire la photo');
    }
  };

  const handleDocUpload = async (e, fieldName, label) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error(`${label} trop lourd (max 4 Mo)`);
      return;
    }
    try {
      const result = file.type.startsWith('image/')
        ? await compressImageFile(file, { maxWidth: 1200, maxHeight: 1600, quality: 0.75 })
        : await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (ev) => resolve(ev.target.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
      if (result) {
        setField(fieldName, result);
        toast.success(`${label} ajouté !`);
      }
    } catch {
      toast.error(`Erreur lecture ${label}`);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.nom.trim() || !form.prenom.trim()) {
      toast.error('Le nom et le prénom sont obligatoires.');
      return;
    }
    onSave({
      ...form,
      nom: form.nom.trim().toUpperCase(),
      prenom: form.prenom.trim(),
      user_id: form.user_id || null,
      date_naissance: form.date_naissance || null,
      date_embauche: form.date_embauche || null,
      bnssa_expiration: form.bnssa_expiration || null,
      secourisme_expiration: form.secourisme_expiration || null,
      certificat_medical_expiration: form.certificat_medical_expiration || null,
      taux_horaire: Math.max(0, Number(form.taux_horaire) || 0),
      salaire_mensuel: Math.max(0, Number(form.salaire_mensuel) || 0),
      bnssa_valide: Boolean(form.bnssa_valide),
      secourisme_valide: Boolean(form.secourisme_valide),
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialCoach ? `Modifier — ${initialCoach.nom} ${initialCoach.prenom}` : 'Nouvelle Fiche Entraîneur'}
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
        {/* 1. IDENTITÉ & PHOTO */}
        <section className="space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1.5 m-0">
            <User size={14} /> Identité &amp; Profil
          </h4>

          <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
            <div className="relative w-20 h-20 rounded-2xl bg-slate-100 dark:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
              {form.photo ? (
                <img src={form.photo} alt="Photo coach" className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-6 h-6 text-slate-400" />
              )}
              <label className="absolute inset-0 cursor-pointer flex items-end justify-center bg-black/0 hover:bg-black/35 transition">
                <span className="sr-only">Changer la photo</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full">
              <Field label="Nom *">
                <Input value={form.nom} onChange={(e) => setField('nom', e.target.value)} required placeholder="Ex: BENALI" />
              </Field>
              <Field label="Prénom *">
                <Input value={form.prenom} onChange={(e) => setField('prenom', e.target.value)} required placeholder="Ex: Karim" />
              </Field>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Sexe">
              <Select value={form.sexe || 'Homme'} onChange={(e) => setField('sexe', e.target.value)}>
                <option value="Homme">Homme</option>
                <option value="Femme">Femme</option>
              </Select>
            </Field>
            <Field label="Date de naissance">
              <Input type="date" value={form.date_naissance} onChange={(e) => setField('date_naissance', e.target.value)} />
            </Field>
            <Field label="Statut">
              <Select value={form.statut} onChange={(e) => setField('statut', e.target.value)}>
                <option value="ACTIF">Actif</option>
                <option value="EN_CONGE">En congé</option>
                <option value="INACTIF">Inactif</option>
              </Select>
            </Field>
            <Field label="Compte lié (/coach)">
              <Select
                value={form.user_id}
                onChange={(e) => {
                  const prof = profiles.find((pr) => pr.id === e.target.value);
                  setForm((p) => ({
                    ...p,
                    user_id: e.target.value,
                    email: p.email || prof?.email || '',
                  }));
                }}
              >
                <option value="">Aucun compte lié</option>
                {profiles.map((pr) => (
                  <option key={pr.id} value={pr.id}>{pr.email} ({pr.role})</option>
                ))}
              </Select>
            </Field>
          </div>
        </section>

        {/* 2. CONTACT & URGENCE */}
        <section className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 m-0">
            <Phone size={14} /> Coordonnées &amp; Contact d&apos;urgence
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Téléphone / WhatsApp">
              <Input value={form.telephone} onChange={(e) => setField('telephone', e.target.value)} placeholder="0555 12 34 56" />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email} onChange={(e) => setField('email', e.target.value)} placeholder="coach@club.dz" />
            </Field>
            <Field label="Wilaya">
              <Input value={form.wilaya} onChange={(e) => setField('wilaya', e.target.value)} placeholder="Bouira" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Adresse">
              <Input value={form.adresse} onChange={(e) => setField('adresse', e.target.value)} placeholder="Rue / Cité" />
            </Field>
            <Field label="Contact d'urgence (Nom)">
              <Input value={form.contact_urgence_nom} onChange={(e) => setField('contact_urgence_nom', e.target.value)} placeholder="Nom proche" />
            </Field>
            <Field label="Contact d'urgence (Tél)">
              <Input value={form.contact_urgence_tel} onChange={(e) => setField('contact_urgence_tel', e.target.value)} placeholder="0661 00 00 00" />
            </Field>
          </div>
        </section>

        {/* 3. DIPLÔMES FANA / DJS & SÉCURITÉ BASSIN */}
        <section className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5 m-0">
            <ShieldCheck size={14} /> Diplômes FANA / DJS &amp; Conformité Bassin
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Diplôme principal">
              <Select value={form.diplome_principal || ''} onChange={(e) => setField('diplome_principal', e.target.value)}>
                <option value="">Sélectionner...</option>
                {DIPLOME_OPTIONS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </Select>
            </Field>
            <Field label="N° Licence Encadrant FANA">
              <Input value={form.numero_licence_fana} onChange={(e) => setField('numero_licence_fana', e.target.value)} placeholder="FAN-ENC-2026-..." />
            </Field>
            <Field label="N° Carte Pro / Agrément DJS">
              <Input value={form.numero_carte_pro} onChange={(e) => setField('numero_carte_pro', e.target.value)} placeholder="DJS-..." />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.bnssa_valide)}
                  onChange={(e) => setField('bnssa_valide', e.target.checked)}
                  className="accent-emerald-600"
                />
                Sauvetage / BNSSA valide
              </label>
              <Input type="date" value={form.bnssa_expiration} onChange={(e) => setField('bnssa_expiration', e.target.value)} />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.secourisme_valide)}
                  onChange={(e) => setField('secourisme_valide', e.target.checked)}
                  className="accent-emerald-600"
                />
                Secourisme / PSC1 valide
              </label>
              <Input type="date" value={form.secourisme_expiration} onChange={(e) => setField('secourisme_expiration', e.target.value)} />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
              <span className="text-xs font-bold block">Aptitude médicale (exp.)</span>
              <Input type="date" value={form.certificat_medical_expiration} onChange={(e) => setField('certificat_medical_expiration', e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs">
              <span className="font-semibold truncate">{form.justificatif_diplome ? '✓ Diplôme joint' : 'Justificatif Diplôme (PDF/Image)'}</span>
              <div className="flex items-center gap-1">
                {form.justificatif_diplome && (
                  <button type="button" onClick={() => setField('justificatif_diplome', null)} className="p-1 text-rose-500 border-0 bg-transparent cursor-pointer">
                    <Trash2 size={14} />
                  </button>
                )}
                <label className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 font-bold cursor-pointer inline-flex items-center gap-1">
                  <Upload size={12} /> Charger
                  <input type="file" accept=".pdf,image/*" onChange={(e) => handleDocUpload(e, 'justificatif_diplome', 'Diplôme')} className="hidden" />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs">
              <span className="font-semibold truncate">{form.justificatif_secourisme ? '✓ Attestation jointe' : 'Justificatif BNSSA / PSC1'}</span>
              <div className="flex items-center gap-1">
                {form.justificatif_secourisme && (
                  <button type="button" onClick={() => setField('justificatif_secourisme', null)} className="p-1 text-rose-500 border-0 bg-transparent cursor-pointer">
                    <Trash2 size={14} />
                  </button>
                )}
                <label className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-bold cursor-pointer inline-flex items-center gap-1">
                  <Upload size={12} /> Charger
                  <input type="file" accept=".pdf,image/*" onChange={(e) => handleDocUpload(e, 'justificatif_secourisme', 'Attestation secourisme')} className="hidden" />
                </label>
              </div>
            </div>
          </div>
        </section>

        {/* 4. CONTRAT, RÉMUNÉRATION & SPÉCIALITÉ */}
        <section className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 m-0">
            <Briefcase size={14} /> Contrat, Spécialité &amp; Paie
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Spécialité principale">
              <Select value={form.specialite} onChange={(e) => setField('specialite', e.target.value)}>
                {SPECIALITE_OPTIONS.map((sp) => (
                  <option key={sp} value={sp}>{sp}</option>
                ))}
              </Select>
            </Field>
            <Field label="Type de contrat">
              <Select value={form.type_contrat} onChange={(e) => setField('type_contrat', e.target.value)}>
                {CONTRACT_TYPES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Date d'embauche">
              <Input type="date" value={form.date_embauche} onChange={(e) => setField('date_embauche', e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Taux horaire (DA/h)">
              <Input type="number" min="0" step="50" value={form.taux_horaire} onChange={(e) => setField('taux_horaire', e.target.value)} />
            </Field>
            <Field label="Salaire mensuel fixe (DA)">
              <Input type="number" min="0" step="500" value={form.salaire_mensuel} onChange={(e) => setField('salaire_mensuel', e.target.value)} />
            </Field>
            <Field label="RIB / Compte CCP">
              <Input value={form.rib_ccp} onChange={(e) => setField('rib_ccp', e.target.value)} placeholder="CCP / Clé ou RIP" />
            </Field>
          </div>
          <Field label="Compétences complémentaires">
            <Input value={form.competences} onChange={(e) => setField('competences', e.target.value)} placeholder="Ex: Spécialiste Dos, École de natation 5-7 ans, Prépa physique..." />
          </Field>
          <Field label="Notes internes direction">
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
              placeholder="Disponibilités, remarques RH, historique..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
            />
          </Field>
        </section>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>Annuler</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Enregistrement...' : initialCoach ? 'Enregistrer les modifications' : 'Créer la Fiche Entraîneur'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
