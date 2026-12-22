// Choisit la langue du site, avant l'affichage de la page.
// Dans l'ordre : le choix fait avec le bouton du menu, sinon la langue du navigateur.
// Ce fichier est chargé dans le <head> pour éviter de voir le français une fraction de seconde.
(() => {
  let saved = null;
  try { saved = localStorage.getItem("langue"); } catch { /* stockage bloqué par le navigateur : tant pis */ }
  const lang = saved || (navigator.language.startsWith("fr") ? "fr" : "en");
  const root = document.documentElement;
  // La page est cachée (base.css) le temps que js/i18n.js la traduise.
  if (lang !== "fr" && root.lang !== lang) root.classList.add("translating");
  root.lang = lang;
})();
