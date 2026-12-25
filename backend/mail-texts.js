// Le texte de tous les e-mails du site, en français et en anglais. L'envoi est dans backend/mail.js.
//
// page : la page ouverte par le lien. subject : l'objet. text(lien, valeurs) : le message.
// Les valeurs viennent de la route : le titre de l'annonce, le nom du club... Deux sont toujours là :
// settings, l'adresse du profil, où l'on coupe les alertes, et contact, l'adresse de l'équipe de MercaSport.
// « page » et « subject » peuvent aussi être une fonction des valeurs, quand ils changent à chaque envoi.
// Les durées doivent rester celles de TOKEN_HOURS, dans backend/auth.js.

// Une date et une heure pour un e-mail, à l'heure de Paris : le serveur, lui, peut être réglé sur un autre pays.
const inParis = (date, lang, options) => new Date(date).toLocaleString(lang, { timeZone: 'Europe/Paris', ...options });
const day = (date, lang) => inParis(date, lang, { dateStyle: 'long' });
const hour = (date, lang) => inParis(date, lang, { hour: '2-digit', minute: '2-digit' });

// La fin de chaque alerte : pourquoi on la reçoit, et où la couper.
const ALERT_END = {
  fr: settings => `Tu reçois cet e-mail parce que les alertes sont activées. Pour les couper : ${settings}`,
  en: settings => `You are receiving this email because alerts are on. To turn them off: ${settings}`,
};

// La fin des deux e-mails de décision : ils partent toujours, donc sans lien pour les couper.
const DECISION_END = {
  fr: contact => `Si tu penses que c'est une erreur, écris-nous : ${contact}`,
  en: contact => `If you think this is a mistake, write to us: ${contact}`,
};

