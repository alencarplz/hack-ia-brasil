from datetime import datetime

from acs import meu_dia
from tests.test_territorio import HOJE, _dados


def test_meu_dia_poe_pedido_da_ubs_no_topo_e_so_da_microarea():
    pacientes, visitas, tarefas = _dados()
    dia = meu_dia(pacientes, visitas, tarefas, "Bairro dos Estados", HOJE)
    assert dia.roteiro[0].paciente_id == "p1" and dia.roteiro[0].tipo == "pedido_ubs"
    assert any("curativo" in m for m in dia.roteiro[0].motivos)
    assert sum("curativo" in m for m in dia.roteiro[0].motivos) == 1
    microareas = {p.id: p.microarea for p in pacientes}
    assert all(microareas[i.paciente_id] == "Bairro dos Estados" for i in dia.roteiro)
    assert dia.numeros.pedidos_abertos == 1


def test_meu_dia_mostra_resposta_da_ubs():
    pacientes, visitas, tarefas = _dados()
    dia = meu_dia(pacientes, visitas, tarefas, "Mangabeira", HOJE)
    assert [r.visita_id for r in dia.respostas] == ["v-p7-1"]
    assert dia.respostas[0].conduta


def test_meu_dia_microarea_vazia():
    dia = meu_dia([], [], [], "Torre", datetime(2026, 11, 28))
    assert dia.roteiro == [] and dia.numeros.pessoas == 0


def test_endpoint_meu_dia(client):
    assert client.get("/meu-dia").status_code == 422
    r = client.get("/meu-dia", params={"microarea": "Mangabeira"})
    assert r.status_code == 200 and r.json()["microarea"] == "Mangabeira"
