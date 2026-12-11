# LUMO — Recette R2 et conditions de mise en service

Date : 9 décembre 2026. Données fictives uniquement. Aucun déploiement ni changement de configuration de LUMO en production ou sur le pilote Render.

| Contrôle | Preuve | Statut |
| --- | --- | --- |
| Bucket privé | Domaine de développement désactivé ; jeton admin exposé révoqué | Validé dans le tableau de bord Cloudflare |
| Aller-retour manuel R2 | Archive fictive de 440 octets téléchargée depuis le bucket, SHA-256 identique et déchiffrement authentifié | Validé |
| Planificateur LUMO | [19 tests ciblés](https://github.com/nocodescreen-tech/LUMO/commit/4744a15fb1de776ef749b520af191e2411bad753), PostgreSQL isolé et serveur S3 simulé : pas de doublon, relecture altérée refusée, entreprises séparées | Validé en recette locale |
| Écriture puis relecture réelles par le moteur S3 | [GitHub Actions, exécution 48392754798](https://github.com/nocodescreen-tech/LUMO/actions/runs/48392754798), SHA `36364fa2c09ad02afe1c1256e98ea1dcfadb76e9`. Deux identités temporaires limitées à `lumo`. Une archive fictive créée, empreinte vérifiée, déchiffrement authentifié, un article et aucune vente. Jetons révoqués après l’essai. | Validé sur Cloudflare |
| Restauration PostgreSQL | [Procès-verbal de reprise isolée](https://github.com/nocodescreen-tech/LUMO/blob/844420c6cd756b0a22f242d0eb6244253689893e/docs/PROCES-VERBAL-PILOTE-LUMO.md). Distinct de l’archive logique R2 de boutique. | Validé pour la base de recette décrite |
| Sauvegarde planifiée hébergée | Héberger le service commercial sur un environnement distinct, configurer le coffre et le planning, puis observer un cycle réel et le statut dans LUMO. Le pilote gratuit ne reçoit pas de secrets R2. | Non activée |

Preuve R2 : l’objet `backups/2012028991/lumo-ad3c2789-c7fe-4c02-9f4f-5ae1912c0cd2.json` est fictif. SHA-256 : `5eebaecc890745f48fc3f5ed76e30e32e9cba4d2c5008c86d78469592f77e68d`. Le test ne restaure aucune base, ne teste pas un second dépôt sur Cloudflare et n’active aucune tâche récurrente.

## Contrôles logiciels terminés sur le candidat isolé

- [x] [Exécution GitHub Actions du candidat de référence](https://github.com/nocodescreen-tech/LUMO/actions/runs/48400604536) : 105 tests interface, 89 tests commerciaux PostgreSQL, 19 tests ciblés sauvegarde, typecheck et compilation. Référence `a7f017d`, pas une preuve de déploiement.
- [x] Catalogue : le modèle XLSX vierge est réellement vide ; aucun ajout n’est présélectionné.
- [x] Dettes : même solde comptable et même devise dans le PDF et le XLSX, sans conversion implicite.
- [x] Clients et fournisseurs : PDF et Excel exportent uniquement les coordonnées de la page affichée. Les zéros initiaux sont conservés, les champs internes sont exclus et l’enseigne apparaît une fois. Les boutons sont inactifs tant que la page n’est pas prête ou ne contient aucun résultat. Contrôles locaux avec données fictives ; pas de déploiement.

- [x] Journaux Activités et Stock : PDF A4 et Excel relus avec des données fictives. Les heures sont affichées en heure de Kinshasa. Le journal d’activités filtre le jour, le texte et la catégorie avant de paginer ; le test PostgreSQL vérifie notamment minuit et la séparation des boutiques. 113 tests d’interface et 90 tests commerciaux PostgreSQL réussis en local ; pas de déploiement.

- [x] **Exports sur écran mobile (Chromium local)** : Activités, Stock, Clients et Fournisseurs à 320, 360 et 412 px. Douze parcours sur des données fictives : boutons visibles d’au moins 44 px, aperçu d’impression et véritable classeur téléchargé relu, même sélection et une seule mention de l’enseigne. Le journal désactive les exports pendant le changement de date. La recherche, la description et la date restent lisibles sans débordement dans les cartes du journal sur les trois largeurs. Le pilote hébergé n’a pas reçu ce correctif.

Rejouer dans `client/`, après compilation : `LUMO_REPORTS_SMOKE_ONLY=1 LUMO_REPORTS_SMOKE_WIDTH=360 CHROME_BIN=/chemin/vers/chrome node scripts/browser-smoke.mjs`. Cette recette utilise une API simulée et ne remplace pas un essai Android ou une impression sur matériel.

- [x] **Deux boutiques isolées sur PostgreSQL local** : test HTTP du circuit fournisseur → achat → réception → paiement → vente → remboursement → clôture → exports et journal. Boutique CDF : 100 000 − 20 000 + 25 000 = 105 000 CDF. Boutique USD : 80 − 8 + 10 = 82 USD. Les taux historiques (2 500 et 2 400), la devise des pièces et les zéros initiaux restent intacts. Les tentatives croisées sont refusées ; une vente renvoyée et un remboursement répété ne sont comptés qu’une fois. Le stock final est de 4 dans chaque boutique. Test : `server/tests/twoShopsJourney.postgres.test.js`. Il ne requiert aucun fournisseur externe et ne constitue pas une recette hébergée.

- [x] **Dernière vérification locale du candidat : 246 tests** (113 interface, 91 scénario commercial PostgreSQL, 19 sauvegarde et 23 garde-fous Render), plus typecheck et compilation. Le pilote fictif refuse toujours les paramètres R2 et les clés de sauvegarde. Cette vérification locale ne constitue ni un déploiement ni la confirmation d’une exécution GitHub Actions pour ce nouveau candidat.

- [x] **Installation neuve avec PostgreSQL 16.16 sur TLS 1.3**, en local : contrôle sans écriture, 72 tables et 33 migrations appliquées avec empreintes vérifiées, aucun compte créé. Autorité inconnue, connexion non chiffrée et mauvaise cible refusées. Réinstallation refusée sur la base devenue non vide ; migration normale rejouée sans modifier l’historique. Sur une deuxième base vide de recette, démarrage applicatif et vente authentifiée USD avec caisse CDF réussis. Les deux contrôles sont rattachés à la branche candidat dans le workflow de recette ; cela ne prouve pas le TLS du fournisseur hébergé.

## Recette commerciale encore ouverte

- [ ] **Matériel** : Android, caméra, lecteur USB, code avec zéro initial, impression physique 58/80 mm.
- [ ] **Deux entreprises fictives sur le même hébergement** : isolation authentifiée et circuit complet jusqu’à la clôture. Les contrôles locaux et les parcours Render déjà exercés ne couvrent pas cette configuration complète.
- [ ] **Configuration des fournisseurs en préproduction** : réception des codes et second facteur, fraîcheur et droits de l’assistant avec son fournisseur réel, paiement de l’abonnement en mode test. Aucun encaissement réel requis pour cette recette.
- [ ] **Couverture complète interface et documents** : FR/EN et clair/sombre sur tous les écrans, import sur fichier fictif sans altérer l’existant, export PDF/Excel document par document, numérotation et mentions validées par le responsable.
- [ ] **Mise en service** : même SHA pour le candidat, rapport CI et dépendances, test TLS de l’hôte retenu, vérification du cycle planifié, critères d’exploitation et retour arrière approuvé. Aucun lancement commercial déclaré à partir de la seule recette R2.

Voir [la checklist commerciale détaillée](RECETTE-COMMERCIALE-LUMO.md).

### Rejeu de PostgreSQL sur le candidat QA

Le job serveur de `qa-lumo-candidat.yml` utilise uniquement ses données fictives. Il calcule le SHA-256 du dump local, le revérifie avant une restauration atomique dans une deuxième base jetable et compare le contenu, les séquences, les contraintes, les index et les déclencheurs des deux bases. Le contrôle négatif doit ensuite détecter la désactivation du garde-fou du journal sur la seule copie. Le journal du job est la preuve pour le SHA testé ; aucun dump n’est publié. Cet exercice ne restaure pas une archive logique R2 et ne valide ni le planning hébergé ni un accès Cloudflare depuis Render.
