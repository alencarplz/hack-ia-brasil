from decisoes import sugerir_decisoes
from ia import estruturar_local
from schemas import Paciente, VisitaRegistro
from sinais import calcular_prioridade, detectar_sinais
from storage import load_db

PACIENTE = Paciente(**load_db()["pacientes"][0])


def _visita(relato: str) -> VisitaRegistro:
    ficha = estruturar_local(relato)
    alertas = detectar_sinais(relato, ficha, PACIENTE)
    return VisitaRegistro(id="v", paciente_id=PACIENTE.id, data="2026-11-28T10:00:00", relato_original=relato,
                          ficha=ficha, alertas=alertas, prioridade=calcular_prioridade(alertas))


def test_sinal_grave_vem_primeiro_com_prazo_hoje():
    d = sugerir_decisoes(_visita("Ela caiu ontem e está com tontura. Esqueceu o remédio da pressão."), PACIENTE)
    assert d[0].prazo == "Hoje" and "Avaliar" in d[0].acao
    acoes = " ".join(s.acao for s in d)
    assert "medicação" in acoes and "visita domiciliar" in acoes
    assert all(len(s.tarefa_acs) <= 200 for s in d)


def test_medidas_e_social_geram_passos():
    d = sugerir_decisoes(_visita("A pressão estava 16 por 10. A glicemia deu 250. A família está passando fome."), PACIENTE)
    acoes = " ".join(s.acao for s in d)
    assert "pressão" in acoes and "glicemia" in acoes and "CRAS" in acoes


def test_sem_sinais_mantem_rotina():
    d = sugerir_decisoes(_visita("Visita tranquila, tudo bem."), PACIENTE)
    assert [s.acao for s in d] == ["Manter o acompanhamento de rotina"]


def test_api_devolve_decisoes(client):
    pid = client.get("/pacientes").json()[0]["id"]
    v = client.post("/visitas", data={"paciente_id": pid, "relato_texto": "Caiu ontem e está com tontura."}).json()
    assert v["decisoes_sugeridas"][0]["prazo"] == "Hoje"
    assert client.get(f"/visitas/{v['id']}").json()["decisoes_sugeridas"]


def test_sintomas_e_necessidades_da_ficha():
    d = sugerir_decisoes(_visita("Está com febre e dor de cabeça. Falta de recursos para comprar os medicamentos."), PACIENTE)
    acoes = " ".join(s.acao for s in d)
    assert "sintomas" in acoes and "farmácia" in acoes and "CRAS" in acoes


def test_pressao_com_barra_espacada_e_segunda_medida_alterada():
    from ia import _outras_informacoes, _clausulas
    info = _outras_informacoes(_clausulas("Pressão 160 / 100 hoje"))
    assert any("160 por 100" in i for i in info)
    from decisoes import _medida
    itens = ["Pressão arterial referida: 120 por 80 (a)", "Pressão arterial referida: 170 por 100 (b)"]
    m = _medida(itens, r"Pressão arterial referida: (\d+) por (\d+)", lambda m: int(m[1]) >= 140)
    assert m and m[1] == "170"
