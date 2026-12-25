// La traduction. « i18n » est l'abréviation habituelle d'« internationalisation »
// (18 lettres entre le i et le n).
//
// Le français reste écrit dans les pages et dans le code. L'anglais est dans en.js :
// chaque texte français y est associé à sa traduction. Un texte oublié reste en français.
import "./lang.js";
import { EN, EN_CODES } from "./en.js";
import { localMemory } from "./storage.js";

export const lang = document.documentElement.lang;
// Pour écrire les dates : « 20 février », ou « 20 February » (le jour avant le mois, comme en Angleterre).
export const locale = lang === "en" ? "en-GB" : "fr-FR";

// t("Bonjour {name}", { name: "Léa" }) : traduit, puis remplace les mots entre accolades.
export function t(text, values = {}) {
  const translated = lang === "en" ? EN[text] ?? text : text;
  return translated.replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}

// Les messages du serveur. Ils peuvent contenir une adresse e-mail, qu'on met de côté pour traduire.
// « Titre : 5 caractères minimum. » a deux parties, traduites séparément.
export function tMessage(message) {
  const email = message.match(/\S+@\S+?(?=\.?(?:\s|$))/)?.[0];
  if (email && EN[message.replace(email, "{email}")]) return t(message.replace(email, "{email}"), { email });
  const parts = message.match(/^(.+?) : (.+)$/);
  if (lang === "fr" || EN[message] || !parts) return t(message);
  const number = parts[2].match(/\d+/)?.[0];
  return `${t(parts[1])}: ${number ? t(parts[2].replace(number, "{n}"), { n: number }) : t(parts[2])}`;
}

// Un poste : « Pivot » se dit « Center » au basket, mais « Pivot » au handball.
export const tPosition = (sport, label) => (lang === "en" && EN[`${sport}/${label}`]) || t(label);

// L'abréviation écrite sur la chasuble : GB (gardien de but) devient GK (goalkeeper).
export const tCode = (sport, code) => (lang === "en" && EN_CODES[sport]?.[code]) || code;

// Traduit les textes déjà présents dans le fichier HTML. Appelé une fois, par layout.js,
// avant l'arrivée des annonces : ce que les clubs écrivent n'est jamais modifié.
export function translatePage() {
  if (lang === "en") {
    const texts = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode, original = node.data.trim();
      if (!EN[original]) continue;
      // Une <option> sans « value » envoie son texte : on garde la valeur française, que la base attend.
      const option = node.parentElement.closest("option:not([value])");
      if (option) option.value = original;
      node.data = node.data.replace(original, () => EN[original]);
    }
    for (const name of ["placeholder", "aria-label", "content"]) {
      document.querySelectorAll(`[${name}]`).forEach(node => node.setAttribute(name, t(node.getAttribute(name))));
    }
  }
  document.documentElement.classList.remove("translating");
}

// Le bouton du menu : enregistre la langue, puis recharge la page.
export function switchLanguage() {
  localMemory.write("langue", lang === "fr" ? "en" : "fr");
  location.reload();
}
