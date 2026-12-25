# LUMO · Mode Bar & Lounge

## Objectif commercial

Un même établissement peut gérer bar, boissons, restauration légère et commerce de détail. Le module Bar doit être activé volontairement dans Paramètres, et réutiliser les identifiants, le POS, le journal financier, le stock, les achats, les rôles et les devises du socle LUMO. Il n'existe pas de deuxième caisse ni de deuxième registre de revenus.

## Incrément V1 — tables et service d'articles unitaires

- Secteur Bar & lounge au moment de l'inscription et dans le profil. Les attributs de contenant/volume du catalogue sont descriptifs ; ne pas les confondre avec la comptabilité du stock liquide.
- Création, édition, désactivation de tables par zone, avec capacité et numéro/nom. Une seule commande ouverte par table, sous verrou propriétaire et index unique.
- Brouillon de commande versionné, lignes tirées du catalogue de la même boutique, quantités entières, prix serveur de la devise de l'entreprise et historique d'événements. Les brouillons ne réservent ni ne consomment de stock. La saisie ne constitue pas une confirmation de service physique.
- Règlement exact en espèces à la caisse centrale via SaleController : la création de la vente, la sortie de stock, le journal de caisse et l'état payé du ticket sont atomiques. Répétition idempotente, révision et prix à contrôler, aucun paiement double. Annulation motivée des seuls brouillons.
- UI opt-in, responsive, sans données simulées dans les indicateurs. Administration propriétaire seulement. Les collaborateurs, l'affectation aux zones/entrepôts, les prix mixtes, les variantes complexes, les recettes, la livraison, les remises, les pourboires, le crédit et le règlement fractionné restent hors de cet incrément. Les remboursements d'une vente sont traités par le registre existant ; un ticket payé reste historiquement réglé et sa vente liée fait foi.
- Migration additive 034 ; ne pas déployer sur le pilote existant sans procédure de sauvegarde, migration explicite et vérification de restauration. Le pilote Render ne migre pas une base déjà initialisée. Avant GO : vérifier l'inclusion des tables Bar dans les sauvegardes/exports, la restauration, les droits, les données historiques et toutes les écritures. Aucun changement du pilote actuel ni de la production.

## Phases suivantes (non implémentées dans V1)

| Domaine | Exigences et preuve d'acceptation |
|---|---|
| Carte et recettes | Recette versionnée par boisson/cocktail ; ingrédients, garnitures, unité, rendement, pertes, coût réel par portion, marge nette, prix et taxes. Une recette inconnue bloque la vente au lieu d'inventer une consommation. |
| Stock liquide | Bouteilles scellées + ouvertes, volumes en millilitres entiers, conversion carton/bouteille/portion, lots et dates, stock début/fin, consigne, casse, gaspillage, offertes, inventaire réel et rapprochement théorique. Définir le stock maître, sans double décrément des produits et ingrédients. Tester 750 ml → 15 portions de 50 ml sans arrondi flottant, puis inventaire et contre-écriture. |
| Service | Rôles serveur/barman/caissier/manager avec établissement, affectation et permissions ; envoi au bar/cuisine, états distincts brouillon, commandé, en préparation, servi, annulé avec motif ; changements de table, fusion/scission de commandes, réservations, capacité réelle, historique. |
| Facturation | Paiements en espèces, méthodes approuvées, CDF/USD au taux enregistré, division de l'addition, paiements partiels, crédit client, acompte, taxes, extras, remises et pourboires configurables, ticket papier et facture liée. Une opération idempotente, aucune écriture fictive. Ne pas ajouter de prestataire de paiement marchand sans demande spécifique. |
| Exploitation | Ouverture/fermeture par équipe, comptages de caisse et de bouteilles, rapprochement par serveur et période, dépenses et achats, approvisionnement, seuils, dates, recettes rentables et écarts. Utiliser les modules Finance, RH et Stock plutôt que dupliquer. |
| Pilotage | KPI vérifiables : CA encaissé/net, ventes en volume, coût des ingrédients, marge par article/recette, pertes, panier moyen, rotation des tables, rapport par établissement et équipe. Export PDF/XLSX cohérent en toutes devises. |
| Robustesse | Rétablissement après perte de réponse et redémarrage, tests concurrents, règles anti-doublon et isolation multi-boutiques/entrepôts, accès lecture seule, archivage, sauvegarde R2 privée et restauration dans nouvelle base. Validation physique Android, scanner et imprimante. |

## Recette V1

Unitaires : opt-in et dépendance POS, désactivation bloquée si commande ouverte, type activité, conversion et droits. Intégration PostgreSQL : table, ticket, refus des produits étrangers, révision obsolète, double ouverture, prix incohérent, double règlement concurrent, un seul journal et sortie de stock, annulation du brouillon et isolation. Navigateur Chromium : activation depuis les réglages, création table, commande, règlement USD et vérification PostgreSQL sans modifier la boutique CDF. Un résultat de test ne vaut preuve que pour le SHA exact et l'environnement fictif correspondant. Recette smartphone et impression physique distinctes.

## Incrément V2 — consommation physique unitaire (candidat)

Décision propriétaire : le stock sort au service confirmé, la caisse reste inchangée jusqu'au règlement. Une confirmation couvre toutes les lignes enregistrées, avec révision et clé idempotente. Le catalogue et les coûts sont figés à cet instant. Le journal débite le coût des marchandises et crédite le stock, puis le règlement comptabilise les recettes sans seconde sortie ni seconde écriture de coût. Une annulation après service exige motif et confirmation : reclassement du coût en perte sans recrédit physique. Un remboursement intégral d'une vente déjà servie exige confirmation sans retour en stock, inverse le revenu et conserve le coût consommé. Les ventes historiques V1 non marquées servies conservent l'ancien traitement.

Migration 035 additive, après 034 ; compatibilité à vérifier avec sauvegarde/restauration. Service limité aux articles unitaires simples dans le stock central, hors lots, numéros de série et configurations. Recettes en ml, lots et service partiel restent à réaliser : aucune conversion automatique ne doit être déduite des attributs descriptifs.
