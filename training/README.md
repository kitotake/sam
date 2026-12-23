# Entraînement de SAM

Le script prépare un adaptateur QLoRA pour `Qwen/Qwen3-4B-Instruct-2507`. Les jeux contiennent 55 exemples d’entraînement et 14 de validation. Un troisième jeu de 16 demandes est réservé à l’évaluation. Ils sont trop peu nombreux pour conclure à une amélioration réelle. Élargissez-les avec des exemples variés, rédigés ou utilisés avec autorisation. Gardez les conversations privées hors du jeu de données.

## Préparer un environnement

Le parcours d’entraînement exige Python, PyTorch avec CUDA et un GPU compatible avec bitsandbytes. Un environnement Linux avec GPU NVIDIA est conseillé pour la première exécution. La quantité de mémoire requise dépend de la longueur des exemples et des réglages. La carte de 6 Go peut manquer de mémoire. Aucun calcul cloud n’est lancé automatiquement.

Dans un environnement Python dédié, installez une version de PyTorch adaptée au GPU en suivant [le guide officiel](https://pytorch.org/get-started/locally/), puis installez les dépendances

```bash
node scripts/check-dataset.js
.\scripts\check-hardware.ps1
python -m pip install -r training/requirements.txt
python training/train.py --check-data
```

## Entraîner

Depuis la racine du projet

```bash
python training/train.py
```

Le premier lancement télécharge le modèle de base. Le script utilise le format de conversation du modèle et calcule la perte sur la réponse de SAM. Il conserve l’adaptateur et le tokenizer dans `training/output/sam-lora`. Le jeu de validation est séparé du jeu d’entraînement. Les résultats restent locaux.

## Évaluer et importer

Comparez d’abord le modèle de base et le modèle spécialisé sur des demandes inédites en français. Vérifiez le ton, la précision, les limites déclarées et l’absence de faux souvenirs. Une baisse de la perte de validation ne suffit pas à démontrer une amélioration conversationnelle.

Pour préparer une fusion locale, prévoyez assez de RAM et d’espace disque pour charger les poids complets

```bash
python training/merge.py
```

Le dossier `training/output/sam-merged` contient alors les poids fusionnés et un Modelfile. Selon la version d’Ollama, l’import de ce format peut dépendre de la prise en charge du modèle. Depuis ce dossier, essayez

```bash
ollama create sam-local
```

Puis, depuis la racine du projet, démarrez SAM avec `SAM_MODE=ollama` et `SAM_MODEL=sam-local`. Dans PowerShell, utilisez `$env:SAM_MODE = "ollama"` et `$env:SAM_MODEL = "sam-local"`.

## Références

- [Modèle Qwen](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)
- [PEFT](https://huggingface.co/docs/peft/quicktour)
- [Formats de conversation](https://huggingface.co/docs/transformers/chat_templating)
- [Import dans Ollama](https://docs.ollama.com/import)


## Comparer sur le jeu réservé

Les demandes de `test.jsonl` ne sont pas utilisées par le script d’entraînement. Les critères sont des repères de relecture. Les correspondances de mots ne constituent pas une note de qualité.

```powershell
node scripts/evaluate.js qwen3:4b-instruct-2507-q4_K_M sam-local --output training/comparison.json
```

Le modèle `sam-local` doit avoir été créé dans Ollama. Le rapport contient les réponses, les durées et les critères à examiner. Évaluer les deux modèles avec la même version de personnalité et des réglages comparables.

## Faisabilité sur ce PC

Le contrôle PowerShell indique la mémoire GPU disponible au moment de la mesure. La disponibilité de CUDA pour PyTorch doit être vérifiée dans l’environnement Python choisi. La mémoire nécessaire dépend notamment de la longueur des exemples. Aucun entraînement n’est lancé automatiquement.
