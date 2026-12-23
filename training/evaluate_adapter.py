"""Compare Qwen et son adaptateur SAM sur le même jeu réservé."""
import argparse
from contextlib import nullcontext
import json
from pathlib import Path
import time

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adapter", default=str(ROOT / "training/output/sam-lora"))
    parser.add_argument("--output", default=str(ROOT / "training/output/comparison.json"))
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    output = Path(args.output)
    if output.exists():
        raise ValueError("Le rapport de sortie existe déjà.")
    cases = [json.loads(line) for line in (ROOT / "training/test.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    if args.limit:
        cases = cases[:args.limit]

    import torch
    from peft import PeftConfig, PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA indisponible pour PyTorch.")
    dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    config = PeftConfig.from_pretrained(args.adapter)
    tokenizer = AutoTokenizer.from_pretrained(args.adapter)
    quantization = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                      bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=dtype)
    base = AutoModelForCausalLM.from_pretrained(config.base_model_name_or_path,
        quantization_config=quantization, device_map={"": 0}, torch_dtype=dtype)
    model = PeftModel.from_pretrained(base, args.adapter)
    model.eval()
    personality = (ROOT / "training/system-prompt.txt").read_text(encoding="utf-8").strip()
    report = {"base": config.base_model_name_or_path, "cases": []}
    output.parent.mkdir(parents=True, exist_ok=True)
    for case in cases:
        row = {"prompt": case["prompt"], "criteria": case["criteria"]}
        prompt = [{"role": "system", "content": personality}, {"role": "user", "content": case["prompt"]}]
        inputs = tokenizer.apply_chat_template(prompt, tokenize=True, add_generation_prompt=True,
            return_tensors="pt", return_dict=True, enable_thinking=False).to(model.device)
        for label, context in (("base", model.disable_adapter()), ("sam", nullcontext())):
            torch.cuda.synchronize()
            start = time.perf_counter()
            with context, torch.inference_mode():
                generated = model.generate(**inputs, max_new_tokens=192, do_sample=False,
                    pad_token_id=tokenizer.eos_token_id)
            torch.cuda.synchronize()
            tokens = generated[0, inputs["input_ids"].shape[1]:]
            row[label] = {"reply": tokenizer.decode(tokens, skip_special_tokens=True).strip(),
                          "seconds": time.perf_counter() - start, "tokens": len(tokens)}
        report["cases"].append(row)
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("Comparaison", len(report["cases"]), "/", len(cases), flush=True)


if __name__ == "__main__":
    main()
