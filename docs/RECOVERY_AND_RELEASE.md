# Recovery and release control
## Application archive V2
The encrypted per-tenant archive is not a full database backup. Configure LUMO_BACKUP_KEY_HEX as a cryptographically random 32-byte key encoded as 64 hex characters using deployment secrets. Never commit it, print it, or use a predictable value. Preserve it in an independent secret manager: losing it prevents decryption. For new archives, an explicit keyring can be configured with LUMO_BACKUP_KEYS_JSON and LUMO_BACKUP_ACTIVE_KEY_ID. Keep the previous decryption keys (including the legacy hex key for unlabelled V2 archives) until their retention window ends and the older archives have been tested. Automatic remote upload is opt-in via LUMO_AUTO_BACKUP=true, Cloudflare R2 storage credentials/bucket and stored owner schedule. Run status STORED requires successful R2 read-back with the expected SHA-256; it does not establish later availability or restoration. No automatic deletion of remote archives. Define retention/access policy in provider configuration. Manual logical archive caps: 5 MiB plaintext and 20,000 total rows. Legacy CTR exports are rejected; handle those offline with authorized operators and treat them as potentially unauthenticated. If the old key was unset or credentials were ever committed, investigate exposure and rotate affected secrets.
## Full PostgreSQL recovery
The commercial backend workflow creates a PostgreSQL 16 dump from its isolated synthetic test database, restores into a second disposable database, compares row counts and canonical row-content digests for all public tables, compares sequence values and their called state, and verifies key audit triggers. Restore is atomic: any restore error aborts the transaction. Only aggregate counts and names of mismatching relations are reported. The comparison script accepts only the two disposable CI database names on loopback; it is not an installer or a production recovery tool. It never uses production credentials and never uploads the dump.
For production: use the managed PostgreSQL provider's backup/PITR or authorized pg_dump; encrypt and store independently of the application, record checksum, recovery point and migration version; test restore in an isolated restricted database with external emails/cron disabled. Validate foreign keys, journals, stock, cash, debt balances, sequence values, permissions and all migrations. Reconcile existing historical transactions; have a second authorized reviewer approve cutover. Never restore directly over the running production database. Establish measured RPO/RTO before commercial launch.
## Release gate
The backend workflow emits a validation manifest with commit SHA, workflow run, package version and migration hashes after tests and recovery drill. It is evidence of backend validation only, not proof of frontend or deployment readiness. Require the separate commercial UI checks, visual acceptance, staging migration and backup verification before merging. Production deployment/rollback remains a separate authorized operation; no automatic deployment enabled.

### Périmètre de l’archive chiffrée

Les nouveaux exports incluent la configuration des modules et le profil de facturation de l’entreprise lorsque ces réglages existent. L’archive ne copie pas les réglages globaux de la plateforme, les autres entreprises, les identifiants de session ou les clés de chiffrement. Les archives V2 antérieures restent vérifiables : elles n’acquièrent pas rétroactivement ces champs. Le dernier succès visible dans Paramètres indique la génération ou la remise d’une archive au service configuré, pas sa présence actuelle ni la réussite d’une restauration.

Consigner séparément la **dernière restauration réellement vérifiée** : référence du backup hébergé, point de récupération, durée mesurée et rapprochements validés. L’interface ne propose pas d’écraser une base.

### Sauvegarde automatique vers Cloudflare R2

