// Les en-têtes de sécurité : des consignes envoyées au navigateur avec chaque page.
// Sur Vercel, les pages partent de public/ sans passer par Express : les mêmes consignes
// sont donc aussi dans vercel.json. « npm test » vérifie que les deux listes sont identiques.
const SECURITY_HEADERS = {
  // La liste de ce que la page a le droit de charger. 'self' veut dire « notre site, et rien d'autre » :
  // même si quelqu'un réussissait à glisser un script dans une annonce, le navigateur refuserait de le lancer.
  // 'unsafe-inline' est permis pour les styles seulement : les terrains placent les postes avec des attributs « style ».
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",                      // aucun autre site ne peut afficher MercaSport dans un cadre
  ].join('; '),
  'X-Frame-Options': 'DENY',                       // la même chose, pour les vieux navigateurs
  'X-Content-Type-Options': 'nosniff',             // un fichier est lu pour ce qu'il est, pas deviné
  'Referrer-Policy': 'strict-origin-when-cross-origin',   // un autre site voit « mercasport », pas la page d'où l'on vient
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',   // le site n'en a pas besoin
  'Cross-Origin-Opener-Policy': 'same-origin',     // une fenêtre ouverte par un autre site ne peut pas agir sur la nôtre
  'Strict-Transport-Security': 'max-age=31536000', // pendant un an, toujours en HTTPS (ignoré sur localhost)
};

module.exports = { SECURITY_HEADERS };
