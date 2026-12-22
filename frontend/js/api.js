// Toutes les demandes au serveur passent par cette fonction.
// api("GET", "/ads") renvoie les données ; en cas de problème, elle lance une erreur
// dont error.message est lisible par le visiteur.
export async function api(method, url, body) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Impossible de joindre le serveur. Vérifie ta connexion puis réessaie.");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {                                  // 400, 401, 404, 500...
    const error = new Error(data?.error || "Le serveur a rencontré un problème.");
    error.status = response.status;
    error.field = data?.field;                         // le champ à corriger, s'il y en a un
    throw error;
  }
  return data;
}
