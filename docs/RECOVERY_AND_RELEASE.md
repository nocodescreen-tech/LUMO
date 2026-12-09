# Recovery and release control
## Application archive V2
The encrypted per-tenant archive is not a full database backup. Configure LUMO_BACKUP_KEY_HEX as a cryptographically random 32-byte key encoded as 64 hex characters using deployment secrets. Never commit it, print it, or use a predictable value. Preserve it in an independent secret manager: losing it prevents decryption. For new archives, an explicit keyring can be configured with LUMO_BACKUP_KEYS_JSON and LUMO_BACKUP_ACTIVE_KEY_ID. Keep the previous decryption keys (including the legacy hex key for unlabelled V2 archives) until their retention window ends and the older archives have been tested. This does not rotate the separate Firebase service credential. Automatic remote upload is opt-in via LUMO_AUTO_BACKUP=true, Firebase storage credentials/bucket and stored owner schedule. Run status STORED means the provider returned successful upload, not verified recovery. No automatic deletion of remote archives. Define retention/access policy in provider configuration. Manual logical archive caps: 5 MiB plaintext and 20,000 total rows. Legacy CTR exports are rejected; handle those offline with authorized operators and treat them as potentially unauthenticated. If the old key was unset or credentials were ever committed, investigate exposure and rotate affected secrets.
## Full PostgreSQL recovery
The commercial backend workflow creates a PostgreSQL 16 dump from its isolated synthetic test database, restores into a second disposable database, compares row counts and canonical row-content digests for all public tables, compares sequence values and their called state, and verifies triggers (including whether they are enabled), their functions, constraints, and indexes. Restore is atomic: any restore error aborts the transaction. Only aggregate counts and names of mismatching relations are reported. The comparison script accepts only the two disposable CI database names on loopback; it is not an installer or a production recovery tool. It never uses production credentials and never uploads the dump.
For production: use the managed PostgreSQL provider's backup/PITR or authorized pg_dump; encrypt and store independently of the application, record checksum, recovery point and migration version; test restore in an isolated restricted database with external emails/cron disabled. Validate foreign keys, journals, stock, cash, debt balances, sequence values, permissions and all migrations. Reconcile existing historical transactions; have a second authorized reviewer approve cutover. Never restore directly over the running production database. Establish measured RPO/RTO before commercial launch.
## Release gate
The backend workflow emits a validation manifest with commit SHA, workflow run, package version and migration hashes after tests and recovery drill. It is evidence of backend validation only, not proof of frontend or deployment readiness. Require the separate commercial UI checks, visual acceptance, staging migration and backup verification before merging. Production deployment/rollback remains a separate authorized operation; no automatic deployment enabled.

### Périmètre de l’archive chiffrée

Les nouveaux exports incluent la configuration des modules et le profil de facturation de l’entreprise lorsque ces réglages existent. L’archive ne copie pas les réglages globaux de la plateforme, les autres entreprises, les identifiants de session ou les clés de chiffrement. Les archives V2 antérieures restent vérifiables : elles n’acquièrent pas rétroactivement ces champs. Le dernier succès visible dans Paramètres indique la génération ou la remise d’une archive au service configuré, pas sa présence actuelle ni la réussite d’une restauration.

Consigner séparément la **dernière restauration réellement vérifiée** : référence du backup hébergé, point de récupération, durée mesurée et rapprochements validés. L’interface ne propose pas d’écraser une base.

### Sauvegarde automatique à deux destinations

