/**
 * Notification wording in EN/ES/FR/IT.
 *
 * SINGLE SOURCE OF TRUTH — used by the `notify` Edge Function (push + email)
 * and by the app's in-app notification list (src/lib/notifications.ts), so a
 * push and the in-app row always say the same thing. Pure: no imports.
 */

export type Locale = 'en' | 'es' | 'fr' | 'it';

export type NotificationKind =
  | 'new_applicant'
  | 'applicant_withdrew'
  | 'application_status'
  | 'message'
  | 'id_verified'
  | 'id_rejected'
  | 'admin_report'
  | 'admin_support';

export type NotificationParams = { job?: string; name?: string; status?: string };

const STATUS: Record<string, Record<Locale, string>> = {
  APPLIED: { en: 'Applied', es: 'Enviada', fr: 'Envoyée', it: 'Inviata' },
  SHORTLISTED: { en: 'Shortlisted', es: 'Preseleccionado', fr: 'Présélectionné', it: 'In shortlist' },
  INTERVIEW: { en: 'Interview', es: 'Entrevista', fr: 'Entretien', it: 'Colloquio' },
  OFFER: { en: 'Offer', es: 'Oferta', fr: 'Offre', it: 'Offerta' },
  ACCEPTED: { en: 'Accepted', es: 'Aceptada', fr: 'Acceptée', it: 'Accettata' },
  REJECTED: { en: 'Not selected', es: 'No seleccionado', fr: 'Non retenu', it: 'Non selezionato' },
  WITHDRAWN: { en: 'Withdrawn', es: 'Retirada', fr: 'Retirée', it: 'Ritirata' },
};

const FALLBACK_NAME: Record<Locale, { crew: string; someone: string }> = {
  en: { crew: 'A crew member', someone: 'Someone' },
  es: { crew: 'Un tripulante', someone: 'Alguien' },
  fr: { crew: "Un membre d'équipage", someone: "Quelqu'un" },
  it: { crew: "Un membro dell'equipaggio", someone: 'Qualcuno' },
};

type Template = (p: Required<NotificationParams>, l: Locale) => { title: string; body: string };

const TEMPLATES: Record<NotificationKind, Record<Locale, Template>> = {
  new_applicant: {
    en: (p) => ({ title: 'New applicant', body: `${p.name} applied for ${p.job}.` }),
    es: (p) => ({ title: 'Nueva candidatura', body: `${p.name} se ha postulado a ${p.job}.` }),
    fr: (p) => ({ title: 'Nouvelle candidature', body: `${p.name} a postulé à ${p.job}.` }),
    it: (p) => ({ title: 'Nuova candidatura', body: `${p.name} si è candidato per ${p.job}.` }),
  },
  applicant_withdrew: {
    en: (p) => ({ title: 'Application withdrawn', body: `${p.name} withdrew from ${p.job}.` }),
    es: (p) => ({ title: 'Candidatura retirada', body: `${p.name} ha retirado su candidatura a ${p.job}.` }),
    fr: (p) => ({ title: 'Candidature retirée', body: `${p.name} a retiré sa candidature à ${p.job}.` }),
    it: (p) => ({ title: 'Candidatura ritirata', body: `${p.name} ha ritirato la candidatura per ${p.job}.` }),
  },
  application_status: {
    en: (p) => ({ title: 'Application update', body: `${p.job}: ${p.status}` }),
    es: (p) => ({ title: 'Novedades de tu candidatura', body: `${p.job}: ${p.status}` }),
    fr: (p) => ({ title: 'Mise à jour de candidature', body: `${p.job} : ${p.status}` }),
    it: (p) => ({ title: 'Aggiornamento candidatura', body: `${p.job}: ${p.status}` }),
  },
  message: {
    en: (p) => ({ title: 'New message', body: `${p.name} sent you a message.` }),
    es: (p) => ({ title: 'Nuevo mensaje', body: `${p.name} te ha enviado un mensaje.` }),
    fr: (p) => ({ title: 'Nouveau message', body: `${p.name} vous a envoyé un message.` }),
    it: (p) => ({ title: 'Nuovo messaggio', body: `${p.name} ti ha inviato un messaggio.` }),
  },
  id_verified: {
    en: () => ({ title: 'ID verified', body: 'Your identity document was approved.' }),
    es: () => ({ title: 'Identidad verificada', body: 'Tu documento de identidad ha sido aprobado.' }),
    fr: () => ({ title: 'Identité vérifiée', body: "Votre pièce d'identité a été approuvée." }),
    it: () => ({ title: 'Identità verificata', body: 'Il tuo documento di identità è stato approvato.' }),
  },
  id_rejected: {
    en: () => ({ title: 'ID not approved', body: 'Please check the note and upload your document again.' }),
    es: () => ({ title: 'Identidad no aprobada', body: 'Revisa la nota y vuelve a subir tu documento.' }),
    fr: () => ({ title: 'Identité non approuvée', body: 'Consultez la note et téléversez à nouveau votre document.' }),
    it: () => ({ title: 'Identità non approvata', body: 'Controlla la nota e carica di nuovo il documento.' }),
  },
  // Admins only. No content: the report or message is read in the app.
  admin_report: {
    en: () => ({ title: 'New report', body: 'Someone reported a user. Open the admin area to review it.' }),
    es: () => ({ title: 'Nueva denuncia', body: 'Alguien ha denunciado a un usuario. Abre la administración para revisarla.' }),
    fr: () => ({ title: 'Nouveau signalement', body: "Quelqu'un a signalé un utilisateur. Ouvrez l'administration pour l'examiner." }),
    it: () => ({ title: 'Nuova segnalazione', body: "Qualcuno ha segnalato un utente. Apri l'amministrazione per esaminarla." }),
  },
  admin_support: {
    en: () => ({ title: 'New support message', body: 'Someone wrote to Yachtly support. Open the admin area to read it.' }),
    es: () => ({ title: 'Nuevo mensaje de soporte', body: 'Alguien ha escrito al soporte de Yachtly. Abre la administración para leerlo.' }),
    fr: () => ({ title: 'Nouveau message au support', body: "Quelqu'un a écrit au support de Yachtly. Ouvrez l'administration pour le lire." }),
    it: () => ({ title: 'Nuovo messaggio di assistenza', body: "Qualcuno ha scritto all'assistenza Yachtly. Apri l'amministrazione per leggerlo." }),
  },
};

export const NOTIFICATION_KINDS = Object.keys(TEMPLATES) as NotificationKind[];

export function asLocale(value: string | null | undefined): Locale {
  const base = (value ?? '').slice(0, 2).toLowerCase();
  return base === 'es' || base === 'fr' || base === 'it' ? base : 'en';
}

/** Title and body for a notification, or null for an unknown kind. */
export function notificationText(
  kind: string,
  params: NotificationParams | null | undefined,
  locale: string | null | undefined,
): { title: string; body: string } | null {
  const l = asLocale(locale);
  const byLocale = (TEMPLATES as Record<string, Record<Locale, Template> | undefined>)[kind];
  if (!byLocale) return null;
  const p = params ?? {};
  const fallback = kind === 'message' ? FALLBACK_NAME[l].someone : FALLBACK_NAME[l].crew;
  return byLocale[l](
    {
      job: p.job?.trim() || '—',
      name: p.name?.trim() || fallback,
      status: (p.status && STATUS[p.status]?.[l]) || p.status || '',
    },
    l,
  );
}

/** Messages already have their own unread badge; only these show in the in-app list and email. */
export function isDigestKind(kind: string): boolean {
  return kind !== 'message';
}