- En préproduction isolée, hors pilote Render fictif, configurer un bucket R2 **privé** consacré à LUMO. Renseigner `LUMO_R2_ENDPOINT`, `LUMO_R2_BUCKET`, `LUMO_R2_ACCESS_KEY_ID` et `LUMO_R2_SECRET_ACCESS_KEY` dans le gestionnaire de secrets. Limiter les droits aux objets de ce bucket. Ne pas réutiliser le bucket ni les clés d’une autre application.
- Remplacer l’ancien réglage `LUMO_BACKUP_STORAGE=dual` ou `firebase` par `LUMO_BACKUP_STORAGE=r2`. Les anciens modes sont volontairement refusés. Activer `LUMO_AUTO_BACKUP=true` lorsque le bucket est prêt et confirmer le planning du propriétaire. Aucun accès ni identifiant Firebase n’est requis.
- L’archive est chiffrée avant l’envoi, écrite sans écrasement et relue pour vérifier son SHA-256. Sans confirmation de la copie, la tentative n’est pas marquée « Stockée ». Les archives antérieures et leurs clés ne sont ni modifiées, ni migrées, ni supprimées. Les références déjà stockées dans R2 gardent leur chemin.
- Le planificateur vérifie les créneaux au démarrage puis toutes les minutes, à l’heure de Kinshasa. Il peut rattraper le créneau du jour si aucune tentative n’existe, mais ne rejoue pas une tentative déjà enregistrée. Pour un ancien état `RUNNING` ou une copie non confirmée, vérifier la référence dans le registre avant de relancer.
- Le pilote Render fictif continue à refuser les secrets de stockage et à désactiver les sauvegardes distantes. Une seule copie R2 n’est pas une sauvegarde indépendante à deux destinations. Conserver séparément, si nécessaire, un export chiffré hors ligne. Aucun effacement automatique n’est ajouté.
- Cloudflare publie des [quotas mensuels inclus pour R2 Standard](https://developers.cloudflare.com/r2/pricing/). La consommation au-delà des quotas peut être facturée. Définir les limites d’exploitation et la conservation avant d’activer les envois réguliers.

### Vérifier un objet dans R2

Depuis un poste de reprise autorisé, hors Render, injecter des identifiants R2 en **lecture seule** pour le bucket de recette et la clé de déchiffrement d’origine via le gestionnaire de secrets. Relever l’ID de l’entreprise, l’UUID de l’archive et son SHA-256 **dans le registre**, pas dans le fichier téléchargé.

```sh
cd server
LUMO_VERIFY_REMOTE_ARCHIVE=true node scripts/verify-remote-archive.cjs \
  --owner-id ID_ENTREPRISE --archive-id UUID_ENREGISTRE --sha256 EMPREINTE_ENREGISTREE
```

`R2_ARCHIVE_VERIFIED` confirme la relecture de l’objet exact, son intégrité et le déchiffrement authentifié pour la bonne entreprise. Un échec renvoie un code de sortie non nul. Le rapport ne contient que des métadonnées autorisées et indique toujours `databaseRestored: false`. Aucun téléchargement public ni écriture n’est déclenché ; ce contrôle ne remplace pas une restauration PostgreSQL isolée.

### Régler le planning dans LUMO

Dans l’espace commercial, le propriétaire vérifié ouvre **Paramètres → Sauvegardes → Sauvegarde automatique**, choisit l’heure de Kinshasa et enregistre. Le réglage d’entreprise est distinct de la configuration du serveur : si le serveur ou le stockage ne sont pas configurés, l’activation est refusée, mais un planning déjà actif peut être désactivé. L’enregistrement ne contacte pas les fournisseurs et ne supprime aucune archive. Le planificateur peut rattraper le créneau du jour au prochain passage. Un réglage enregistré ne certifie pas que les destinations sont joignables. Le pilote fictif masque cette commande et refuse le point d’entrée.

### Retrouvez la référence dans l’historique

Dans **Paramètres → Sauvegardes**, le propriétaire peut ouvrir **Référence** sur une tentative planifiée dont l’identifiant et l’empreinte SHA-256 ont été enregistrés. Il peut copier la commande de vérification en lecture seule, sans clé ni contenu d’archive, puis l’exécuter depuis le poste de reprise autorisé, dans le dossier `server`. Une tentative restée en cours au moins deux heures est signalée comme **Résultat à vérifier**, sans être transformée en échec ni relancée. Ce bouton suit le même contrôle d’accès que l’historique ; il n’est pas affiché dans la supervision globale ni dans le pilote fictif.

### Recette isolée, sans base ni compte de production

Dans `server/`, après `npm ci --ignore-scripts --legacy-peer-deps` :

- `node scripts/recette-r2.cjs --local` utilise le client S3 et le moteur de LUMO
  contre un serveur simulé en mémoire, lié à localhost. Vérifie le chiffrement,
  la création conditionnelle, le refus d’un écrasement et la relecture indépendante.
- Depuis un poste de recette isolé, sans `DATABASE_URL` ni paramètres Render,
  injecter les variables R2 dans le gestionnaire de secrets. Injecter aussi
  `LUMO_R2_READ_ONLY_ACCESS_KEY_ID` et `LUMO_R2_READ_ONLY_SECRET_ACCESS_KEY`
  depuis un deuxième jeton, Object Read uniquement. Ne jamais transmettre ces
  valeurs dans une conversation ni les versionner. Puis exécuter
  `LUMO_R2_SYNTHETIC_SMOKE=true node scripts/recette-r2.cjs --cloud`.
  Cette commande crée un seul nouvel objet fictif dans le bucket privé `lumo`,
  le relit et le déchiffre dans la même exécution. Elle n’efface aucun objet,
  ne démarre aucun service et n’active pas le planificateur. La clé de chiffrement
  jetable n’est pas conservée. Le chemin retourné identifie l’objet de recette.
- Un succès local ne prouve ni le fonctionnement chez Cloudflare, ni une
  restauration de base. Ne pas activer les sauvegardes régulières sur cette base.
