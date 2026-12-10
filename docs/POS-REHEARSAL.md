# Recette caisse LUMO sur Android
À exécuter sur une préproduction isolée, jamais avec les données d'une boutique réelle. Utiliser un compte de test et un onglet Chrome Android.

1. Ouvrir la caisse en USD avec 100 USD. Créer un produit de test à 50 USD, stock initial 3, et un client fictif. Taux de la recette : 2 500 CDF/USD.
2. Couper la connexion avant validation : aucune vente ne doit être encaissée. Le panier doit rester visible tant que la page reste ouverte. Le message de coupure doit apparaître immédiatement, y compris dans la fenêtre de validation. À la reconnexion, attendre la vérification du catalogue et de la caisse avant de confirmer manuellement ; aucun encaissement ne doit se produire seul.
3. Dans un essai séparé, interrompre la réponse après enregistrement confirmé côté serveur. Recharger le même onglet. Dans le point de vente, appuyer sur **Vérifier la dernière vente**. L'application doit afficher la référence existante sans écrire une seconde vente. Une absence de confirmation ne prouve pas que la vente a échoué. Ne pas réencaisser sans vérifier.
4. Pour le scénario crédit, vérifier une seule vente de 50 USD et un seul mouvement de stock (3 → 2). Encaisser un remboursement de 75 000 CDF : valeur 30 USD, solde client 20 USD. Le solde attendu en caisse vaut 130 USD ; compter 100 USD et 75 000 CDF, puis saisir leur équivalent de 130 USD à la clôture de cette caisse USD.

La vérification après rechargement utilise une référence technique conservée dans le même onglet. Elle ne restaure pas le panier, n'enregistre pas les coordonnées client sur l'appareil et ne rejoue pas l'ancienne file hors ligne. Elle ne valide aucune vente sans connexion.

Le test Chromium automatisé (`client/scripts/browser-smoke.mjs`) couvre l'interface en largeur mobile avec un compte caissier fictif et une API simulée : tentative hors ligne bloquée, réponse interrompue après un enregistrement simulé, puis deux vérifications en lecture seule après rechargement du même onglet. Le test contrôle une seule écriture, un seul retrait du stock et l'absence de données client dans l'état de reprise. Il complète les tests PostgreSQL ; il ne remplace pas la validation sur un vrai téléphone Android.

## Recette matérielle rapide : caméra et lecteur USB

- Dans le pilote uniquement, activer le module code-barres si nécessaire. Créer deux articles fictifs en stock, avec les codes `00123` et `123` (sans renseigner ces codes sur des articles existants). Utiliser des étiquettes Code 128 ou Code 39.
- Dans le POS sur Android, ouvrir **Scanner un code-barres → Caméra**. Autoriser la caméra et vérifier que l'objectif arrière est préféré. Scanner `00123` puis `123` : deux articles différents, une seule ligne ajoutée par lecture.
- Refaire l'essai avec **Lecteur USB** en mode clavier HID (suffixe Entrée). Laisser le champ d'attente sélectionné. Un mauvais code ne doit jamais être assimilé à un autre.
- Pendant une demande de permission, passer à **Saisie** ou fermer le scanner. Si la permission arrive ensuite, la caméra doit s'arrêter et le panier rester inchangé. En cas de refus, vérifier que **Saisie** reste utilisable.
- Noter le modèle du téléphone, la version de Chrome, le lecteur, l'imprimante et le résultat séparément. **Ne pas encaisser** pour le test scanner ; vider le panier de test. Pour l'impression, utiliser l'exemple sans valeur ci-dessous. Les essais automatiques utilisent une caméra virtuelle et des entrées clavier simulées, pas le matériel Android réel.

## Aperçu et impression du reçu

