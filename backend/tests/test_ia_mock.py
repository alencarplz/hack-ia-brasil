from ia import anonimizar, estruturar_relato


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
