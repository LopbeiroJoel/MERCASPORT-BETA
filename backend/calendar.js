// Les règles du calendrier d'une équipe : vérifier un événement, lire un fichier de matchs (CSV),
// écrire un fichier agenda (.ics). Les adresses de l'API sont dans routes/calendar.js.
const { HttpError, choice, text } = require('./validate');

const kinds = ['MATCH', 'TRAINING', 'OTHER'];

// ----- Vérifier un événement -----

// Une date, une heure et un fuseau horaire : 2026-09-12T15:00+02:00, ou 2026-09-12T13:00Z.
const ISO = /^([1-9]\d{3})-(\d\d)-(\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/;

function instant(value, field) {
  const invalid = () => new HttpError(400, 'Vérifie la date, l’heure et le fuseau horaire.', field);
  const parts = typeof value === 'string' && value.match(ISO);
  if (!parts || !Number.isFinite(Date.parse(value))) throw invalid();
  // Date.parse accepte les jours impossibles : le 31 février devient le 3 mars. On vérifie que le jour n'a pas bougé.
  const [, year, month, day] = parts.map(Number);
  if (new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== value.slice(0, 10)) throw invalid();
  const iso = new Date(value).toISOString();
  if (iso.length !== 24) throw invalid();
  return iso;
}

// Un texte sans caractère invisible. lines : les retours à la ligne sont permis.
function plainText(values, name, label, { max, optional = false, lines = false }) {
  const raw = values[name];
  const clean = raw === undefined || (typeof raw === 'string' && raw.isWellFormed()
    && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(raw) && (lines || !/[\r\n]/.test(raw)));
  if (!clean) throw new HttpError(400, 'Texte invalide.', name);
  return text(values, name, label, { max, optional });
}

// current : l'événement à modifier. Un champ absent de la demande garde sa valeur.
function eventData(body, current) {
  if (!body || Array.isArray(body) || typeof body !== 'object') throw new HttpError(400, 'JSON invalide.');
  const values = { ...current, ...body };
  const kind = choice(values, 'kind', 'Type d’événement', kinds);
  if (current && kind !== current.kind) throw new HttpError(400, 'Le type de cet événement ne peut plus changer.', 'kind');
  const starts_at = instant(values.starts_at, 'starts_at');
  const ends_at = instant(values.ends_at, 'ends_at');
  if (ends_at <= starts_at) throw new HttpError(400, 'La fin doit suivre le début.', 'ends_at');
  return {
    kind, starts_at, ends_at,
    title: plainText(values, 'title', 'Titre', { max: 120 }),
    location: plainText(values, 'location', 'Lieu', { max: 250, optional: true }),
    notes: plainText(values, 'notes', 'Consignes', { max: 1500, optional: true, lines: true }),
  };
}

// Aucune requête au nom de l'utilisateur. On conserve un lien de consultation.
function fffURL(value) {
  if (value === '') return null;
  let url;
  if (typeof value === 'string' && /^https:\/\/[a-z0-9.-]+(?:[/?#]|$)/i.test(value)) {
    try { url = new URL(value); } catch { /* adresse invalide */ }
  }
  if (!url || url.href.length > 1024 || !/^(?:[a-z0-9-]+\.)*fff\.fr$/.test(url.hostname)) {
    throw new HttpError(400, 'Indique une adresse HTTPS sur fff.fr ou un de ses sous-domaines.', 'url');
  }
  return url.href;
}

// ----- Lire un fichier de matchs -----

const paris = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// Le fichier type correspond aux horaires de France métropolitaine.
// Refuser les heures absentes ou ambiguës lors des deux changements d'heure.
function parisInstant(date, time) {
  if (!/^20\d\d-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) return null;
  const candidates = ['+01:00', '+02:00'].map(zone => instant(date + 'T' + time + zone))
    .filter(iso => paris.format(new Date(iso)) === time);
  return candidates.length === 1 ? candidates[0] : null;
}

// Les cinq cases d'une ligne. Une case entre guillemets peut contenir un point-virgule, et "" y veut dire ".
function splitLine(line) {
  const cells = [...(line + ';').matchAll(/(?:"((?:[^"]|"")*)"|([^";]*));/gy)];
  const last = cells.at(-1);
  // Il en faut cinq, et la dernière doit aller jusqu'au bout de la ligne.
  if (cells.length !== 5 || last.index + last[0].length !== line.length + 1) throw new HttpError(400);
  return cells.map(([, quoted, plain]) => (quoted?.replaceAll('""', '"') ?? plain).trim());
}

// Une rencontre par ligne, après la ligne des titres. Une erreur donne le numéro de sa ligne.
function parseFixtures(csv) {
  const lines = typeof csv === 'string' ? csv.trim().split(/\r?\n/) : [];
  if (lines.shift()?.toLowerCase() !== 'date;debut;fin;titre;lieu' || !lines.length || lines.length > 100) {
    throw new HttpError(400, 'Utilise le modèle du calendrier avec 1 à 100 matchs.', 'csv');
  }
  return lines.map((input, index) => {
    try {
      const [date, start, end, title, location] = splitLine(input);
      return eventData({
        kind: 'MATCH', title, location, starts_at: parisInstant(date, start), ends_at: parisInstant(date, end),
      });
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      throw new HttpError(400, 'Vérifie la ligne du calendrier.', 'csv_' + (index + 2));
    }
  });
}

// ----- Écrire un fichier agenda -----

// RFC 5545, § 3.1 et 3.3.11. Les 75 octets incluent l'espace de continuation.
function fold(line) {
  let result = '', length = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (length + bytes > 75) { result += '\r\n '; length = 1; }
    result += char;
    length += bytes;
  }
  return result;
}

const stamp = date => new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escapeText = value => value.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');

// Le fichier .ics, que les agendas (Google, Apple, Outlook) savent lire.
function iCalendar(events) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MercaSport//Calendrier equipe//FR'];
  for (const event of events) {
    lines.push('BEGIN:VEVENT', 'UID:' + event.calendar_uid, 'SEQUENCE:' + event.revision,
      'DTSTAMP:' + stamp(event.updated_at), 'DTSTART:' + stamp(event.starts_at), 'DTEND:' + stamp(event.ends_at),
      'SUMMARY:' + escapeText(event.title), 'CLASS:PRIVATE', event.cancelled_at ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED');
    if (event.location) lines.push('LOCATION:' + escapeText(event.location));
    if (event.notes) lines.push('DESCRIPTION:' + escapeText(event.notes));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR', '');
  return lines.map(fold).join('\r\n');
}

module.exports = { eventData, kinds, fffURL, parseFixtures, iCalendar, instant, plainText };
