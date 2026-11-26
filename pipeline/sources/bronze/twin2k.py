"""
Twin-2K-500 -> Bronze: the question catalogue, the response files (codes and labels), the raw wave 4 export and the 4 questionnaires,
from the Hugging Face dataset LLM-Digital-Twin/Twin-2K-500 (CC BY 4.0). Files already on disk are skipped.

    data/bronze/twin2k/<the same paths as on Hugging Face>

Run from the project root:
    uv run python sources/bronze/twin2k.py
"""
import sys
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

from core.client import Client
from core.files import layer_dir

DATASET = "https://huggingface.co/datasets/LLM-Digital-Twin/Twin-2K-500/resolve/main/"
CSV = "question_catalog_and_human_response_csv/"
FILES = ["README.md", f"{CSV}question_catalog.json", f"{CSV}question_catalog_README.md",
         f"{CSV}wave1_3_response.csv", f"{CSV}wave1_3_response_label.csv", f"{CSV}wave4_response.csv", f"{CSV}wave4_response_label.csv",
         "raw_data/wave_4_labels_anonymized.csv",
         *[f"raw_data/questionnaire/Digital_Twins_-_Wave_{n} with flow.docx" for n in range(1, 5)]]


def main():
    client = Client(impersonate=None)                            # plain requests with the identifying User-Agent
    failed = []
    try:
        for file in FILES:
            path = layer_dir("bronze", "twin2k", *Path(file).parent.parts) / Path(file).name
            if path.exists():
                continue
            try:
                print(f"{file}: {client.download(DATASET + quote(file), path) / 1e6:.1f} MB")
            except Exception as error:
                failed.append(f"{file}: {error}")
                print(f"{file} FAILED: {error}")
    finally:
        client.close()
    print(f"Twin-2K-500: done, {len(failed)} failed" + "".join(f"\n  {f}" for f in failed))


if __name__ == "__main__":
    main()
