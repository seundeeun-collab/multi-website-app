from pathlib import Path
import json
import pickle
import sys

ROOT = Path(__file__).resolve().parent
NANOGPT = ROOT / "nanoGPT"
CHECKPOINT = NANOGPT / "out-multilang" / "model.safetensors"
MODEL_ARGS = NANOGPT / "out-multilang" / "model_args.json"
META = NANOGPT / "data" / "multilang_code" / "meta.pkl"
LANGUAGES = {"python", "javascript", "typescript", "html", "css", "java", "cpp", "go", "rust", "php", "sql"}

def main():
    request = json.loads(sys.stdin.read())
    language = request.get("language")
    prompt = request.get("prompt", "")
    if language not in LANGUAGES or not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 3000:
        raise SystemExit("Invalid language or prompt")
    if not CHECKPOINT.is_file() or not MODEL_ARGS.is_file() or not META.is_file():
        raise SystemExit("MODEL_NOT_TRAINED: nanoGPT checkpoint and tokenizer are unavailable")
    import torch
    from safetensors.torch import load_file
    sys.path.insert(0, str(NANOGPT))
    from model import GPT, GPTConfig
    with META.open("rb") as f:
        meta = pickle.load(f)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model_args = json.loads(MODEL_ARGS.read_text(encoding="utf-8"))
    model_args["vocab_size"] = meta["vocab_size"]
    model_args["block_size"] = min(model_args["block_size"], 1024)
    model = GPT(GPTConfig(**model_args))
    model.load_state_dict(load_file(str(CHECKPOINT), device=device))
    model.eval().to(device)
    text = f"\n<|{language}|>\n{prompt.strip()}"
    stoi = meta["stoi"]
    unknown = sorted(set(text) - set(stoi))
    if unknown:
        raise SystemExit("Prompt contains characters missing from the trained tokenizer: " + repr(unknown[:20]))
    encoded = torch.tensor([[stoi[ch] for ch in text]], dtype=torch.long, device=device)
    with torch.no_grad():
        output = model.generate(encoded, max_new_tokens=500, temperature=0.8, top_k=40)
    generated = "".join(meta["itos"][int(i)] for i in output[0].tolist())[len(text):].split("<|end|>", 1)[0]
    print(generated)

if __name__ == "__main__":
    main()
