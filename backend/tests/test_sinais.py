from schemas import FichaIA, Paciente, VisitaRegistro
from sinais import calcular_prioridade, detectar_sinais
from storage import load_db

DB = load_db()
PACIENTES = {p["id"]: Paciente(**p) for p in DB["pacientes"]}
VISITAS = {v["id"]: VisitaRegistro(**v) for v in DB["visitas"]}


def _prioridade(visita_id: str) -> str:
    v = VISITAS[visita_id]
    return calcular_prioridade(detectar_sinais(v.relato_original, v.ficha, PACIENTES[v.paciente_id]))


def test_tres_casos_em_niveis_diferentes():
    assert _prioridade("v-p1-2") == "revisao_prioritaria"
    assert _prioridade("v-p2-1") == "atencao"
    assert _prioridade("v-p3-1") == "acompanhamento"


def test_alerta_traz_trecho_do_relato():
    v = VISITAS["v-p1-2"]
    alertas = detectar_sinais(v.relato_original, v.ficha, PACIENTES["p1"])
    assert all(a.trecho in v.relato_original for a in alertas)
    motivos = {a.motivo for a in alertas}
    assert "pessoa acamada + dificuldade com insumo" in motivos
    assert "relato de dificuldade com medicação" in motivos


def test_gestante_com_sinal():
    ficha = VISITAS["v-p3-1"].ficha
    alertas = detectar_sinais("Ana relata dor de cabeça forte e inchaço nas pernas.", ficha, PACIENTES["p3"])
    assert calcular_prioridade(alertas) == "revisao_prioritaria"


def test_relato_vazio():
    ficha = FichaIA(mobilidade="", sintomas=[], adesao_medicacao="", necessidade_relatada="", proximo_acompanhamento="", resumo="", campos_ausentes=[])
    alertas = detectar_sinais("", ficha, PACIENTES["p2"])
    assert alertas == []
    assert calcular_prioridade(alertas) == "acompanhamento"


def test_negacao_de_febre_nao_apaga_falta_de_ar_afirmada():
    ficha = VISITAS["v-p2-1"].ficha
    alertas = detectar_sinais("Está sem febre e sente falta de ar.", ficha, PACIENTES["p2"])
    assert [a.motivo for a in alertas] == ["relato de falta de ar"]
    assert calcular_prioridade(alertas) == "revisao_prioritaria"
    assert not detectar_sinais("Não sente febre e falta de ar.", ficha, PACIENTES["p2"])


def test_sem_o_remedio():
    ficha = VISITAS["v-p2-1"].ficha
    alertas = detectar_sinais("Continua sem o remédio da diabetes.", ficha, PACIENTES["p2"])
    assert [a.motivo for a in alertas] == ["relato de dificuldade com medicação"]


def test_negacao_nao_gera_alerta():
    ficha = VISITAS["v-p2-1"].ficha
    assert detectar_sinais("Nega falta de ar. Sem tontura e não tem dor.", ficha, PACIENTES["p2"]) == []


def test_tonto_masculino():
    ficha = VISITAS["v-p2-1"].ficha
    assert calcular_prioridade(detectar_sinais("Ficou tonto hoje.", ficha, PACIENTES["p2"])) == "revisao_prioritaria"


def test_negacao_nao_atravessa_mas():
    ficha = VISITAS["v-p2-1"].ficha
    motivos = [a.motivo for a in detectar_sinais("Nega tontura mas teve falta de ar hoje.", ficha, PACIENTES["p2"])]
    assert motivos == ["relato de falta de ar"]


def test_tontas_plural():
    ficha = VISITAS["v-p2-1"].ficha
    assert calcular_prioridade(detectar_sinais("Ficamos tontas ao levantar.", ficha, PACIENTES["p2"])) == "revisao_prioritaria"


def test_necessidade_negada_nao_gera_alerta():
    ficha = VISITAS["v-p2-1"].ficha
    for relato in ["Não precisa de curativo.", "Não esquece o remédio.", "Nega dificuldade com a medicação."]:
        assert detectar_sinais(relato, ficha, PACIENTES["p3"]) == [], relato
    assert detectar_sinais("Está sem o remédio.", ficha, PACIENTES["p3"])


