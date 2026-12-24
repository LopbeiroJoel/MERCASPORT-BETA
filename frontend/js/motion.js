// Les transitions du site : ce qui bouge quand on touche quelque chose.
// Règles communes :
// - un mouvement répond toujours à une action, il ne se lance jamais tout seul ;
// - si la personne a demandé moins d'animations dans son système (« prefers-reduced-motion »), on n'anime pas ;
// - tout marche aussi au clavier et au doigt. Les styles sont dans css/motion.css.

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const hasMouse = matchMedia("(hover: hover) and (pointer: fine)");
const wait = time => new Promise(resolve => setTimeout(resolve, time));
const between = (min, value, max) => Math.min(max, Math.max(min, value));

function make(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

// ----- Le bouton magnétique : il se penche vers la souris, et son texte un peu plus -----
const REACH = 26;                                      // distance, en pixels, à laquelle il commence à sentir la souris

export function startMagnets() {
  if (!hasMouse.matches) return;
  let pulled = null, pointer, frame = 0;

  function release() {
    pulled?.classList.remove("pulled");
    for (const name of ["--pull-x", "--pull-y"]) pulled?.style.removeProperty(name);
    pulled = null;
  }
  function pull() {
    frame = 0;
    const { clientX, clientY } = pointer;
    const found = [...document.querySelectorAll("a.button:not(.quiet)")].map(button => {
      const box = button.getBoundingClientRect();
      const x = (clientX - box.left - box.width / 2) / (box.width / 2 + REACH);
      const y = (clientY - box.top - box.height / 2) / (box.height / 2 + REACH);
      return { button, x, y };
    }).find(({ x, y }) => Math.abs(x) < 1 && Math.abs(y) < 1);
    if (found?.button !== pulled) release();
    if (!found) return;
    pulled = found.button;
    // Le texte est mis dans un <span>, pour pouvoir bouger plus que le bouton.
    if (!pulled.querySelector(".pull-text")) pulled.append(make("span", "pull-text", ...pulled.childNodes));
    pulled.classList.add("pulled");
    pulled.style.setProperty("--pull-x", `${(found.x * 8).toFixed(1)}px`);
    pulled.style.setProperty("--pull-y", `${(found.y * 6).toFixed(1)}px`);
  }
  // requestAnimationFrame : un seul calcul par image affichée, même si la souris envoie plus de positions.
  addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || calm.matches) return;
    pointer = event;
    frame ||= requestAnimationFrame(pull);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", release);
}

// ----- L'onglet glissant : le bord de devant part en premier, l'autre le rattrape -----
// Chaque sport est une page : on retient l'onglet d'avant pour partir de lui.
export function slideTab(list) {
  const current = list.querySelector("[aria-current=page]");
  let before = null;
  try {
    before = sessionStorage.getItem("onglet");
    if (current) sessionStorage.setItem("onglet", current.dataset.sport);
    else sessionStorage.removeItem("onglet");
  } catch { /* stockage bloqué : l'onglet apparaît sans glisser */ }
  if (!current) return;

  const slide = make("li", "tab-slide");
  slide.setAttribute("role", "presentation");
  list.prepend(slide);
  const place = tab => {
    slide.dataset.sport = tab.dataset.sport;           // la couleur du sport
    const box = tab.getBoundingClientRect(), all = list.getBoundingClientRect();
    slide.style.left = `${box.left - all.left + list.scrollLeft}px`;
    slide.style.right = `${all.right - box.right - list.scrollLeft}px`;
  };
  const start = !calm.matches && before !== current.dataset.sport && list.querySelector(`a[data-sport="${CSS.escape(before ?? "")}"]`);
  if (start) {
    place(start);
    slide.getBoundingClientRect();                     // oblige le navigateur à dessiner le départ avant l'arrivée
    slide.classList.add(start.offsetLeft < current.offsetLeft ? "to-right" : "to-left");
    slide.addEventListener("transitionend", event => { if (event.target === slide) slide.classList.remove("to-right", "to-left"); });
  }
  place(current);
  new ResizeObserver(() => place(current)).observe(list);   // la fenêtre ou la police change : on se replace
}

