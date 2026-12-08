# Recette caisse LUMO sur Android
À exécuter sur une préproduction isolée, jamais avec les données d'une boutique réelle. Utiliser un compte de test et un onglet Chrome Android.

1. Ouvrir la caisse en USD avec 100 USD. Créer un produit de test à 50 USD, stock initial 3, et un client fictif. Taux de la recette : 2 500 CDF/USD.
2. Couper la connexion avant validation : aucune vente ne doit être encaissée. Le panier doit rester visible tant que la page reste ouverte.
3. Dans un essai séparé, interrompre la réponse après enregistrement confirmé côté serveur. Recharger le même onglet. Dans le point de vente, appuyer sur **Vérifier la dernière vente**. L'application doit afficher la référence existante sans écrire une seconde vente. Une absence de confirmation ne prouve pas que la vente a échoué. Ne pas réencaisser sans vérifier.
4. Pour le scénario crédit, vérifier une seule vente de 50 USD et un seul mouvement de stock (3 → 2). Encaisser un remboursement de 75 000 CDF : valeur 30 USD, solde client 20 USD. Le solde attendu en caisse vaut 130 USD ; compter 100 USD et 75 000 CDF, puis saisir leur équivalent de 130 USD à la clôture de cette caisse USD.

La vérification après rechargement utilise une référence technique conservée dans le même onglet. Elle ne restaure pas le panier, n'enregistre pas les coordonnées client sur l'appareil et ne rejoue pas l'ancienne file hors ligne. Elle ne valide aucune vente sans connexion.

Le test Chromium automatisé (`client/scripts/browser-smoke.mjs`) couvre l'interface en largeur mobile avec un compte caissier fictif et une API simulée : tentative hors ligne bloquée, réponse interrompue après un enregistrement simulé, puis deux vérifications en lecture seule après rechargement du même onglet. Le test contrôle une seule écriture, un seul retrait du stock et l'absence de données client dans l'état de reprise. Il complète les tests PostgreSQL ; il ne remplace pas la validation sur un vrai téléphone Android.

## Aperçu et impression du reçu

1. Dans **Paramètres → Apparence → Tester l’impression**, sélectionner un rouleau **58 mm**, imprimer l’exemple sans valeur et vérifier que le bord droit n’est pas coupé. Recharger et vérifier le format mémorisé.
2. Refaire avec **80 mm**. Choisir l’imprimante et la taille de papier dans la boîte du navigateur ou du système : LUMO n’imprime pas silencieusement et ne force pas un pilote d’impression.
3. Depuis une vente confirmée, ouvrir **Aperçu du ticket** et vérifier numéro, lignes, total et devise. Ouvrir le même ticket depuis l’historique. Tester en USD et en CDF. Un crédit n’affiche pas de monnaie à rendre. Un ticket historique sans taux enregistré n’affiche pas de conversion inventée.
4. Fermer puis rouvrir l’aperçu sans créer de vente ; vérifier le stock et la clôture de caisse. La recette locale en Chromium ne remplace pas l’essai d’une imprimante physique.