1. Dans **Paramètres → Apparence → Tester l’impression**, sélectionner un rouleau **58 mm**, imprimer l’exemple sans valeur et vérifier que le bord droit n’est pas coupé. Recharger et vérifier le format mémorisé.
2. Refaire avec **80 mm**. Choisir l’imprimante et la taille de papier dans la boîte du navigateur ou du système : LUMO n’imprime pas silencieusement et ne force pas un pilote d’impression.
3. Depuis une vente confirmée, ouvrir **Aperçu du ticket** et vérifier numéro, lignes, total et devise. Ouvrir le même ticket depuis l’historique. Tester en USD et en CDF. Un crédit n’affiche pas de monnaie à rendre. Un ticket historique sans taux enregistré n’affiche pas de conversion inventée.
4. Fermer puis rouvrir l’aperçu sans créer de vente ; vérifier le stock et la clôture de caisse. La recette locale en Chromium ne remplace pas l’essai d’une imprimante physique.

### Réimpression et devise d’origine

Pour une vente de **12,75 USD** enregistrée au taux **2 500 CDF/USD**, modifier ensuite le taux de préférence à **3 200**. La facture et le ticket doivent toujours afficher 12,75 USD et un équivalent indicatif de **31 875 CDF**. Une vente ancienne sans taux garde son montant et sa devise d’origine ; aucun équivalent n’est recréé. Dans l’historique et l’Excel, si la conversion vers la devise d’affichage est impossible, le montant converti reste vide et la ligne n’entre pas dans les totaux convertis. Une vente déjà libellée dans la devise d’affichage ne nécessite pas de taux.

## Circuit boutique complet : achats, stock, caisse et rapports

Utiliser un espace fictif dédié, avec comptabilité CDF et un taux de 2 500 CDF par USD. Sur le candidat commercial, le scénario automatisé **commercial retail rehearsal** exécute les appels métier sur PostgreSQL et compare les écritures aux rapports. Pour la recette Render/Android, reprendre les mêmes chiffres dans l’interface :

| Action | Stock attendu | Caisse attendue |
| --- | ---: | ---: |
| Ouvrir la caisse à 100 000 CDF, créer un article à 10 USD, stock 0 | 0 | 100 000 CDF |
| Commander 4 unités à 4 USD, sans réception | 0 | 100 000 CDF |
| Recevoir, sans régler | 4 | 100 000 CDF |
| Régler l’achat de 16 USD | 4 | 60 000 CDF |
| Vendre une unité à 25 000 CDF puis une à 10 USD | 2 | 110 000 CDF |
| Rembourser la vente USD tant que sa caisse est ouverte | 3 | 85 000 CDF |
| Compter et clôturer à 85 000 CDF | 3 | Aucun écart |

Vérifier ensuite : une vente non remboursée pour 25 000 CDF, un coût de vente net de 10 000 CDF, et un résultat de 15 000 CDF pour ce scénario sans autres mouvements. Les flux de caisse sont nets de −15 000 CDF, ce qui rapproche le fonds d’ouverture du solde compté. Le test vérifie aussi l’absence de doublon en rejouant l’opération et refuse un second remboursement. Un remboursement après clôture est bloqué s’il n’y a pas de nouvelle caisse ouverte dans la même succursale.

### Remboursement d’une vente provenant d’une caisse déjà clôturée

Le propriétaire peut enregistrer un **remboursement intégral en espèces** depuis l’historique des ventes, avec un motif. LUMO ne remet pas l’argent : il enregistre l’opération, l’écriture inverse et la remise en stock. Le montant comptable reprend la vente d’origine, même si le taux courant a changé. La caisse de vente clôturée n’est pas modifiée. La sortie est enregistrée dans une caisse ouverte de la même succursale et de même devise comptable ; sans caisse ou sans fonds suffisants, l’opération est refusée. Le remboursement des ventes à crédit reste hors de ce circuit.

Recette : fermer une caisse à 125 000 CDF après une vente de 10 USD au taux 2 500, ouvrir une autre caisse de la même succursale à 60 000 CDF, changer le taux courant à 2 600 et enregistrer le retour. Vérifier : caisse d’origine à 125 000 CDF, nouvelle caisse à 35 000 CDF, un seul retour en stock et une seule sortie de 25 000 CDF. Rejouer la demande avec la même référence d’opération ne modifie ni le stock ni la caisse.

## Sélection des caractéristiques à la caisse