// ----- Le menu : il sort du bouton, et y retourne -----
export function menuFrom(toggle, menu) {
  function set(open) {
    if (open === (toggle.getAttribute("aria-expanded") === "true")) return;
    toggle.setAttribute("aria-expanded", String(open));
    menu.inert = !open;                                 // aucun lien accessible pendant la fermeture
    const button = toggle.getBoundingClientRect();
    menu.classList.add("open");
    menu.style.setProperty("--from-x", `${Math.round(button.left + button.width / 2 - menu.getBoundingClientRect().left)}px`);
    menu.classList.toggle("closing", !open && !calm.matches);
    if (!open && calm.matches) menu.classList.remove("open");
  }
  toggle.addEventListener("click", () => set(toggle.getAttribute("aria-expanded") !== "true"));
  // Tab et Maj+Tab peuvent traverser le menu librement. Il se ferme quand le focus en sort.
  document.addEventListener("focusin", event => {
    if (!menu.contains(event.target) && !toggle.contains(event.target)) set(false);
  });
  menu.addEventListener("animationend", event => {
    if (event.target === menu && menu.classList.contains("closing")) menu.classList.remove("open", "closing");
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || toggle.getAttribute("aria-expanded") !== "true") return;
    set(false);
    toggle.focus();
  });

  // Un appui à côté du menu le ferme, sans ouvrir ce qui est dessous.
  // On écoute en « capture » : le document voit l'appui avant le lien ou le bouton touché, et peut l'arrêter.
  let closingTap = false;
  document.addEventListener("pointerdown", event => {
    closingTap = toggle.getAttribute("aria-expanded") === "true" && !menu.contains(event.target) && !toggle.contains(event.target);
    if (closingTap) event.preventDefault();            // pas de sélection de texte, ni de champ qui prend la main
  }, true);
  document.addEventListener("pointercancel", () => { closingTap = false; }, true);   // le doigt a fait défiler la page
  document.addEventListener("click", event => {
    if (!closingTap || event.detail === 0) return;     // detail vaut 0 pour un clic venu du clavier
    closingTap = false;
    event.preventDefault();                            // le lien touché ne s'ouvre pas
    event.stopPropagation();                           // le bouton touché ne réagit pas
    set(false);
  }, true);
}

// ----- La recherche qui s'ouvre : la loupe se déroule en champ de texte -----
// Dans le menu du téléphone, il y a la place : le champ est déjà ouvert.
export function unfoldSearch(form, button, input) {
  const roomy = matchMedia("(max-width: 70rem)");
  const set = wanted => {
    const open = wanted || roomy.matches;
    form.classList.toggle("open", open);
    button.setAttribute("aria-expanded", String(open));
    input.tabIndex = open ? 0 : -1;                    // fermé, le champ ne reçoit pas la touche Tab
  };
  set(false);
  roomy.addEventListener("change", () => set(false));
  button.addEventListener("click", event => {
    if (form.classList.contains("open") && input.value.trim()) return;   // ouvert et rempli : la loupe envoie
    event.preventDefault();
    set(!form.classList.contains("open"));
    if (form.classList.contains("open")) input.focus();
  });
  form.addEventListener("submit", event => { if (!input.value.trim()) event.preventDefault(); });
  form.addEventListener("focusout", event => { if (!form.contains(event.relatedTarget) && !input.value.trim()) set(false); });
  form.addEventListener("keydown", event => { if (event.key === "Escape") { input.value = ""; set(false); button.focus(); } });
}

// ----- Le chargement qui passe le relais : la lumière qui attend fait apparaître la liste -----
// Rien ne s'affiche si la réponse arrive vite (moins de 150 ms) : un éclair serait plus gênant qu'utile.
export function loadingList(list, rows = 5) {
  const box = list.parentElement.classList.contains("relay") ? list.parentElement : make("div", "relay");
  if (!box.contains(list)) { list.before(box); box.append(list); }
  const ghost = make("ul", "ad-list ghost", ...Array.from({ length: rows }, () => make("li", "")));
  ghost.setAttribute("aria-hidden", "true");           // le texte « Chargement » suffit aux lecteurs d'écran
  const timer = setTimeout(() => { list.replaceChildren(); box.append(ghost); box.classList.add("loading"); }, 150);

  return async function show(...items) {
    clearTimeout(timer);
    list.replaceChildren(...items);
    if (!ghost.isConnected) return;
    box.classList.remove("loading");
    if (items.length && !calm.matches) {
      box.classList.add("passing");
      await wait(650);                                 // la durée de « relay-pass », dans motion.css
      box.classList.remove("passing");
    }
    ghost.remove();
  };
}

