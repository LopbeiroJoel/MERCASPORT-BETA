// Les pages et le serveur appliquent exactement les mêmes règles à la création.
// Un caractère en dehors du plan Unicode de base compte pour un seul caractère.
export function validPassword(value) {
  if (typeof value !== "string") return false;
  const length = Array.from(value).length;
  return length >= 10 && length <= 200 &&
    /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value) &&
    /\p{Nd}/u.test(value) && /[\p{P}\p{S}]/u.test(value);
}
