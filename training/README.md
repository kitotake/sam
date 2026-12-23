# Entraînement de SAM

Le script prépare un adaptateur QLoRA pour `Qwen/Qwen3-4B-Instruct-2507`. Les 24 exemples d’entraînement et les 6 exemples de validation sont un point de départ pédagogique. Ils sont trop peu nombreux pour conclure à une amélioration réelle. Élargissez-les avec des exemples variés, rédigés ou utilisés avec autorisation. Gardez les conversations privées hors du jeu de données.

## Préparer un environnement

Le parcours d’entraînement exige Python, PyTorch avec CUDA et un GPU compatible avec bitsandbytes. Un environnement Linux avec GPU NVIDIA est conseillé pour la première exécution. La quantité de mémoire requise dépend de la longueur des exemples et des réglages. La carte de 6 Go peut manquer de mémoire. Aucun calcul cloud n’est lancé automatiquement.

Dans un environnement Python dédié, installez une version de PyTorch adaptée au GPU en suivant [le guide officiel](https://pytorch.org/get-started/locally/), puis installez les dépendances

```bash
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
