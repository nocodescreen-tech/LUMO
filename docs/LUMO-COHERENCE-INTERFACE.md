# Cohérence de LUMO

- Dans le menu et la recherche, chaque module utilise le pictogramme du même catalogue. Les finances, les équipes et les documents ne partagent plus une seule icône générique.
- Les titres des pages de travail suivent la même taille, graisse et police ; les pages publiques et de connexion gardent leur propre mise en page. Les libellés anciens ne sont pas tous traduits dans ce lot.
- Les liens vers les Paramètres ouvrent la vraie section et respectent le rôle. Les anciens liens compatibles sont redirigés vers leur section.
- La taille du texte et la densité du menu sont des préférences enregistrées sur l’appareil, pas des paramètres comptables ni des règles d’entreprise.

## Priorités de fonctionnalités

1. **Caisse et impression** : mémoriser le format du ticket et l’imprimante par terminal ; proposer un aperçu et un test d’impression. Valider en boutique avant de l’activer par défaut.
2. **Facturation** : réunir identité de facturation, modèle de document, mentions et règles de numérotation par entreprise/succursale. Reprendre la séquence existante du moteur, sans réécrire les factures historiques.
3. **Notifications** : préférences par rôle et par type (rupture, créance échue, dépenses à approuver) avec un canal de test et un historique d’envoi.
4. **Sécurité et sauvegardes** : afficher les sessions/appareils, les dates des derniers exports et résultats de restauration. Ne pas exposer un bouton « Restaurer » tant que la procédure hébergée n’a pas été qualifiée.

## Recette : Paramètres et pages liées

- Sur écran large, vérifier police, graisse, taille, icônes et descriptions pour les réglages et les cinq pages liées.
- Sur téléphone, ouvrir Notifications, Abonnement, Assistance, Accès et permissions puis Documents commerciaux depuis le sélecteur. Vérifier le titre, l’absence de débordement horizontal et le retour vers Paramètres.
- Dans Sauvegardes : le pilote affiche un état désactivé, sans tentative d’export ni bouton de réessai. Un accès refusé hors pilote est distinct d’une panne temporaire. En cas de panne, le bouton unique recharge l’historique.
- Ce travail ne change ni les droits des rôles, ni la politique du pilote, ni le contenu des archives. Il ne valide pas un export ni une restauration sur un hébergeur.

## Recette : sessions et notifications

- Ouvrir deux sessions avec le même compte fictif. Dans **Paramètres → Sécurité** (ou **Mon profil** pour un collaborateur), vérifier les deux appareils. Depuis la session actuelle, fermer l’autre et vérifier que celle-ci doit se reconnecter. Le navigateur actuel reste connecté.
- Utiliser **Notifications → Tester la boîte**. Vérifier qu’un seul message interne arrive par compte et par jour. Le test ne déclenche aucun e-mail ni SMS. Après archivage, un second appui ne recrée pas le message.
- Pour valider les alertes métier, tester un seuil de stock, une créance échue et une demande de dépense avec un propriétaire et un collaborateur autorisé. Les catégories disponibles dépendent des droits ; un test interne n’atteste pas du bon fonctionnement d’un canal externe.

## Catalogue Commerce, Finance et RH

Les écrans sont rangés par famille et activables depuis **Paramètres → Modules et intégrations**. La Caisse est réservée aux opérations de vente au comptoir ; Trésorerie désigne les comptes et rapprochements. La Trésorerie active son écran de Comptabilité ; les affectations, les congés et la paie s’appuient sur Ressources humaines. Un prérequis ne peut pas être caché tant qu’un module dépendant reste actif. La disponibilité d’un écran ne modifie ni les autorisations ni les écritures et aucune configuration ne supprime les données. Les plans plus anciens conservent les écrans qu’ils affichaient avant ce catalogue.

Nouveaux espaces : les modules optionnels sont désactivés lors de la création du compte. Les produits, les clients et l’historique des ventes restent au socle. Un lien direct vers un module désactivé affiche l’état et indique comment l’activer, sans ouvrir l’écran métier. Les espaces déjà configurés gardent leurs réglages.

## Guides de démarrage contextuels

