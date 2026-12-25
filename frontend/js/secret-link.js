// Les liens privés : confirmer son adresse, changer de mot de passe, rejoindre une équipe.
// Leur secret est après le « # » : le navigateur n'envoie jamais cette partie de l'adresse au serveur.
import { tabMemory } from "./storage.js";

// Un secret entier : 64 chiffres ou lettres, écrits par backend/tokens.js. Un lien mal copié en a moins.
export const isSecret = text => /^[a-f0-9]{64}$/.test(text);

// ----- Un lien reçu par e-mail -----

// Lit le secret, et le retire de l'adresse, pour qu'il ne reste pas dans l'historique du navigateur.
export function takeSecret() {
  const secret = location.hash.slice(1);
  history.replaceState(null, "", location.pathname + location.search);
  // Un autre lien collé dans le même onglet ne change que la partie après le « # » : on recharge la page.
  addEventListener("hashchange", () => location.reload());
  return secret;
}

// ----- L'invitation d'une équipe : « equipes.html#rejoindre=… » -----

const START = "#rejoindre=";
const KEPT = "invitation-equipe";                      // le nom de l'invitation dans la mémoire de l'onglet
const KEPT_FOR = 15 * 60 * 1000;                       // 15 minutes

// Lit le secret et le retire de l'adresse. null : l'adresse n'a pas d'invitation. Un texte vide : le lien est abîmé.
export function readInvitation() {
  if (!location.hash.startsWith(START)) return null;
  const token = location.hash.slice(START.length);
  history.replaceState(null, "", location.pathname + location.search + "#invitations");
  return isSecret(token) ? token : "";
}

// Met l'invitation de côté, dans cet onglet, le temps que le joueur se connecte ou finisse son inscription.
export const keepInvitation = token =>
  tabMemory.write(KEPT, JSON.stringify({ token, until: Date.now() + KEPT_FOR }));

// Reprend l'invitation mise de côté. Elle ne sert qu'une fois.
export function takeInvitation() {
  const kept = tabMemory.readJson(KEPT);
  tabMemory.write(KEPT, null);
  return kept?.until > Date.now() && location.hash === "#invitations" ? kept.token : null;
}
