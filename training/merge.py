"""Fusion locale d'un adaptateur SAM avec son modèle de base."""
import argparse
from pathlib import Path


def main():
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adapter", default=str(root / "output" / "sam-lora"))
    parser.add_argument("--output", default=str(root / "output" / "sam-merged"))
    args = parser.parse_args()

    import torch
    from peft import PeftConfig, PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer

    output = Path(args.output)
    if output.exists() and any(output.iterdir()):
        raise RuntimeError("Le dossier de sortie doit être vide.")
    config = PeftConfig.from_pretrained(args.adapter)
    base = AutoModelForCausalLM.from_pretrained(
        config.base_model_name_or_path, torch_dtype=torch.float16, device_map={"": "cpu"})
    model = PeftModel.from_pretrained(base, args.adapter).merge_and_unload()
    output.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(output, safe_serialization=True)
    AutoTokenizer.from_pretrained(args.adapter).save_pretrained(output)
    (output / "Modelfile").write_text("FROM .\n", encoding="utf-8")
    print(f"Modèle fusionné dans {output}")


if __name__ == "__main__":
    main()
