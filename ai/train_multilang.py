from pathlib import Path
import json
import re
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent
NANOGPT = ROOT / "nanoGPT"
STATE = ROOT / "state" / "training.json"
LOG_RE = re.compile(r"step (\d+): train loss ([0-9.]+), val loss ([0-9.]+)")

def write_state(**data):
    STATE.parent.mkdir(parents=True, exist_ok=True)
    existing = json.loads(STATE.read_text()) if STATE.exists() else {}
    existing.update(data, updatedAt=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    temp = STATE.with_suffix(".tmp")
    temp.write_text(json.dumps(existing), encoding="utf-8")
    temp.replace(STATE)

def main():
    if not (NANOGPT / "train.py").is_file() or not (NANOGPT / "model.py").is_file():
        raise SystemExit("nanoGPT clone is missing train.py or model.py")
    subprocess.run([sys.executable, str(ROOT / "prepare_multilang.py")], check=True)
    import torch
    gpu = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
    write_state(status="running", gpu=gpu, step=0, epoch=0, maxSteps=2000, losses=[])
    command = [sys.executable, "train.py", "config/train_multilang.py", "--max_iters=2000"]
    process = subprocess.Popen(command, cwd=NANOGPT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    for line in process.stdout:
        print(line, end="", flush=True)
        found = LOG_RE.search(line)
        if found:
            step, train, validation = int(found.group(1)), float(found.group(2)), float(found.group(3))
            current = json.loads(STATE.read_text())
            losses = current.get("losses", []) + [{"step": step, "train": train, "validation": validation}]
            tokens = len((NANOGPT / "data" / "multilang_code" / "train.bin").read_bytes())
            steps_per_epoch = max(1, tokens // (16 * 1024))
            write_state(status="running", gpu=gpu, step=step, epoch=min(3, round(step / steps_per_epoch, 2)), maxSteps=2000, losses=losses[-500:])
    code = process.wait()
    write_state(status="complete" if code == 0 else "failed", gpu=gpu, exitCode=code)
    if code == 0:
        import torch
        from safetensors.torch import save_file
        checkpoint = torch.load(NANOGPT / "out-multilang" / "ckpt.pt", map_location="cpu", weights_only=False)
        save_file({key: value.contiguous() for key, value in checkpoint["model"].items()}, NANOGPT / "out-multilang" / "model.safetensors")
        (NANOGPT / "out-multilang" / "model_args.json").write_text(json.dumps(checkpoint["model_args"]), encoding="utf-8")
    raise SystemExit(code)

if __name__ == "__main__":
    main()
