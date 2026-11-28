import fcntl
import json
import os
import threading
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"
SEED_PATH = DATA_DIR / "db.json"
_thread_lock = threading.Lock()


def _db_path() -> Path:
    return Path(os.getenv("DB_PATH", DATA_DIR / "db.local.json"))


def _fernet():
    chave = os.getenv("DB_KEY")
    if not chave:
        return None
    from cryptography.fernet import Fernet

    return Fernet(chave)


def load_db() -> dict:
    path = _db_path()
    if not path.exists():
        return json.loads(SEED_PATH.read_text(encoding="utf-8"))
    raw = path.read_bytes()
    fernet = _fernet()
    if fernet:
        from cryptography.fernet import InvalidToken

        try:
            raw = fernet.decrypt(raw)
        except InvalidToken as e:
            if not raw.lstrip().startswith(b"{"):
                raise RuntimeError(f"{path} não pôde ser decifrado com DB_KEY") from e
            # banco gravado antes de DB_KEY existir; é cifrado na próxima gravação
    return json.loads(raw)


def save_db(db: dict) -> None:
    path = _db_path()
    raw = json.dumps(db, ensure_ascii=False, indent=2).encode("utf-8")
    fernet = _fernet()
    if fernet:
        raw = fernet.encrypt(raw)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(raw)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


class _DbLock:
    """Trava entre threads e entre processos (vários workers do uvicorn)."""

    def __enter__(self):
        _thread_lock.acquire()
        self._arquivo = _db_path().with_suffix(".lock").open("w")
        fcntl.flock(self._arquivo, fcntl.LOCK_EX)

    def __exit__(self, *exc):
        fcntl.flock(self._arquivo, fcntl.LOCK_UN)
        self._arquivo.close()
        _thread_lock.release()


db_lock = _DbLock()