Dans **Produits → Modifier → Sélection en caisse**, choisir **Choix par caractéristique** si les options sont réellement indépendantes. Exemple : une ligne `RAM` avec `3 Go, 8 Go`, une ligne `CPU` avec `Intel Core i5`, une ligne `GPU` avec `Intel UHD`. Dans le POS, ouvrir l’article et choisir une valeur dans chaque groupe avant l’ajout. Vérifier la sélection dans le panier, le ticket et la facture créée à partir de la vente. Deux choix différents d’un même article restent sur deux lignes.

Si le vendeur ne propose que des associations précises (par exemple 3 Go avec un GPU intégré, 8 Go avec une carte dédiée), utiliser **Choix d’une configuration enregistrée** et saisir une ligne complète par association réelle. Les fiches préexistantes gardent ce mode tant qu’on ne le change pas. Prix et stock restent communs à la référence ; pour des stocks ou prix distincts, créer des références d’article séparées. Aucun changement des données historiques ni aucune migration.

À l’encaissement, le serveur compare la configuration choisie avec le catalogue et enregistre l’intitulé et les caractéristiques de la vente. Une configuration modifiée ou disparue avant validation est refusée sans sortie de stock ; sélectionnez-la à nouveau. Après la vente, renommer le produit ou modifier ses caractéristiques ne change pas le ticket, la facture ou le bon de livraison. Rejouer avec les rouleaux 58 et 80 mm : les caractéristiques et les numéros de série enregistrés doivent rester lisibles, sans afficher d’IMEI. Un devis existant qui ne contient pas de configuration n’en invente pas à la conversion.

La recherche du POS accepte aussi les caractéristiques et le code-barres. Exemple : `8gb GTX 1650` trouve les fiches qui proposent effectivement ces choix ; dans le mode « configuration enregistrée », les critères doivent appartenir à la même configuration. Tapez le code-barres complet, zéros initiaux inclus. Une recherche ne présélectionne aucune option.

### Corriger une configuration dans le panier

Depuis la ligne, ouvrir **Modifier la configuration**. Les choix enregistrés encore au catalogue sont présélectionnés. Annuler doit laisser le panier intact. Enregistrer doit conserver la quantité et le prix unitaire. Deux lignes de même configuration, même prix et même suivi peuvent se regrouper ; une ligne portant déjà des numéros de série doit être vidée de ces numéros avant d'être modifiée, puis les numéros corrects doivent être saisis. Tester également avec tout le stock déjà représenté dans le panier. Aucune modification du stock ni de la vente n'est envoyée par cette action.

### Contrôles avant ouverture : code-barres et exports Statistiques

- Tester les codes `00123` et `123` sur deux produits différents (ou rendre le second absent) : aucun rapprochement approximatif ne doit se produire. Un identifiant partagé entre deux produits doit ouvrir un avertissement sans modifier le panier.
- Scanner un produit rayonné à stock disponible, puis recommencer quand tout son stock est dans le panier : une seule confirmation d'ajout, puis un message de stock. Scanner ensuite un article avec RAM et GPU : le scanner ouvre le choix, et seul le clic d'ajout final confirme la ligne.
- Rejouer sur Android avec la caméra, puis avec un lecteur HID, en utilisant des codes fictifs. Annuler le scanner pendant une lecture et vérifier qu'aucune ligne tardive n'apparaît.
- Dans Statistiques, à 2 500 CDF/USD, vérifier un montant de 8 125 CDF : l'écran et les deux impressions doivent le présenter comme 3,25 USD en affichage USD. Excel doit contenir un nombre utilisable dans une formule et non du texte, sous un en-tête USD. Revenir en CDF et vérifier que le nombre reste 8 125, pas 3,25.
- Vérifier le nom de l'entreprise une seule fois dans chaque en-tête PDF et dans l'en-tête de chaque feuille. Les dates des statistiques sont en UTC. Les essais sur fichiers et navigateur ne remplacent pas un test avec une imprimante physique.

### Références avec stock, prix et code-barres séparés

