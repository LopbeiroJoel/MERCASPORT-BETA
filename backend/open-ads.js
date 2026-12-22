// Quand une annonce est-elle ouverte ? La réponse est écrite ici seulement, pour toutes les routes.
// À placer dans une requête SQL où la table (ou la vue) s'appelle « ads ».

const OPEN_DAYS = 60;          // même durée que la valeur par défaut de ads.open_until dans 011_ads_limits.sql

// Le retrait administratif suspend la diffusion sans modifier le choix du club.
const IS_OPEN = '(ads.is_open AND NOT ads.closed_by_admin AND ads.open_until > statement_timestamp())';
// Fermée toute seule après 60 jours : le club ne l'a pas clôturée, et il peut la rouvrir.
const IS_EXPIRED = '(ads.is_open AND NOT ads.closed_by_admin AND ads.open_until <= statement_timestamp())';

// Déclencheur limit_open_ads de 011 : 21e annonce ouverte pour ce club et ce sport.
const TOO_MANY_OPEN = 'MS020';

module.exports = { OPEN_DAYS, IS_OPEN, IS_EXPIRED, TOO_MANY_OPEN };
