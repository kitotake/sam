"""Entraînement QLoRA de SAM sur un GPU CUDA. Voir training/README.md."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read_examples(path):
    examples = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            if not all(isinstance(row.get(key), str) and row[key].strip()
                       for key in ("user", "assistant")):
                raise ValueError("champs user et assistant requis")
            examples.append({"user": row["user"].strip(), "assistant": row["assistant"].strip()})
        except (ValueError, AttributeError) as error:
            raise ValueError(f"{path}, ligne {line_number} : {error}") from error
    if not examples:
        raise ValueError(f"{path} est vide.")
    return examples


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default="Qwen/Qwen3-4B-Instruct-2507")
    parser.add_argument("--output", default=str(ROOT / "training" / "output" / "sam-lora"))
    parser.add_argument("--epochs", type=float, default=1)
    parser.add_argument("--max-length", type=int, default=256)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--gradient-accumulation-steps", type=int, default=1)
    parser.add_argument("--check-data", action="store_true")
    parser.add_argument("--smoke-test", action="store_true", help="Exécuter un seul pas d’entraînement réel")
    args = parser.parse_args()
    train = read_examples(ROOT / "training" / "train.jsonl") + read_examples(ROOT / "training" / "train-extra.jsonl")
    valid = read_examples(ROOT / "training" / "validation.jsonl") + read_examples(ROOT / "training" / "validation-extra.jsonl")
    if {r["user"] for r in train} & {r["user"] for r in valid}:
        raise ValueError("Une demande apparaît dans les deux ensembles.")
    print(f"{len(train)} exemples d'entraînement, {len(valid)} de validation.")
    if args.check_data:
        return

    output = Path(args.output)
    if output.exists() and any(output.iterdir()):
        raise ValueError("Le dossier de sortie doit être vide.")

    import torch
    from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
    from transformers import (
        AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig, Trainer, TrainingArguments,
    )

    if not torch.cuda.is_available():
        raise RuntimeError("Ce script QLoRA nécessite un GPU CUDA disponible pour PyTorch.")
    dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    tokenizer = AutoTokenizer.from_pretrained(args.model)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token
    personality = (ROOT / "training" / "system-prompt.txt").read_text(encoding="utf-8").strip()

    def encode(row):
        prompt = [{"role": "system", "content": personality},
                  {"role": "user", "content": row["user"]}]
        prefix = tokenizer.apply_chat_template(prompt, tokenize=True, add_generation_prompt=True,
                                               return_dict=False)
        full = tokenizer.apply_chat_template(
            prompt + [{"role": "assistant", "content": row["assistant"]}],
            tokenize=True, add_generation_prompt=False, return_dict=False)
        if full[:len(prefix)] != prefix:
            raise ValueError("Le modèle choisi utilise un format de conversation incompatible.")
        if len(full) > args.max_length or len(full) <= len(prefix):
            raise ValueError("Exemple trop long ou réponse vide après tokenisation.")
        return {"input_ids": full, "labels": [-100] * len(prefix) + full[len(prefix):]}

    train_data = [encode(row) for row in train]
    valid_data = [encode(row) for row in valid]
    if args.smoke_test:
        train_data = sorted(train_data, key=lambda row: len(row["input_ids"]), reverse=True)[
            :args.batch_size * args.gradient_accumulation_steps]
        valid_data = sorted(valid_data, key=lambda row: len(row["input_ids"]), reverse=True)[:1]

    def collate(rows):
        length = max(len(row["input_ids"]) for row in rows)
        return {
            "input_ids": torch.tensor([r["input_ids"] + [tokenizer.pad_token_id] *
                                       (length - len(r["input_ids"])) for r in rows]),
            "attention_mask": torch.tensor([[1] * len(r["input_ids"]) +
                                            [0] * (length - len(r["input_ids"])) for r in rows]),
            "labels": torch.tensor([r["labels"] + [-100] * (length - len(r["labels"])) for r in rows]),
        }

    quantization = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                      bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=dtype)
    model = AutoModelForCausalLM.from_pretrained(
        args.model, quantization_config=quantization, device_map={"": 0}, torch_dtype=dtype)
    model.config.use_cache = False
    model = prepare_model_for_kbit_training(model)
    model = get_peft_model(model, LoraConfig(
        task_type="CAUSAL_LM", r=8, lora_alpha=16, lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj"], bias="none"))
    settings = TrainingArguments(
        output_dir=args.output, num_train_epochs=args.epochs,
        per_device_train_batch_size=args.batch_size, per_device_eval_batch_size=1,
        gradient_accumulation_steps=args.gradient_accumulation_steps, gradient_checkpointing=True,
        max_steps=1 if args.smoke_test else -1,
        learning_rate=2e-4, bf16=dtype == torch.bfloat16, fp16=dtype == torch.float16,
        eval_strategy="epoch", save_strategy="epoch", save_total_limit=2,
        load_best_model_at_end=True, metric_for_best_model="eval_loss",
        greater_is_better=False, logging_steps=5, report_to=[], seed=42)
    trainer = Trainer(model=model, args=settings, train_dataset=train_data,
                      eval_dataset=valid_data, data_collator=collate)
    trainer.train()
    trainer.save_model(args.output)
    tokenizer.save_pretrained(args.output)
    print(trainer.evaluate())
    print("Pic mémoire CUDA (Mio) :", round(torch.cuda.max_memory_allocated() / 1024**2, 1))
    print(f"Adaptateur enregistré dans {args.output}")


if __name__ == "__main__":
    main()
