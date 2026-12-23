# P2 — Préparer le modèle

## Réalisé

- Jeux français de 55 exemples d’entraînement, 14 de validation et 16 demandes de test réservées.
- Vérification des champs et des demandes identiques entre ensembles avec `node scripts/check-dataset.js`.
- Évaluation Ollama reproductible avec `node scripts/evaluate.js <modèle> [autre modèle] --output rapport.json`.
- Contrôle du matériel avec `.\scripts\check-hardware.ps1`.

## Résultats

Qwen3 a répondu aux 16 demandes du jeu réservé. La durée cumulée de ces échanges était de 160,8 secondes. Les réponses et les mesures sont dans `training/qwen-baseline.json`. Les correspondances de mots sont des indices de relecture, sans garantie de qualité.

La GTX 1660 SUPER dispose de 6 144 Mio de mémoire GPU. La mémoire libre varie selon les applications ouvertes. Python n’était pas accessible dans cet environnement. La compatibilité PyTorch/CUDA et l’entraînement QLoRA restent à valider. Aucun modèle SAM spécialisé n’a été entraîné, donc la comparaison avec celui-ci reste à faire.

## Suite

Installer un environnement Python adapté, vérifier CUDA, puis suivre `training/README.md`. Une fois le modèle spécialisé disponible dans Ollama, lancer l’évaluation des deux modèles sur le même jeu réservé.
