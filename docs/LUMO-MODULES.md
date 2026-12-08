# Modules de l’espace LUMO

Le propriétaire de l’entreprise configure les modules dans **Paramètres → Modules et intégrations**. La configuration est partagée avec l’équipe quand son profil se rafraîchit. Les permissions individuelles continuent de s’appliquer : un module visible n’accorde aucun droit supplémentaire.

- **Lecteur de codes-barres → Point de vente**. L’activer ajoute aussi le point de vente s’il est absent.
- **Assistant IA → Statistiques détaillées**. L’activer ajoute aussi les statistiques si elles sont absentes.
- **Point de vente → produits et historique des ventes** ; **achats → produits** ; **documents → clients**. Ces prérequis font partie du socle et ne sont pas désactivables.
- Le menu, la recherche et les routes interactives LUMO respectent le plan enregistré. Les données existantes restent conservées. Seules la visibilité et l’interface de ces modules sont configurables ici, pas les autorisations API, les connecteurs ou les droits d’abonnement.
- Un module requis n’est pas supprimé en cascade : l’application indique le module à désactiver d’abord. Le point de vente ne peut pas être retiré avec une caisse ouverte. Les réglages historiques de caisse et de crédit restent indépendants.
- La première modification conserve les anciennes options sans forcer l’activation d’un connecteur. Les paramètres de l’espace sont enregistrés sur le serveur sous une clé liée à l’entreprise, avec contrôle de version contre les écritures concurrentes. Aucune migration de schéma n’est requise.
