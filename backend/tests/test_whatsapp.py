import hashlib
import hmac
import json

import pytest

import registro
import whatsapp
from ia import ResultadoRelato
from schemas import FichaIA

SEGREDO = "segredo-teste"
NUMERO = "5561999990001"


@pytest.fixture
def wa(client, monkeypatch):
    monkeypatch.setenv("WHATSAPP_APP_SECRET", SEGREDO)
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", "verifica")
    monkeypatch.setenv("WHATSAPP_ACS", f"{NUMERO}|Cruz das Armas|Carlos ACS")
    monkeypatch.setattr(whatsapp, "limite_whatsapp", whatsapp.LimiteRequisicoes(10, 60))
    whatsapp.conversas.limpar()
    enviados: list[tuple[str, dict]] = []
    monkeypatch.setattr(whatsapp, "_enviar", lambda numero, conteudo: enviados.append((numero, conteudo)))
    return enviados


def _post(client, msg: dict, segredo: str = SEGREDO):
    corpo = json.dumps({"object": "whatsapp_business_account", "entry": [
        {"changes": [{"field": "messages", "value": {"messages": [msg]}}]}
    ]}).encode()
    assinatura = "sha256=" + hmac.new(segredo.encode(), corpo, hashlib.sha256).hexdigest()
    return client.post("/whatsapp/webhook", content=corpo,
                       headers={"Content-Type": "application/json", "X-Hub-Signature-256": assinatura})


def _texto(msg_id: str, texto: str, de: str = "556199990001") -> dict:
    return {"id": msg_id, "from": de, "type": "text", "text": {"body": texto}}


def _ultima_lista(enviados) -> str:
    lista = next(c for _, c in reversed(enviados) if c.get("type") == "interactive")
    return lista["interactive"]["action"]["sections"][0]["rows"][0]["id"].split(":")[0]


def _escolha(msg_id: str, paciente_id: str, lista: str) -> dict:
    return {"id": msg_id, "from": "556199990001", "type": "interactive",
            "interactive": {"type": "list_reply", "list_reply": {"id": f"{lista}:{paciente_id}", "title": paciente_id.upper()}}}


