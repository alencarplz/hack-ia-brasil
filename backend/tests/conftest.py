import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import os  # noqa: E402
import shutil  # noqa: E402
import tempfile  # noqa: E402

# Os testes leem os dados de exemplo, nunca o banco local da demo.
_seed = Path(tempfile.mkdtemp()) / "db.json"
shutil.copy(Path(__file__).resolve().parents[1] / "data" / "db.json", _seed)
os.environ["DB_PATH"] = str(_seed)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
import seguranca  # noqa: E402


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "db.json"))
    monkeypatch.setenv("IA_MOCK", "1")
    monkeypatch.setenv("COOKIE_SECURE", "0")
    monkeypatch.setenv("AUDITORIA_PATH", str(tmp_path / "acessos.jsonl"))
    monkeypatch.delenv("USUARIOS", raising=False)
    seguranca.sessoes._dados.clear()
    seguranca.limite_login._hits.clear()
    main.app.dependency_overrides[seguranca.limite_visitas] = lambda: None
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()
