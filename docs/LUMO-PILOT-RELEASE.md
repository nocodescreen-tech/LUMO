# LUMO — Candidat pilote commercial

Pour les preuves du pilote actuellement sur Render, voir la [checklist de recette commerciale](RECETTE-COMMERCIALE-LUMO.md). Les notes ci-dessous décrivent le candidat historique et les règles de qualification.

Ce candidat regroupe les correctifs de livraison/sécurité et de TLS de la PR #22 et la vérification de vente après coupure de la PR #25. Il ne modifie pas la branche principale et ne constitue pas un déploiement. La PR #24 corrige séparément l'ancienne branche principale ; ne pas remplacer les fichiers V2 par leurs variantes anciennes.

## Qualification du même commit

- [ ] Vérifier les résultats GitHub du SHA exact : interface, PostgreSQL avec restauration, dépendances et recette sur base vide chiffrée.
- [ ] Consigner le résultat du contrôle de sécurité par catégorie : code du candidat, ancien code de la branche principale, secrets historiques. Aucun signal ne doit être ignoré pour obtenir un feu vert ; un ancien secret révoqué peut rester détecté dans Git.
- [ ] Vérifier en lecture seule l'hébergement actuel et sa branche de déploiement. Identifier le frontend, l'API et la base de préproduction isolée avant toute fusion.
- [ ] Depuis le backend de préproduction, exécuter la [recette TLS](../server/migrations/README.md#rehearse-the-hosted-tls-connection). Sur une base vide et dédiée seulement, exécuter le contrôle bootstrap en lecture seule. Ne pas enregistrer la chaîne de connexion ou les clés dans les preuves.
- [ ] Confirmer le traitement de l'ancienne clé Firebase dans IAM. Restaurer une sauvegarde chiffrée dans une base isolée et contrôler les stocks, ventes, créances et écritures.
- [ ] Exécuter la [recette de caisse Android](POS-REHEARSAL.md) sur deux entreprises fictives : accès et droits séparés, vente unique après coupure, une seule sortie de stock et clôture cohérente après règlement USD/CDF.
- [ ] Archiver les éléments de preuve : SHA, résultats et liens CI, appareils, date, décision de mise en ligne et plan de retour arrière.

Aucune mise en ligne ni migration de données réelles tant que ces étapes bloquantes ne sont pas signées. Les ventes restent en ligne uniquement : la vérification après coupure ne restaure pas le panier et ne renvoie pas un paiement.

## Réglages destinés aux boutiques

- [ ] Faire un test physique des rouleaux 58 et 80 mm et vérifier un ticket USD puis un ticket CDF sur Android.
- [ ] Modifier le profil de facturation sur deux entreprises fictives. Vérifier que les nouveaux documents utilisent les coordonnées de la bonne entreprise et que les anciens PDF réimprimés conservent leur émetteur d’origine.
- [ ] Rejouer dans le pilote le [circuit boutique complet](POS-REHEARSAL.md#circuit-boutique-complet--achats-stock-caisse-et-rapports), achat → stock → vente → remboursement → clôture → rapports. Le test automatisé PostgreSQL ne constitue pas la recette Android.
- [ ] Faire valider les mentions et la numérotation par le responsable de la boutique avant usage réel. Le profil de facturation ne certifie pas fiscalement un document et ne modifie pas la séquence annuelle actuelle de l’entreprise.
