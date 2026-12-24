// Les pages et le serveur appliquent exactement les mêmes règles à la création.
// Un caractère en dehors du plan Unicode de base compte pour un seul caractère.
const size = value => Array.from(value).length;
export const PASSWORD_RULES = {
  length: value => size(value) >= 10 && size(value) <= 200,
  upper: value => /\p{Lu}/u.test(value),
  lower: value => /\p{Ll}/u.test(value),
  digit: value => /\p{Nd}/u.test(value),
  special: value => /[\p{P}\p{S}]/u.test(value),
};

export function validPassword(value) {
  return typeof value === "string" && Object.values(PASSWORD_RULES).every(rule => rule(value));
}
