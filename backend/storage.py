import json
import os
import threading
from pathlib import Path

DB_PATH = Path(__file__).parent / "data" / "db.json"
db_lock = threading.Lock()


def load_db() -> dict:
    with DB_PATH.open(encoding="utf-8") as f:
        return json.load(f)


def save_db(db: dict) -> None:
    tmp = DB_PATH.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)
    os.replace(tmp, DB_PATH)
