// Ce que plusieurs routes demandent à propos d'une annonce : est-elle ouverte, qui la voit, et ses noms complets.
// La réponse est écrite ici seulement. À placer dans une requête SQL où la table (ou la vue) s'appelle « ads ».

const OPEN_DAYS = 60;          // même durée que la valeur par défaut de ads.open_until dans 011_ads_limits.sql

// Le retrait administratif suspend la diffusion sans modifier le choix du club.
const IS_OPEN = '(ads.is_open AND NOT ads.closed_by_admin AND ads.open_until > statement_timestamp())';
// Fermée toute seule après 60 jours : le club ne l'a pas clôturée, et il peut la rouvrir.
const IS_EXPIRED = '(ads.is_open AND NOT ads.closed_by_admin AND ads.open_until <= statement_timestamp())';

// Seulement les annonces que tout le monde voit : club validé dans ce sport, annonce pas retirée par l'administration.
// Le club s'appelle alors « clubs » dans la requête.
const VISIBLE_CLUB = `JOIN visible_club_sports AS clubs ON clubs.id = ads.club_id
  AND clubs.sport_code = ads.sport_code AND NOT ads.closed_by_admin`;

// Les noms complets du sport, du poste et de la division : sports.label, positions.label et divisions.label.
const AD_LABELS = `
  JOIN sports    ON sports.code = ads.sport_code
  JOIN positions ON positions.sport_code = ads.sport_code AND positions.code = ads.position_code
  JOIN divisions ON divisions.sport_code = ads.sport_code AND divisions.code = ads.division`;

module.exports = { OPEN_DAYS, IS_OPEN, IS_EXPIRED, VISIBLE_CLUB, AD_LABELS };
