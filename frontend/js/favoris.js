// Les annonces gardées en favori. La liste reste dans le navigateur (« stockage local ») :
// elle n'est pas envoyée au serveur, et ne suit donc pas la personne sur un autre appareil.
import { el } from "./dom.js";
import { t } from "./i18n.js";
import { localMemory } from "./storage.js";

const KEY = "favoris";

export function readFavorites() {
  const saved = localMemory.readJson(KEY);
  return Array.isArray(saved) ? saved.filter(Number.isInteger) : [];
}

function toggleFavorite(id) {
  const saved = readFavorites();
  const kept = !saved.includes(id);
  localMemory.write(KEY, JSON.stringify(kept ? [...saved, id] : saved.filter(item => item !== id)));
  return kept;
}

const HEART = "M12 20.6 C5.2 15.6 2.4 12.2 2.4 8.4 C2.4 5.4 4.7 3.2 7.4 3.2 C9.3 3.2 11 4.2 12 5.9 C13 4.2 14.7 3.2 16.6 3.2 C19.3 3.2 21.6 5.4 21.6 8.4 C21.6 12.2 18.8 15.6 12 20.6 Z";
let count = 0;

// Le cœur liquide : il se remplit comme un verre, ça bouge, puis ça se pose (css/motion.css).
// label = true écrit aussi le texte à côté, sur la page d'une annonce.
export function heartButton(ad, { label = false } = {}) {
  const clip = `coeur-${count += 1}`;                  // « clipPath » : la forme qui retient le liquide
  const button = el("button", { type: "button", class: "heart" });
  // Ce HTML ne contient aucun texte venu d'une annonce.
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <clipPath id="${clip}"><path d="${HEART}"/></clipPath>
    <g clip-path="url(#${clip})"><path class="liquid" d="M-24 3 q6 -2.6 12 0 t12 0 t12 0 t12 0 t12 0 V30 H-24 Z"/></g>
    <path class="glass" d="${HEART}"/></svg>`;
  const text = el("span");
  if (label) button.append(text);
  else button.setAttribute("aria-label", t("Garder « {title} » en favori", { title: ad.title }));

  function show(kept) {
    button.setAttribute("aria-pressed", String(kept));
    text.textContent = kept ? t("Dans tes favoris") : t("Garder en favori");
  }
  show(readFavorites().includes(ad.id));
  button.addEventListener("click", () => {
    button.classList.add("moved");                     // l'animation joue après un clic, pas à l'arrivée sur la page
    show(toggleFavorite(ad.id));
    button.dispatchEvent(new CustomEvent("favorite", { bubbles: true }));
  });
  return button;
}
