# Entraînement de SAM

Le script entraîne un adaptateur QLoRA pour `Qwen/Qwen3-4B-Instruct-2507`. Les données comprennent 55 exemples d’entraînement, 14 de validation et 16 demandes réservées à l’évaluation. Cet échantillon est trop petit pour conclure à une amélioration générale. Gardez les conversations privées hors des jeux de données.

## Préparer l’environnement

L’entraînement a été vérifié sous Windows avec Python 3.12, PyTorch CUDA et une NVIDIA GTX 1660 Super de 6 Go. Installez PyTorch avec une roue CUDA adaptée à votre pilote, puis les autres dépendances :

```powershell
python -m pip install torch==2.6.0 --index-url https://download.pytorch.org/whl/cu126
python -m pip install -r training/requirements.txt
node scripts/check-dataset.js
.\scripts\check-hardware.ps1
python training/train.py --check-data
```

La mémoire utilisée varie avec la longueur des exemples et la taille de lot. Les réglages documentés ci-dessous ont été réduits pour tenir sur 6 Go. Aucun calcul cloud n’est lancé.

## Télécharger et entraîner

Le modèle de base fait environ 8 Go et reste dans `training/output/`, ignoré par Git. Téléchargez-le avec :

```powershell
python training/download_base.py
```

Puis lancez un passage complet sur les exemples :

```powershell
python training/train.py --epochs 1 --max-length 256 --batch-size 1 --gradient-accumulation-steps 2 --model training/output/qwen3-base --output training/output/sam-lora
```

Le code utilise le format de conversation Qwen3 et ne calcule la perte que sur les réponses de SAM. L’adaptateur et son tokenizer sont enregistrés dans `training/output/sam-lora`.

Un essai court exécute une vraie étape QLoRA sur les exemples les plus longs. Donnez-lui un répertoire de sortie vide :

```powershell
python training/train.py --smoke-test --batch-size 1 --gradient-accumulation-steps 2 --model training/output/qwen3-base --output training/output/sam-lora-smoke
```

## Comparer le modèle avant et après

Après l’entraînement, comparez le modèle de base et l’adaptateur sur les 16 demandes de `training/test.jsonl` :

```powershell
python training/evaluate_adapter.py --adapter training/output/sam-lora --output training/output/comparison.json
```

Le fichier conserve les deux réponses, leur durée et quelques compteurs. Relisez le ton, la précision, les limites déclarées et les souvenirs inventés. Une baisse de perte ou une correspondance de mots ne suffit pas à démontrer une amélioration conversationnelle.

## Utiliser l’adaptateur avec Ollama

Pour fusionner les poids localement, prévoyez assez de mémoire vive et d’espace disque :

```powershell
python training/merge.py
```

Le dossier `training/output/sam-merged` contient les poids fusionnés et un Modelfile. Selon la version d’Ollama, l’import peut dépendre de la prise en charge du modèle. Depuis le dossier, exécutez :

```powershell
ollama create sam-local
```

Puis démarrez SAM avec `SAM_MODE=ollama` et `SAM_MODEL=sam-local`. Sous PowerShell :

```powershell
$env:SAM_MODE = "ollama"
$env:SAM_MODEL = "sam-local"
```

## Références

- [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)
- [PEFT](https://huggingface.co/docs/peft/quicktour)
- [Formats de conversation Transformers](https://huggingface.co/docs/transformers/chat_templating)
- [PyTorch](https://pytorch.org/get-started/locally/)
- [Import de modèles dans Ollama](https://docs.ollama.com/import)
