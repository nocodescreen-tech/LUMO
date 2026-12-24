# LUMO · Checklist de recette commerciale

Version de référence des tableaux historiques ci-dessous : [`863c654`](https://github.com/nocodescreen-tech/LUMO/commit/863c6541d1a5145bae1e919ec96f056b09b5a1e4), active le **8 décembre 2026** sur le [pilote Render](https://lumo-pilot-demo.onrender.com). Données fictives uniquement. Cette recette ne constitue ni une validation de la production ni une autorisation d’y déployer.

**Statuts** : **Test local** = critère vérifié sur PostgreSQL isolé, navigateur avec API simulée ou fichiers produits par l’application. **Pilote** = vérifié sur le service Render. **À valider** = preuve insuffisante ou contrôle réel restant. Une suite locale verte ne valide pas les fournisseurs externes, la disponibilité en production ou la conformité des documents.

## Point de recette du 10 décembre 2026

| Priorité | État | Preuve ou condition restante |
| --- | --- | --- |
| Caisse → ticket → facture | Chromium 143 et PostgreSQL 16.16 isolés, candidat `b2e9fb7` | Une vente fictive de 7 500 CDF depuis le POS, stock 3 → 2, aperçus 58/80 mm, facture liée au taux historique de 2 500 après passage à 3 200, aucun mouvement de caisse additionnel. Ni Android ni impression papier. |
| Facture A4 | Pilote Render, `b3dbaf9` | Réimpression de la vente fictive nº 5 : format A4 portrait, nom de boutique unique, total 7 500 CDF. Essai papier non effectué. |
| Coupure réseau POS | Déployé sur le pilote Render, `59dd1f2` ; testé en CI, appareil réel à valider | Panier en mémoire sur l’écran ouvert. Reconnexion : nouvelle lecture catalogue/caisse, puis confirmation manuelle. Pas d’encaissement local, de mise en attente automatique ni de restauration du panier après rechargement. |
| Reprise après une réponse de caisse perdue | Chromium 143 et PostgreSQL 16.16 locaux, branche QA | Une réponse HTTP 201 est coupée après le commit. Le POS rechargé retrouve la vente par sa référence sans renvoyer d’encaissement ; historique, stock et journal sont contrôlés. Ni préproduction ni matériel physique. |
| Retours d’état de la caisse et de l’historique | Chromium mobile émulé et PostgreSQL isolés, branche QA | Affichage de l’attente et confirmation uniquement après réponse. Remboursement de 7 500 CDF depuis l’historique : motif, confirmation, restitution d’un article, une seule écriture au taux d’origine, facture inchangée. Les indicateurs d’attente restent lisibles sans animation en mode mouvement réduit. |
| Boîte de notifications internes | Chromium 143 et PostgreSQL 16.16 locaux, branche QA | Un seul avis de test par jour, lecture conservée après rechargement, archivage persistant et aucune recréation le même jour. Aucun e-mail ni SMS envoyé. |
| Alertes de péremption → lots | Chromium 143 et PostgreSQL 16.16 locaux, branche QA | Délai de 7 jours enregistré et conservé après rechargement. Deux exécutions directes du traitement produisent trois alertes sans doublon. Chaque lien ouvre le bon filtre : périmé, aujourd’hui ou jusqu’à J+7 inclus. Les lots sans stock et à J+8 ne s’affichent pas. Planification hébergée non testée. |
| Deux commerces | PostgreSQL isolé | Achat, vente et remboursement puis rapprochement de caisse déjà vérifiés en local. À rejouer sur une vraie préproduction isolée : le pilote Render est conçu pour un seul commerce fictif. |
| Matériel Android | À valider sur appareil | Appliquer la [recette matériel](POS-REHEARSAL.md) : caméra, clavier USB/HID, impression 58/80 mm et coupure réelle. |
| Sauvegardes | R2 privé uniquement | Canari fictif chiffré vérifié et restauration PostgreSQL locale séparée. La sauvegarde planifiée et la preuve d’une reprise complète restent à valider hors du pilote. Firebase est hors périmètre. |
| Intégrations commerciales | À qualifier en préproduction | Prouver OTP/2FA et IA avec données fictives et contrôle des droits. Tout paiement éventuel est réservé à l’abonnement LUMO, jamais aux ventes des boutiques. |
| Autorisation de mise en service | Non acquise | La CI ciblée du candidat passe. La recette matérielle, les intégrations hébergées, les mentions des documents et la décision de déploiement restent distinctes. |

## Qualification et déploiement pilote de `59dd1f2`

- [Qualification client et serveur](https://github.com/nocodescreen-tech/LUMO/actions/runs/48563045052) : types, Vitest, build, Chromium, scénarios PostgreSQL commerciaux et deux commerces, tests de sauvegarde et protections Render réussis. Le scénario de sélection du produit au clavier dans les achats passe.
- [Démarrage et TLS sur environnement isolé](https://github.com/nocodescreen-tech/LUMO/actions/runs/48563045076) : installation sur base vide et connexion PostgreSQL TLS réussies.
- Ces deux exécutions concernent [le SHA exact `59dd1f2`](https://github.com/nocodescreen-tech/LUMO/commit/59dd1f27ecab1f3e89b32f76e88c6bf6c21cdd11), également vérifié sur le pilote après déploiement. Elles ne prouvent ni la recette sur matériel, ni une sauvegarde R2 planifiée et restaurée en préproduction.

- [Déploiement Render du 10 décembre](https://dashboard.render.com/web/srv-dcbiv98n74is73939q3g/deploys/dep-dcdcfvou01pc73chlvb0) : succès ; `/pilot-health` confirme le SHA exact et `pilot-fictif`. Dans Achats, le message « Aucun produit trouvé » et la sélection au clavier du cahier de démonstration ont été vérifiés sans enregistrer d’achat. La reprise POS après coupure n’a pas été rejouée sur appareil réel.

## Résultats historiques sur `863c654`

- Client : vérification des types, compilation et **96 tests Vitest réussis**.
- Serveur : **104 tests réussis** sur PostgreSQL isolé et dans les contrôles de démarrage/protection du pilote.
- Navigateur : **47 scénarios Chromium, 0 exception** (API simulée, pas d’appareil réel).
- Audit des dépendances de production à partir des fichiers de verrouillage : **0 alerte élevée ou critique** ; le rapport recense **8 entrées modérées côté serveur**, aucune côté client. Une entrée peut être héritée d’une même dépendance ; ce n’est pas un audit applicatif. Évaluer ces mises à jour avant la sortie commerciale, sans imposer une mise à niveau forcée.

## 1. Accès, mise en route et modules

| État | Fonction | Critère à constater / preuve |
| --- | --- | --- |
| Pilote | Version et accès privé | `/pilot-health` indique le SHA attendu et `pilot-fictif`. Sans connexion : caisse redirigée, API produits refusée, page d’accès disponible. |
| Test local | Landing, connexion et inscription | Centrage du logo et du titre, choix et navigation mobile, erreur de connexion lisible. Captures et scénarios Chromium. |
| Test local | Onboarding | Nouveau commerce sans activation automatique ; guide masquable et restaurable ; première vente met à jour sa progression. |
| Test local | Catalogue des modules | Modules optionnels masqués par défaut ; activation explicite et dépendance obligatoire ; blocage de la désactivation si un module en dépend. Droits du propriétaire et isolation contrôlés côté API. |
| Test local | Permissions et sessions | Un employé ne peut pas augmenter ses droits ; la révocation d’une autre session ne ferme pas la session courante. PostgreSQL et parcours Chromium ciblés. |
| À valider | Connexion externe | En préproduction isolée : inscription, codes réellement reçus, mot de passe oublié, second facteur puis révocation depuis Android et un navigateur de bureau. Séparer les fonctions testées localement et celles dépendantes du fournisseur. |
| À valider | Cohérence sur toutes les pages | Vérifier FR/EN et clair/sombre ; champs, modales d’ajout et d’édition, confirmations, icônes, textes et transitions. Les tests existants ne couvrent qu’un échantillon ; aucun feu vert global pour les chaînes du scanner ou toutes les pages. |

## 2. Produits, stock et caisse

| État | Fonction | Critère à constater / preuve |
| --- | --- | --- |
| Test local | Cartes et recherche POS | Nom du produit lisible de 320 à 1 280 px, recherche RAM/CPU/GPU et code exact, aucun ajout d’un produit inconnu ou en rupture. |
| Test local | Variantes et références | Choix complet obligatoire ; modification du panier sans perdre la quantité ; famille commune, SKU/prix/stock distincts. Une valeur obsolète ne modifie pas le stock. |
| Test local | Entrepôts et affectation | Catalogue et caisse limités à l’affectation ; un chargement incohérent ne permet pas d’encaisser. Un transfert conserve le stock global. |
| Test local | Achats, inventaire, séries et lots | Une réception met à jour le stock une seule fois ; comptage et séries validés ; lots expirés exclus du stock vendable selon la règle applicative. |
| Test local | Encaissement CDF/USD | Monnaie affichée puis imprimée ; montant insuffisant bloqué ; montant saisi oublié après la vente. PostgreSQL vérifie encaissement net et absence de sortie de stock refusée. Règlement dans la devise du panier. |
| Test local | Coupure réseau | Aucune vente hors connexion. Après réponse perdue : vérification en lecture seule, une seule sortie de stock et pas de seconde vente automatique. |
| Test local | Remboursement et clôture | Achat → vente CDF/USD → remboursement → clôture → journal. Montants et stocks rapprochés sur base fictive ; une seconde demande ne rembourse pas deux fois. |
| Test local | Péremption | Délais 7/14/30, étiquette distincte pour aujourd’hui, et liens vers le filtre exact. Déclenchement manuel possible sur le pilote ; automatisation non vérifiée sur un hébergement réel. |
| À valider | Android, scanner et imprimante | Utiliser [la recette POS](POS-REHEARSAL.md). Tester caméra, lecteur USB, zéro initial et tickets 58/80 mm sur matériel réel. Inspecter débords et contraste. Ne pas encaisser pour le seul test matériel. |
| À valider | Parcours complet en préproduction isolée | Rejouer le circuit jusqu’à la clôture avec deux commerces fictifs, vérifier la séparation et l’absence d’opérations en double. Le pilote Render ne contient qu’un commerce fictif. |

## 3. Commerce, finance et équipe

| État | Fonction | Critère à constater / preuve |
| --- | --- | --- |
| Test local | Clients, CRM et support | Affectations et dossiers limités à la boutique, historique et actions tracés. Vérifier ensuite les rôles dans les écrans réels. |
| Test local | Créances et échéances | Vente à crédit, acompte et règlement partiel : solde exact, comptabilisation unique et devise enregistrée. |
| Test local | Budgets et approbations | Seuils mensuels/annuels, séparation demandeur–approbateur, paiement unique. |
| Test local | Comptabilité, trésorerie et direction | Journal rapproché, périodes verrouillées respectées, virements sans revenu fictif, consolidation limitée à la boutique. |
| Test local | RH, absences et paie | Corrections tracées, congés isolés par entreprise, avance et paie sans double décaissement. La justesse légale des règles de paie n’est pas certifiée. |
| Test local | Devis, factures, vente et Excel historique | Le document garde les caractéristiques et le taux de la vente. Une conversion historique inconnue reste vide dans Excel ; aucun taux improvisé. |
| Test local | Statistiques et exports ciblés | Mobile à 320/360/412 et bureau ; PDF de statistiques avec identité une seule fois et Excel lisible. Conversion fictive 8 125 CDF → 3,25 USD. |
| À valider | Bibliothèque complète de modèles | Vérifier, pour chaque rapport, PDF/Excel, en-tête sans doublon, dates, totaux, devise et impression multi-page. Validation des mentions et numéros par le responsable avant facturation réelle. |
| Test local | Import Excel du catalogue | Chromium 158 (412 px) → Express → PostgreSQL 16.16 fictif : aperçu sans écriture ni présélection, annulation sans effet, cellule numérique et code existant non sélectionnables. Seule la configuration cochée est enregistrée avec le code texte 00123, le prix USD et ses attributs ; le produit existant reste intact. |
| À valider | Import de données historiques | Pas d’import sur la base commerciale sans procédure approuvée. Le test du catalogue ne valide pas l’import des données historiques. |
| À valider | Abonnement réel | Le règlement manuel et les limites sont couverts localement ; aucun paiement en ligne ou renouvellement réel n’est validé. |

## 4. Assistant et sauvegardes

| État | Fonction | Critère à constater / preuve |
| --- | --- | --- |
| Test local | Assistant contextuel | Bulle visible même si le module est éteint, activation explicite ; requêtes autorisées par boutique et au périmètre du rôle. Aucun accès à une autre boutique. |
| Test local | Confirmation d’action sensible | Aperçu sans écriture et action ciblée avec vérification testés côté serveur. Ne pas extrapoler ce résultat à toutes les modifications ou suppressions. |
| À valider | Assistant avec fournisseur réel | Sur données fictives, vérifier la fraîcheur d’un chiffre après une vente et le refus sur une action non autorisée. Pas de secrets ni de données réelles dans l’essai. |
| Test local | Sauvegardes et restauration isolée | Archive vérifiée par empreinte, séparation des entreprises et tests de reprise. Planification et référence vérifiables en local ; ne pas confondre archive de boutique et sauvegarde complète de la base. |
| À valider | Reprise R2 | Déposer une archive fictive dans le bucket privé de préproduction ; relire et authentifier l’objet R2 depuis un poste indépendant. Tester séparément la restauration du dump PostgreSQL dans une base isolée. Fonction désactivée sur le pilote Render. |

## 5. Conditions de passage à une mise en service

- [x] **CI ciblée du candidat `59dd1f2`.** Les deux liens ci-dessus attestent le résultat pour ce SHA exact uniquement.
- [ ] **Qualification de la version mise en service.** Confirmer le SHA déployé, vérifier les parcours concernés sur l’environnement autorisé, et joindre les preuves de dépendances et de restauration pour la version retenue.
- [ ] **Matériel et circuit réel.** Joindre résultats Android, lecteur, rouleaux 58/80, parcours de la section 2 et preuve de séparation entre entreprises fictives.
- [ ] **Intégrations et récupération.** Joindre preuves externes authentification, sauvegarde indépendante + restauration et performances de préproduction. Confirmer les limites de la démo gratuite ; ne pas promettre de délai de réponse.
- [ ] **Approbation et retour arrière.** Valider mentions, décision de déploiement et procédure de rollback pour la version exacte. Ne pas toucher à la production ni aux données réelles pour la recette.

### Journal minimal des preuves

Pour chaque validation : **date · SHA · environnement · rôle · appareil · scénario · attendu · obtenu · lien ou capture**. N’inscrire aucun identifiant de connexion, archive client, code ou clé. Réexécuter les contrôles touchés après une modification applicative ; une correction de documentation ne change pas la version du pilote.

Voir aussi [la procédure générale de qualification](RELEASE_CANDIDATE.md) et [la répétition matérielle et financière](POS-REHEARSAL.md).

### Profil de facturation : conflit de révision

Recette Chromium à 412 px avec API fictive : si le profil a été modifié ailleurs, le brouillon reste visible mais la saisie et l’enregistrement restent bloqués après le refus 409. Recharger affiche la version la plus récente ; la modification suivante s’enregistre sur cette version. Aucun serveur ou profil de production utilisé.

Recette isolée du 17 décembre 2026 : Chromium 158 à 412 px, session propriétaire fictive, API Express et PostgreSQL 16.16. Une seconde session enregistre le profil ; le brouillon devenu obsolète reçoit un HTTP 409, reste lisible sans pouvoir écraser la nouvelle version, puis l’enregistrement réussit après rechargement. La révision et les champs finaux concordent avec PostgreSQL. Le même parcours revérifie caisse, tickets, facture, reprise après réponse perdue, remboursement et notifications. Aucune fusion ni mise en production lors de cette recette.

### Extensions de recette locale à partir du candidat du 21 décembre

- [Remboursement et classement des ventes](https://github.com/nocodescreen-tech/LUMO/actions/runs/50681945220/job/156389324160) : le montant CDF du classement passe de 15 000 à 7 500 et la quantité de deux à un. Chromium, Express et PostgreSQL fictif.
- [Clôture avec écart justifié](https://github.com/nocodescreen-tech/LUMO/actions/runs/50894830378/job/157100054527) : 17 500 CDF attendus, 17 400 comptés, motif obligatoire, historique persistant et aucune écriture additionnelle. Données fictives.
- Nouveau cas navigateur prévu : une seconde boutique fictive USD se connecte séparément; son catalogue et son historique doivent rester isolés, sa vente de 10 USD doit réduire son stock de 2 à 1 et porter sa caisse de 20 à 30 USD. Le test compare ensuite intégralement les ventes, produits, sessions et écritures CDF avant/après. Ce cas n'est validé que si le job correspondant au SHA exact réussit. Aucun résultat hébergé ni matériel n'est revendiqué.
