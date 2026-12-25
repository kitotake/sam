# Actions de SAM

Des règles fixes (`backend/actions.py`) reconnaissent les commandes. Le modèle ne choisit ni l’outil ni les paramètres.

| Compétence | Phrases | Confirmation |
|---|---|---|
| Contrôle du PC | « ouvre Discord / VS Code / Obsidian / la calculatrice / le bloc-notes », « ouvre https://… », « ouvre le dossier », « infos système » | pour ouvrir |
| Rappels | « rappelle-moi demain à 10 h de … », « rappelle-moi dans 20 minutes de … », « montre mes rappels », « supprime le rappel 3 » | pour créer et supprimer |
| Développement | « état git », « montre les derniers commits » (dossier choisi dans le menu) | lecture seule |

- Les rappels sonnent uniquement visuellement, et tant que SAM est ouvert.
- Ajouter un outil : une méthode et une ligne dans le routeur ; renvoyer `(libellé, fonction)` si l’outil agit.
- La confirmation protège des erreurs de compréhension, pas d’un programme malveillant déjà installé, qui peut appeler l’API locale.
- N’utiliser les commandes Git que sur vos propres dépôts.
