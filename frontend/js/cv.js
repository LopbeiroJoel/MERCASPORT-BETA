import { t } from "./i18n.js";

// Le joueur et le club lisent les mêmes libellés, quelle que soit la langue du site.
export const stats = {
  matches: t("Matchs"), minutes: t("Minutes"), goals: t("Buts"), assists: t("Passes décisives"),
  saves: t("Arrêts"), goals_against: t("Buts encaissés"), shots: t("Tirs"), shots_faced: t("Tirs reçus"),
  points: t("Points"), rebounds: t("Rebonds"), steals: t("Interceptions"),
  sets: t("Sets"), aces: t("Aces"), blocks: t("Contres"), receptions: t("Réceptions"), digs: t("Défenses"),
};
