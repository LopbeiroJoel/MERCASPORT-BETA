// Met un joueur à un poste. Renvoie la nouvelle liste des titulaires, dans l'ordre des postes.
// S'il était déjà à un autre poste, les deux joueurs échangent leur place. player vide : le poste se libère.
export function place(starters, slot, player) {
  const next = [...starters];
  const before = next.indexOf(player);
  if (before >= 0) next[before] = next[slot];
  next[slot] = player || null;
  return next;
}
