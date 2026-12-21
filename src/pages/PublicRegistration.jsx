import React, { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { 
  Sun, 
  Moon, 
  ArrowLeft, 
  Download, 
  Lock, 
  Phone, 
  FileText, 
  FileCheck, 
  Camera, 
  Upload, 
  Trash2, 
  MapPin, 
  MessageCircle, 
  HeartPulse, 
  Check, 
  Info, 
  Plus, 
  X
} from "lucide-react";
import { supabase } from "../supabaseClient";
import { useRegistrationSettings } from "../hooks/useRegistrationSettings";
import { useClubPricing } from "../hooks/useClubPricing";
import { useTheme } from "../contexts/ThemeContext";
import { CURRENT_SEASON } from "../config/constants";
import { generateOfficialRegistrationFormPdf } from "../utils/registrationFormPdfGenerator";
import { compressImageFile } from "../utils/imageCompressor";
import { getSwimmingCategory } from "../utils/swimmingCategories";
import toast from "react-hot-toast";

export const PROGRAMMES_CONFIG = {
  apprentissage: {
    id: "apprentissage",
    title: "Apprentissage",
    ageRange: "5 - 7 ans",
    badge: "École de Natation",
    color: "from-cyan-500 to-blue-600",
    description: "Acquérir l'aisance aquatique en toute confiance, vaincre l'appréhension et maîtriser les bases techniques."
  },
  perfectionnement: {
    id: "perfectionnement",
    title: "Perfectionnement",
    ageRange: "8 - 10 ans",
    badge: "Le plus demandé · Technique 4 Nages",
    color: "from-blue-600 to-cyan-500",
    description: "Perfectionnement technique des 4 nages, virages culbutes, départs et développement de l'endurance."
  },
  competition: {
    id: "competition",
    title: "Compétition",
    ageRange: "7 - 10 ans",
    badge: "Pôle Compétition Jeunes",
    color: "from-purple-600 to-indigo-600",
    description: "Filière sportive pour jeunes nageurs motivés : vitesse, plots de départ, chronométrage officiel et meetings."
  }
};

export default function PublicRegistration() {
  const { theme, toggleTheme } = useTheme();
  const { isOpen: isRegistrationOpen, loading: settingsLoading } = useRegistrationSettings();
  const { fraisInscription, cotisationAdhesion } = useClubPricing();
  const [searchParams, setSearchParams] = useSearchParams();

  // Détection du programme présélectionné depuis l'URL (?programme=apprentissage|perfectionnement|competition|elite)
  const resolveProgrammeKey = (raw) => {
    if (!raw) return null;
    const str = raw.toLowerCase();
    if (str.includes("comp") || str.includes("elite")) return "competition";
    if (str.includes("perf")) return "perfectionnement";
    if (str.includes("appr")) return "apprentissage";
    return Object.keys(PROGRAMMES_CONFIG).find(k => str.includes(k)) || null;
  };

  const initialProgKey = (() => {
    const raw = searchParams.get("programme") || searchParams.get("groupe") || "";
    return resolveProgrammeKey(raw);
  })();

  const [selectedProgramme, setSelectedProgramme] = useState(initialProgKey);

  // Synchronisation si l'URL change
  useEffect(() => {
    const raw = searchParams.get("programme") || searchParams.get("groupe") || "";
    const found = resolveProgrammeKey(raw);
    if (found && found !== selectedProgramme) {
      setSelectedProgramme(found);
    }
  }, [searchParams]);

  // ÉTAPE 1 : IDENTITÉ
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [lieuNaissance, setLieuNaissance] = useState("");
  const [sexe, setSexe] = useState("");
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  // ÉTAPE 2 : COORDONNÉES ADAPTÉES À L'ÂGE
  // Téléphone direct : obligatoire pour les majeurs, optionnel pour les ados
  const [athletePhone, setAthletePhone] = useState("");
  const [showChildPhone, setShowChildPhone] = useState(false);

  // Pour les mineurs (< 18 ans) : Tuteur légal obligatoire
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [parentRelation, setParentRelation] = useState("Père");
  const [hasSecondaryEmergency, setHasSecondaryEmergency] = useState(false);

  // Contact d'urgence : obligatoire pour majeurs, optionnel 2nd contact pour mineurs
  const [emergencyContactName, setEmergencyContactName] = useState("");
  const [emergencyContactPhone, setEmergencyContactPhone] = useState("");
  const [emergencyContactRelation, setEmergencyContactRelation] = useState("Conjoint(e)");

  // ÉTAPE 3 : DOCUMENTS
  const [certificatMedical, setCertificatMedical] = useState(null);
  const [certificatMedicalName, setCertificatMedicalName] = useState("");
  const [extraitNaissance, setExtraitNaissance] = useState(null);
  const [extraitNaissanceName, setExtraitNaissanceName] = useState("");
  const [autorisationParentale, setAutorisationParentale] = useState(null);
  const [autorisationParentaleName, setAutorisationParentaleName] = useState("");

  // CONSENTEMENTS OFFICIELS (non pré-cochés — conformité Loi 18-07)
  const [reglementAccepte, setReglementAccepte] = useState(false);
  const [consentementLoi1807, setConsentementLoi1807] = useState(false);

  // STATUT DU FORMULAIRE
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [dossierNumber, setDossierNumber] = useState("");

  // Calcul automatique de la catégorie selon l'âge (unifié avec FANA)
  const getCategoryInfo = (dateString) => {
    if (!dateString) return null;
    const cat = getSwimmingCategory(dateString);
    if (!cat || cat.code === "NA" || cat.age === null || cat.age < 3 || cat.age > 95) return null;

    return {
      age: cat.age,
      category: cat.label,
      isMinor: cat.age < 18
    };
  };

  const categoryInfo = getCategoryInfo(birthDate);
  const isMinor = categoryInfo ? categoryInfo.isMinor : null;

  // Ajustement de la relation d'urgence par défaut selon l'âge détecté
  useEffect(() => {
    if (isMinor === true) {
      if (emergencyContactRelation === "Conjoint(e)") {
        setEmergencyContactRelation("Mère");
      }
    } else if (isMinor === false) {
      if (emergencyContactRelation === "Mère" || emergencyContactRelation === "Père") {
        setEmergencyContactRelation("Conjoint(e)");
      }
    }
  }, [isMinor]);

  // Traitement et compression de la photo
  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error("La photo ne doit pas dépasser 8 Mo.");
      return;
    }
    const toastId = toast.loading("Optimisation de la photo...");
    try {
      const compressed = await compressImageFile(file, 400, 500, 0.78);
      setPhoto(compressed);
      setPhotoPreview(compressed);
      toast.dismiss(toastId);
      toast.success("Photo d'identité chargée !");
    } catch (err) {
      toast.dismiss(toastId);
      console.error(err);
      toast.error("Erreur lors de la préparation de la photo.");
    }
  };

  const handleRemovePhoto = () => {
    setPhoto(null);
    setPhotoPreview(null);
  };

  // Traitement et compression des documents officiels
  const handleDocumentUpload = async (e, setDoc, setDocName, label) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error(`${label} : le fichier ne doit pas dépasser 10 Mo.`);
      return;
    }
    const toastId = toast.loading(`Optimisation de ${label}...`);
    try {
      const dataUrl = await compressImageFile(file, 1200, 1600, 0.75);
      if (dataUrl) {
        setDoc(dataUrl);
        setDocName(file.name);
        toast.dismiss(toastId);
        toast.success(`${label} prêt !`);
      } else {
        throw new Error("Format non reconnu");
      }
    } catch (err) {
      toast.dismiss(toastId);
      console.error(err);
      toast.error(`Erreur de lecture pour ${label}`);
    }
  };

  // Téléchargement du formulaire vierge à faire signer par le médecin
  const handleDownloadBlankForm = async () => {
    try {
      const toastId = toast.loading("Génération de la fiche officielle d'inscription vierge...");
      await generateOfficialRegistrationFormPdf({
        isBlank: true,
        fraisInscription,
        cotisationAdhesion
      });
      toast.dismiss(toastId);
      toast.success("Fiche d'inscription vierge téléchargée avec succès !");
    } catch (err) {
      console.error(err);
      toast.error("Erreur lors de la génération du formulaire : " + err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!nom.trim() || !prenom.trim() || !birthDate || !sexe) {
      toast.error("Veuillez renseigner le nom, prénom, date de naissance et sexe (*)");
      return;
    }

    const minor = categoryInfo?.age !== undefined && categoryInfo?.age !== null 
      ? categoryInfo.age < 18 
      : true;

    // Validation adaptée à l'âge
    if (minor) {
      // Pour les mineurs : Tuteur légal obligatoire
      if (!parentName.trim()) {
        toast.error("Pour un candidat mineur (< 18 ans), veuillez renseigner le nom du parent ou tuteur légal (*).");
        return;
      }
      if (!parentPhone.trim()) {
        toast.error("Pour un candidat mineur (< 18 ans), veuillez renseigner le téléphone WhatsApp du parent (*).");
        return;
      }
      if (hasSecondaryEmergency) {
        if (!emergencyContactName.trim() || !emergencyContactPhone.trim()) {
          toast.error("Veuillez renseigner le nom et le numéro de téléphone du second contact d'urgence (*).");
          return;
        }
      }
    } else {
      // Pour les majeurs : Téléphone direct WhatsApp et Contact d'urgence obligatoires
      if (!athletePhone.trim()) {
        toast.error("Veuillez renseigner votre numéro de téléphone WhatsApp (*).");
        return;
      }
      if (!emergencyContactName.trim()) {
        toast.error("Pour votre sécurité au complexe sportif, veuillez indiquer le nom de votre contact d'urgence (*).");
        return;
      }
      if (!emergencyContactPhone.trim()) {
        toast.error("Pour votre sécurité au complexe sportif, veuillez indiquer le numéro de votre contact d'urgence (*).");
        return;
      }
    }

    if (!reglementAccepte) {
      toast.error("Veuillez accepter le règlement intérieur du club avant d'envoyer votre demande.");
      return;
    }

    if (!consentementLoi1807) {
      toast.error("Veuillez confirmer votre consentement au traitement des données (Loi 18-07).");
      return;
    }

    setSubmitting(true);
    const numDossier = `OVS-${Date.now().toString().slice(-6)}`;
    setDossierNumber(numDossier);

    const cat = categoryInfo?.category || "Seniors (19 ans et plus)";

    // Nettoyage des numéros
    const cleanAdultPhone = athletePhone.trim().replace(/\s+/g, "");
    const cleanParentPhone = parentPhone.trim() ? parentPhone.trim().replace(/\s+/g, "") : null;
    const cleanChildPhone = showChildPhone && athletePhone.trim() ? athletePhone.trim().replace(/\s+/g, "") : null;

    // Contact d'urgence effectif
    const effectiveEmergencyName = minor
      ? (hasSecondaryEmergency ? emergencyContactName.trim() : parentName.trim())
      : emergencyContactName.trim();

    const effectiveEmergencyPhone = minor
      ? (hasSecondaryEmergency ? emergencyContactPhone.trim().replace(/\s+/g, "") : cleanParentPhone)
      : emergencyContactPhone.trim().replace(/\s+/g, "");

    const effectiveEmergencyRel = minor
      ? (hasSecondaryEmergency ? (emergencyContactRelation || "Proche") : (parentRelation || "Parent / Tuteur légal"))
      : (emergencyContactRelation || "Contact d'urgence");

    const chosenProg = selectedProgramme ? PROGRAMMES_CONFIG[selectedProgramme] : null;
    const progLabel = chosenProg ? `${chosenProg.title} (${chosenProg.ageRange})` : null;

    // Résumé médical / administratif dans observations_medicales
    let medicalObservations = progLabel ? `[Filière souhaitée: ${progLabel}] | ` : "";
    medicalObservations += minor
      ? `Tuteur légal: ${parentName.trim()} (${parentRelation || 'Parent'} - ${cleanParentPhone})`
      : `Contact urgence: ${effectiveEmergencyName} (${effectiveEmergencyPhone} - ${effectiveEmergencyRel})`;

    if (minor && hasSecondaryEmergency) {
      medicalObservations += ` | Second contact urgence: ${effectiveEmergencyName} (${effectiveEmergencyPhone} - ${effectiveEmergencyRel})`;
    }
    if (minor && cleanChildPhone) {
      medicalObservations += ` | Tél direct enfant: ${cleanChildPhone}`;
    }

    const assignedGroupe = progLabel ? `${chosenProg.title} · ${cat}` : cat;

    // Schéma universel Supabase
    const basePayload = {
      numero_dossier: numDossier,
      nom: nom.trim().toUpperCase(),
      prenom: prenom.trim(),
      date_naissance: birthDate,
      lieu_naissance: lieuNaissance.trim() || null,
      photo: photo || null,
      certificat_medical: certificatMedical || null,
      extrait_naissance: extraitNaissance || null,
      autorisation_parentale: minor ? (autorisationParentale || null) : null,
      sexe: sexe === "F" ? "Femme" : "Homme",
      telephone: minor ? (cleanChildPhone || cleanParentPhone) : cleanAdultPhone,
      telephone_parent: minor ? cleanParentPhone : null,
      observations_medicales: medicalObservations,
      groupe_nom: assignedGroupe,
      statut: "EN_ATTENTE",
      date_demande: new Date().toISOString(),
      reglement_accepte: Boolean(reglementAccepte),
      consentement_loi_18_07: Boolean(consentementLoi1807)
    };

    // 1. Sauvegarde Supabase avec stratégie résiliente (auto-repli si colonnes étendues non présentes)
    try {
      let payloadToTry = {
        ...basePayload,
        nom_parent: minor ? (parentName.trim() || null) : null,
        categorie: cat,
        filiere_souhaitee: progLabel,
        contact_urgence: effectiveEmergencyPhone,
        nom_contact_urgence: effectiveEmergencyName,
        lien_contact_urgence: effectiveEmergencyRel
      };

      let { error } = await supabase.from("inscriptions").insert([payloadToTry]);

      if (error && (error.code === "PGRST204" || error.message?.includes("column") || error.message?.includes("schema cache"))) {
        console.warn("Colonnes étendues non trouvées dans inscriptions, repli sur le schéma standard:", error.message);
        const retryPayload = { ...basePayload };
        let retry = await supabase.from("inscriptions").insert([retryPayload]);
        if (retry.error && (retry.error.message?.includes("extrait_naissance") || retry.error.message?.includes("autorisation_parentale"))) {
          delete retryPayload.extrait_naissance;
          delete retryPayload.autorisation_parentale;
          retry = await supabase.from("inscriptions").insert([retryPayload]);
        }
        error = retry.error;
      }

      if (error) {
        console.error("Erreur critique Supabase insert:", error);
        toast.error("Erreur lors de l'enregistrement sur le serveur : " + (error.message || "Vérifiez votre connexion"));
        setSubmitting(false);
        return;
      }
    } catch (err) {
      console.error("Exception insertion Supabase:", err);
      toast.error("Erreur de connexion au serveur : " + (err.message || "Erreur inconnue"));
      setSubmitting(false);
      return;
    }

    // 2. Sauvegarde locale de secours
    try {
      const stored = localStorage.getItem("local_inscriptions_backup");
      const list = stored ? JSON.parse(stored) : [];
      list.unshift({ 
        ...basePayload, 
        nom_parent: minor ? (parentName.trim() || null) : null,
        categorie: cat,
        filiere_souhaitee: progLabel,
        contact_urgence: effectiveEmergencyPhone,
        nom_contact_urgence: effectiveEmergencyName,
        lien_contact_urgence: effectiveEmergencyRel,
        id: `local-${Date.now()}` 
      });
      localStorage.setItem("local_inscriptions_backup", JSON.stringify(list));
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new CustomEvent("scb_inscriptions_updated"));
    } catch (err) {
      console.warn("Erreur sauvegarde locale:", err);
    }

    setSubmitting(false);
    setSubmitted(true);
    toast.success("Demande d'inscription enregistrée avec succès !");
  };

  const handleDownloadPdf = async () => {
    try {
      const minor = categoryInfo?.age !== undefined && categoryInfo?.age !== null 
        ? categoryInfo.age < 18 
        : false;

      const cleanParentPhone = parentPhone.trim() ? parentPhone.trim().replace(/\s+/g, "") : null;
      const cleanChildPhone = showChildPhone && athletePhone.trim() ? athletePhone.trim().replace(/\s+/g, "") : null;

      const effectiveEmergencyName = minor
        ? (hasSecondaryEmergency ? emergencyContactName.trim() : parentName.trim())
        : emergencyContactName.trim();

      const effectiveEmergencyPhone = minor
        ? (hasSecondaryEmergency ? emergencyContactPhone.trim().replace(/\s+/g, "") : cleanParentPhone)
        : emergencyContactPhone.trim().replace(/\s+/g, "");

      const effectiveEmergencyRel = minor
        ? (hasSecondaryEmergency ? (emergencyContactRelation || "Proche") : (parentRelation || "Parent / Tuteur légal"))
        : (emergencyContactRelation || "Contact d'urgence");

      const chosenProg = selectedProgramme ? PROGRAMMES_CONFIG[selectedProgramme] : null;
      const progLabel = chosenProg ? `${chosenProg.title} (${chosenProg.ageRange})` : null;
      const assignedGroupe = progLabel ? `${chosenProg.title} · ${categoryInfo?.category || "Natation"}` : (categoryInfo?.category || "Natation");

      let pdfObservations = progLabel ? `[Filière: ${progLabel}] | ` : '';
      pdfObservations += minor
        ? `Tuteur légal: ${parentName.trim()} (${parentRelation || 'Parent'}) | Urgence: ${effectiveEmergencyName} (${effectiveEmergencyPhone})`
        : `Contact urgence: ${effectiveEmergencyName} (${effectiveEmergencyPhone} - ${effectiveEmergencyRel})`;

      await generateOfficialRegistrationFormPdf({
        data: {
          nom: nom.trim().toUpperCase(),
          prenom: prenom.trim(),
          date_naissance: birthDate,
          lieu_naissance: lieuNaissance.trim(),
          photo: photo,
          sexe: sexe === "F" ? "Femme" : "Homme",
          telephone: minor ? (cleanChildPhone || cleanParentPhone) : athletePhone.trim(),
          telephone_parent: minor ? cleanParentPhone : null,
          nom_parent: minor ? `${parentName.trim()} (${parentRelation || 'Parent'})` : null,
          contact_urgence: effectiveEmergencyPhone,
          nom_contact_urgence: effectiveEmergencyName,
          lien_contact_urgence: effectiveEmergencyRel,
          isMinor: minor,
          observations_medicales: pdfObservations
        },
        numeroDossier: dossierNumber || `OVS-${Date.now().toString().slice(-6)}`,
        photoBase64: photo,
        selectedGroupeNom: assignedGroupe
      });
      toast.success("Fiche officielle PDF téléchargée !");
    } catch (err) {
      console.error(err);
      toast.error("Erreur lors de la génération du PDF");
    }
  };

  const resetForm = () => {
    setNom("");
    setPrenom("");
    setBirthDate("");
    setLieuNaissance("");
    setPhoto(null);
    setPhotoPreview(null);
    setCertificatMedical(null);
    setCertificatMedicalName("");
    setExtraitNaissance(null);
    setExtraitNaissanceName("");
    setSexe("");
    setAthletePhone("");
    setShowChildPhone(false);
    setParentName("");
    setParentPhone("");
    setParentRelation("Père");
    setHasSecondaryEmergency(false);
    setEmergencyContactName("");
    setEmergencyContactPhone("");
    setEmergencyContactRelation("Conjoint(e)");
    setSubmitted(false);
  };

  // Message WhatsApp adapté pour le secrétariat
  const whatsappPreRegistrationMessage = isMinor
    ? `Bonjour Ovia Sport, je viens de finaliser la pré-inscription de mon enfant ${prenom.trim()} ${nom.trim()} (Dossier N° ${dossierNumber || '-'}). Pouvez-vous me confirmer les créneaux et les prochaines étapes ? Merci.`
    : `Bonjour Ovia Sport, je viens de finaliser ma pré-inscription (Dossier N° ${dossierNumber || '-'}). Pouvez-vous me confirmer les créneaux d'entraînement ? Merci.`;

  // ÉCRAN 1 : INSCRIPTIONS CLÔTURÉES
  if (!settingsLoading && !isRegistrationOpen && !submitted) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] flex items-center justify-center p-6 text-slate-900 dark:text-slate-100 transition-colors">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center shadow-xl">
          <div className="w-16 h-16 bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-extrabold mb-2">Inscriptions Clôturées</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            Les pré-inscriptions en ligne pour le club <strong>Ovia Sport</strong> sont temporairement suspendues par l'administration du club.
          </p>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left text-xs space-y-2 mb-6">
            <div className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Phone size={14} className="text-sky-500" /> Contact Secrétariat & WhatsApp :
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              Pour toute demande d'adhésion exceptionnelle ou inscription tardive, contactez le club au <strong>0770 71 98 68</strong>.
            </p>
            <a 
              href="https://wa.me/213770719868?text=Bonjour,%20je%20souhaite%20des%20renseignements%20pour%20une%20inscription%20au%20club%20Ovia%20Sport."
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline pt-1"
            >
              <MessageCircle size={14} /> Contacter sur WhatsApp (0770 71 98 68)
            </a>
          </div>
          <Link
            to="/"
            className="w-full inline-block py-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-sm transition"
          >
            Retour à l'accueil
          </Link>
        </div>
      </div>
    );
  }

  // ÉCRAN 2 : CONFIRMATION DE SUCCÈS
  if (submitted) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] flex items-center justify-center p-6 text-slate-900 dark:text-slate-100 transition-colors relative">
        {/* Toggle Thème */}
        <div className="absolute top-6 right-6">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-sm"
            title={theme === "dark" ? "Mode clair" : "Mode sombre"}
          >
            {theme === "dark" ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} />}
          </button>
        </div>

        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center shadow-xl">
          <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-3xl rounded-2xl flex items-center justify-center mx-auto mb-4">
            ✓
          </div>
          <h2 className="text-2xl font-extrabold mb-1">Pré-inscription Validée !</h2>
          
          {dossierNumber && (
            <div className="inline-block px-3 py-1 bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 rounded-lg text-xs font-mono font-bold my-2">
              Dossier N° {dossierNumber}
            </div>
          )}

          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            Votre dossier a bien été transmis à la direction du club. Un message de confirmation vous sera envoyé par le secrétariat.
          </p>

          <div className="space-y-3">
            <button
              onClick={resetForm}
              className="w-full py-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm transition shadow-lg shadow-sky-600/25"
            >
              Inscrire un autre membre
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs transition flex items-center justify-center gap-2"
            >
              <Download size={14} className="text-sky-500" />
              Télécharger mon récapitulatif officiel (PDF)
            </button>

            <a
              href={`https://wa.me/213770719868?text=${encodeURIComponent(whatsappPreRegistrationMessage)}`}
              target="_blank"
              rel="noreferrer"
              className="w-full py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-xs transition flex items-center justify-center gap-2"
            >
              <MessageCircle size={14} className="text-emerald-500" />
              Échanger avec le Secrétariat sur WhatsApp (0770 71 98 68)
            </a>

            <button
              type="button"
              onClick={handleDownloadBlankForm}
              className="w-full py-2 rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 text-xs font-medium transition flex items-center justify-center gap-1.5"
            >
              <FileText size={13} />
              Télécharger la fiche vierge pour le médecin traitant
            </button>

            <Link
              to="/"
              className="inline-block text-xs font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition pt-2"
            >
              ← Retour au site officiel Ovia Sport
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ÉCRAN 3 : FORMULAIRE D'INSCRIPTION PRINCIPAL
  return (
    <div className="min-h-screen safe-top safe-bottom bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 py-8 sm:py-10 px-4 sm:px-6 transition-colors relative">
      
      {/* BARRE SUPÉRIEURE : RETOUR ACCUEIL & BASCULE THÈME */}
      <div className="max-w-3xl mx-auto flex items-center justify-between mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2 rounded-xl shadow-sm"
        >
          <ArrowLeft size={15} />
          Retour au site
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-sm"
          title={theme === "dark" ? "Mode clair" : "Mode sombre"}
        >
          {theme === "dark" ? <Sun size={17} className="text-amber-400" /> : <Moon size={17} />}
        </button>
      </div>

      {/* EN-TÊTE DU CLUB */}
      <div className="max-w-3xl mx-auto text-center mb-8">
        <div className="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-sky-600 to-cyan-400 text-white text-3xl font-black shadow-lg shadow-sky-600/30 mb-4 overflow-hidden">
          <img 
            src="/logo.jpg" 
            alt="Logo Ovia Sport" 
            className="w-full h-full object-cover absolute inset-0"
            onError={(e) => { e.currentTarget.style.display = "none"; }}
          />
          <span className="relative z-0">O</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Ovia Sport · Inscription Saison {CURRENT_SEASON}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-lg mx-auto">
          Pré-inscription simple et rapide en 3 étapes. Le formulaire s'adapte automatiquement selon l'âge de l'adhérent.
        </p>
      </div>

      {/* BANDEAU FICHE D'INSCRIPTION VIERGE (TÉLÉCHARGEMENT DIRECT POUR VISITE MÉDICALE) */}
      <div className="max-w-3xl mx-auto mb-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 text-left w-full sm:w-auto">
          <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center flex-shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Fiche d'Inscription Vierge à Imprimer (PDF)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Téléchargez et imprimez le document officiel pour la visite chez votre médecin traitant.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadBlankForm}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs sm:text-sm transition shadow-sm whitespace-nowrap"
        >
          <Download size={16} />
          Télécharger vierge (PDF)
        </button>
      </div>

      {/* FORMULAIRE PRINCIPAL */}
      <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-6">
        
        {/* ========================================================================= */}
        {/* SECTION 0 : FILIÈRE DE FORMATION SOUHAITÉE (MÉMORISÉE DEPUIS LA LANDING) */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-sm">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-cyan-50 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center font-bold text-sm">
                ★
              </span>
              <div>
                <h2 className="text-lg font-bold">Filière de Formation Souhaitée</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0">
                  Sélectionnez le groupe d'entraînement visé pour cette saison
                </p>
              </div>
            </div>

            {selectedProgramme && (
              <button
                type="button"
                onClick={() => {
                  setSelectedProgramme(null);
                  setSearchParams({});
                }}
                className="text-xs text-slate-400 hover:text-rose-500 transition font-medium"
              >
                Réinitialiser
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {Object.values(PROGRAMMES_CONFIG).map((p) => {
              const isSelected = selectedProgramme === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    setSelectedProgramme(p.id);
                    setSearchParams({ programme: p.id });
                  }}
                  className={`p-4 rounded-xl border-2 cursor-pointer transition-all relative ${
                    isSelected 
                      ? 'border-cyan-500 bg-cyan-500/10 shadow-md ring-2 ring-cyan-500/20' 
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                      {p.ageRange}
                    </span>
                    {isSelected && (
                      <span className="w-5 h-5 rounded-full bg-cyan-500 text-white flex items-center justify-center text-xs font-bold">
                        ✓
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">
                    {p.title}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {p.description}
                  </p>
                </div>
              );
            })}
          </div>

          {selectedProgramme && PROGRAMMES_CONFIG[selectedProgramme] && (
            <div className="mt-4 p-3 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800/60 flex items-center gap-2.5 text-xs text-cyan-800 dark:text-cyan-300">
              <Check className="w-4 h-4 text-cyan-500 shrink-0" />
              <span>
                Filière sélectionnée : <strong>{PROGRAMMES_CONFIG[selectedProgramme].title}</strong> ({PROGRAMMES_CONFIG[selectedProgramme].ageRange}). Votre dossier sera orienté en priorité vers ce créneau.
              </span>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* SECTION 1 : INFORMATIONS DE L'ATHLÈTE */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold text-sm">
                1
              </span>
              <div>
                <h2 className="text-lg font-bold">Identité de l'Athlète</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0">Renseignez le futur adhérent</p>
              </div>
            </div>

            {categoryInfo && (
              <span className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                isMinor 
                  ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/60"
                  : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60"
              }`}>
                {categoryInfo.age} ans · {isMinor ? "Mineur" : "Majeur"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nom de Famille <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={nom}
                onChange={(e) => setNom(e.target.value.toUpperCase())}
                placeholder="EX: BENALI"
                className="w-full uppercase px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Prénom <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={prenom}
                onChange={(e) => setPrenom(e.target.value)}
                placeholder="Ex: Anis"
                className="w-full capitalize px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-medium"
              />
            </div>

            {/* Date de naissance avec détection instantanée de l'âge */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Date de Naissance <span className="text-rose-500">*</span></span>
                <span className="text-[11px] text-sky-600 dark:text-sky-400 font-normal">Adapte la suite du formulaire</span>
              </label>
              <input
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-medium"
              />
            </div>

            {/* Sexe */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Sexe <span className="text-rose-500">*</span>
              </label>
              <select 
                required 
                value={sexe}
                onChange={(e) => setSexe(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-medium"
              >
                <option value="">Sélectionner le sexe</option>
                <option value="M">Masculin (Garçon / Homme)</option>
                <option value="F">Féminin (Fille / Femme)</option>
              </select>
            </div>

            {/* BANDEAU INTELLIGENT DE DÉTECTION DE L'ÂGE ET DE LA CATÉGORIE */}
            {categoryInfo && (
              <div className={`sm:col-span-2 p-4 rounded-2xl border transition-all ${
                isMinor 
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200" 
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm ${
                      isMinor 
                        ? "bg-amber-500 text-white shadow-md shadow-amber-500/30" 
                        : "bg-emerald-500 text-white shadow-md shadow-emerald-500/30"
                    }`}>
                      {categoryInfo.age} <span className="text-[10px] ml-0.5">ans</span>
                    </div>
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Catégorie Fédérale : <span className="font-extrabold text-slate-900 dark:text-white">{categoryInfo.category}</span>
                      </div>
                      <div className="text-xs font-semibold mt-0.5">
                        {isMinor 
                          ? "✓ Candidat Mineur — Étape 2 adaptée : contact du représentant légal requis" 
                          : "✓ Adhérent Majeur — Étape 2 adaptée : inscription autonome sans tuteur"}
                      </div>
                    </div>
                  </div>
                  <span className={`self-start sm:self-center px-3 py-1 rounded-full text-xs font-extrabold border ${
                    isMinor 
                      ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700" 
                      : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700"
                  }`}>
                    {isMinor ? "Tuteur Légal Requis" : "Adhérent Autonome"}
                  </span>
                </div>
              </div>
            )}

            {/* Lieu de naissance */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                <MapPin size={13} className="text-sky-500" /> Lieu de Naissance (Optionnel)
              </label>
              <input
                type="text"
                value={lieuNaissance}
                onChange={(e) => setLieuNaissance(e.target.value)}
                placeholder="Ex: Alger, Bir Mourad Raïs, Hydra, Blida..."
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-medium"
              />
            </div>

            {/* Photo d'identité de l'Athlète */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Photo d'Identité de l'Athlète (Optionnelle)
              </label>
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700">
                <div className="relative w-20 h-24 rounded-xl bg-slate-200 dark:bg-slate-700 flex items-center justify-center overflow-hidden flex-shrink-0 border border-slate-300 dark:border-slate-600 shadow-sm">
                  {photoPreview ? (
                    <img src={photoPreview} alt="Aperçu identité" className="w-full h-full object-cover" />
                  ) : (
                    <Camera className="w-8 h-8 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 text-center sm:text-left">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    {photoPreview ? "Photo chargée avec succès !" : "Ajouter une photo d'identité"}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
                    Format portrait JPEG ou PNG. Utilisée pour le badge et la licence sportive du club.
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold rounded-xl cursor-pointer transition shadow-sm">
                      <Upload size={14} />
                      {photoPreview ? "Remplacer la photo" : "Télécharger une photo"}
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={handlePhotoUpload} 
                        className="hidden" 
                      />
                    </label>
                    {photoPreview && (
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-semibold rounded-xl transition cursor-pointer"
                      >
                        <Trash2 size={14} />
                        Retirer
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* SECTION 2 : COORDONNÉES & SÉCURITÉ (DYNAMIQUEMENT ADAPTÉES À L'ÂGE) */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm transition-all">
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm">
                2
              </span>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-0.5">
                  {isMinor === true 
                    ? "Tuteur Légal & Sécurité au Bassin" 
                    : isMinor === false 
                    ? "Vos Coordonnées & Sécurité au Bassin" 
                    : "Coordonnées & Sécurité"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0">
                  {isMinor === true 
                    ? "Coordonnées du responsable légal pour le suivi et les urgences" 
                    : isMinor === false 
                    ? "Votre contact direct et une personne de confiance en cas d'urgence au complexe" 
                    : "Renseignez d'abord la date de naissance pour afficher les champs adaptés"}
                </p>
              </div>
            </div>

            {categoryInfo && (
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                isMinor 
                  ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/60"
                  : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60"
              }`}>
                {isMinor ? "Profil Mineur (< 18 ans)" : "Profil Majeur (18+ ans)"}
              </span>
            )}
          </div>

          {/* CAS 0 : DATE DE NAISSANCE NON RENSEIGNÉE ENCORE */}
          {!categoryInfo && (
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                <Info size={20} />
              </div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Indiquez la date de naissance à l'Étape 1
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Cette section s'ajustera automatiquement : coordonnées du représentant légal pour les mineurs (&lt; 18 ans) ou inscription autonome pour les majeurs (18+ ans).
              </p>
            </div>
          )}

          {/* CAS 1 : CANDIDAT MINEUR (< 18 ANS) */}
          {isMinor === true && (
            <div className="space-y-6">
              {/* 1.1 RESPONSABLE LÉGAL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nom et Prénom du Parent / Tuteur <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    placeholder="Ex: BENALI Mohamed"
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Lien de Parenté <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={parentRelation}
                    onChange={(e) => setParentRelation(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-medium"
                  >
                    <option value="Père">Père</option>
                    <option value="Mère">Mère</option>
                    <option value="Tuteur légal">Tuteur légal</option>
                    <option value="Autre représentant">Autre représentant légal</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                    <span>Numéro de Téléphone WhatsApp du Parent / Tuteur <span className="text-rose-500">*</span></span>
                    <span className="text-[11px] text-sky-600 dark:text-sky-400 font-normal">Numéro prioritaire pour le club</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={parentPhone}
                    onChange={(e) => setParentPhone(e.target.value)}
                    placeholder="0550 12 34 56"
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-mono"
                  />
                </div>
              </div>

              {/* 1.2 PROTOCOLE DE SÉCURITÉ AU BASSIN (PARENT EN PRIORITÉ, OPTION SECOND CONTACT) */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                      <HeartPulse size={16} />
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white m-0">
                        Sécurité au Bassin & Contact d'Urgence
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0">
                        Procédure en cas de malaise ou incident lors des entraînements.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setHasSecondaryEmergency(!hasSecondaryEmergency)}
                    className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {hasSecondaryEmergency ? "✓ Revenir au parent comme seul contact" : "+ Désigner un 2e contact d'urgence"}
                  </button>
                </div>

                {!hasSecondaryEmergency ? (
                  <div className="text-xs p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
                    <Check size={16} className="text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                    <div>
                      En cas d'urgence au complexe sportif, le club appellera en priorité absolue le responsable légal :{" "}
                      <strong>{parentName || "Nom du parent"}</strong> au <strong>{parentPhone || "Numéro WhatsApp"}</strong> ({parentRelation}).
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Second contact à joindre si le parent principal est injoignable :
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Nom du 2e Contact <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required={hasSecondaryEmergency}
                          value={emergencyContactName}
                          onChange={(e) => setEmergencyContactName(e.target.value)}
                          placeholder="Ex: KACI Sarah"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-rose-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Relation / Lien <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={emergencyContactRelation}
                          onChange={(e) => setEmergencyContactRelation(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-rose-500"
                        >
                          <option value="Mère">Mère</option>
                          <option value="Père">Père</option>
                          <option value="Grand-parent">Grand-parent</option>
                          <option value="Oncle / Tante">Oncle / Tante</option>
                          <option value="Médecin de famille">Médecin de famille</option>
                          <option value="Autre proche">Autre proche</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Téléphone d'Urgence <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="tel"
                          required={hasSecondaryEmergency}
                          value={emergencyContactPhone}
                          onChange={(e) => setEmergencyContactPhone(e.target.value)}
                          placeholder="0555 99 88 77"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-mono focus:ring-2 focus:ring-rose-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 1.3 OPTIONNEL : TÉLÉPHONE DIRECT DU JEUNE ATHLÈTE */}
              <div className="pt-1">
                {!showChildPhone ? (
                  <button
                    type="button"
                    onClick={() => setShowChildPhone(true)}
                    className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus size={14} />
                    Ajouter le numéro de téléphone portable de l'enfant (Optionnel pour ados/juniors)
                  </button>
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Téléphone Personnel de l'Enfant (WhatsApp - Optionnel)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowChildPhone(false);
                          setAthletePhone("");
                        }}
                        className="text-xs text-rose-500 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <X size={13} /> Retirer ce numéro
                      </button>
                    </div>
                    <input
                      type="tel"
                      value={athletePhone}
                      onChange={(e) => setAthletePhone(e.target.value)}
                      placeholder="0550 00 00 00 (Pour recevoir les convocations d'entraînement)"
                      className="w-full px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-mono"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CAS 2 : ADHÉRENT MAJEUR (18+ ANS) — ZÉRO CHAMP PARENTAL */}
          {isMinor === false && (
            <div className="space-y-6">
              {/* 2.1 COORDONNÉES DIRECTES */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Votre Numéro de Téléphone Mobile (WhatsApp) <span className="text-rose-500">*</span></span>
                  <span className="text-[11px] text-sky-600 dark:text-sky-400 font-normal">Pour plannings & convocations</span>
                </label>
                <input
                  type="tel"
                  required
                  value={athletePhone}
                  onChange={(e) => setAthletePhone(e.target.value)}
                  placeholder="0550 12 34 56"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm font-mono"
                />
              </div>

              {/* 2.2 CONTACT D'URGENCE SÉCURISÉ */}
              <div className="p-4 sm:p-5 rounded-2xl bg-rose-500/5 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-900/40 space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-500 text-white flex items-center justify-center font-bold shadow-sm shadow-rose-500/30">
                    <HeartPulse size={16} />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white m-0">
                      Contact d'Urgence Obligatoire au Bassin <span className="text-rose-500">*</span>
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 m-0">
                      Personne de confiance à alerter immédiatement par l'encadrement en cas de malaise ou blessure.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nom du Contact d'Urgence <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={emergencyContactName}
                      onChange={(e) => setEmergencyContactName(e.target.value)}
                      placeholder="Ex: BENALI Sarah, KACI Amine..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Lien / Relation <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={emergencyContactRelation}
                      onChange={(e) => setEmergencyContactRelation(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm font-semibold"
                    >
                      <option value="Conjoint(e)">Conjoint(e) / Époux(se)</option>
                      <option value="Parent">Parent (Père / Mère)</option>
                      <option value="Frère / Sœur">Frère / Sœur</option>
                      <option value="Enfant majeur">Enfant majeur</option>
                      <option value="Ami(e) proche">Ami(e) proche</option>
                      <option value="Autre proche">Autre proche</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Numéro de Téléphone d'Urgence <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={emergencyContactPhone}
                      onChange={(e) => setEmergencyContactPhone(e.target.value)}
                      placeholder="0555 99 88 77"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* SECTION 3 : PIÈCES JOINTES & DOCUMENTS OFFICIELS */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 pb-4 mb-6 border-b border-slate-100 dark:border-slate-800">
            <span className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-sm">
              3
            </span>
            <div>
              <h2 className="text-lg font-bold">Pièces Justificatives Numériques</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0">
                Fiche médicale d'aptitude et document d'état civil
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
            {/* 1. Fiche d'inscription / Certificat médical */}
            <div className="p-4 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <FileText size={16} className="text-sky-500" />
                    Certificat Médical / Fiche Officielle
                  </span>
                  {certificatMedical ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                      <Check size={11} /> Joint
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                      Recommandé
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
                  Fiche médicale officielle visée par votre médecin traitant (PDF ou photo lisible).
                </p>
              </div>

              {certificatMedical ? (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <FileText size={18} className="text-sky-500 flex-shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate" title={certificatMedicalName}>
                      {certificatMedicalName || "Fiche_Medicale.pdf"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCertificatMedical(null);
                      setCertificatMedicalName("");
                    }}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer"
                    title="Supprimer ce document"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ) : (
                <label className="cursor-pointer flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-400 text-xs font-bold shadow-xs transition">
                  <Upload size={14} />
                  <span>Téléverser la Fiche / Certificat</span>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => handleDocumentUpload(e, setCertificatMedical, setCertificatMedicalName, "Fiche médicale")}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {/* 2. Extrait de naissance */}
            <div className="p-4 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <FileCheck size={16} className="text-emerald-500" />
                    Extrait de Naissance (Acte N°12)
                  </span>
                  {extraitNaissance ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                      <Check size={11} /> Joint
                    </span>
                  ) : (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isMinor 
                        ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300" 
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                    }`}>
                      {isMinor ? "Recommandé mineurs" : "Optionnel"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
                  {isMinor 
                    ? "Extrait d'acte de naissance officiel ou livret de famille pour la licence fédérale." 
                    : "Extrait de naissance ou copie de la pièce d'identité (PDF ou photo lisible)."}
                </p>
              </div>

              {extraitNaissance ? (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <FileCheck size={18} className="text-emerald-500 flex-shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate" title={extraitNaissanceName}>
                      {extraitNaissanceName || "Extrait_Naissance.pdf"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setExtraitNaissance(null);
                      setExtraitNaissanceName("");
                    }}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer"
                    title="Supprimer ce document"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ) : (
                <label className="cursor-pointer flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 text-xs font-bold shadow-xs transition">
                  <Upload size={14} />
                  <span>Téléverser l'Extrait de Naissance</span>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => handleDocumentUpload(e, setExtraitNaissance, setExtraitNaissanceName, "Extrait de naissance")}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* 3. Autorisation parentale signée (mineurs uniquement) */}
          {isMinor && (
            <div className="p-4 rounded-xl border-2 border-dashed border-amber-200 dark:border-amber-700/60 bg-amber-50/40 dark:bg-amber-950/20 flex flex-col justify-between mb-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <FileText size={16} className="text-amber-500" />
                    Autorisation Parentale Signée (Mineur)
                  </span>
                  {autorisationParentale ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                      <Check size={11} /> Jointe
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                      Recommandée mineurs
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
                  Autorisation signée par le père, la mère ou le tuteur légal (disponible sur la fiche PDF vierge ci-dessus).
                </p>
              </div>

              {autorisationParentale ? (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <FileText size={18} className="text-amber-500 flex-shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate" title={autorisationParentaleName}>
                      {autorisationParentaleName || "Autorisation_Parentale.pdf"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAutorisationParentale(null);
                      setAutorisationParentaleName("");
                    }}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer"
                    title="Supprimer ce document"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ) : (
                <label className="cursor-pointer flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-400 text-xs font-bold shadow-xs transition">
                  <Upload size={14} />
                  <span>Téléverser l'Autorisation Parentale</span>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => handleDocumentUpload(e, setAutorisationParentale, setAutorisationParentaleName, "Autorisation parentale")}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          )}

          {/* ENCART RASSURANT : AUCUN DOCUMENT BLOQUANT POUR LA PRÉ-INSCRIPTION */}
          <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/40 text-xs text-sky-800 dark:text-sky-300 flex items-start gap-2.5">
            <Info size={16} className="text-sky-500 flex-shrink-0 mt-0.5" />
            <div>
              <strong>Pré-inscription 100% facilitée :</strong> Si vous n'avez pas encore effectué la visite médicale ou numérisé vos pièces, vous pouvez valider votre demande dès maintenant. Vous pourrez remettre les documents originaux directement au secrétariat du club avant votre première séance de rentrée.
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* CONSENTEMENTS EXPLICITES (Règlement intérieur & Loi 18-07) */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3.5 shadow-sm">
          <label className="flex items-start gap-3 cursor-pointer min-h-[44px] py-1">
            <input
              type="checkbox"
              checked={reglementAccepte}
              onChange={(e) => setReglementAccepte(e.target.checked)}
              required
              className="mt-0.5 w-5 h-5 accent-sky-600 rounded cursor-pointer flex-shrink-0"
            />
            <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              J'atteste l'exactitude des informations renseignées et j'accepte le <strong>règlement intérieur du club Ovia Sport</strong> (hygiène bassin, ponctualité, respect des consignes de sécurité). *
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer min-h-[44px] py-1">
            <input
              type="checkbox"
              checked={consentementLoi1807}
              onChange={(e) => setConsentementLoi1807(e.target.checked)}
              required
              className="mt-0.5 w-5 h-5 accent-sky-600 rounded cursor-pointer flex-shrink-0"
            />
            <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              Conformément à la <strong>Loi algérienne n° 18-07</strong> relative à la protection des données personnelles, j'autorise le club Ovia Sport à traiter ces données (et celles de mon enfant le cas échéant) exclusivement pour la gestion sportive, médicale et fédérale (FANA / assurance). *
            </span>
          </label>
        </div>

        {/* ========================================================================= */}
        {/* BOUTON DE SOUMISSION */}
        {/* ========================================================================= */}
        <button
          type="submit"
          disabled={submitting || !reglementAccepte || !consentementLoi1807}
          className="w-full py-4 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-base shadow-xl shadow-sky-600/25 transition transform active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {submitting ? "Transmission en cours..." : "Valider ma pré-inscription"}
        </button>

        <p className="text-center text-xs text-slate-400">
          En validant ce formulaire, vous certifiez l'exactitude des informations fournies et l'acceptation du règlement intérieur du club Ovia Sport.
        </p>
      </form>
    </div>
  );
}