def test_caso_grave_com_respiracao_e_tosse_com_sangue_e_prioritario():
    from ia import ficha_falha
    from schemas import Paciente
    from sinais import calcular_prioridade, detectar_sinais

    p = Paciente(id="px", nome_ficticio="Jubileu", idade=65, grupo="idoso_acamado", microarea="Cruz das Armas")
    relato = ("Ele está com atosse, com sangue, ele está com muito problema de respiração e precisa tomar "
              "nebulização urgentemente. O caso dele é absurdamente grave, ele está acamado.")
    alertas = detectar_sinais(relato, ficha_falha(), p)
    motivos = {a.motivo for a in alertas}
    assert {"relato de falta de ar", "relato de tosse com sangue", "ACS relata caso grave/urgente"} <= motivos
    assert calcular_prioridade(alertas) == "revisao_prioritaria"


def _alertas(relato):
    from ia import ficha_falha
    from schemas import Paciente
    from sinais import detectar_sinais

    p = Paciente(id="px", nome_ficticio="X", idade=40, grupo="geral", microarea="Cruz das Armas")
    return {a.motivo for a in detectar_sinais(relato, ficha_falha(), p)}


def test_tosse_com_sangue_variantes():
    assert "relato de tosse com sangue" in _alertas("Está tossindo com sangue.")
    assert "relato de tosse com sangue" not in _alertas("Tem tosse e sangue nas fezes.")


def test_negacao_anterior_nao_apaga_padrao_negativo():
    assert "relato de falta de ar" in _alertas("Está sem febre e não consegue respirar.")


def test_nao_e_grave_e_nao_esta_tossindo():
    assert "ACS relata caso grave/urgente" not in _alertas("Não é grave, só um resfriado.")
    assert "relato de tosse" not in _alertas("Não está tossindo.")


def test_sangue_no_catarro():
    assert "relato de tosse com sangue" in _alertas("Tem tosse e sangue no catarro.")


def test_nao_ha_sangue_no_catarro():
    assert "relato de tosse com sangue" not in _alertas("Tem tosse, mas não há sangue no catarro.")


def test_nao_esta_bem_nao_nega_queda_seguinte():
    from sinais import detectar_sinais
    from schemas import FichaIA
    ficha = FichaIA(mobilidade="", sintomas=[], adesao_medicacao="", necessidade_relatada="", proximo_acompanhamento="", resumo="", campos_ausentes=[])
    alertas = detectar_sinais("Não está bem e caiu ontem.", ficha, PACIENTES["p2"])
    assert any("queda" in a.motivo for a in alertas)


def test_nao_esta_bem_e_nem_caiu():
    ficha = FichaIA(mobilidade="", sintomas=[], adesao_medicacao="", necessidade_relatada="", proximo_acompanhamento="", resumo="", campos_ausentes=[])
    alertas = detectar_sinais("Ela não está bem e nem caiu.", ficha, PACIENTES["p2"])
    assert not any("queda" in a.motivo for a in alertas)


def _motivos(relato):
    from ia import estruturar_local
    from schemas import Paciente
    p = Paciente(id="x", nome_ficticio="X", idade=60, grupo="geral", condicoes=[], microarea="Mangabeira")
    return {a.motivo for a in detectar_sinais(relato, estruturar_local(relato), p)}


def test_nem_nega_so_a_palavra_seguinte():
    assert "relato de queda" in _motivos("Não comeu nem bebeu e caiu ontem.")


def test_insulina_acabou_de_chegar_nao_e_falta():
    assert "relato de dificuldade com medicação" not in _motivos("A insulina acabou de chegar.")


def test_isolada_por_gripe_nao_e_sofrimento():
    assert "relato de sofrimento emocional" not in _motivos("Paciente está isolada por causa da gripe.")
    assert "relato de sofrimento emocional" in _motivos("Anda isolada, não sai de casa.")


def test_nem_esta_com_nega_e_remedio_acabou_de_novo_e_falta():
    assert "relato de falta de ar" not in _motivos("Paciente está bem, nem está com falta de ar.")
    assert "relato de dificuldade com medicação" in _motivos("O remédio acabou de novo.")
