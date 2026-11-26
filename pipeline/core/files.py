import json
from pathlib import Path

# The repository root, found from this file: works on any laptop or in Docker.
ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"


def layer_dir(layer: str, source: str, *parts: str) -> Path:
    """data/<layer>/<source>/<parts...>, created if missing (layer: bronze, silver or gold)."""
    path = DATA.joinpath(layer, source, *parts)
    path.mkdir(parents=True, exist_ok=True)
    return path


def save_json(path: Path, data) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)                     # atomic: an interruption never leaves a half-written file


def load_json(path: Path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def list_files(folder: Path, pattern: str = "*") -> list[Path]:
    return sorted(path for path in folder.rglob(pattern) if path.is_file())
