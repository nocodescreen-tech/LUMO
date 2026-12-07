# Sécurité du déploiement LUMO
Cette note remplace les anciennes consignes TLS du manuel de soutenance.

- PostgreSQL : quand TLS est activé, le serveur doit présenter un certificat valide. Si le fournisseur utilise une autorité privée, configurez `DB_TLS_CA_PEM` avec son certificat PEM avant le déploiement. Ne désactivez pas la vérification. `DB_SSL=true` force TLS pour une configuration par hôte.
- Frontend Docker : Nginx tourne sous l’UID 101. Le port par défaut est 8080 ; Docker Compose expose toujours `localhost:3000`. Pour un hébergeur qui injecte `PORT`, choisissez un port non privilégié (au moins 1024).
- Qualifiez la connexion à la base et le démarrage du conteneur en préproduction avant toute publication. Aucune migration de données n’est requise par ce changement.
