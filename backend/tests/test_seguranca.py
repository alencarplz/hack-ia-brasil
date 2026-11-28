import pytest
from fastapi.testclient import TestClient

import main
import seguranca


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "db.json"))
    monkeypatch.setenv("IA_MOCK", "1")
    main.app.dependency_overrides[seguranca.limite_visitas] = lambda: None
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def test_modo_demo_aberto(client):
    assert client.get("/fila-ubs").status_code == 200


def test_tokens_e_perfis(client, monkeypatch):
    monkeypatch.setenv("API_TOKENS", "t-acs:Carlos ACS:acs,t-ubs:Enf. Ana:ubs")
    assert client.get("/fila-ubs").status_code == 401
    assert client.get("/fila-ubs", headers={"Authorization": "Bearer errado"}).status_code == 401
    acs = {"Authorization": "Bearer t-acs"}
    ubs = {"Authorization": "Bearer t-ubs"}
    v = client.post("/visitas", data={"paciente_id": "p3", "relato_texto": "Pré-natal em dia."}, headers=acs)
    assert v.status_code == 200
    corpo = {"revisor": "Outra Pessoa", "status": "revisado", "prioridade_final": "acompanhamento", "conduta": "ok"}
    assert client.patch(f"/visitas/{v.json()['id']}/validacao", json=corpo, headers=acs).status_code == 403
    r = client.patch(f"/visitas/{v.json()['id']}/validacao", json=corpo, headers=ubs)
    assert r.json()["historico_revisao"][-1]["revisor"] == "Enf. Ana"


def test_relato_salvo_anonimizado_e_sem_alterar_seed(client):
    r = client.post("/visitas", data={"paciente_id": "p1", "relato_texto": "Dona Maria, RG 12.345.678-9, com tontura."})
    assert "Maria" not in r.json()["relato_original"] and "12.345" not in r.json()["relato_original"]
    assert r.json()["prioridade"] == "revisao_prioritaria"


def test_limites_de_entrada(client, monkeypatch):
    assert client.post("/visitas", data={"paciente_id": "p1", "relato_texto": "x" * 5001}).status_code == 413
    pdf = {"audio": ("a.pdf", b"%PDF", "application/pdf")}
    assert client.post("/visitas", data={"paciente_id": "p1"}, files=pdf).status_code == 415
    monkeypatch.setenv("ENVIAR_AUDIO_IA", "0")
    webm = {"audio": ("a.webm", b"x", "audio/webm;codecs=opus")}
    assert client.post("/visitas", data={"paciente_id": "p1"}, files=webm).status_code == 422


def test_limite_de_requisicoes():
    from types import SimpleNamespace

    limite = seguranca.LimiteRequisicoes(2, 60)
    req = SimpleNamespace(client=SimpleNamespace(host="1.2.3.4"))
    limite(req)
    limite(req)
    with pytest.raises(Exception) as e:
        limite(req)
    assert e.value.status_code == 429


def test_banco_criptografado(tmp_path, monkeypatch):
    from cryptography.fernet import Fernet

    import storage

    monkeypatch.setenv("DB_PATH", str(tmp_path / "db.json"))
    monkeypatch.setenv("DB_KEY", Fernet.generate_key().decode())
    db = storage.load_db()
    storage.save_db(db)
    assert b"Maria" not in (tmp_path / "db.json").read_bytes()
    assert storage.load_db() == db


def test_revisao_correcoes_anonimizacao():
    from ia import anonimizar

    assert anonimizar("Dona Maria\nCaiu ontem") == "[NOME REMOVIDO]\nCaiu ontem"
    assert "7" not in anonimizar("mora na rua 7, 30")
    assert anonimizar("mora na av. 12 desde março") == "mora na [ENDEREÇO REMOVIDO] desde março"


def test_db_key_ativada_depois_le_banco_em_texto(tmp_path, monkeypatch):
    from cryptography.fernet import Fernet

    import storage

    monkeypatch.setenv("DB_PATH", str(tmp_path / "db.json"))
    monkeypatch.delenv("DB_KEY", raising=False)
    storage.save_db({"pacientes": [], "visitas": [{"id": "x"}]})
    monkeypatch.setenv("DB_KEY", Fernet.generate_key().decode())
    assert storage.load_db()["visitas"] == [{"id": "x"}]
    storage.save_db(storage.load_db())
    assert not (tmp_path / "db.json").read_bytes().startswith(b"{")
