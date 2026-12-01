"""Prova de ponta a ponta: todo relato de urgência vai direto ao topo da fila da UBS, por qualquer canal, e a decisão da UBS volta para o ACS."""

import uuid

import pytest

URGENCIAS = [
    "Está com falta de ar desde a madrugada.",
    "Reclamou de dor no peito forte hoje cedo.",
    "Teve uma convulsão ontem à noite.",
    "Ficou com a boca torta e a fala enrolada.",
    "Encontrei a senhora desacordada no quarto.",
    "Desmaiou no banheiro.",
    "Caiu da cama e bateu a cabeça.",
    "Está com sangramento que não para.",
    "Está tossindo com sangue.",
    "Febre alta há dois dias.",
    "Está confusa, não reconhece a filha.",
    "Caso grave, precisa de atenção urgente.",
    "Está com dor muito forte no peito.",
    "Paciente não acorda.",
]


def _topo_da_fila(client, visita_id):
    fila = client.get("/fila-ubs").json()
    v = next(x for x in fila if x["id"] == visita_id)
    assert v["prioridade"] == "revisao_prioritaria"
    assert v["status"] == "pendente"
    assert all(x["prioridade"] == "revisao_prioritaria" for x in fila[: fila.index(v) + 1])
    return v


@pytest.mark.parametrize("relato", URGENCIAS)
def test_urgencia_pelo_app_vai_ao_topo_da_fila(client, relato):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": relato}).json()
    assert v["prioridade"] == "revisao_prioritaria" and v["alertas"]
    _topo_da_fila(client, v["id"])


def test_negacao_nao_vira_urgencia(client):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": "Sem falta de ar, sem dor no peito, não desmaiou."}).json()
    assert v["prioridade"] != "revisao_prioritaria"


def test_urgencia_offline_reenviada_nao_duplica(client):
    id_local = str(uuid.uuid4())
    corpo = {"paciente_id": "p9", "relato_texto": "Dor no peito e falta de ar.", "id_local": id_local}
    a = client.post("/visitas", data=corpo).json()
    b = client.post("/visitas", data=corpo).json()
    assert a["id"] == b["id"]
    assert sum(1 for x in client.get("/pacientes/p9/visitas").json() if x.get("id_local") == id_local) == 1
    _topo_da_fila(client, a["id"])


def test_urgencia_pelo_whatsapp_vai_ao_topo_da_fila(client):
    r = client.post("/whatsapp/simular", json={"texto": "Seu Raimundo está com falta de ar e dor no peito.", "microarea": "Tambaú", "paciente_id": "p9"}).json()
    v = _topo_da_fila(client, r["visita_id"])
    assert v["canal"] == "whatsapp"


def test_decisao_da_ubs_volta_para_o_acs(client):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": "Reclamou de dor no peito forte."}).json()
    decisao = {
        "revisor": "Enf. Carla", "status": "encaminhado", "prioridade_final": "revisao_prioritaria",
        "conduta": "Equipe vai à casa hoje; se piorar, ligar 192.", "tarefas_acs": ["Voltar amanhã e conferir a pressão"],
    }
    assert client.patch(f"/visitas/{v['id']}/validacao", json=decisao).status_code == 200

    dia = client.get("/meu-dia", params={"microarea": "Tambaú"}).json()
    resposta = next(r for r in dia["respostas"] if r["visita_id"] == v["id"])
    assert resposta["conduta"] == decisao["conduta"] and resposta["status"] == "encaminhado"
    item = next(i for i in dia["roteiro"] if i["paciente_id"] == "p9")
    assert item["tipo"] == "pedido_ubs" and any("conferir a pressão" in m for m in item["motivos"])
    assert any(t["descricao"] == "Voltar amanhã e conferir a pressão" for t in client.get("/pacientes/p9/tarefas").json())
    assert client.get(f"/visitas/{v['id']}").json()["historico_revisao"][-1]["revisor"] == "Enf. Carla"


@pytest.mark.parametrize("prefixo", [
    "Sinais de alerta da gestação (resposta): nega tudo.",
    "Equilíbrio ao andar (resposta): anda bem.",
    "Sinais de alerta do coração (resposta): nada a relatar.",
])
def test_atalhos_do_roteiro_nao_geram_alerta(client, prefixo):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": prefixo}).json()
    assert v["prioridade"] != "revisao_prioritaria"


