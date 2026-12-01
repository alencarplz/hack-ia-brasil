import pytest
from fastapi.testclient import TestClient

import main
import seguranca


def test_modo_demo_aberto(client):
    assert client.get("/fila-ubs").status_code == 200


def _login(client, login, senha="senha-forte-1"):
    r = client.post("/login", json={"login": login, "senha": senha})
    assert r.status_code == 200, r.text


@pytest.fixture
def com_usuarios(monkeypatch):
    h = seguranca.gerar_hash("senha-forte-1")
    monkeypatch.setenv("USUARIOS", f"carlos|Carlos ACS|acs|{h};ana|Enf. Ana|ubs|{h}")


def test_login_sessao_e_perfis(client, com_usuarios):
    csrf = {"X-Requested-With": "copiloto"}
    assert client.get("/fila-ubs").status_code == 401
    assert client.get("/sessao").json() == {"login_obrigatorio": True, "usuario": None}
    assert client.post("/login", json={"login": "carlos", "senha": "errada"}).status_code == 401
    assert client.post("/login", json={"login": "ninguem", "senha": "x"}).status_code == 401

    r = client.post("/login", json={"login": "carlos", "senha": "senha-forte-1"})
    assert "httponly" in r.headers["set-cookie"].lower() and "samesite=strict" in r.headers["set-cookie"].lower()
    assert client.get("/sessao").json()["usuario"] == {"nome": "Carlos ACS", "papel": "acs", "login": "carlos", "microarea": None}
    assert client.post("/visitas", data={"paciente_id": "p3", "relato_texto": "Pré-natal em dia."}).status_code == 403
    v = client.post("/visitas", data={"paciente_id": "p3", "relato_texto": "Pré-natal em dia."}, headers=csrf)
    assert v.status_code == 200
    corpo = {"revisor": "Outra Pessoa", "status": "revisado", "prioridade_final": "acompanhamento", "conduta": "ok"}
    assert client.patch(f"/visitas/{v.json()['id']}/validacao", json=corpo, headers=csrf).status_code == 403

    _login(client, "ana")
    r = client.patch(f"/visitas/{v.json()['id']}/validacao", json=corpo, headers=csrf)
    assert r.json()["historico_revisao"][-1]["revisor"] == "Enf. Ana"

    assert client.post("/logout").status_code == 204
    assert client.get("/fila-ubs").status_code == 401


def test_sessao_revogada_no_logout_mesmo_com_cookie_antigo(client, com_usuarios):
    _login(client, "ana")
    sid = client.cookies.get("sessao")
    client.post("/logout")
    client.cookies.set("sessao", sid)
    assert client.get("/fila-ubs").status_code == 401


def test_usuarios_mal_formatado(monkeypatch):
    monkeypatch.setenv("USUARIOS", "ana:Enf. Ana:ubs")
    with pytest.raises(RuntimeError):
        seguranca.contas()


def test_auditoria_registra_acessos(client, com_usuarios, tmp_path):
    import json

    _login(client, "ana")
    client.get("/visitas/v-p1-2")
    linhas = [json.loads(x) for x in (tmp_path / "acessos.jsonl").read_text().splitlines()]
    assert {"usuario": "Enf. Ana", "acao": "ver_visita", "alvo": "v-p1-2"}.items() <= linhas[-1].items()


def test_audio_que_nao_e_audio_e_recusado(client):
    falso = {"audio": ("a.webm", b"isto nao e audio", "audio/webm")}
    assert client.post("/visitas", data={"paciente_id": "p1"}, files=falso).status_code == 415


def test_anonimizacao_ner_terceiros_e_falso_positivo():
    from ia import anonimizar

    t = anonimizar("A filha Joana disse que caiu. A vizinha usa roupa rosa.", ["Rosa (fictícia)"])
    assert "Joana" not in t and "caiu" in t and "roupa rosa" in t
    assert anonimizar("Encontrei Maria Aparecida da Silva com febre.", ["Dona Maria"]).endswith("[NOME REMOVIDO] com febre.")


def test_relato_salvo_sem_documentos_e_sem_alterar_seed(client):
    r = client.post("/visitas", data={"paciente_id": "p1", "relato_texto": "Dona Maria, RG 12.345.678-9, com tontura."})
    assert "Maria" in r.json()["relato_original"] and "12.345" not in r.json()["relato_original"]
    assert "NOME REMOVIDO" not in str(r.json()) and "modo simulado" not in str(r.json())
    assert r.json()["prioridade"] == "revisao_prioritaria"


def test_limites_de_entrada(client, monkeypatch):
    assert client.post("/visitas", data={"paciente_id": "p1", "relato_texto": "x" * 5001}).status_code == 413
    pdf = {"audio": ("a.pdf", b"%PDF", "application/pdf")}
    assert client.post("/visitas", data={"paciente_id": "p1"}, files=pdf).status_code == 415
    monkeypatch.setenv("ENVIAR_AUDIO_IA", "0")
    monkeypatch.setenv("TRANSCRICAO", "gemini")
    webm = {"audio": ("a.webm", b"x", "audio/webm;codecs=opus")}
    assert client.post("/visitas", data={"paciente_id": "p1"}, files=webm).status_code == 422


def test_limite_de_requisicoes():
    from types import SimpleNamespace

    limite = seguranca.LimiteRequisicoes(2, 60)
    req = SimpleNamespace(client=SimpleNamespace(host="1.2.3.4"), cookies={})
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


def test_cadastro_cria_conta_e_exige_login(client):
    from storage import db_lock, load_db, save_db
    try:
        r = client.post("/cadastro", json={"nome": "Ana ACS", "login": "ana.acs", "papel": "acs", "microarea": "Mangabeira", "senha": "senha-forte-1"})
        assert r.status_code == 201 and r.json()["microarea"] == "Mangabeira"
        assert client.get("/sessao").json()["usuario"]["login"] == "ana.acs"
        assert client.post("/cadastro", json={"nome": "Outra", "login": "ana.acs", "papel": "acs", "microarea": "Torre", "senha": "senha-forte-2"}).status_code == 409
        assert client.post("/cadastro", json={"nome": "Sem bairro", "login": "sem.bairro", "papel": "acs", "senha": "senha-forte-2"}).status_code == 422
        client.post("/logout")
        assert client.get("/fila-ubs").status_code == 401
        assert client.post("/login", json={"login": "ana.acs", "senha": "senha-forte-1"}).status_code == 200
    finally:
        with db_lock:
            db = load_db()
            db.pop("usuarios", None)
            save_db(db)


def test_cadastro_com_codigo_da_unidade(client, monkeypatch):
    monkeypatch.setenv("CODIGO_CADASTRO", "ubs-123")
    corpo = {"nome": "Ana", "login": "ana2", "papel": "acs", "microarea": "Torre", "senha": "senha-forte-1"}
    assert client.post("/cadastro", json=corpo).status_code == 403


def test_cadastro_ubs_exige_codigo_da_equipe(client, monkeypatch):
    corpo = {"nome": "Enf. Bia", "login": "bia", "papel": "ubs", "senha": "senha-forte-1"}
    monkeypatch.delenv("CODIGO_CADASTRO_UBS", raising=False)
    assert client.post("/cadastro", json=corpo).status_code == 403
    monkeypatch.setenv("CODIGO_CADASTRO_UBS", "equipe-9")
    assert client.post("/cadastro", json={**corpo, "codigo": "errado"}).status_code == 403
