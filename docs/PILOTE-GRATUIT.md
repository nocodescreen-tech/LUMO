# LUMO · pilote gratuit, données fictives

Ce pilote ne remplace ni la production ni une sauvegarde. Il ne doit recevoir aucune donnée client, aucun secret Railway, aucun identifiant d'intégration ni aucun domaine commercial.

## Hébergement

1. Dans un projet séparé sur le forfait **Neon Free**, créez une base vide nommée exactement `lumo_staging_neon_pilot`. Dans **Connect**, sélectionnez la base et désactivez **Connection pooling**. Copiez la chaîne directe, sans la partager par messagerie. Le pilote sait aussi extraire une URI d’un extrait psql Neon et convertir son hôte -pooler vers le même hôte direct. Les erreurs PILOT_CONFIG_* indiquent la catégorie en cause sans afficher la valeur.
2. Dans Render, ouvrez [le Blueprint du pilote](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fnocodescreen-tech%2FLUMO%2Ftree%2Frelease%2Flumo-commercial-pilot). Vérifiez qu’il propose **un seul service Web Free**, aucune autre ressource payante, sur la branche pilote. Entrez la chaîne Neon dans `DATABASE_URL` uniquement dans le formulaire Render. L’autodéploiement est désactivé.
3. Une fois le service prêt, ajoutez `/pilot-access` à son URL HTTPS. Le code se trouve dans la variable Render `LUMO_PILOT_GATE_PASSWORD`. Ensuite, connectez-vous à LUMO avec `demo@lumo.example.com` et la valeur de `LUMO_PILOT_ACCOUNT_PASSWORD`. Gardez ces deux valeurs dans Render, ne les envoyez pas en conversation.

Au premier démarrage, le pilote vérifie le nom réel de la base, le TLS authentifié sur la connexion Node → Neon, l’absence de tables existantes, puis crée le schéma commercial et deux articles fictifs. Il ne migre ni n’écrase une base existante. Au réveil du serveur, il retrouve le compte de test et son catalogue sans les réinitialiser. Si une première initialisation échoue après la création du schéma mais avant l’insertion du compte, recréez une base **de démonstration vide** ; ne réutilisez jamais une base de production.

## Démonstration Bar & lounge séparée (facultative)

Le type de commerce est choisi à l'inscription et n'est plus modifiable. Ne convertissez jamais le compte général existant. Les anciennes opérations Bar du compte général restent consultables en archives, sans changer de propriétaire.

Après sauvegarde vérifiée, migration 038 séparée et autorisation du propriétaire du pilote, ajoutez uniquement sur le service Render fictif :
- `LUMO_PILOT_CREATE_BAR_DEMO=1`
- `LUMO_PILOT_BAR_ACCOUNT_PASSWORD` : nouveau secret de 32 à 72 octets, différent des trois secrets du pilote ; ne le transmettez pas par messagerie.

Au démarrage suivant, le pilote crée exclusivement `demo-bar@lumo.example.com`, compte Bar propriétaire distinct, avec caisse disponible et catalogue initial vide. Une nouvelle initialisation retrouve exactement le même identifiant ; elle refuse toute collision d'identité ou changement de mot de passe. Le compte général, ses écritures et son stock restent inchangés. Le code d'accès au pilote reste le même. Pour choisir le Bar, modifiez l'adresse dans le formulaire de connexion et utilisez son mot de passe distinct. Le système n'ouvre pas l'inscription publique dans le pilote.

Le drapeau autorise seulement la création/vérification au démarrage, pas une migration du schéma, ni une conversion ni une suppression de compte.

## Recette

- Ouvrir l’URL depuis Android, vérifier les deux écrans d’accès puis la vue d’ensemble.
- Ouvrir une caisse de démo et tester un produit CDF puis un produit USD.
- Suivre la [recette de reprise de caisse](POS-REHEARSAL.md).
- Vérifier la route publique réduite `/pilot-health`. Pour la vérification fonctionnelle, ouvrir d’abord la porte du pilote puis utiliser le compte de démo.
- DNS, certificat Neon, authentification et caisse hébergée ne sont considérés comme validés qu’après un essai sur le service rendu. Les paiements, courriels, assistant, sauvegardes distantes, PWA et WebSocket ne font pas partie de ce pilote gratuit ; la recette de restauration hébergée et celle de production restent séparées.