- La Vue d’ensemble du propriétaire guide les nouveaux espaces vers la devise, le catalogue et le point de vente. Le guide marque un catalogue existant après lecture réelle des chiffres. Il disparaît après une première vente comptée dans le rapport et peut être masqué ou réaffiché sur cet appareil. Un échec de chargement ne transforme pas des données inconnues en « zéro ».
- Modules sans option active : aide au choix, sans activation automatique. Caisse et POS : information conditionnelle sur le fonds, l’emplacement et le stock. Documents : aide au premier devis, ou lien vers les ventes enregistrées. Inventaire : succursale avant entrepôt. Trésorerie : premier compte à solde nul. Budgets et RH : aide quand le registre n’a pas encore de centre ou de collaborateur.
- Chaque action ouvre la page ou le formulaire déjà utilisé par le métier. Aucun guide ne verse de fonds, ne crée une vente ou n’accorde de permission.

## Scanner, impression et alertes de péremption

- Les trois modes du scanner sont libellés en français et en anglais. La saisie conserve les zéros en tête du code. Tester caméra et lecteur physique séparément.
- Le nom et les coordonnées de la boutique sont affichés dans l’en-tête, sans second bloc dans le pied des rapports PDF. Le logo reste affiché lorsqu’il est configuré.
- Saisir la date au niveau du **lot** dans Inventaire. Le propriétaire reçoit les alertes internes pour les lots avec stock restant : périmés, expirant aujourd’hui, ou à échéance dans les 30 jours. Les notifications nomment les lots et ouvrent l’onglet Lots. La répétition d’un contrôle ne recrée pas le même avis du jour.
- En production, le serveur en fonctionnement planifie les alertes de péremption par défaut. `LUMO_ALERT_CRON=true` planifie aussi les autres alertes, `false` coupe cette planification. Le pilote Render garde le contrôle à l’ouverture de l’application et ne promet pas d’alerte en arrière-plan quand il dort. Aucun e-mail, SMS ou push externe.
- La bulle de l’assistant est visible sur la Vue d’ensemble du propriétaire. En mode démo elle explique la restriction et n’appelle pas de fournisseur. Hors démo, si le module est désactivé, elle renvoie vers son réglage.
- L’assistant permet de remettre une ancienne question dans le brouillon sans modifier la conversation passée. L’effacement de l’historique LUMO demande une confirmation dans une modale dédiée. Cela n’efface pas les données éventuellement conservées par un fournisseur externe. Les versements déjà enregistrés restent dans leur historique ; LUMO n’affiche pas de fausse action de suppression.

### Règles des modales de gestion

- Addition et modification ouvrent un formulaire lorsque la ressource les accepte. Afficher uniquement les actions autorisées et demander confirmation pour toute suppression réelle.
- Les confirmations partagées restent ouvertes pendant une écriture, bloquent une seconde soumission et laissent la possibilité de réessayer si l’action échoue.
- Les journaux, rapports, écritures et versements ne sont pas des registres à supprimer. Utiliser les procédures prévues (annulation tracée, remboursement, rapprochement ou archivage) et conserver les historiques.

### Rapports exportés et assistant
- Les exports de données passent par des modèles A4 portrait/paysage ou des classeurs XLSX avec onglets, filtres, en-têtes figés et données numériques exploitables. Les lignes de données ne sont pas modifiées ; les montants et devises d’origine sont conservés. Les dates natives sont affichées en UTC dans Excel. Le modèle d’import des produits garde sa première ligne d’origine.
- **Assistant → Registres en direct** relit les registres autorisés à chaque demande (sans cache applicatif) et affiche l’heure de Kinshasa, le nombre de résultats, les huit dernières fiches au maximum et le lien source. Le filtre est un nom/code selon le registre, ou un `#identifiant`. Les relevés détaillés ne quittent pas LUMO et ne sont pas enregistrés dans le chat. Les questions libres sont distinctes, avec des agrégats non nominatifs si le fournisseur est configuré.
- Le pilote n’envoie aucune question à un modèle externe. La consultation directe peut être activée. Le chat libre ne peut initier aucune écriture. L’assistant propose un formulaire séparé **Seuil d’alerte** : le propriétaire voit la valeur actuelle et la nouvelle valeur, puis confirme avec son mot de passe et, lorsque la 2FA est active, le code de son authentificateur. Les comptes à ancien code par e-mail doivent passer par Produits. Cet aperçu expire après cinq minutes, est lié à la session et ne peut produire qu’une seule écriture auditée. La quantité, le prix et l’historique ne sont pas modifiés. Les autres opérations restent dans les écrans métier. La confirmation de suppression de l’historique ne concerne que l’historique du chat.