def _envio(client, visita_id):
    dia = client.get("/meu-dia", params={"microarea": "Tambaú"}).json()
    return next(e for e in dia["envios"] if e["visita_id"] == visita_id)


def test_recibo_enviada_recebida_decidida_ciente(client):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": "Está com falta de ar."}).json()
    e = _envio(client, v["id"])
    assert e["etapa"] == "enviada" and e["protocolo"] and e["minutos_sem_confirmacao"] == 0 and not e["alerta_sem_confirmacao"]
    assert client.post(f"/visitas/{v['id']}/ciente").status_code == 409

    r = client.post(f"/visitas/{v['id']}/recebimento").json()
    assert r["confirmada_ubs_em"] and r["confirmada_ubs_por"]
    assert _envio(client, v["id"])["etapa"] == "recebida"

    decisao = {"revisor": "Enf. Carla", "status": "revisado", "prioridade_final": "revisao_prioritaria", "conduta": "Equipe vai hoje."}
    client.patch(f"/visitas/{v['id']}/validacao", json=decisao)
    assert _envio(client, v["id"])["etapa"] == "decidida"
    assert client.post(f"/visitas/{v['id']}/ciente").status_code == 200
    assert _envio(client, v["id"])["etapa"] == "ciente"


def test_urgencia_sem_confirmacao_gera_aviso(client):
    from main import load_db, save_db
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": "Teve uma convulsão."}).json()
    db = load_db()
    for x in db["visitas"]:
        if x["id"] == v["id"]:
            x["recebida_em"] = "2020-01-01T08:00:00"
    save_db(db)
    assert _envio(client, v["id"])["alerta_sem_confirmacao"] is True


def test_decisao_confirma_recebimento(client):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": "Desmaiou no banheiro."}).json()
    decisao = {"revisor": "Enf. Carla", "status": "revisado", "prioridade_final": "atencao", "conduta": "Retorno amanhã."}
    r = client.patch(f"/visitas/{v['id']}/validacao", json=decisao).json()
    assert r["confirmada_ubs_por"] == "Enf. Carla"


@pytest.mark.parametrize("relato", ["Dor lombar sem dor no peito.", "Paciente não acorda mais cedo como antes.", "Não acorda mais à noite para ir ao banheiro.", "Não acorda mais para urinar e dorme a noite toda.", "Pressão alta, não reage ao tratamento.", "Não responde quando a equipe chama pelo WhatsApp.", "Não responde quando chamamos no portão.", "Paciente não responde a chamadas no celular.", "Paciente não responde quando chamo na porta do apartamento.", "Não responde aos chamados pelo telefone.", "Paciente não responde ao toque do interfone."])
def test_negacoes_e_sono_nao_viram_urgencia(client, relato):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": relato}).json()
    assert v["prioridade"] != "revisao_prioritaria"


def test_ciente_exige_a_decisao_lida(client):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": "Desmaiou ontem."}).json()
    decisao = {"revisor": "Enf. Carla", "status": "revisado", "prioridade_final": "atencao", "conduta": "Retorno amanhã."}
    r = client.patch(f"/visitas/{v['id']}/validacao", json=decisao).json()
    assert client.post(f"/visitas/{v['id']}/ciente", params={"decidida_em": "2000-01-01T00:00:00"}).status_code == 409
    assert client.post(f"/visitas/{v['id']}/ciente", params={"decidida_em": r["historico_revisao"][-1]["data"]}).status_code == 200


@pytest.mark.parametrize("relato", ["Está com dor sem parar no peito desde cedo.", "Não acorda mais mesmo quando a família chama.", "O paciente não acorda mais pra nada.", "Paciente não acorda mais e não reage aos estímulos.", "Idosa não reage quando chamam.", "Não reage ao toque.", "Não reage quando a filha chama.", "Não responde quando chama.", "Não acorda quando chamamos da porta do quarto.", "Não responde direito à voz nem ao toque.", "Não responde aos chamados da filha.", "Não reage ao toque nem ao telefone tocando ao lado."])
def test_urgencias_com_sem_parar_e_nao_acorda_mais(client, relato):
    v = client.post("/visitas", data={"paciente_id": "p9", "relato_texto": relato}).json()
    assert v["prioridade"] == "revisao_prioritaria"
