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

## Incrément V3 — stock liquide et pertes (candidat)

- L'ouverture confirmée d'une bouteille pleine transfère une unité du catalogue physique central vers le registre de bouteilles ouvertes, avec contenance explicitement confirmée, montant d'achat historique et devise. Aucun revenu, aucune sortie d'argent, aucune charge à l'ouverture ; la valeur reste en inventaire.
- Les millilitres entiers sont le maître des bouteilles ouvertes. Les bouteilles scellées restent dans Product.stock. Pas de conversion arbitraire des produits existants.
- Une perte déclarée, motivée, versionnée et idempotente retire des ml, comptabilise INVENTORY_LOSS / INVENTORY et conserve l'historique. Coût cumulatif en unités monétaires mineures : la différence entre les fractions entières du coût total consommé avant/après alloue chaque centime une seule fois, et la dernière portion réconcilie le coût total.
- Produit simple, central, de la devise de l'exploitant ; lot, série, configuration et conversion interdevise non supportés. Ne pas désactiver le Bar avec des bouteilles ouvertes. Le stock ouvert est affiché à part ; les portions vendables, recettes de cocktails, consommation au service, et valorisation consolidée stock scellé + ouvert restent à connecter.
- Migration additive 036 et preuve de restauration requises avant tout déploiement.

## Incrément V4 — recettes et portions vendables (candidat)

Recette nommée, prix, devise et ml par ingrédient, version obligatoire et historique append-only. Référence commerciale virtuelle dédiée, stock zéro protégé par le serveur et la base, exclue du catalogue physique standard et des achats. Pas de recette imbriquée. La carte Bar charge les références recettes actives explicitement. Une révision ou un changement de prix oblige à réenregistrer le brouillon. Le service prélève dans les bouteilles réellement ouvertes de la même boutique et devise, FIFO, en ml entiers ; insuffisance d’un ingrédient annule tout le service. Le coût exact par ligne est enregistré dans le snapshot du service, le coût global n’est débité qu’une fois. Le règlement et le remboursement suivent la même politique V2 sans recréditer le liquide. Le stock scellé reste distinct. Les recettes sont liquides uniquement, pas de grammages solides, pas de substitution automatique ni service partiel. Déploiement soumis aux vérifications migrations 034–037, sauvegarde et restauration.

## Recette de migration du pilote (candidat V5)

L'ancien logiciel doit être exécuté au SHA exact ad8142721a2dc503832d35b870f4f8ca555229d9 sur une base fictive et produire des opérations de deux boutiques. Sauvegarder cette base, contrôler son intégrité et la restaurer vers un autre nom local. Comparer données, séquences et schéma. Appliquer les migrations 034–037 deux fois (idempotence) sans jamais appeler sequelize.sync sur l'ancienne base. Vérifier que toutes les relations, séquences, contraintes, fonctions et checksums précédents sont inchangés (registre des migrations : quatre nouvelles entrées seulement) et que les sept nouvelles tables Bar sont vides. Exécuter un vrai parcours API Bar sur cette base migrée, puis un second dump/restore, avec comparaison stricte et contrôle négatif d'une garde Bar désactivée. Enfin restaurer la sauvegarde d'avant migration vers une troisième base fictive et comparer à l'état initial. Les dumps restent éphémères, aucun secret ni fichier de production exporté.

Cette preuve est une répétition de migration, **pas** une sauvegarde du pilote Render ni un feu vert commercial. Avant déploiement réel, vérifier la cible fictive, établir une sauvegarde chiffrée et une restauration indépendante, maintenir les écritures suspendues pendant la bascule, appliquer les quatre migrations, contrôler le SHA et effectuer la recette. Si échec, revenir à la version précédente et restaurer l'état pré-migration dans une nouvelle base de rollback ; ne jamais restaurer par-dessus une base active ni effacer des transactions ultérieures. Ne pas déployer le Bar si la procédure de sauvegarde/restauration n'est pas disponible.

## Garde de déploiement du pilote

Le démarrage Render refuse les bases existantes partielles, les migrations manquantes, supplémentaires ou dont le checksum a changé, ainsi que les tables Bar absentes ou les triggers de sécurité désactivés. Il ne migre jamais une base existante automatiquement. Le contrôle de santé répète la vérification en lecture seule. Une base ancienne doit être sauvegardée, restaurée et migrée séparément avec les écritures suspendues avant de déployer le code. En cas de refus, ne pas modifier le registre à la main pour contourner la garde : vérifier la cible, les fichiers exacts et le résultat du runner. L'ancienne version peut être maintenue tant que la migration n'est pas prête ; toute restauration se fait sur une nouvelle base, sans écraser les opérations postérieures.