- En préproduction isolée (hors pilote Render public fictif), activer explicitement `LUMO_AUTO_BACKUP=true` et `LUMO_BACKUP_STORAGE=dual`. Sans ce dernier réglage, une installation Firebase existante reste inchangée.
- Configurer deux buckets **privés et dédiés à l’environnement**, avec identités distinctes : `LUMO_R2_ENDPOINT`, `LUMO_R2_BUCKET`, `LUMO_R2_ACCESS_KEY_ID`, `LUMO_R2_SECRET_ACCESS_KEY` et `FIREBASE_STORAGE_BUCKET`, `FIREBASE_SERVICE_ACCOUNT`. Limiter l’identité R2 au bucket de test, en lecture/écriture d’objets uniquement. R2 relit l’objet et vérifie son SHA-256 ; Firebase valide l’intégrité du transfert via CRC32C. Ne pas copier les clés de stockage ni de chiffrement dans des discussions ou scripts versionnés.
- L’application chiffre l’archive avant les deux envois. Le statut **Stockée** en mode dual exige deux succès ; **Copie de secours incomplète** identifie la destination non confirmée et ne remplace pas la dernière sauvegarde complète. La conservation et les alertes d’exploitation sont à configurer séparément ; aucun effacement automatique n’est ajouté ici.
- Le planificateur vérifie les créneaux à son démarrage puis chaque minute, à l’heure de Kinshasa. Si l’heure choisie est passée mais qu’aucune tentative n’a été enregistrée pour la journée, il rattrape la sauvegarde avec les données présentes au moment de la reprise. Il ne reconstruit pas les journées précédentes. La base interdit deux tentatives planifiées pour la même entreprise et la même journée, même avec plusieurs instances.
- Une tentative déjà inscrite (`RUNNING`, `PARTIAL` ou `FAILED` notamment) n’est pas rejouée automatiquement : après un arrêt brutal, un fournisseur a pu conserver la copie sans que le serveur enregistre le résultat. Examiner un `RUNNING` anormalement ancien dans le registre, vérifier les objets avec l’identifiant et l’empreinte enregistrés avant envoi (s’ils existent), et traiter l’incident avant de déclarer la journée couverte. Le rattrapage d’un créneau non démarré ne remplace pas cette procédure.
- Pour la recette, exécuter une sauvegarde de données fictives, télécharger les deux objets depuis leurs comptes autorisés, comparer leur SHA-256 à celui enregistré et vérifier l’authenticité de chaque archive. L’archive d’entreprise n’est pas un dump PostgreSQL : une restauration intégrale nécessite le plan PostgreSQL distinct et une base isolée. Tester périodiquement le scénario où un fournisseur est indisponible.
- Le pilote à `/pilot-health` peut exposer le SHA Git public à partir de `RENDER_GIT_COMMIT`. Il continue de refuser toute clé Firebase/R2 et de désactiver les sauvegardes distantes.

### Vérifier deux copies téléchargées (sans écrire dans une base)

Sur un poste de reprise autorisé, télécharger séparément l'objet R2 et l'objet Firebase de la **même exécution**. Depuis l'historique sécurisé, noter l'ID de l'entreprise et le SHA-256 de l'exécution. Ne pas recalculer l'empreinte attendue sur l'un des fichiers : elle doit provenir du registre de sauvegarde. Utiliser les clés de déchiffrement prévues pour cet environnement, injectées par le gestionnaire de secrets dans le processus, sans les passer en argument.

```sh
cd server
node scripts/verify-archive-copies.cjs \
  --r2 /chemin/prive/copier2.json \
  --firebase /chemin/prive/copiefirebase.json \
  --owner-id ID_ENTREPRISE \
  --sha256 EMPREINTE_ENREGISTREE
```

Le résultat `BOTH_ARCHIVES_VERIFIED` exige l'empreinte correcte pour chaque fichier, le déchiffrement authentifié pour la bonne entreprise et deux fichiers distincts. Le JSON indique la référence, la date d'export et les compteurs, jamais les données ni les clés. Le fichier de même origine copié deux fois n'est pas une preuve de disponibilité des deux fournisseurs : vérifier séparément les emplacements et les accès. Avec `HASH_MISMATCH`, `AUTHENTICATION_FAILED` ou une copie manquante, ne pas remplacer un état de sauvegarde vérifié ; conserver les fichiers d'origine et identifier la destination en cause.

