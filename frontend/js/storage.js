// Ce que le site note dans le navigateur.
// localMemory reste après la fermeture du navigateur (« localStorage »).
// tabMemory disparaît avec l'onglet (« sessionStorage »).
// Certaines personnes bloquent ce stockage : on n'y lit alors rien, rien n'est gardé, et les pages marchent quand même.
// js/lang.js lit aussi « langue » et « compte », avec son propre code : il passe avant tous les autres scripts.
function memory(open) {
  const read = name => { try { return open().getItem(name); } catch { return null; } };
  return {
    read,
    // Pour une liste ou un objet, notés au format JSON. Un texte abîmé compte pour rien.
    readJson(name) { try { return JSON.parse(read(name)); } catch { return null; } },
    // null efface ce qui était noté.
    write(name, value) {
      try {
        if (value === null) open().removeItem(name);
        else open().setItem(name, value);
      } catch { /* stockage bloqué */ }
    },
  };
}

export const localMemory = memory(() => localStorage);
export const tabMemory = memory(() => sessionStorage);
