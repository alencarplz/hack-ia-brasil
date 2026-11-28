from ia import anonimizar, estruturar_local, estruturar_relato


def test_anonimizar():
    t = anonimizar("CPF 123.456.789-09, Rua das Flores, 45, tel (81) 99876-5432")
    assert "123.456" not in t and "Flores" not in t and "99876" not in t


def test_mock_estrutura_dona_maria(monkeypatch):
    monkeypatch.setenv("IA_MOCK", "1")
    relato = "Visitei uma senhora acamada. Está com tontura desde ontem, disse que esqueceu alguns remédios e a família relata dificuldade para conseguir o curativo."
    r = estruturar_relato(relato, None, None)
    transcricao, ficha = r.texto, r.ficha
    assert transcricao == relato
    assert ficha.mobilidade == "Acamado(a), conforme relato"
    assert ficha.sintomas == ["tontura desde ontem"]
    assert "esqueceu" in ficha.adesao_medicacao
    assert "curativo" in ficha.necessidade_relatada
    assert ficha.campos_ausentes == ["proximo_acompanhamento"]


def test_anonimizar_cns_com_espacos():
    assert "0010" not in anonimizar("CNS 898 0010 0000 0003, acamada.")


def test_anonimizar_endereco_preserva_queixa():
    texto = anonimizar("Mora na Rua das Flores 12 e tem tontura ao levantar.")
    assert "Flores" not in texto and "tontura ao levantar" in texto


def test_anonimizar_endereco_numerico():
    texto = anonimizar("Mora na Rua 25 de Março, 12, com febre.")
    assert "Março" not in texto and "12" not in texto and "febre" in texto


def test_anonimizar_endereco_esquina_e_sintoma():
    assert anonimizar("Na Rua 25 de Março sentiu tontura.") == "Na [ENDEREÇO REMOVIDO] sentiu tontura."
    assert anonimizar("Esquina da Rua 7 com a Av. Brasil, 30.") == "Esquina da [ENDEREÇO REMOVIDO] com a [ENDEREÇO REMOVIDO]."


def test_regras_locais_respeitam_negacao_e_separam_sintomas():
    from ia import estruturar_local as e

    assert e("Relatou febre com dor de cabeça.").sintomas == ["febre", "dor de cabeça"]
    assert e("Sem febre e vômitos.").sintomas == []
    assert e("Sem febre e com tosse.").sintomas == ["tosse"]
    assert e("Não esqueceu de tomar o remédio.").adesao_medicacao.startswith("Uso referido como regular")
    assert e("Não usa cadeira de rodas.").mobilidade == "não informado"
    assert e("Tem comida em casa.").necessidade_relatada == "não informado"
    assert e("Estão sem comida em casa.").necessidade_relatada.startswith("Alimentação")
    assert e("A cuidadora disse que ela tem tontura.").necessidade_relatada == "não informado"


def test_comparacao_ignora_redacao_diferente_da_mesma_adesao():
    from comparacao import comparar_visitas
    from ia import estruturar_local as e
    from schemas import VisitaRegistro

    antes = e("Esqueceu o remédio de pressão.")
    anterior = VisitaRegistro(id="v0", paciente_id="p1", data="2026-11-01T10:00", relato_original="x", ficha=antes,
                              alertas=[], prioridade="atencao", comparacao=None, status="revisado", historico_revisao=[])
    comp, alertas = comparar_visitas(e("Está com tosse. Esqueceu a losartana de novo."), anterior)
    assert [a.categoria for a in alertas] == ["atencao"]
    assert not any("adesão" in d for d in comp.diferencas)


def test_comparacao_detecta_troca_do_remedio_esquecido():
    from comparacao import comparar_visitas
    from ia import estruturar_local as e
    from schemas import VisitaRegistro

    anterior = VisitaRegistro(id="v0", paciente_id="p1", data="2026-11-01T10:00", relato_original="x", ficha=e("Esqueceu a losartana."),
                              alertas=[], prioridade="atencao", comparacao=None, status="revisado", historico_revisao=[])
    _, alertas = comparar_visitas(e("Está com tosse. Esqueceu a insulina."), anterior)
    assert [a.categoria for a in alertas] == ["revisao_prioritaria"]


def test_regras_locais_reconhecem_falta_de_comida_e_cuidador():
    from ia import estruturar_local as e

    assert e("Está faltando comida em casa.").necessidade_relatada.startswith("Alimentação")
    assert e("Precisa de uma cuidadora.").necessidade_relatada.startswith("Apoio de cuidador")


def test_regras_locais_dependencia_de_bengala():
    from ia import estruturar_local as e

    assert e("Sem a bengala não consegue andar.").mobilidade.startswith("Depende de apoio")
    assert e("Não usa bengala.").mobilidade == "não informado"


def test_regras_locais_necessidade_negada():
    from ia import estruturar_local as e

    assert e("Não está faltando comida.").necessidade_relatada == "não informado"
    assert e("Não precisa de uma cuidadora.").necessidade_relatada == "não informado"
    assert e("Não precisa de curativo.").necessidade_relatada == "não informado"
    assert e("Não tinha curativo no posto.").necessidade_relatada.startswith("Material para curativo")


def test_regras_locais_varios_auxilios_na_mesma_oracao():
    from ia import estruturar_local as e

    m = e("Usa cadeira de rodas na rua e sem a bengala não consegue andar em casa.").mobilidade
    assert "cadeira de rodas" in m and "Depende de apoio" in m
    assert e("Sem a bengala não consegue andar.").mobilidade.count(";") == 0


