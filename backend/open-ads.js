// Quand une annonce est-elle ouverte ? La réponse est écrite ici seulement, pour toutes les routes.
// À placer dans une requête SQL où la table (ou la vue) s'appelle « ads ».

const OPEN_DAYS = 60;          // la même durée que la valeur par défaut de ads.open_until, dans database/v2/010_limits.sql

const IS_OPEN = '(ads.is_open AND ads.open_until > now())';
// Fermée toute seule après 60 jours : le club ne l'a pas clôturée, et il peut la rouvrir.
const IS_EXPIRED = '(ads.is_open AND ads.open_until <= now())';

// Le code d'erreur envoyé par la base quand un club ouvre une 21e annonce (déclencheur « limit_open_ads » de database/v2/010_limits.sql).
const TOO_MANY_OPEN = 'MS020';

module.exports = { OPEN_DAYS, IS_OPEN, IS_EXPIRED, TOO_MANY_OPEN };
