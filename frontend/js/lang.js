// Trois choix faits avant l'affichage de la page, pour ne jamais voir la mauvaise version une fraction de seconde.
// Ce fichier est donc chargé dans le <head>, sur toutes les pages.
(() => {
  // Une personne peut bloquer ce stockage : on ne lit alors rien.
  const read = name => { try { return localStorage.getItem(name); } catch { return null; } };
  const root = document.documentElement;

  // 1. La langue : le choix fait avec le bouton du menu, sinon la langue du navigateur.
  const lang = read("langue") || (navigator.language.startsWith("fr") ? "fr" : "en");
  // La page est cachée (base.css) le temps que js/i18n.js la traduise.
  if (lang !== "fr" && root.lang !== lang) root.classList.add("translating");
  root.lang = lang;

  // 2. Le site, ou la page d'entrée : « compte » veut dire « connecté à la dernière visite » (js/session.js).
  // Ce n'est qu'un pari pour l'affichage. La réponse du serveur décide ensuite (js/layout.js).
  if (read("compte")) root.classList.add("member");

  // 3. Le titre de offres.html : « Les offres », ou « Mes favoris » avec « ?favoris=1 » (css/pages.css).
  if (new URLSearchParams(location.search).has("favoris")) root.classList.add("favorites");
})();
