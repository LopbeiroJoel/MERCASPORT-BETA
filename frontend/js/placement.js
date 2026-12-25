// Met un joueur à un poste. Renvoie la nouvelle feuille : les titulaires, dans l'ordre des postes, et les remplaçants.
// Celui qu'il remplace prend sa place : à son ancien poste, sur le banc ou hors de la feuille.
// player vide : le poste se libère.
export function place({ starters, bench }, slot, player) {
  const swap = id => (id === player ? starters[slot] : id);
  const line = starters.map(swap);
  line[slot] = player || null;
  return { starters: line, bench: bench.map(swap).filter(Boolean) };
}
