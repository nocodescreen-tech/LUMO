# LUMO · Qualification du pilote du 9 décembre 2026

**Verdict : pilote disponible pour les essais fictifs ; mise en service non signée.** Le contrôle ne modifie ni données ni paramètres de production.

- Candidat effectivement servi : [`9a3740632fc98eaad0671f30c4224edcb2cdc438`](https://github.com/nocodescreen-tech/LUMO/commit/9a3740632fc98eaad0671f30c4224edcb2cdc438).
- [Déploiement Render](https://dashboard.render.com/web/srv-dcbiv98n74is73939q3g/deploys/dep-dcc7hbuq1p3s738l7o50) · [Pilote fictif](https://lumo-pilot-demo.onrender.com).
- La branche de recette contient le procès-verbal et les outils et corrections de tests uniquement. Son SHA n’est pas celui du serveur : aucun fichier applicatif ni dépendance n’est modifié.

## Ce qui a été rejoué

| Contrôle | Preuve | Limite |
| --- | --- | --- |
| Hébergement et accès | Au 9 décembre, le pilote annonce le SHA exact et `pilot-fictif`. Page d’accès 200 ; caisse, produits, achats et comptabilité redirigés vers l’accès ; quatre API d’export refusées sans connexion. | Lecture seule, pas de parcours connecté sur Render. |
| Installation et interface | Deux installations propres à partir des fichiers verrouillés. Types, compilation, 96 tests client et 51 scénarios Chromium, sans exception. | API simulée pour les parcours navigateur ; dimensions mobiles ne signifient pas appareil ou imprimante physique. |
| Serveur et restauration applicative | 177 tests réussis sur la branche de recette, avec PostgreSQL jetable et migrations rejouées. L’archive chiffrée est vérifiée ; une archive ancienne non authentifiée ou modifiée est rejetée. | Les fournisseurs distants sont simulés. Cela ne valide pas la reprise complète depuis R2/Firebase. |
| Reprise complète PostgreSQL locale | Données fictives produites par les 86 tests d’intégration du SHA déployé. Dump et restauration dans une seconde base : 72 tables, 23 918 lignes, 69 séquences, 61 déclencheurs, 180 contraintes, 283 index et 24 fonctions de déclencheur concordent. La désactivation volontaire du déclencheur du journal est correctement détectée. | PostgreSQL 16.16 sur deux bases jetables, aucun transfert distant. Ne vaut pas test R2/Firebase. |
| Installation sur base vierge | Un test supplémentaire réussit sur un second PostgreSQL local : refus d’une cible non concordante, installation unique, caisse, vente et rapprochement. | Aucun essai d’installation sur une base réelle. |
| Analyse des dépendances | Côté serveur, cinq entrées modérées et aucune haute ou critique ; côté client, aucune entrée. | Audit des dépendances verrouillées, pas une certification. Les entrées modérées nécessitent examen avant mise en service ; aucune mise à jour forcée. |
| CI distante | Aucun run GitHub Actions retrouvé pour le SHA déployé lors de la vérification. | Les tests locaux ci-dessous ne sont pas des résultats GitHub Actions. |

Les essais navigateur ont couvert la caisse, les variantes et les codes-barres, le panier après coupure, les tickets, l’import Excel avec aperçu, les rapports, les affichages mobiles, les sessions, les modules et les notifications. Les exports achats, ventes, catalogue et registres comptables ont été vérifiés sur données fictives, avec conservation des devises et des filtres selon leur périmètre.

Pour revérifier le pilote sans données, cookie ou écriture, depuis la branche de recette :

```sh
node scripts/verify-render-pilot.cjs 9a3740632fc98eaad0671f30c4224edcb2cdc438
```

## Restent à signer avant de déclarer LUMO terminé

| Responsable | Essai restant | Preuve minimale |
| --- | --- | --- |
| Utilisateur du pilote | Caisse sur Android, caméra et lecteur USB réels, tickets 58 et 80 mm. | Code avec zéro initial et tickets sans coupe ; [procédure et matériel](POS-REHEARSAL.md). |
| Responsable de la recette | Deux boutiques fictives sur le pilote : droits séparés, achat → stock → vente en CDF/USD → remboursement → clôture et rapprochement. | Une sortie de stock et une écriture par opération, soldes cohérents ; vérifier rapports restants et pages non couvertes en FR/EN. |
| Opérateur de préproduction | Connexion, courriel/OTP et assistant avec les fournisseurs réels de test ; planification des alertes. | Acheminement réel et chiffres rafraîchis sur données fictives. Les appels simulés ne comptent pas. |
| Opérateur de récupération | Relire séparément une archive de test depuis R2 et Firebase privés, vérifier les empreintes et restaurer sur une base jetable. | Empreintes et résultats du contrôle de restauration. La double destination est désactivée sur Render ; ne pas transmettre de secrets par chat. |
| Responsable de mise en service | Contrôles CI du candidat, analyse des dépendances restantes, mentions des documents, modalités d’abonnement, performances et décision de retour arrière. | Validation explicite sur le SHA destiné à la production. Aucun passage automatique en production. |

Règlement des commerçants hors périmètre : la caisse enregistre les modes de règlement ; seule la souscription à LUMO pourra utiliser un prestataire de paiement. Aucun paiement réel n’a été effectué.