// ----- Le bouton qui devient une barre pendant l'envoi, puis reprend sa forme -----
export function showSending(button) {
  const timer = setTimeout(() => button.classList.add("sending"), 150);
  return async function finish() {
    clearTimeout(timer);
    if (!button.classList.contains("sending")) return;
    button.classList.add("sent");
    await wait(calm.matches ? 0 : 320);
    button.classList.remove("sending", "sent");
  };
}

// ----- Maintenir pour confirmer : on relâche trop tôt, ça se vide -----
// question : posée à la place si on ne peut pas maintenir (lecteur d'écran, touche Entrée dans le champ).
export function holdToConfirm(button, { question, hint, time = 1500 }) {
  let timer = 0, confirmed = false;
  button.classList.add("hold");
  button.style.setProperty("--hold-time", `${time}ms`);
  button.append(make("span", "hold-fill"));

  function press() {
    if (timer || button.disabled) return;
    button.classList.add("holding");
    timer = setTimeout(() => { release(); confirmed = true; button.click(); }, time);
  }
  function release() {
    clearTimeout(timer);
    timer = 0;
    button.classList.remove("holding");
  }
  function giveUp() {
    if (!timer) return;
    release();
    hint.hidden = false;
  }
  button.addEventListener("pointerdown", event => { if (event.button === 0) press(); });
  for (const name of ["pointerup", "pointerleave", "pointercancel", "blur"]) button.addEventListener(name, giveUp);
  button.addEventListener("contextmenu", event => event.preventDefault());   // l'appui long du téléphone
  const isPressKey = event => event.key === "Enter" || event.key === " ";
  button.addEventListener("keydown", event => { if (isPressKey(event)) { event.preventDefault(); press(); } });
  button.addEventListener("keyup", event => { if (isPressKey(event)) { event.preventDefault(); giveUp(); } });

  button.addEventListener("click", event => {
    if (confirmed) { confirmed = false; hint.hidden = true; return; }        // maintenu jusqu'au bout : on laisse passer
    event.preventDefault();
    // detail vaut 0 quand le clic ne vient ni de la souris ni du doigt.
    if (event.detail === 0 && confirm(question)) { confirmed = true; button.click(); }
  });
}

// ----- La bulle qui penche selon la vitesse de la souris -----
// describe(lien) renvoie les lignes à écrire. La bulle répète ce qu'on trouve en cliquant :
// elle est donc cachée aux lecteurs d'écran, et n'existe pas au doigt.
export function tiltBubble(area, describe) {
  if (!hasMouse.matches) return;
  const bubble = make("div", "bubble");
  bubble.setAttribute("aria-hidden", "true");
  document.body.append(bubble);
  let over = null, frame = 0, targetX = 0, targetY = 0, x = 0, y = 0, angle = 0, spin = 0;

  function draw() {
    const step = calm.matches ? 1 : 0.2;               // la bulle suit avec un peu de retard
    const moveX = (targetX - x) * step;
    x += moveX;
    y += (targetY - y) * step;
    // Comme un pendule : la vitesse le pousse, puis il revient en se balançant.
    if (!calm.matches) { spin = (spin + (between(-18, moveX * 1.4, 18) - angle) * 0.1) * 0.82; angle += spin; }
    const half = bubble.offsetWidth / 2 + 12;
    bubble.style.transform = `translate(${between(half, x, innerWidth - half)}px, ${y}px) translate(-50%, calc(-100% - 1.4rem)) rotate(${angle.toFixed(2)}deg)`;
    const still = Math.abs(targetX - x) + Math.abs(targetY - y) + Math.abs(angle) + Math.abs(spin) < 0.3;
    frame = still ? 0 : requestAnimationFrame(draw);
  }
  area.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return;
    const link = event.target.closest("a");
    targetX = event.clientX;
    targetY = event.clientY;
    if (link !== over) {
      if (link && !over) { x = targetX; y = targetY; }   // elle apparaît sous la souris, sans traverser l'écran
      over = link;
      if (link) bubble.replaceChildren(...describe(link).map(line => make("p", "", line)));
      bubble.classList.toggle("shown", Boolean(link));
    }
    frame ||= requestAnimationFrame(draw);
  });
  area.addEventListener("pointerleave", () => { over = null; bubble.classList.remove("shown"); });
  addEventListener("scroll", () => { over = null; bubble.classList.remove("shown"); }, { passive: true });
}
