from datetime import datetime

from acs import ItemRoteiro, agendar

HOJE = datetime(2026, 11, 30, 7, 0)


def _item(pid, gravidade="acompanhamento", tipo="busca_ativa", endereco=None):
    return ItemRoteiro(paciente_id=pid, nome_ficticio=pid, idade=60, grupo="cronico", endereco=endereco, tipo=tipo,
                       gravidade=gravidade, motivos=["x"], dias_sem_visita=None, ultima_visita_id=None)


def test_agenda_comeca_as_8_e_respeita_prioridade():
    itens = [_item("pedido", "atencao", "pedido_ubs"), _item("busca")]
    agenda, fim, sobra = agendar(itens, HOJE)
    assert [(i.paciente_id, i.horario) for i in agenda] == [("pedido", "08:00"), ("busca", "08:40")]
    assert fim == "09:00" and sobra == 0


def test_mesma_rua_fica_junta_dentro_da_faixa():
    itens = [_item("a", endereco="Rua A, 1"), _item("b", endereco="Rua B, 2"), _item("c", endereco="Rua A, 9")]
    agenda, _, _ = agendar(itens, HOJE)
    assert [i.paciente_id for i in agenda] == ["a", "c", "b"]
    assert agenda[1].horario == "08:23"


def test_o_que_nao_cabe_no_turno_fica_para_amanha():
    itens = [_item(f"p{i}", "revisao_prioritaria") for i in range(8)]
    agenda, fim, sobra = agendar(itens, HOJE)
    assert sobra == 3 and fim == "12:00"
    assert all(i.horario is None for i in agenda[5:])


def test_roteiros_cruza_microarea_com_acs(client, monkeypatch):
    client.post("/cadastro", json={"nome": "Ana ACS", "login": "ana", "papel": "acs", "microarea": "Torre", "senha": "senha-forte-1"})
    assert client.get("/roteiros").status_code == 403
    monkeypatch.setenv("CODIGO_CADASTRO_UBS", "equipe-9")
    client.post("/cadastro", json={"nome": "Enf. Bia", "login": "bia", "papel": "ubs", "senha": "senha-forte-1", "codigo": "equipe-9"})
    torre = next(d for d in client.get("/roteiros").json() if d["microarea"] == "Torre")
    assert torre["acs"] == ["Ana ACS"] and torre["inicio"] == "08:00"