def test_verificacao_do_webhook(client, wa):
    ok = client.get("/whatsapp/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "verifica", "hub.challenge": "42"})
    assert ok.status_code == 200 and ok.text == "42"
    ruim = client.get("/whatsapp/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "x", "hub.challenge": "42"})
    assert ruim.status_code == 403


def test_assinatura_obrigatoria(client, wa, monkeypatch):
    assert _post(client, _texto("m1", "oi"), segredo="outro").status_code == 401
    monkeypatch.delenv("WHATSAPP_APP_SECRET")
    assert _post(client, _texto("m1", "oi")).status_code == 503
    assert wa == []


def test_fluxo_texto_lista_e_registro(client, wa):
    relato = "Visitei a paciente, está com febre desde ontem e esqueceu o remédio da pressão."
    assert _post(client, _texto("m1", relato)).status_code == 200
    numero, lista = wa[-1]
    assert numero == NUMERO
    linhas = lista["interactive"]["action"]["sections"][0]["rows"]
    assert {linha["id"].split(":")[1] for linha in linhas} == {"p3", "p4", "p5", "p6", "p33"}
    assert all("fictíc" not in json.dumps(linha) for linha in linhas)

    assert _post(client, _escolha("m2", "p5", _ultima_lista(wa))).status_code == 200
    confirmacao = wa[-1][1]["text"]["body"]
    assert "Visita registrada (#" in confirmacao and "febre" not in confirmacao

    visitas = client.get("/pacientes/p5/visitas").json()
    assert visitas[0]["canal"] == "whatsapp" and "febre" in visitas[0]["relato_original"]
    assert any(v["id"] == visitas[0]["id"] for v in client.get("/fila-ubs").json())


def test_codigo_digitado_e_paciente_de_outra_microarea(client, wa):
    _post(client, _texto("m1", "Pré-natal em dia, sem queixas."))
    _post(client, _texto("m2", "p1"))
    assert "não encontrado" in wa[-1][1]["text"]["body"]
    _post(client, _texto("m3", "P3"))
    assert "Visita registrada" in wa[-1][1]["text"]["body"]
    assert client.get("/pacientes/p3/visitas").json()[0]["canal"] == "whatsapp"


def test_numero_nao_cadastrado_e_duplicada(client, wa):
    antes = len(client.get("/pacientes/p5/visitas").json())
    _post(client, _texto("m1", "Relato qualquer", de="5511988887777"))
    assert wa == []
    _post(client, _texto("m2", "Relato"))
    _post(client, _escolha("m3", "p5", _ultima_lista(wa)))
    _post(client, _escolha("m3", "p5", _ultima_lista(wa)))
    assert len(client.get("/pacientes/p5/visitas").json()) == antes + 1


def test_cancelar_e_escolha_sem_relato(client, wa):
    _post(client, _texto("m1", "Relato"))
    lista = _ultima_lista(wa)
    _post(client, _texto("m2", "Cancelar"))
    _post(client, _escolha("m3", "p5", lista))
    assert "Não há relato aguardando" in wa[-1][1]["text"]["body"]


def test_audio_baixado_e_transcrito(client, wa, monkeypatch):
    baixados = []

    def baixar(media_id):
        baixados.append(media_id)
        return b"ogg", "audio/ogg"

    def estruturar(texto, audio, mime, nomes):
        assert (texto, audio, mime) == ("Paciente com tontura.", None, None)
        return ResultadoRelato(texto=texto, estruturado_por="teste", ficha=FichaIA(
            mobilidade="não informado", sintomas=["tontura"], adesao_medicacao="não informado",
            necessidade_relatada="não informado", proximo_acompanhamento="não informado",
            resumo="Tontura. Pendente de revisão profissional.", campos_ausentes=[]))

    monkeypatch.setattr(whatsapp, "baixar_midia", baixar)
    monkeypatch.setattr(whatsapp, "transcrever", lambda audio, mime: ("Paciente com tontura.", 2.0, "teste"))
    monkeypatch.setattr(registro, "estruturar_relato", estruturar)
    _post(client, {"id": "m1", "from": "556199990001", "type": "audio", "audio": {"id": "midia-1", "mime_type": "audio/ogg; codecs=opus"}})
    _post(client, _escolha("m2", "p4", _ultima_lista(wa)))
    assert baixados == ["midia-1"]
    visita = client.get("/pacientes/p4/visitas").json()[0]
    assert visita["canal"] == "whatsapp" and visita["relato_original"] == "Paciente com tontura."
    assert visita["origem_relato"] == "audio" and visita["audio"]["duracao_s"] == 2.0


def test_normalizar_numero_e_config(monkeypatch):
    assert whatsapp.normalizar_numero("+55 (61) 9999-0001") == "5561999990001"
    assert whatsapp.normalizar_numero("556133330001") == "556133330001"
    monkeypatch.setenv("WHATSAPP_ACS", "5561999990001")
    with pytest.raises(RuntimeError):
        whatsapp.acs_cadastrados()


def test_escolha_em_lista_antiga_nao_vale_para_relato_novo(client, wa):
    _post(client, _texto("m1", "Primeiro relato, sem queixas."))
    antiga = _ultima_lista(wa)
    _post(client, _texto("m2", "Segundo relato: febre desde ontem."))
    _post(client, _escolha("m3", "p5", antiga))
    assert "relato anterior" in wa[-1][1]["text"]["body"]
    _post(client, _escolha("m4", "p4", _ultima_lista(wa)))
    assert "febre" in client.get("/pacientes/p4/visitas").json()[0]["relato_original"]


def test_codigo_sem_relato_pendente_nao_vira_relato(client, wa):
    _post(client, _texto("m1", "P5"))
    assert "Não há relato aguardando" in wa[-1][1]["text"]["body"]
    assert all(c.get("type") != "interactive" for _, c in wa)


def test_corpo_grande_recusado_antes_da_assinatura(client, wa):
    r = client.post("/whatsapp/webhook", content=b"x" * (whatsapp.MAX_WEBHOOK_BYTES + 1),
                    headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_tunel_sem_login_so_libera_webhook(client, wa):
    tunel = {"Cf-Connecting-Ip": "203.0.113.9"}
    assert client.get("/fila-ubs", headers=tunel).status_code == 403
    assert client.get("/whatsapp/webhook", headers=tunel,
                      params={"hub.mode": "subscribe", "hub.verify_token": "verifica", "hub.challenge": "1"}).text == "1"
    assert client.get("/fila-ubs").status_code == 200


def test_devolver_nao_sobrescreve_relato_mais_novo():
    c = whatsapp._Conversas()
    antigo = c.guardar(NUMERO, {"texto": "antigo"})
    assert c.retirar(NUMERO) is antigo
    novo = c.guardar(NUMERO, {"texto": "novo"})
    c.devolver(NUMERO, antigo)
    assert c.retirar(NUMERO, antigo["lista"]) is whatsapp.LISTA_ANTIGA
    assert c.retirar(NUMERO, novo["lista"]) is novo


def test_decodifica_audio_com_pyav_atual():
    import io
    import wave

    import ia

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(8000)
        w.writeframes(b"\x00\x10" * 8000)
    amostras = ia._decodificar_audio(buf.getvalue())
    assert abs(len(amostras) - 16000) < 400


def _audio(monkeypatch, transcricao: str) -> dict:
    monkeypatch.setattr(whatsapp, "baixar_midia", lambda media_id: (b"ogg", "audio/ogg"))
    monkeypatch.setattr(whatsapp, "transcrever", lambda audio, mime: (transcricao, 5.0, "teste"))
    return {"id": "a1", "from": "556199990001", "type": "audio", "audio": {"id": "midia-1"}}


def test_audio_com_nome_novo_cadastra_paciente(client, wa, monkeypatch):
    antes = {p["id"] for p in client.get("/pacientes").json()}
    _post(client, _audio(monkeypatch, "Visitei hoje o seu Zé, 70 anos, com tontura. Esqueceu o remédio da pressão."))
    novos = [p for p in client.get("/pacientes").json() if p["id"] not in antes]
    assert len(novos) == 1
    novo = novos[0]
    assert (novo["nome_ficticio"], novo["idade"], novo["grupo"], novo["condicoes"], novo["microarea"]) == (
        "Seu Zé", 70, "cronico", ["hipertensão"], "Cruz das Armas")
    visita = client.get(f"/pacientes/{novo['id']}/visitas").json()[0]
    assert visita["canal"] == "whatsapp" and visita["origem_relato"] == "audio"
    resposta = wa[-1][1]["text"]["body"]
    assert f"Paciente novo cadastrado {novo['id'].upper()}" in resposta and "tontura" not in resposta
    assert all(c.get("type") != "interactive" for _, c in wa)


def test_texto_com_nome_existente_usa_paciente_da_microarea(client, wa):
    total = len(client.get("/pacientes").json())
    _post(client, _texto("m1", "Visitei a Dona Lúcia, está com febre desde ontem."))
    assert len(client.get("/pacientes").json()) == total
    assert "febre" in client.get("/pacientes/p5/visitas").json()[0]["relato_original"]
    assert "Paciente P5." in wa[-1][1]["text"]["body"]


def test_extrair_paciente():
    from ia import extrair_paciente

    d = extrair_paciente("A dona Ana Paula, gestante de 27 anos, está bem.")
    assert (d.nome, d.idade, d.grupo, d.condicoes) == ("Dona Ana Paula", 27, "gestante", ["gestante"])
    assert extrair_paciente("Ele disse que o seu remédio acabou.").nome is None


def test_extrair_paciente_duracao_nao_e_idade():
    from ia import extrair_paciente

    assert extrair_paciente("Seu Zé tem diabetes há 10 anos.").idade is None
    assert extrair_paciente("Seu Zé, 70 anos, tem diabetes faz 10 anos.").idade == 70


def test_extrair_paciente_ignora_negacao():
    from ia import extrair_paciente

    d = extrair_paciente("Dona Rita disse que não está grávida e não tem diabetes.")
    assert d.grupo is None and d.condicoes == []


def test_extrair_paciente_ignora_parente():
    from ia import extrair_paciente

    assert extrair_paciente("Visitei a filha da dona Lúcia, que está com febre.").nome is None


def test_nome_em_outra_ordem_nao_e_o_mesmo_paciente():
    from registro import _mesmo_nome

    assert _mesmo_nome(["maria"], ["maria", "clara"])
    assert _mesmo_nome(["maria", "clara"], ["maria", "clara", "souza"])
    assert not _mesmo_nome(["clara", "maria"], ["maria", "clara"])


def test_limite_de_audios_antes_da_transcricao(client, wa, monkeypatch):
    from seguranca import LimiteRequisicoes

    monkeypatch.setattr(whatsapp, "limite_audio", LimiteRequisicoes(1, 60))
    transcritos = []
    monkeypatch.setattr(whatsapp, "baixar_midia", lambda media_id: (b"ogg", "audio/ogg"))
    monkeypatch.setattr(whatsapp, "transcrever", lambda a, m: transcritos.append(1) or ("Relato sem nome.", 1.0, "teste"))
    for i in range(2):
        _post(client, {"id": f"a{i}", "from": "556199990001", "type": "audio", "audio": {"id": f"m{i}"}})
    assert len(transcritos) == 1 and "Muitos áudios" in wa[-1][1]["text"]["body"]


def test_nome_novo_sem_idade_nao_cadastra(client, wa, monkeypatch):
    total = len(client.get("/pacientes").json())
    _post(client, _audio(monkeypatch, "Visitei a dona Carla, está com febre."))
    assert len(client.get("/pacientes").json()) == total
    assert any("diga também a idade" in c.get("text", {}).get("body", "") for _, c in wa)
    assert wa[-1][1]["type"] == "interactive"


def test_audio_longo_recusado_durante_a_decodificacao(monkeypatch):
    import io
    import wave

    import ia

    monkeypatch.setattr(ia, "MAX_AUDIO_SEGUNDOS", 1)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(8000)
        w.writeframes(b"\x00\x10" * 8000 * 3)
    with pytest.raises(ia.AudioInvalido) as e:
        ia._decodificar_audio(buf.getvalue())
    assert e.value.status_code == 413


def test_extrair_paciente_dois_nomes_e_ambiguo():
    from ia import extrair_paciente

    assert extrair_paciente("A dona Maria disse que o seu João está com febre.").nome is None
    assert extrair_paciente("Seu João está bem. Seu João pediu remédio.").nome == "Seu João"


def test_extrair_paciente_idade_de_outra_pessoa():
    from ia import extrair_paciente

    assert extrair_paciente("Visitei a dona Carla. A filha dela tem 12 anos.").idade is None
    assert extrair_paciente("Visitei o seu Zé, 70 anos, com tontura.").idade == 70


def test_extrair_paciente_negou_ter():
    from ia import extrair_paciente

    d = extrair_paciente("Seu Zé, 70 anos, negou ter diabetes e nunca teve pressão alta.")
    assert d.condicoes == [] and d.grupo is None


def test_primeiro_nome_precisa_bater():
    from registro import _mesmo_nome

    assert not _mesmo_nome(["paula"], ["ana", "paula"])
    assert _mesmo_nome(["ana"], ["ana", "paula"])


def test_falta_de_remedio_mantem_condicao():
    from ia import extrair_paciente

    d = extrair_paciente("Seu Zé, 70 anos, está sem insulina.")
    assert d.condicoes == ["diabetes"] and d.grupo == "cronico"


def test_extrair_paciente_sem_tratamento():
    from ia import extrair_paciente

    d = extrair_paciente("É, eu visitei hoje Enzo Cordeiro, é um homem de 30 anos que está com dor de cabeça.")
    assert (d.nome, d.idade) == ("Enzo Cordeiro", 30)
    assert extrair_paciente("Eu visitei hoje Davi, homem de 50 anos, acamado.").nome == "Davi"
    assert extrair_paciente("O paciente Lucas, 12 anos, tem asma.").nome == "Lucas"
    assert extrair_paciente("Visitei a Dona Lúcia hoje.").nome == "Dona Lúcia"
    assert extrair_paciente("Visitei hoje Ele estava bem.").nome is None


def test_mesmo_nome_com_outra_idade_e_outra_pessoa(client, wa, monkeypatch):
    davi = next(p for p in client.get("/pacientes").json() if p["id"] == "p6")
    antes = {p["id"] for p in client.get("/pacientes").json()}
    _post(client, _audio(monkeypatch, f"Eu visitei hoje Davi, {davi['idade'] + 40} anos, acamado."))
    novos = [p for p in client.get("/pacientes").json() if p["id"] not in antes]
    assert len(novos) == 1 and novos[0]["nome_ficticio"] == "Davi"
    monkeypatch.setattr(whatsapp, "transcrever", lambda a, m: (f"Visitei o Davi, {davi['idade']} anos, com tosse.", 1.0, "t"))
    _post(client, {"id": "a2", "from": "556199990001", "type": "audio", "audio": {"id": "midia-2"}})
    assert "tosse" in client.get("/pacientes/p6/visitas").json()[0]["relato_original"]


def test_codigo_espera_transcricao_em_andamento(client, wa):
    import threading
    import time as t

    whatsapp.conversas.transcricao(NUMERO, iniciou=True)

    def termina():
        t.sleep(0.3)
        whatsapp.conversas.guardar(NUMERO, {"texto": "Relato sem nome, com febre.", "audio": {}})
        whatsapp.conversas.transcricao(NUMERO, iniciou=False)

    threading.Thread(target=termina).start()
    _post(client, _texto("m1", "P4"))
    assert "febre" in client.get("/pacientes/p4/visitas").json()[0]["relato_original"]


def test_sem_doenca_nega_mas_sem_remedio_nao():
    from ia import extrair_paciente

    assert extrair_paciente("Seu Zé, 70 anos, sem diabetes e sem hipertensão.").condicoes == []
    assert extrair_paciente("Seu Zé, 70 anos, está sem insulina.").condicoes == ["diabetes"]


def test_codigo_que_esperou_audio_nao_pega_relato_de_texto(client, wa):
    import threading
    import time as t

    whatsapp.conversas.transcricao(NUMERO, iniciou=True)

    def termina():
        t.sleep(0.3)
        whatsapp.conversas.guardar(NUMERO, {"texto": "Relato digitado, com febre."})
        whatsapp.conversas.transcricao(NUMERO, iniciou=False)

    threading.Thread(target=termina).start()
    _post(client, _texto("m1", "P4"))
    assert all("Relato digitado" not in v["relato_original"] for v in client.get("/pacientes/p4/visitas").json())
    assert "Envie o código de novo" in wa[-1][1]["text"]["body"]


def test_simulador_pede_paciente_e_grava_visita(client, monkeypatch):
    monkeypatch.delenv("WHATSAPP_TOKEN", raising=False)
    microarea = client.get("/pacientes").json()[0]["microarea"]
    r = client.post("/whatsapp/simular", json={"texto": "Visita tranquila, está bem.", "microarea": microarea}).json()
    assert r["pacientes"] and "visita_id" not in r
    pid = r["pacientes"][0]["id"]
    r = client.post("/whatsapp/simular", json={"texto": "Visita tranquila, está bem.", "microarea": microarea, "paciente_id": pid}).json()
    assert client.get(f"/visitas/{r['visita_id']}").json()["canal"] == "whatsapp"
    assert "Visita registrada" in r["respostas"][0]
    assert client.get("/whatsapp/status").json()["configurado"] is False


def test_idade_de_familiar_nao_vai_para_o_paciente():
    from ia import extrair_paciente
    assert extrair_paciente("Visitei Dona Maria e o neto de 8 anos estava lá").idade is None
    assert extrair_paciente("Visitei Dona Maria, 72 anos, e o neto de 8 anos").idade == 72


@pytest.mark.parametrize("trecho", [
    " e o bebê tem 2 anos",
    " e a criança tem 6 anos",
    ". A cuidadora tem diabetes",
    ". A vizinha tem diabetes",
])
def test_dados_de_outra_pessoa_nao_vao_para_o_paciente(trecho):
    from ia import extrair_paciente

    dados = extrair_paciente("Visitei Dona Alice" + trecho)
    assert dados.nome == "Dona Alice"
    assert dados.idade is None
    assert dados.condicoes == []


def test_crianca_nomeada_pode_ser_a_paciente():
    from ia import extrair_paciente

    dados = extrair_paciente("A criança Lucas, 12 anos, tem diabetes.")
    assert dados.nome == "Lucas"
    assert dados.idade == 12
    assert dados.condicoes == ["diabetes"]


def test_aposto_depois_do_nome_descreve_a_paciente():
    from ia import extrair_paciente

    dados = extrair_paciente("Visitei Dona Alice, a avó, 72 anos")
    assert dados.nome == "Dona Alice"
    assert dados.idade == 72
    dados = extrair_paciente("Visitei Dona Alice, a avó, 72 anos, com hipertensão, e a cuidadora tem diabetes.")
    assert dados.condicoes == ["hipertensão"]


def test_parentes_no_plural_depois_do_nome_nao_descrevem_a_paciente():
    from ia import extrair_paciente

    dados = extrair_paciente("Visitei Dona Alice, os netos, 8 e 10 anos, têm diabetes.")
    assert dados.nome == "Dona Alice"
    assert dados.idade is None
    assert dados.condicoes == []


def test_tunel_so_libera_o_webhook(client):
    h = {"cf-connecting-ip": "1.2.3.4"}
    assert client.post("/whatsapp/simular", json={"texto": "x", "microarea": "y"}, headers=h).status_code == 403
    assert client.get("/whatsapp/status", headers=h).status_code == 403


def test_status_token_expirado(client, monkeypatch):
    import whatsapp
    monkeypatch.setenv("WHATSAPP_TOKEN", "t")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "1")
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "s")
    monkeypatch.setattr(whatsapp, "_token_valido", lambda: False)
    r = client.get("/whatsapp/status").json()
    assert r["configurado"] is True and r["token_valido"] is False


def test_mulher_de_45_anos_e_a_paciente():
    from ia import extrair_paciente
    assert extrair_paciente("Visitei Dona Alice, mulher de 45 anos, está bem").idade == 45


def test_whatsapp_nao_registra_no_homonimo_com_um_ano_de_diferenca(client, wa):
    pacientes = client.get("/pacientes").json()
    davi = next(p for p in pacientes if p["id"] == "p6")
    idade = davi["idade"] + 1
    visita_anterior = client.get("/pacientes/p6/visitas").json()
    assert _post(client, _texto("idade", f"Visitei o Davi, {idade} anos, com tosse.")).status_code == 200
    assert client.get("/pacientes").json() == pacientes
    assert client.get("/pacientes/p6/visitas").json() == visita_anterior
    lista = _ultima_lista(wa)
    assert _post(client, _escolha("novo-davi", "novo", lista)).status_code == 200
    cadastrados = [p for p in client.get("/pacientes").json() if p not in pacientes]
    assert [(p["nome_ficticio"], p["idade"]) for p in cadastrados] == [("Davi", idade)]
    assert client.get(f"/pacientes/{cadastrados[0]['id']}/visitas").json()[0]["canal"] == "whatsapp"
    assert client.get("/pacientes/p6/visitas").json() == visita_anterior


def test_whatsapp_confirma_paciente_existente_depois_do_aniversario(client, wa):
    pacientes = client.get("/pacientes").json()
    davi = next(p for p in pacientes if p["id"] == "p6")
    visitas = client.get("/pacientes/p6/visitas").json()
    assert _post(client, _texto("aniversario", f"Visitei o Davi, {davi['idade'] + 1} anos, com tosse.")).status_code == 200
    assert client.get("/pacientes").json() == pacientes
    assert client.get("/pacientes/p6/visitas").json() == visitas
    lista = _ultima_lista(wa)
    linhas = wa[-1][1]["interactive"]["action"]["sections"][0]["rows"]
    assert linhas[0]["id"] == f"{lista}:p6"
    assert any(linha["id"] == f"{lista}:novo" for linha in linhas)
    assert _post(client, _escolha("davi-existente", "p6", lista)).status_code == 200
    assert client.get("/pacientes").json() == pacientes
    atualizadas = client.get("/pacientes/p6/visitas").json()
    assert len(atualizadas) == len(visitas) + 1
    assert atualizadas[0]["canal"] == "whatsapp"


def test_whatsapp_nao_cadastra_doenca_da_mae_na_paciente(client, wa):
    relato = "Visitei Dona Elisa, 45 anos, com hipertensão, e a mãe tem diabetes. A irmã está grávida."
    assert _post(client, _texto("mae", relato)).status_code == 200
    elisa = next(p for p in client.get("/pacientes").json() if p["nome_ficticio"] == "Dona Elisa")
    assert elisa["condicoes"] == ["hipertensão"]
    assert elisa["grupo"] == "cronico"


def test_whatsapp_cadastra_gestacao_quando_mulher_descreve_a_paciente(client, wa):
    relato = "Visitei Dona Alice, uma mulher grávida de 45 anos. A mulher do irmão tem diabetes."
    assert _post(client, _texto("gestante", relato)).status_code == 200
    alice = next(p for p in client.get("/pacientes").json() if p["nome_ficticio"] == "Dona Alice")
    assert alice["idade"] == 45
    assert alice["grupo"] == "gestante"
    assert alice["condicoes"] == ["gestante"]
