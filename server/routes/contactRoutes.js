const express = require('express');
const router = express.Router();
const { sendEmail } = require('../utils/emailService');
const { Activite } = require('../models');

router.post('/', async (req, res) => {
  try {
    const { nom, email, message } = req.body || {};
    if ([nom, email, message].some((value) => typeof value !== 'string' || !value.trim())) {
      return res.status(400).json({ message: 'Veuillez remplir tous les champs.' });
    }

    await sendEmail({
      email: 'no.codescreen@gmail.com',
      subject: '[LUMO] Nouvelle demande de contact',
      text: ['Nouvelle demande de contact', 'Nom : ' + nom, 'Email : ' + email, '', message].join('\n'),
    });

    await Activite.create({
      type: 'LANDING_MESSAGE',
      description: JSON.stringify({ nom, email, message, createdAt: new Date().toISOString() }),
      module: 'Landing',
      userNom: nom,
      source: 'Public',
      UserId: null,
      shopId: null,
    });

    return res.status(200).json({
      success: true,
      message: 'Votre message a ete envoye avec succes ! Nous vous repondrons des que possible.',
    });
  } catch (error) {
    console.error('Contact error:', error);
    return res.status(500).json({ message: "Une erreur est survenue lors de l'envoi." });
  }
});

router.post('/visit', async (req, res) => {
  try {
    const { path = '/', referrer = '', ua = '', lang = '' } = req.body || {};
    await Activite.create({
      type: 'LANDING_VISIT',
      description: JSON.stringify({
        path,
        referrer,
        ua: String(ua).slice(0, 300),
        lang: String(lang).slice(0, 50),
        createdAt: new Date().toISOString(),
      }),
      module: 'Landing',
      userNom: 'Visiteur',
      source: 'Public',
      UserId: null,
      shopId: null,
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(200).json({ success: false });
  }
});

module.exports = router;
