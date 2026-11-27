from pathlib import Path
import pickle
import sys

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "languages"
OUT = ROOT / "nanoGPT" / "data" / "multilang_code"
LANGUAGES = ["python", "javascript", "typescript", "html", "css", "java", "cpp", "go", "rust", "php", "sql"]
EXTENSIONS = {"python": {".py"}, "javascript": {".js", ".mjs", ".jsx"}, "typescript": {".ts", ".tsx"}, "html": {".html", ".htm"}, "css": {".css"}, "java": {".java"}, "cpp": {".cpp", ".cc", ".c", ".h", ".hpp"}, "go": {".go"}, "rust": {".rs"}, "php": {".php"}, "sql": {".sql"}}

def main():
    chunks = []
    missing = []
    for language in LANGUAGES:
        folder = DATA / language
        files = [p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in EXTENSIONS[language]] if folder.exists() else []
        text = "\n".join(p.read_text(encoding="utf-8", errors="ignore") for p in files)
        if not text.strip():
            missing.append(language)
            continue
        chunks.append(f"\n<|{language}|>\n{text}\n<|end|>\n")
    if missing:
        raise SystemExit("Missing training files for: " + ", ".join(missing) + f". Put real source files in {DATA}/<language>/ before training.")
    corpus = "\n".join(chunks)
    chars = sorted(set(corpus))
    stoi = {ch: i for i, ch in enumerate(chars)}
    import numpy as np
    ids = np.array([stoi[ch] for ch in corpus], dtype=np.uint16)
    split = max(1, int(len(ids) * 0.95))
    OUT.mkdir(parents=True, exist_ok=True)
    ids[:split].tofile(OUT / "train.bin")
    ids[split:].tofile(OUT / "val.bin")
    with (OUT / "meta.pkl").open("wb") as f:
        pickle.dump({"stoi": stoi, "itos": {i: ch for ch, i in stoi.items()}, "vocab_size": len(chars), "languages": LANGUAGES}, f)
    print(f"Prepared {len(ids):,} character tokens from all {len(LANGUAGES)} language datasets at {OUT}")

if __name__ == "__main__":
    main()