def test_regras_locais_necessidade_negada_com_palavras_no_meio():
    from ia import estruturar_local as e

    assert e("Não precisa de material para curativo.").necessidade_relatada == "não informado"
    assert e("Não está sem comida.").necessidade_relatada == "não informado"
    assert e("Não tem transporte para a UBS.").necessidade_relatada.startswith("Transporte")


def test_regras_locais_mobilidade_sem_contradicao():
    from ia import estruturar_local as e

    assert e("Caminha com bengala.").mobilidade == "Deambula com apoio (bengala/andador), conforme relato"
    assert e("Sem a bengala não consegue andar.").mobilidade == "Depende de apoio (bengala/andador) para deambular, conforme relato"
    assert e("Anda sozinha pela casa.").mobilidade == "Deambula sem auxílio, conforme relato"


def test_regras_locais_fome():
    from ia import estruturar_local as e

    assert e("Não tem fome desde ontem.").necessidade_relatada == "não informado"
    assert e("A família está passando fome.").necessidade_relatada.startswith("Alimentação")


def test_passando_muita_fome_vira_necessidade():
    assert "Alimentação" in estruturar_local("A família está passando muita fome.").necessidade_relatada
    assert "Alimentação" not in estruturar_local("Não tem muita fome.").necessidade_relatada


def test_outras_informacoes_do_relato_falado():
    f = estruturar_local(
        "A pressão estava 16 por 10 e a glicemia deu 250. Teve febre de 38,5 graus. Não fuma, mas bebe todo dia. "
        "Mora sozinha. A casa tem muito mofo. A vacina da gripe está atrasada. Tem diabetes há 10 anos."
    )
    info = "\n".join(f.informacoes_adicionais)
    for esperado in ("Pressão arterial referida: 16 por 10", "Glicemia referida: 250 mg/dL", "Temperatura referida: 38,5 °C",
                     "Cigarro: “Não fuma”", "Álcool: “bebe todo dia”", "Com quem mora e quem cuida: “Mora sozinha”",
                     "Condições da casa", "Vacinação"):
        assert esperado in info
    assert "Glicemia referida: 10" not in info
    assert any("38,5" in s for s in f.sintomas)
    assert "Outras informações:" in f.resumo


def test_fome_negada_nao_vira_necessidade():
    assert "Alimentação" not in estruturar_local("Nega estar passando muita fome.").necessidade_relatada


def test_medidas_ignoram_datas_e_leem_decimais():
    info = "\n".join(estruturar_local(
        "A pressão medida em 18/11 estava boa. A glicemia do dia 15 ainda não saiu. O bebê nasceu com 3,25 kg. Teve 38,5 °C ontem."
    ).informacoes_adicionais)
    assert "18 por 11" not in info and "15 mg/dL" not in info
    assert "Peso referido: 3,25 kg" in info and "25 kg" not in info.replace("3,25 kg", "")
    assert "Temperatura referida: 38,5 °C" in info


def test_outras_informacoes_longas_cabem_na_edicao():
    from schemas import VisitaEdicao

    relato = ". ".join(f"A vacina número {i} da criança ficou atrasada desde o mês passado no posto" for i in range(30))
    info = estruturar_local(relato).informacoes_adicionais
    VisitaEdicao(relato="x", mobilidade="", sintomas=[], adesao_medicacao="", necessidade_relatada="",
                 proximo_acompanhamento="", resumo="", informacoes_adicionais=info)


def test_medidas_com_em_continuam_valendo():
    info = "\n".join(estruturar_local(
        "A glicemia em 120 mg/dL. A pressão em 12 por 8. A temperatura ficou em 38 graus."
    ).informacoes_adicionais)
    assert "Glicemia referida: 120" in info and "Pressão arterial referida: 12 por 8" in info and "Temperatura referida: 38 °C" in info


def test_nega_ter_fraldas_e_falta():
    assert "Fraldas" in estruturar_local("Nega ter fraldas em casa.").necessidade_relatada


def test_glicemia_com_data_nao_vira_medida():
    assert not any("Glicemia" in i for i in estruturar_local("A glicemia em 18/11 ficou para depois.").informacoes_adicionais)
    assert not any("Glicemia" in i for i in estruturar_local("Glicemia em 18 / 11 ficou para depois.").informacoes_adicionais)
    assert any("Pressão arterial referida: 12 por 8" in i for i in estruturar_local("Pressão em 12 por 8 hoje.").informacoes_adicionais)


def test_nega_ter_dificuldade_financeira_nao_vira_necessidade():
    assert "financeira" not in estruturar_local("Nega ter dificuldade financeira.").necessidade_relatada


def test_nega_ter_material_e_peso_com_altura():
    assert "Material" in estruturar_local("Nega ter material para curativo.").necessidade_relatada
    assert any("Peso referido: 72 kg" in i for i in estruturar_local("Peso 72 kg / 1,70 m.").informacoes_adicionais)


def test_idade_da_filha_nao_vai_para_a_mae():
    from ia import extrair_paciente
    assert extrair_paciente("Visitei Dona Lúcia, mãe de menina de 12 anos, está bem").idade is None


def test_idade_depois_de_mae_de_dois_filhos_e_da_paciente():
    from ia import extrair_paciente
    assert extrair_paciente("Visitei Dona Lúcia, mãe de dois filhos, 45 anos, está bem").idade == 45