Dans **Produits**, crée deux fiches : « HP Pavilion 7 · 3 Go Intel » (180 USD, 4 unités, code `000410`) et « HP Pavilion 7 · 8 Go GTX 1650 » (260 USD, 1 unité, code `000420`). Dans les deux fiches, saisis `HP Pavilion 7` dans **Famille en caisse (facultatif)**. La caisse affiche une carte commune, puis la liste des références, chacune avec son propre prix et son stock pour l'emplacement courant. Le scan exact ajoute la référence concernée sans imposer le sélecteur de famille ; si la fiche a aussi des options internes, celles-ci doivent toujours être choisies.

Vends une unité 8 Go : le reçu doit distinguer la référence, cette fiche doit passer de 1 à 0 et l'autre doit rester à 4. Une seconde vente de la même référence doit être refusée. Effacer le nom de famille remet uniquement la fiche concernée en mode autonome ; cela ne déplace ni son stock, ni son prix, ni son code, ni ses ventes. Il n'y a ni migration de base ni conversion automatique des anciennes variantes.

### Péremption et alertes par lot

Sur le pilote fictif, créer des lots distincts périmé, prévu aujourd'hui, prévu demain, à J+30 et à J+31, ainsi qu'un lot vide. Ouvrir **Notifications → Contrôler les alertes** (le déclenchement périodique est volontairement désactivé sur le pilote). Les trois alertes doivent ouvrir **Inventaire → Lots et péremption** avec le filtre correspondant : périmé, aujourd'hui, ou demain à J+30 inclus. Le lot à J+31, les lots vides et les articles archivés ne font pas partie de ces résultats. Le calendrier de l'entreprise suit l'heure de Kinshasa.

Relancer le contrôle le même jour ne crée pas une seconde notification par catégorie de péremption. Les alertes résument l'état au moment du contrôle ; le bouton affiche le stock en cours, qui a pu changer. Le filtre uniquement se modifie via l'URL, jamais le stock. Dans un environnement commercial validé, le planificateur d'alertes est prévu toutes les 15 minutes par lots de comptes ; le contrôle manuel et le planificateur partagent les mêmes règles.

Le propriétaire peut régler le délai **7, 14 ou 30 jours** dans **Notifications → Préférences → Délai d’alerte avant péremption**. Le délai de 30 jours est conservé si aucun choix n’a été fait. Une nouvelle alerte ouvre le filtre avec le délai qui a servi à la créer ; les anciennes alertes restent consultables et ne sont pas recréées le même jour pour la même catégorie. L’inventaire permet aussi de changer temporairement le délai du filtre, sans modifier la préférence ni les données de lot. Les lots périmés et ceux dont l’échéance est aujourd’hui restent signalés séparément.

### Encaissement en espèces et monnaie à rendre

- Pour un panier à 125 000 CDF, saisir 124 999 CDF : la caisse indique qu’il manque 1 CDF et bloque la vente. Saisir 150 000 CDF : la caisse et le ticket doivent indiquer 25 000 CDF à rendre. Le solde attendu de la caisse augmente seulement de 125 000 CDF.
- Pour un panier à 12,35 USD, saisir `20,10` : la monnaie à rendre doit être de 7,75 USD. Le CDF n’accepte que des francs entiers, l’USD au plus deux décimales. Ce parcours n’accepte pas un règlement dans une devise différente de celle du panier.
- Laisser le champ vide équivaut à un paiement exact. Vérifier que le montant reçu n’est pas reporté après une vente, un panier vidé ou un changement de devise ou de mode de paiement.

### Importer le catalogue Excel sans écraser une référence

Sur le pilote fictif, ouvrir **Produits → Importer Excel** et choisir la feuille « Produits ». Exemple : deux lignes « HP Pavilion 7 » avec les codes texte `00123` et `00124`, puis une troisième qui répète le premier code. L’aperçu distingue les deux références, signale le doublon, et affiche prix, devise et stock initial. Rien n’est créé si l’on ferme l’aperçu. Décocher une ligne valide et confirmer : seule la ligne sélectionnée doit être créée. Réimporter le même fichier : le code déjà importé reste inchangé.

