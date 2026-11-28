from comparacao import comparar_visitas
from schemas import VisitaRegistro
from storage import load_db

VISITAS = {v["id"]: VisitaRegistro(**v) for v in load_db()["visitas"]}


def test_dona_maria_novo_sintoma_e_mudanca_adesao():
    comp, alertas = comparar_visitas(VISITAS["v-p1-2"].ficha, VISITAS["v-p1-1"])
    assert comp.visita_anterior_id == "v-p1-1"
    assert "Novo sintoma: tontura desde ontem" in comp.diferencas
    assert any(d.startswith("Mudança na adesão") for d in comp.diferencas)
    assert [a.motivo for a in alertas] == ["novo sintoma + mudança relatada na adesão"]
    assert alertas[0].categoria == "revisao_prioritaria"


def test_sem_historico():
    assert comparar_visitas(VISITAS["v-p3-1"].ficha, None) == (None, [])


def test_nao_informado_nao_conta_como_mudanca():
    atual = VISITAS["v-p1-1"].ficha.model_copy(update={"adesao_medicacao": "não informado"})
    comp, alertas = comparar_visitas(atual, VISITAS["v-p1-1"])
    assert comp.diferencas == []
    assert alertas == []


def test_sintomas_nao_informados_nao_viram_ausentes():
    anterior = VISITAS["v-p1-2"]
    atual = anterior.ficha.model_copy(update={"sintomas": []})
    comp, _ = comparar_visitas(atual, anterior)
    assert not any(d.startswith("Sintoma ausente") for d in comp.diferencas)