Cette commande ne restaure aucune donnée. La recette automatisée crée une archive à partir d'une entreprise fictive PostgreSQL puis simule les deux destinations. La **reprise complète** reste le test de restauration du dump PostgreSQL dans une base isolée. Le pilote Render fictif ne doit recevoir aucun identifiant de stockage externe.

### Vérifier directement les objets dans R2 et Firebase

Ce contrôle manuel est réservé au **poste de reprise autorisé**, hors Render et hors serveur applicatif. Utiliser deux identités dédiées en **lecture seule**, limitées aux buckets privés de l’environnement de recette. Pour Firebase, injecter des identifiants Application Default Credentials (ADC) du compte de lecture via `GOOGLE_APPLICATION_CREDENTIALS`. Injecter la configuration R2 (`LUMO_R2_ENDPOINT`, `LUMO_R2_BUCKET`, `LUMO_R2_ACCESS_KEY_ID`, `LUMO_R2_SECRET_ACCESS_KEY`), le nom `FIREBASE_STORAGE_BUCKET` et la clé de déchiffrement via le gestionnaire de secrets. Ne jamais partager les valeurs en clair. Ne pas réutiliser les identités de sauvegarde disposant de droits d’écriture pour cette recette.

Relever **l’identifiant de l’entreprise, l’identifiant unique de l’archive et le SHA-256** dans le registre sécurisé de l’exécution, sans les déduire des fichiers. L’outil ne liste pas les buckets : il relit précisément `backups/<entreprise>/lumo-<UUID>.json` sur chaque service, puis compare l’empreinte et authentifie le chiffrement localement. Il ne crée ni lien public, ni fichier local, ni connexion PostgreSQL.

```sh
cd server
LUMO_VERIFY_REMOTE_ARCHIVE=true node scripts/verify-remote-archive.cjs \
  --owner-id ID_ENTREPRISE --archive-id UUID_ENREGISTRE --sha256 EMPREINTE_ENREGISTREE
```

- `BOTH_REMOTE_ARCHIVES_VERIFIED` : les deux objets ont été relus et authentifiés.
- `ONE_REMOTE_ARCHIVE_VERIFIED` : une copie est exploitable, mais la redondance a échoué ; traiter la destination en défaut. Le code de sortie est non nul.
- `NO_REMOTE_ARCHIVE_VERIFIED` : aucune copie n’a passé le contrôle ; ne pas déclarer la reprise validée.
- Le résultat est toujours `databaseRestored: false`. Ce contrôle **ne restaure pas PostgreSQL** et ne remplace pas le test de restauration sur une base isolée. Conserver le rapport dans le registre sécurisé de la recette.

### Régler le planning dans LUMO

Dans l’espace commercial, le propriétaire vérifié ouvre **Paramètres → Sauvegardes → Sauvegarde automatique**, choisit l’heure de Kinshasa et enregistre. Le réglage d’entreprise est distinct de la configuration du serveur : si le serveur ou le stockage ne sont pas configurés, l’activation est refusée, mais un planning déjà actif peut être désactivé. L’enregistrement ne contacte pas les fournisseurs et ne supprime aucune archive. Le planificateur peut rattraper le créneau du jour au prochain passage. Un réglage enregistré ne certifie pas que les destinations sont joignables. Le pilote fictif masque cette commande et refuse le point d’entrée.

### Retrouvez la référence dans l’historique

Dans **Paramètres → Sauvegardes**, le propriétaire peut ouvrir **Référence** sur une tentative planifiée dont l’identifiant et l’empreinte SHA-256 ont été enregistrés. Il peut copier la commande de vérification en lecture seule, sans clé ni contenu d’archive, puis l’exécuter depuis le poste de reprise autorisé, dans le dossier `server`. Une tentative restée en cours au moins deux heures est signalée comme **Résultat à vérifier**, sans être transformée en échec ni relancée. Ce bouton suit le même contrôle d’accès que l’historique ; il n’est pas affiché dans la supervision globale ni dans le pilote fictif.
