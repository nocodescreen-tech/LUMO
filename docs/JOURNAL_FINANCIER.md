# Journal de caisse et règlements clients

## Mise en service
1. Faire une sauvegarde complète PostgreSQL et vérifier qu’elle se restaure sur un serveur isolé.
2. Avec **le même environnement PostgreSQL que l’API**, lancer `node server/scripts/migrate-finance.js` **avant** de démarrer la nouvelle version. Le script est transactionnel, sérialise les migrations concurrentes et peut être relancé.
3. Publier le backend et le frontend ensemble, puis valider un encaissement et une clôture en préproduction. Pour revenir au code précédent, ne jamais supprimer la table FinanceEntries. Si des écritures existent, arrêter les nouvelles opérations et rapprocher la caisse avant tout retour à l’ancien calcul.
4. Inclure cette table dans les sauvegardes PostgreSQL. Les exports JSON utilisateurs existants ne sont pas des sauvegardes intégrales du journal et ne doivent pas servir à le restaurer.

Aucune vente ni aucun solde ancien n’est réécrit. Le journal ne reconstitue pas les règlements historicisés uniquement comme soldes. Une ancienne application qui envoie encore uniquement un montant crée une trace « non précisé » hors caisse ; aucun moyen de paiement n’est inventé. Les nouveaux formulaires exigent la devise, le moyen et la clé anti-doublon.

Le registre contient les apports/retraits, les dépenses et les paiements de dettes. Les ventes continuent de provenir des enregistrements de vente. Un règlement est un encaissement, jamais une deuxième vente. Un paiement en banque ou Mobile Money ne modifie pas les espèces. En espèces, une session ouverte est obligatoire.

L’API accepte une référence de vente facultative et empêche un règlement supérieur au solde connu. Un ancien solde global non attribué n’est pas automatiquement ventilé entre factures. Les ventes déjà liées à un règlement ne sont pas remboursées ni supprimées directement ; une erreur de règlement s’annule avec une contre-écriture réservée aux administrateurs. Le journal garde les deux écritures. En espèces, la correction passe dans la caisse ouverte sans recalcul de l’ancienne clôture. Il reste à implémenter les avoirs de facture, la clôture par tiroir USD/CDF, le fournisseur et les rapprochements bancaires.
