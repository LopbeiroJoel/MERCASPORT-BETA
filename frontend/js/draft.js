// Le message commencé pour une annonce, gardé dans l'onglet jusqu'à sa fermeture. Il ne part pas au serveur.
import { tabMemory } from "./storage.js";

// start : le début écrit avec le CV. Si le CV change, ce début est remplacé par le nouveau, et la suite ne bouge pas.
// keep("", message) garde un message entier, tel quel : c'est ce que fait « Retirer ma candidature ».
export function messageDraft(player, ad) {
  const key = `message-${player}-${ad}`;
  return {
    read(start) {
      const saved = tabMemory.readJson(key);
      if (!Array.isArray(saved)) return start;
      const [oldStart, text] = saved;
      return oldStart && text.startsWith(oldStart) ? start + text.slice(oldStart.length) : text;
    },
    keep(start, text) {
      const nothingToKeep = text === start || !text.trim();
      tabMemory.write(key, nothingToKeep ? null : JSON.stringify([start, text]));
    },
  };
}
