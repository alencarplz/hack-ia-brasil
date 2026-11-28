import json
from pathlib import Path

DB_PATH = Path(__file__).parent / "data" / "db.json"


def load_db() -> dict:
    with DB_PATH.open(encoding="utf-8") as f:
        return json.load(f)


def save_db(db: dict) -> None:
    with DB_PATH.open("w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)
