import fcntl
import json
import os
import re
import tempfile
import threading
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"
SEED_PATH = DATA_DIR / "db.json"
_thread_lock = threading.Lock()

# bancos gravados com códigos ou bairros antigos passam a usar os bairros atuais
MICROAREAS_ANTIGAS = {
    "MA-01": "Mangabeira", "MA-02": "Cruz das Armas", "MA-03": "Bairro dos Estados",
    "Japuíba": "Mangabeira", "Frade": "Cruz das Armas", "Parque Mambucaba": "Bairro dos Estados",
}


def _migrar(db: dict) -> dict:
    for p in db.get("pacientes", []):
        p["microarea"] = MICROAREAS_ANTIGAS.get(p.get("microarea"), p.get("microarea"))
    for i, v in enumerate(db.get("visitas", [])):
        db["visitas"][i] = _limpar_visita_antiga(v)
    return db


def _sem_marcador(valor):
    if isinstance(valor, str):
        return re.sub(r"[ \t]*\[NOME REMOVIDO\]", "", valor).replace(" ,", ",").strip() if "[NOME REMOVIDO]" in valor else valor
    if isinstance(valor, list):
        return [_sem_marcador(x) for x in valor]
    if isinstance(valor, dict):
        return {k: _sem_marcador(x) for k, x in valor.items()}
    return valor


def _limpar_visita_antiga(v: dict) -> dict:
    """Visitas gravadas antes do registro formal: tira os marcadores de nome e refaz a ficha simulada ainda não corrigida nem validada."""
    v = _sem_marcador(v)
    ficha = v.get("ficha") or {}
    simulada = str(ficha.get("resumo", "")).startswith("[modo simulado]") or str(v.get("ficha_por") or "").startswith("modo simulado")
    if str(ficha.get("resumo", "")).startswith("[modo simulado] "):
        ficha["resumo"] = ficha["resumo"].removeprefix("[modo simulado] ")
    if simulada and not v.get("editada_em") and v.get("status", "pendente") == "pendente":
        from ia import estruturar_local

        v["ficha"] = estruturar_local(v.get("relato_original", "")).model_dump()
        v["ficha_por"] = "regras locais (sem IA generativa)"
    return v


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
        return _migrar(json.loads(SEED_PATH.read_text(encoding="utf-8")))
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
    return _migrar(json.loads(raw))


def save_db(db: dict) -> None:
    path = _db_path()
    raw = json.dumps(db, ensure_ascii=False, indent=2).encode("utf-8")
    fernet = _fernet()
    if fernet:
        raw = fernet.encrypt(raw)
    arquivo = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    tmp = Path(arquivo.name)
    try:
        with arquivo:
            arquivo.write(raw)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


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
