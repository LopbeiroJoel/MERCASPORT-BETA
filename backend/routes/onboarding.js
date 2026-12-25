// Le CV d'un joueur et l'inscription d'un club : la page mon-parcours.html. Le travail est fait dans backend/onboarding.js.
const express = require('express');
const { requireRole, requireConfirmedEmail } = require('../auth');
const { transaction } = require('../transaction');
const { HttpError } = require('../validate');
const { REFUSED, explain } = require('../queries');
const { sportCode } = require('../onboarding-validation');
const { readProfile, saveProfile, alreadyRegistered } = require('../onboarding');

// Ce que la base refuse parce qu'il existe déjà : la règle qui a parlé (« constraint ») dit de quoi il s'agit.
const DUPLICATES = {
  player_seasons_club_idx: () => new HttpError(400, 'Une seule ligne par club et par saison.'),
  clubs_name_city_key: () => new HttpError(409, 'Ce club existe déjà dans cette ville.', 'name'),
  clubs_user_id_key: alreadyRegistered,
};

module.exports = pool => {
  const router = express.Router();
  router.use('/onboarding', requireRole('player', 'club'), requireConfirmedEmail);

  // Sans « sport », c'est le CV du dernier sport modifié.
  router.get('/onboarding', async (req, res) => {
    const sport = req.query.sport === undefined ? null : sportCode({ sport_code: req.query.sport });
    res.json(await readProfile(pool, req.user, sport));
  });

  router.put('/onboarding', async (req, res) => {
    res.json(await explain(transaction(pool, db => saveProfile(db, req.user, req.body)), {
      [REFUSED.DUPLICATE]: error => DUPLICATES[error.constraint]?.(),
    }));
  });

  return router;
};