Les codes-barres sont à saisir en **texte** pour préserver les premiers zéros. Les références existantes sont ignorées, jamais remplacées. Sans code-barres, un nom déjà utilisé est traité comme ambigu/existant. L’import Excel crée les lignes sélectionnées dans une seule transaction ; si la confirmation est refusée ou qu’un code est indisponible, aucune de ces créations n’est conservée. En cas de réponse incertaine, rouvrir l’aperçu avant de réessayer. L’import par texte rapide est un autre parcours.

### Exporter la page ou toute la période de ventes

Dans **Ventes → Excel**, choisir **Page affichée uniquement** pour les lignes de la page courante, ou **Toute la période filtrée** pour interroger le serveur. Les deux modes reprennent la recherche et les filtres date, statut, mode de règlement et devise. Un seul début correspond à une journée ; renseigner une fin pour une période inclusive, dans le fuseau de Kinshasa. Les horodatages dans le fichier sont en UTC, et la feuille **Périmètre** consigne les filtres, le nombre de lignes et la couverture.

Avec plus de 200 lignes fictives, comparer les deux fichiers et vérifier qu’une vente hors des lignes chargées apparaît uniquement dans la période complète. Tester une vente juste avant et juste après minuit (Kinshasa), un collaborateur affecté, puis une vente ancienne sans taux. Les opérations remboursées restent identifiées par statut ; ce fichier n’est pas le chiffre d’affaires net. Au-delà de 5 000 résultats, réduire la période : aucun fichier tronqué n’est créé.

LUMO enregistre les règlements des clients en caisse sans les encaisser via un partenaire. Tout paiement en ligne éventuel concerne uniquement l’abonnement à LUMO.

### Exporter un registre comptable complet

Dans **Comptabilité**, l’action **Exporter** du journal, du grand livre, du rapprochement de caisse et du verrouillage propose Excel et PDF, pour la **page courante** ou **toutes les lignes filtrées**. Les dates restent en UTC pour ces registres et les montants restent dans leur devise d’origine. En grand livre, le périmètre de l’export indique le solde d’ouverture et les lignes conservent le solde progressif. Au-delà de 5 000 lignes, LUMO refuse l’export complet plutôt que de le tronquer : réduire la période quand elle est filtrable ou exporter page par page.

Pour la recette, saisir plus de 25 écritures fictives et un solde d’ouverture ; comparer page et export complet. En journal, vérifier qu’un filtre de devise, événement ou référence reste actif. Relire le PDF avant impression et confirmer que les relevés d’une deuxième boutique ne figurent pas dans l’export. « Toutes les lignes filtrées » ne veut pas dire que les comptes sont certifiés ni que les écritures historiques manquantes ont été reconstituées.

### Catalogue et stock : export Excel et PDF

Dans **Produits → Exporter**, choisir la page affichée ou toutes les références correspondant au texte recherché, à la catégorie et à l’état du stock. Vérifier les deux formats, une référence hors de la première page, un code-barres commençant par zéro et des prix CDF et USD dans le même rapport sans conversion. Le document contient une ligne par référence et non par lot. Pour le propriétaire, la quantité représente le stock global enregistré ; pour un collaborateur, elle représente le stock disponible à son emplacement (hors lots expirés ou unités sérialisées indisponibles). Vérifier que le prix d’achat et les références des autres entreprises restent invisibles sans les droits correspondants. Au-delà de 5 000 lignes, affiner les filtres : aucun fichier partiel.

### Achats fournisseurs : rapport Excel ou PDF

Dans **Achats → Exporter**, vérifier qu’un fournisseur et une facture hors de la page chargée apparaissent avec les filtres de recherche, d’approbation et de statut actifs. Inclure une facture CDF et une USD, une référence avec zéros initiaux et un achat sans taux enregistré ; aucune conversion ni aucun taux inventé. Le compte propriétaire exporte tous les emplacements de sa boutique ; pour un collaborateur, l’export se limite à son emplacement autorisé (central en l’absence d’affectation). Au-delà de 5 000 résultats, aucun fichier partiel n’est produit.