const MESSAGES = {
  registration: {
    page: 'verifier-email.html?inscription=1',
    fr: {
      subject: 'Confirme ton adresse e-mail',
      text: link => `Bonjour,

Bienvenue sur MercaSport. Pour confirmer ton adresse e-mail, ouvre ce lien :
${link}

Ce lien est valable 30 minutes. Choisis ensuite ton mot de passe et complète ton profil. Si tu n'as pas demandé cette inscription, ignore ce message.`,
    },
    en: {
      subject: 'Confirm your email address',
      text: link => `Hello,

Welcome to MercaSport. To confirm your email address, open this link:
${link}

This link is valid for 30 minutes. Then choose a password and complete your profile. If you did not request this, ignore this message.`,
    },
  },
  newEmail: {
    page: 'verifier-email.html',
    fr: {
      subject: 'Confirme ta nouvelle adresse e-mail',
      text: link => `Bonjour,

Tu as demandé à utiliser cette adresse pour ton compte MercaSport. Pour confirmer, ouvre ce lien :
${link}

Il est valable 24 heures. Si tu n'as rien demandé, ignore ce message : rien ne changera.`,
    },
    en: {
      subject: 'Confirm your new email address',
      text: link => `Hello,

You asked to use this address for your MercaSport account. To confirm, open this link:
${link}

It is valid for 24 hours. If you did not ask for this, ignore this message: nothing will change.`,
    },
  },
  reset: {
    page: 'nouveau-mot-de-passe.html',
    fr: {
      subject: 'Choisis un nouveau mot de passe',
      text: link => `Bonjour,

Pour choisir un nouveau mot de passe MercaSport, ouvre ce lien :
${link}

Il est valable 1 heure et ne sert qu'une fois. Si tu n'as rien demandé, ignore ce message : ton mot de passe ne change pas.`,
    },
    en: {
      subject: 'Choose a new password',
      text: link => `Hello,

To choose a new MercaSport password, open this link:
${link}

It is valid for 1 hour and works only once. If you did not ask for this, ignore this message: your password does not change.`,
    },
  },
  // ----- Les alertes (backend/alerts.js). Jamais le nom, l'e-mail ou le téléphone de l'autre personne :
  // seulement le titre de l'annonce et le nom du club, qui sont publics, et un lien vers le site.
  newApplication: {
    page: 'club.html',
    fr: {
      subject: 'Nouvelle candidature sur MercaSport',
      text: (link, v) => `Bonjour,

Tu as reçu une nouvelle candidature pour ton annonce « ${v.title} ».

Pour la lire et répondre au joueur, ouvre ton espace club :
${link}

Si elle n'y est plus, c'est que le joueur l'a retirée.

${ALERT_END.fr(v.settings)}`,
    },
    en: {
      subject: 'New application on MercaSport',
      text: (link, v) => `Hello,

You have received a new application for your opening “${v.title}”.

To read it and reply to the player, open your club area:
${link}

If it is no longer there, the player has withdrawn it.

${ALERT_END.en(v.settings)}`,
    },
  },
  // Seulement si le club avait accepté ce joueur : il comptait sur lui.
  applicationWithdrawn: {
    page: 'club.html',
    fr: {
      subject: 'Un joueur a retiré sa candidature',
      text: (link, v) => `Bonjour,

Un joueur que tu avais accepté pour ton annonce « ${v.title} » a retiré sa candidature. Elle n'est plus dans ton espace club, et votre discussion est effacée.

Si tu avais clôturé l'annonce, tu peux la rouvrir pour chercher quelqu'un d'autre :
${link}

${ALERT_END.fr(v.settings)}`,
    },
    en: {
      subject: 'A player has withdrawn their application',
      text: (link, v) => `Hello,

A player you had accepted for your opening “${v.title}” has withdrawn their application. It is no longer in your club area, and your chat has been deleted.

If you had closed the opening, you can reopen it to look for someone else:
${link}

${ALERT_END.en(v.settings)}`,
    },
  },
  applicationAccepted: {
    page: 'candidatures.html',
    fr: {
      subject: 'Un club a répondu à ta candidature',
      text: (link, v) => `Bonjour,

Bonne nouvelle : ${v.club} a accepté ta candidature pour « ${v.title} ».

Ouvre tes candidatures pour discuter avec le club :
${link}

${ALERT_END.fr(v.settings)}`,
    },
    en: {
      subject: 'A club has replied to your application',
      text: (link, v) => `Hello,

Good news: ${v.club} has accepted your application for “${v.title}”.

Open your applications to chat with the club:
${link}

${ALERT_END.en(v.settings)}`,
    },
  },
  applicationRejected: {
    page: 'candidatures.html',
    fr: {
      subject: 'Un club a répondu à ta candidature',
      text: (link, v) => `Bonjour,

${v.club} n'a pas retenu ta candidature pour « ${v.title} ». D'autres clubs recrutent peut-être à ton poste.

Tes candidatures :
${link}

${ALERT_END.fr(v.settings)}`,
    },
    en: {
      subject: 'A club has replied to your application',
      text: (link, v) => `Hello,

${v.club} has not taken your application for “${v.title}” further. Other clubs may be recruiting for your position.

Your applications:
${link}

${ALERT_END.en(v.settings)}`,
    },
  },
  clubApproved: {
    page: 'club.html',
    fr: {
      subject: 'Ton club est validé sur MercaSport',
      text: (link, v) => `Bonjour,

L'équipe de MercaSport a validé ${v.club}. Tes annonces sont maintenant visibles par les joueurs.

Ton espace club :
${link}

${ALERT_END.fr(v.settings)}`,
    },
    en: {
      subject: 'Your club is approved on MercaSport',
      text: (link, v) => `Hello,

The MercaSport team has approved ${v.club}. Players can now see your openings.

Your club area:
${link}

${ALERT_END.en(v.settings)}`,
    },
  },
  clubRejected: {
    page: 'profil.html',
    fr: {
      subject: 'Ton club n’a pas été validé',
      text: (link, v) => `Bonjour,

L'équipe de MercaSport n'a pas pu valider ${v.club}. Raison : ${v.note}

Corrige la fiche du club dans ton profil pour demander une nouvelle vérification :
${link}

${ALERT_END.fr(v.settings)}`,
    },
    en: {
      subject: 'Your club was not approved',
      text: (link, v) => `Hello,

The MercaSport team could not approve ${v.club}. Reason: ${v.note}

Correct the club’s details in your profile to ask for a new check:
${link}

${ALERT_END.en(v.settings)}`,
    },
  },

  // La convocation d'un match (backend/routes/convocations.js), seulement au joueur convoqué. Le rendez-vous et le message
  // sont privés : ce sont ceux que le club a écrits pour son équipe. changed : ce joueur l'avait déjà reçue, elle a changé.
  convocation: {
    page: v => `equipes.html?team=${v.teamId}&event=${v.eventId}#composition`,
    fr: {
      subject: v => `${v.changed ? 'Convocation modifiée' : 'Tu es convoqué'} : ${v.title}`,
      text: (link, v) => `Bonjour,

${v.club} ${v.changed ? 'a modifié ta convocation' : 'te convoque'} pour le match du ${day(v.starts_at, 'fr-FR')} à ${hour(v.starts_at, 'fr-FR')}.

Rendez-vous : ${hour(v.meets_at, 'fr-FR')}, ${v.place}.${v.message && `
Message du club : ${v.message}`}

Dis au club si tu seras là :
${link}

${ALERT_END.fr(v.settings)}`,
    },
    en: {
      subject: v => `${v.changed ? 'Your call-up has changed' : 'You have been called up'}: ${v.title}`,
      text: (link, v) => `Hello,

${v.club} has ${v.changed ? 'changed your call-up' : 'called you up'} for the match on ${day(v.starts_at, 'en-GB')} at ${hour(v.starts_at, 'en-GB')}.

Meeting: ${hour(v.meets_at, 'en-GB')}, ${v.place}.${v.message && `
Message from the club: ${v.message}`}

Tell the club if you will be there:
${link}

${ALERT_END.en(v.settings)}`,
    },
  },

  // ----- Un admin a retiré un texte du club (backend/routes/admin.js).
  // L'e-mail donne la raison écrite par l'admin. Il ne dit pas s'il y a eu un signalement : le club chercherait qui l'a envoyé.
  adRemoved: {
    page: 'club.html',
    fr: {
      subject: 'Ton annonce a été retirée de MercaSport',
      text: (link, v) => `Bonjour,

L'équipe de MercaSport a retiré ton annonce « ${v.title} ». Les joueurs ne la voient plus, et tu ne peux ni la modifier ni la rouvrir.

Raison : ${v.reason}

Les candidatures déjà reçues restent dans ton espace club :
${link}

${DECISION_END.fr(v.contact)}`,
    },
    en: {
      subject: 'Your opening was removed from MercaSport',
      text: (link, v) => `Hello,

The MercaSport team has removed your opening “${v.title}”. Players can no longer see it, and you cannot edit or reopen it.

Reason: ${v.reason}

The applications you already received are still in your club area:
${link}

${DECISION_END.en(v.contact)}`,
    },
  },
  descriptionErased: {
    page: 'profil.html#description',
    fr: {
      subject: 'La présentation de ton club a été effacée',
      text: (link, v) => `Bonjour,

L'équipe de MercaSport a effacé la présentation de ${v.club}. Raison : ${v.reason}

Rien d'autre ne change pour ton club ni pour tes annonces.

Tu peux écrire une nouvelle présentation dans ton profil :
${link}

${DECISION_END.fr(v.contact)}`,
    },
    en: {
      subject: 'The text about your club was erased',
      text: (link, v) => `Hello,

The MercaSport team has erased the text about ${v.club}. Reason: ${v.reason}

Nothing else changes for your club or your openings.

You can write a new one in your profile:
${link}

${DECISION_END.en(v.contact)}`,
    },
  },

  // Envoyé par « npm run accounts:cleanup » (backend/privacy.js). Le lien mène à la connexion, sans jeton.
  inactive: {
    page: 'connexion.html',
    fr: {
      subject: 'Ton compte MercaSport va être supprimé',
      text: link => `Bonjour,

Tu ne t'es pas connecté à MercaSport depuis presque 2 ans. Sans nouvelle connexion de ta part, ton compte et tes données seront supprimés dans 30 jours.

Pour garder ton compte, il suffit de te connecter :
${link}

Si tu n'en veux plus, tu n'as rien à faire.`,
    },
    en: {
      subject: 'Your MercaSport account will be deleted',
      text: link => `Hello,

You have not logged in to MercaSport for almost 2 years. Unless you log in again, your account and your data will be deleted in 30 days.

To keep your account, just log in:
${link}

If you no longer want it, you do not need to do anything.`,
    },
  },
};

module.exports = { MESSAGES };
