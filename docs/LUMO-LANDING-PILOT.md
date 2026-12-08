# LUMO · accueil commercial du pilote

La présentation publique conserve inscription, connexion, langues, thème, offres, FAQ, contact, newsletter, assistant public et consentement. La refonte ne change ni les routes API, ni la caisse, ni les données.

Les trois WebP de `client/public/landing/` proviennent de captures Chromium de la branche pilote au commit `d2c413e`, avec une API locale simulée, l’entreprise fictive « Commerce Démo » et des adresses réservées au domaine `example.invalid`. Le tableau de bord a été recadré pour l’accueil ; aucun écran de production ni aucune donnée d’entreprise n’a été utilisé. Les captures ne prouvent pas le fonctionnement de la caisse chez l’hébergeur.

Pour les renouveler : capturer l’interface pilote sur entreprise de démonstration, exporter en WebP, conserver les descriptions alternatives et mettre à jour les dimensions si nécessaire. Le contrôle Chromium vérifie le chargement des trois images, la sélection du module, le lien d’agrandissement, la navigation mobile et le passage FR/EN.
