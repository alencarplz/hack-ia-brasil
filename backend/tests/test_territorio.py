import json
from pathlib import Path
from datetime import datetime

from schemas import FichaIA, Paciente, RevisaoLog, Tarefa, VisitaRegistro
from sinais import detectar_sinais
from territorio import busca_ativa, radar

HOJE = datetime(2026, 11, 28, 12, 0)


def _dados():
    db = json.loads((Path(__file__).parent.parent / "data" / "db.json").read_text(encoding="utf-8"))
    return (
        [Paciente(**p) for p in db["pacientes"]],
        [VisitaRegistro(**v) for v in db["visitas"]],
        [Tarefa(**t) for t in db["tarefas"]],
    )


def test_radar_detecta_febre_em_tres_casas_da_mesma_microarea():
    pacientes, visitas, _ = _dados()
    areas = {r.microarea: r for r in radar(pacientes, visitas, HOJE)}
    sinais = {s.motivo: s for s in areas["Cruz das Armas"].sinais_coletivos}
    assert sinais["relato de febre"].casas == 3
    assert areas["Mangabeira"].sinais_coletivos == [] and areas["Bairro dos Estados"].sinais_coletivos == []
    assert radar(pacientes, visitas, HOJE)[0].microarea == "Cruz das Armas"


def test_radar_ignora_casos_fora_da_janela():
    pacientes, visitas, _ = _dados()
    areas = {r.microarea: r for r in radar(pacientes, visitas, datetime(2026, 12, 20))}
    assert areas["Cruz das Armas"].sinais_coletivos == []


def test_busca_ativa_pega_atraso_e_pedido_aberto():
    pacientes, visitas, tarefas = _dados()
    itens = {i.paciente_id: i for i in busca_ativa(pacientes, visitas, tarefas, HOJE)}
    assert itens["p7"].dias_sem_visita == 44 and "pede retorno em até 30 dias" in itens["p7"].motivos[0]
    assert any("Levar material de curativo" in m for m in itens["p1"].motivos)
    assert "p3" not in itens
    ordem = [i.paciente_id for i in busca_ativa(pacientes, visitas, tarefas, HOJE)]
    assert ordem.index("p7") < ordem.index("p1")


def test_busca_ativa_prioritario_sem_retorno_e_encaminhado():
    pacientes, visitas, _ = _dados()
    v = next(v for v in visitas if v.id == "v-p1-2")
    itens = {i.paciente_id: i for i in busca_ativa(pacientes, visitas, [], datetime(2026, 12, 10))}
    assert itens["p1"].gravidade == "revisao_prioritaria"
    v.status = "encaminhado"
    v.historico_revisao = [RevisaoLog(data="2026-11-28T10:00:00", revisor="x", status="encaminhado", prioridade_final="atencao", conduta="c")]
    v.prioridade = "atencao"
    itens = {i.paciente_id: i for i in busca_ativa(pacientes, visitas, [], datetime(2026, 12, 10))}
    assert any("Encaminhado pela UBS há 11 dias" in m for m in itens["p1"].motivos)


def test_negacao_nao_apaga_sintoma_presente_apos_com():
    p = Paciente(id="x", nome_ficticio="X", idade=40, grupo="cronico", microarea="Bracuí")
    f = FichaIA(mobilidade="", sintomas=[], adesao_medicacao="", necessidade_relatada="", proximo_acompanhamento="", resumo="", campos_ausentes=[])
    motivos = {a.motivo for a in detectar_sinais("Sem febre e com vômitos desde ontem.", f, p)}
    assert "relato de diarreia/vômito" in motivos and "relato de febre" not in motivos
    assert "relato de falta de ar" not in {a.motivo for a in detectar_sinais("Nega acordar com falta de ar.", f, p)}
    assert "relato de falta de ar" in {a.motivo for a in detectar_sinais("Sem febre só com falta de ar.", f, p)}
    assert "relato de falta de ar" not in {a.motivo for a in detectar_sinais("Nega acordar só com falta de ar.", f, p)}
    assert "relato de falta de ar" in {a.motivo for a in detectar_sinais("Sem dormir desde a noite passada e com falta de ar.", f, p)}
    assert "relato de falta de ar" in {a.motivo for a in detectar_sinais("Sem conseguir falar com a enfermeira e com falta de ar.", f, p)}
    m = {a.motivo for a in detectar_sinais("Sem falta de ar e com tontura.", f, p)}
    assert "relato de falta de ar" not in m and "sinal de atenção relatado: tontura/desmaio" in m


def test_busca_ativa_prazo_conta_horas():
    pacientes, visitas, _ = _dados()
    itens = {i.paciente_id: i for i in busca_ativa(pacientes, visitas, [], datetime(2026, 12, 5, 9, 0))}
    assert "p1" in itens and "7 dias" in itens["p1"].motivos[0]


def test_regras_sociais_e_negacao():
    p = Paciente(id="x", nome_ficticio="X", idade=40, grupo="cronico", microarea="Bracuí")
    f = FichaIA(mobilidade="", sintomas=[], adesao_medicacao="", necessidade_relatada="", proximo_acompanhamento="", resumo="", campos_ausentes=[])
    motivos = lambda t: {a.motivo for a in detectar_sinais(t, f, p) if a.origem == "social"}
    assert motivos("Está passando fome. A casa alagou na chuva.") == {
        "necessidade social: insegurança alimentar", "necessidade social: condição de moradia"}
    assert motivos("Não falta comida em casa. Nega febre.") == set()
    assert motivos("Está sem fome desde ontem.") == set()
    assert motivos("A família tem passado fome.") == {"necessidade social: insegurança alimentar"}
    assert motivos("A família nunca passou fome.") == set()
    assert motivos("Não está passando fome. Não está sem água.") == set()
    assert motivos("Não levou na UBS porque não tem dinheiro para o ônibus.") == {"necessidade social: dificuldade de transporte"}


def test_ciclo_fechado_ubs_para_acs(client):
    corpo = {"revisor": "Enf.", "status": "revisado", "prioridade_final": "atencao", "conduta": "ok",
             "tarefas_acs": ["Confirmar se pegou o remédio", "  "]}
    r = client.patch("/visitas/v-p2-1/validacao", json=corpo)
    assert r.status_code == 200 and "tarefas_acs" not in r.json()["historico_revisao"][-1]
    tarefas = client.get("/pacientes/p2/tarefas").json()
    assert [t["descricao"] for t in tarefas] == ["Confirmar se pegou o remédio"]
    t = client.patch(f"/tarefas/{tarefas[0]['id']}", json={"status": "nao_feita", "observacao": "farmácia sem estoque"})
    assert t.json()["status"] == "nao_feita"
    t2 = client.patch(f"/tarefas/{tarefas[0]['id']}", json={"status": "feita"}).json()
    assert t2["status"] == "feita" and t2["observacao"] == "farmácia sem estoque"
    client.patch(f"/tarefas/{tarefas[0]['id']}", json={"status": "nao_feita"})
    itens = {i["paciente_id"]: i for i in client.get("/busca-ativa").json()}
    assert any("não cumprido" in m and "sem estoque" in m for m in itens["p2"]["motivos"])
    assert client.patch("/tarefas/nao-existe", json={"status": "feita"}).status_code == 404
    assert client.get("/radar").status_code == 200
    longo = {**corpo, "tarefas_acs": ["x" * 201]}
    assert client.patch("/visitas/v-p2-1/validacao", json=longo).status_code == 422


def test_reenvio_offline_nao_duplica_e_guarda_hora_do_registro(client):
    from datetime import datetime, timedelta

    dados = {
        "paciente_id": "p1",
        "relato_texto": "Está bem hoje.",
        "id_local": "a1b2c3d4-0000-4000-8000-000000000001",
        "registrada_em": (datetime.now() - timedelta(hours=3)).isoformat(),
    }
    a = client.post("/visitas", data=dados).json()
    b = client.post("/visitas", data=dados).json()
    assert a["id"] == b["id"] and a["data"] < a["recebida_em"]
    visitas = client.get("/pacientes/p1/visitas").json()
    assert sum(v["id_local"] == dados["id_local"] for v in visitas) == 1
    assert client.post("/visitas", data={**dados, "paciente_id": "p2"}).status_code == 409


def test_registro_offline_rejeita_dados_invalidos(client):
    from datetime import datetime, timedelta, timezone

    base = {"paciente_id": "p1", "relato_texto": "Está bem."}
    futuro = (datetime.now() + timedelta(days=1)).isoformat()
    antigo = (datetime.now() - timedelta(days=40)).isoformat()
    for extra in ({"registrada_em": futuro}, {"registrada_em": antigo}, {"registrada_em": "ontem"}, {"id_local": "x"}):
        assert client.post("/visitas", data={**base, **extra}).status_code == 422
    agora_utc = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    assert client.post("/visitas", data={**base, "registrada_em": agora_utc}).status_code == 200


def test_falha_na_transcricao_devolve_503_e_nao_grava(client, monkeypatch):
    import ia

    def quebra(*_a, **_k):
        raise RuntimeError("modelo indisponível")

    monkeypatch.setattr(ia, "transcrever", quebra)
    antes = len(client.get("/pacientes/p1/visitas").json())
    r = client.post(
        "/visitas",
        data={"paciente_id": "p1", "id_local": "a1b2c3d4-0000-4000-8000-0000000000aa"},
        files={"audio": ("relato.webm", b"x" * 100, "audio/webm")},
    )
    assert r.status_code == 503
    assert len(client.get("/pacientes/p1/visitas").json()) == antes


def test_visita_offline_anterior_atualiza_comparacao_da_seguinte(client):
    from datetime import datetime, timedelta

    atual = client.post("/visitas", data={"paciente_id": "p1", "relato_texto": "Está bem, tomando os remédios."}).json()
    offline = client.post(
        "/visitas",
        data={
            "paciente_id": "p1",
            "relato_texto": "Está com tontura e sem o remédio da pressão.",
            "id_local": "a1b2c3d4-0000-4000-8000-0000000000bb",
            "registrada_em": (datetime.now() - timedelta(hours=1)).isoformat(),
        },
    ).json()
    seguinte = client.get(f"/visitas/{atual['id']}").json()
    assert seguinte["comparacao"]["antes"]["sintomas"] == offline["ficha"]["sintomas"]
    assert seguinte["comparacao"]["antes"]["adesao_medicacao"] == offline["ficha"]["adesao_medicacao"]


def test_audio_e_texto_juntos_usam_os_dois(client, monkeypatch):
    import ia

    monkeypatch.setattr(ia, "transcrever", lambda *_a, **_k: ("Está com tontura desde ontem.", 4.0, "IA local (Whisper base)"))
    r = client.post(
        "/visitas",
        data={"paciente_id": "p1", "relato_texto": "Acabou o remédio da pressão."},
        files={"audio": ("relato.webm", b"x" * 100, "audio/webm")},
    )
    assert r.status_code == 200
    assert "tontura" in r.json()["relato_original"] and "remédio" in r.json()["relato_original"]


def test_audio_sem_pontuacao_nao_nega_o_texto_digitado(client, monkeypatch):
    import ia

    monkeypatch.setattr(ia, "transcrever", lambda *_a, **_k: ("Disse que não tem dor", 2.0, "IA local (Whisper base)"))
    r = client.post(
        "/visitas",
        data={"paciente_id": "p1", "relato_texto": "Está com falta de ar."},
        files={"audio": ("relato.webm", b"x" * 100, "audio/webm")},
    )
    assert any("falta de ar" in a["motivo"] for a in r.json()["alertas"])


def test_audio_sem_fala_com_texto_usa_o_texto(client, monkeypatch):
    import ia

    def sem_fala(*_a, **_k):
        raise ia.AudioInvalido(422, "Nenhuma fala detectada no áudio")

    monkeypatch.setattr(ia, "transcrever", sem_fala)
    r = client.post(
        "/visitas",
        data={"paciente_id": "p1", "relato_texto": "Está com falta de ar."},
        files={"audio": ("relato.webm", b"x" * 100, "audio/webm")},
    )
    assert r.status_code == 200 and "falta de ar" in r.json()["relato_original"]


def test_audio_longo_com_texto_e_recusado(client, monkeypatch):
    import ia

    def longo(*_a, **_k):
        raise ia.AudioInvalido(413, "Áudio maior que 120 s")

    monkeypatch.setattr(ia, "transcrever", longo)
    r = client.post(
        "/visitas",
        data={"paciente_id": "p1", "relato_texto": "Está bem."},
        files={"audio": ("relato.webm", b"x" * 100, "audio/webm")},
    )
    assert r.status_code == 413


def test_contexto_municipal_liga_relato_ao_observatorio(client):
    r = client.post("/visitas", data={"paciente_id": "p2", "relato_texto": "Parou de tomar o remédio da pressão e está com tontura."})
    ctx = client.get(f"/visitas/{r.json()['id']}/contexto-municipal").json()
    ids = {c["indicador"]["id"] for c in ctx}
    assert {"icsap", "internacao_diabetes", "mortalidade_circulatorio"} <= ids
    assert all(c["municipio"] == "João Pessoa" and c["indicador"]["fonte"] for c in ctx)


def test_observatorio_conta_pessoas_do_territorio(client):
    obs = client.get("/observatorio").json()
    assert obs["municipio"] == "João Pessoa" and obs["url"].startswith("https://observatoriosaudepublica")
    prenatal = next(i for i in obs["indicadores"] if i["indicador"]["id"] == "prenatal_7")
    assert prenatal["pacientes_no_territorio"] == ["Ana", "Larissa", "Patrícia", "Bianca"]


def test_falta_de_remedio_da_diabetes_nao_vira_sinal_da_hipertensao():
    from observatorio import contexto_visita
    db = json.loads((Path(__file__).parent.parent / "data" / "db.json").read_text(encoding="utf-8"))
    joao = Paciente(**next(p for p in db["pacientes"] if p["id"] == "p2"))
    visita = VisitaRegistro(**next(v for v in db["visitas"] if v["id"] == "v-p2-1"))
    ids = {c.indicador.id for c in contexto_visita(joao, visita.alertas, visita.relato_original)}
    assert {"icsap", "internacao_diabetes"} <= ids and "mortalidade_circulatorio" not in ids


def test_visita_registra_o_audio_enviado(client, monkeypatch):
    import ia
    monkeypatch.setattr(ia, "transcrever", lambda *_a, **_k: ("Está com tontura desde ontem.", 13.2, "IA local (Whisper base)"))
    r = client.post(
        "/visitas",
        data={"paciente_id": "p1", "relato_texto": "Família pediu fralda.", "origem_audio": "arquivo"},
        files={"audio": ("visita-dona-maria.ogg", b"x" * 3000, "audio/ogg")},
    ).json()
    assert r["origem_relato"] == "audio_e_texto"
    assert r["audio"] == {
        "origem": "arquivo", "nome_arquivo": "arquivo.ogg", "formato": "audio/ogg", "tamanho_kb": 3,
        "duracao_s": 13.2, "transcricao": "Está com tontura desde ontem.", "transcrito_por": "IA local (Whisper base)",
    }
    assert r["ficha_por"].startswith("regras locais")
    assert client.post("/visitas", data={"paciente_id": "p3", "relato_texto": "Tudo bem."}).json()["origem_relato"] == "texto"


def test_cadastra_paciente_novo_e_registra_visita(client):
    p = client.post("/pacientes", json={
        "nome": "Rosa Lima", "idade": 71, "condicoes": ["diabetes", " hipertensão "], "endereco": "Rua das Flores, 12", "microarea": "Cruz das Armas",
    })
    assert p.status_code == 201
    p = p.json()
    assert p["grupo"] == "cronico" and p["condicoes"] == ["diabetes", "hipertensão"] and p["endereco"] == "Rua das Flores, 12"
    v = client.post("/visitas", data={"paciente_id": p["id"], "relato_texto": "Dona Rosa Lima mora na Rua das Flores, 12 e está sem insulina."}).json()
    assert "Rosa" in v["relato_original"] and "Flores" not in v["relato_original"]
    assert client.post("/pacientes", json={"nome": "X", "idade": 200, "microarea": "Cruz das Armas"}).status_code == 422


def test_falta_de_remedio_de_cada_condicao_conta_no_relato_inteiro(client):
    for relato in (
        "Parou de tomar a losartana, mas segue com o remédio da insulina.",
        "Acabou o remédio da diabetes. Também está sem o remédio da pressão há uma semana.",
        "A losartana não tinha no posto.",
    ):
        r = client.post("/visitas", data={"paciente_id": "p2", "relato_texto": relato}).json()
        ids = {c["indicador"]["id"] for c in client.get(f"/visitas/{r['id']}/contexto-municipal").json()}
        assert "mortalidade_circulatorio" in ids, relato


def test_paciente_novo_gestante_sem_comorbidade(client):
    p = client.post("/pacientes", json={"nome": "Júlia Reis", "idade": 24, "condicoes": [], "microarea": "Mangabeira", "gestante": True}).json()
    assert p["grupo"] == "gestante" and p["condicoes"] == ["gestante"]
    p = client.post("/pacientes", json={"nome": "Lia Reis", "idade": 30, "condicoes": ["grávida"], "microarea": "Mangabeira", "gestante": True}).json()
    assert p["condicoes"] == ["grávida"]


def test_falta_de_remedio_da_pressao_nao_vira_sinal_da_diabetes_por_insulina_em_uso(client):
    r = client.post("/visitas", data={"paciente_id": "p2", "relato_texto": "Está sem o remédio da pressão há 3 dias. Usa a insulina certinho."}).json()
    ids = {c["indicador"]["id"] for c in client.get(f"/visitas/{r['id']}/contexto-municipal").json()}
    assert "mortalidade_circulatorio" in ids and "internacao_diabetes" not in ids
    r = client.post("/visitas", data={"paciente_id": "p2", "relato_texto": "A losartana não tinha no posto. Toma a insulina certinho."}).json()
    ids = {c["indicador"]["id"] for c in client.get(f"/visitas/{r['id']}/contexto-municipal").json()}
    assert "internacao_diabetes" not in ids


def test_editar_registro_recalcula_alertas_e_bloqueia_depois_de_validada(client):
    v = client.post("/visitas", data={"paciente_id": "p3", "relato_texto": "Tudo bem com a família."}).json()
    assert v["prioridade"] == "acompanhamento"
    corpo = {
        "relato": "Seu Pedro está com falta de ar desde ontem.", "mobilidade": "", "sintomas": ["falta de ar"],
        "adesao_medicacao": "toma certinho", "necessidade_relatada": "", "proximo_acompanhamento": "voltar em 2 dias", "resumo": "Falta de ar desde ontem.",
    }
    e = client.patch(f"/visitas/{v['id']}", json=corpo)
    assert e.status_code == 200
    e = e.json()
    assert e["editada_em"] and "Seu Pedro" in e["relato_original"]
    assert e["prioridade"] == "revisao_prioritaria"
    assert e["ficha"]["mobilidade"] == "não informado" and "mobilidade" in e["ficha"]["campos_ausentes"]
    client.patch(f"/visitas/{v['id']}/validacao", json={"revisor": "Enf. Ana", "status": "revisado", "prioridade_final": "atencao", "conduta": "ok"})
    assert client.patch(f"/visitas/{v['id']}", json=corpo).status_code == 409


def test_banco_antigo_com_codigos_de_microarea_e_migrado(tmp_path, monkeypatch):
    import json
    import storage
    antigo = json.loads(storage.SEED_PATH.read_text(encoding="utf-8"))
    for p, cod in zip(antigo["pacientes"], ["MA-01", "MA-02", "MA-03", "Frade"]):
        p["microarea"] = cod
    caminho = tmp_path / "db.json"
    caminho.write_text(json.dumps(antigo), encoding="utf-8")
    monkeypatch.setenv("DB_PATH", str(caminho))
    areas = {p["microarea"] for p in storage.load_db()["pacientes"][:4]}
    assert areas <= {"Mangabeira", "Cruz das Armas", "Bairro dos Estados"}


def test_observatorio_de_outro_municipio_vem_do_site_com_a_fonte(client, monkeypatch):
    import observatorio

    def falso(url, corpo=None):
        if "ibge.gov.br" in url:
            return [{"id": 2611606, "nome": "Recife"}, {"id": 2600054, "nome": "Abreu e Lima"}]
        if corpo["type"] == "quadro resumo":
            return [{"id_indicador": 29, "metrica": 71.0, "date": 2024, "title": "pré-natal"}, {"id_indicador": 999, "metrica": 1}]
        if corpo["grupoTematico"] == "2":
            return {"data": {"aps": {"data": [[71, "ICSAP", 9000.0, 650.0, 650.0, 650.0, 700.0, 759.6, 2024, "por 100 mil habitantes", "DATASUS - SIH"]]}}}
        raise OSError("fora do ar")

    monkeypatch.setattr(observatorio, "_baixar", falso)
    monkeypatch.setattr(observatorio, "_cache_dados", {})
    monkeypatch.setattr(observatorio, "_cache_municipios", {})
    monkeypatch.setattr(observatorio, "REPETIR_PARCIAL_S", -1)
    assert client.get("/localidades/estados/PE/municipios").json()[0] == {"ibge": "2600054", "nome": "Abreu e Lima"}
    obs = client.get("/observatorio", params={"ibge": "2611606"}).json()
    assert (obs["municipio"], obs["uf"], obs["capital"]) == ("Recife", "PE", "Recife")
    ind = {i["indicador"]["id"]: i["indicador"] for i in obs["indicadores"]}
    assert set(ind) == {"icsap", "prenatal_7"}
    assert ind["icsap"]["valor"] == 650.0 and ind["icsap"]["brasil"] == 759.6 and ind["icsap"]["unidade"] == "por 100 mil hab."
    monkeypatch.setattr(observatorio, "_baixar", lambda url, corpo=None: falso(url, corpo) if corpo is None or corpo["type"] != "dados atuais" or corpo["grupoTematico"] != "0"
                        else {"data": {"d": {"data": [[21, "Mortalidade DM", 1.0, 30.0, 30.0, 30.0, 35.0, 33.9, 2024, "por 100 mil habitantes", "DATASUS - SIM"]]}}})
    obs = client.get("/observatorio", params={"ibge": "2611606"}).json()
    assert "mortalidade_diabetes" in {i["indicador"]["id"] for i in obs["indicadores"]}
    assert client.get("/observatorio", params={"ibge": "2699999"}).status_code == 404
    assert client.get("/observatorio", params={"ibge": "abc"}).status_code == 422


def test_observatorio_fora_do_ar_avisa_sem_quebrar_o_padrao(client, monkeypatch):
    import observatorio

    def fora(url, corpo=None):
        if "ibge.gov.br" in url:
            return [{"id": 2611606, "nome": "Recife"}]
        raise OSError("fora do ar")

    monkeypatch.setattr(observatorio, "_baixar", fora)
    monkeypatch.setattr(observatorio, "_cache_dados", {})
    monkeypatch.setattr(observatorio, "_cache_municipios", {})
    assert client.get("/observatorio", params={"ibge": "2611606"}).status_code == 502
    assert client.get("/observatorio").json()["municipio"] == "João Pessoa"


def test_registro_local_formal_com_trechos_e_sem_marcadores(client):
    r = client.post("/visitas", data={"paciente_id": "p1", "relato_texto": (
        "Visitei a Dona Maria hoje. Ela relatou tontura desde ontem e esqueceu o remédio de pressão. "
        "A filha disse que o curativo acabou. Não tem febre. Próxima visita na semana que vem."
    )}).json()
    f = r["ficha"]
    assert "Dona Maria" in r["relato_original"]
    assert f["sintomas"] == ["tontura desde ontem"]
    assert f["adesao_medicacao"].startswith("Relato de esquecimento de doses") and "remédio de pressão" in f["adesao_medicacao"]
    assert f["necessidade_relatada"].startswith("Material para curativo")
    assert f["mobilidade"] == "não informado"
    assert "semana que vem" in f["proximo_acompanhamento"]
    assert f["resumo"].startswith("Visita domiciliar com relato de tontura desde ontem.") and f["resumo"].endswith("validação da equipe de saúde.")
    assert "REMOVIDO" not in str(f) and "simulado" not in str(r)


def test_gemini_recebe_texto_anonimizado_mas_registro_guarda_o_nome(client, monkeypatch):
    import ia
    enviado = {}

    def falso(texto):
        enviado["texto"] = texto
        return ia.FichaIA(mobilidade="não informado", sintomas=["tontura"], adesao_medicacao="não informado", necessidade_relatada="não informado",
                          proximo_acompanhamento="não informado", resumo="[NOME REMOVIDO] com tontura. Pendente de revisão profissional.", campos_ausentes=[])

    monkeypatch.setenv("GEMINI_API_KEY", "x")
    monkeypatch.delenv("IA_MOCK", raising=False)
    monkeypatch.setattr(ia, "estruturar_texto", falso)
    r = client.post("/visitas", data={"paciente_id": "p1", "relato_texto": "Dona Maria com tontura."}).json()
    assert "Maria" not in enviado["texto"]
    assert "Dona Maria" in r["relato_original"] and r["ficha"]["resumo"].startswith("pessoa citada")


def test_visita_antiga_perde_marcadores_e_modo_simulado():
    from storage import _migrar

    db = _migrar({"pacientes": [], "visitas": [{
        "id": "v-x", "relato_original": "Visitei o paciente [NOME REMOVIDO] [NOME REMOVIDO] que está com febre de 40 graus.",
        "ficha_por": "modo simulado (sem chave do Gemini)",
        "ficha": {"resumo": "[modo simulado] Visitei o paciente [NOME REMOVIDO] Pendente de revisão profissional.", "sintomas": []},
        "alertas": [{"trecho": "paciente [NOME REMOVIDO] que está com febre"}],
    }]})
    v = db["visitas"][0]
    assert v["relato_original"] == "Visitei o paciente que está com febre de 40 graus."
    assert "REMOVIDO" not in str(v) and "simulado" not in str(v)
    assert v["ficha"]["sintomas"] == ["febre de 40 graus"] and v["ficha_por"].startswith("regras locais")

    from ia import estruturar_local
    f = estruturar_local("Falta de recursos para comprar os medicamentos e ele precisa de uma ajuda recorrente.")
    assert "Dificuldade financeira" in f.necessidade_relatada and "Apoio social" in f.necessidade_relatada


def test_edicao_aceita_campo_longo_da_ficha_local(client):
    v = client.post("/visitas", data={"paciente_id": "p1", "relato_texto": "Tontura."}).json()
    f = v["ficha"]
    corpo = {"relato": v["relato_original"], "mobilidade": f["mobilidade"], "sintomas": f["sintomas"], "adesao_medicacao": "x" * 900,
             "necessidade_relatada": f["necessidade_relatada"], "proximo_acompanhamento": f["proximo_acompanhamento"], "resumo": "Resumo corrigido."}
    assert client.patch(f"/visitas/{v['id']}", json=corpo).status_code == 200


def test_migracao_preserva_ficha_simulada_ja_corrigida_ou_validada():
    from storage import _migrar

    base = {"relato_original": "Com febre.", "ficha_por": "modo simulado (sem chave do Gemini)",
            "ficha": {"resumo": "[modo simulado] Corrigido pelo ACS.", "sintomas": ["febre alta corrigida"]}}
    editada, validada = _migrar({"visitas": [base | {"id": "a", "editada_em": "2026-11-28T13:00"}, base | {"id": "b", "status": "revisado"}]})["visitas"]
    for v in (editada, validada):
        assert v["ficha"]["sintomas"] == ["febre alta corrigida"] and v["ficha"]["resumo"] == "Corrigido pelo ACS."


def test_migracao_refaz_ficha_simulada_sem_ficha_por():
    from storage import _migrar

    v = _migrar({"visitas": [{"id": "c", "relato_original": "Está com tosse.", "status": "pendente",
                              "ficha": {"resumo": "[modo simulado] Está com tosse. Pendente de revisão profissional.", "sintomas": []}}]})["visitas"][0]
    assert v["ficha"]["sintomas"] == ["tosse"] and v["ficha_por"].startswith("regras locais")


def test_mapa_calor_conta_por_bairro_sem_nomes(client):
    r = client.get("/territorio/mapa-calor").json()
    assert len(r["microareas"]) == 24 and {c["id"] for c in r["categorias"]} >= {"hipertensao", "alarme", "social"}
    total = sum(a["pessoas"] for a in r["microareas"])
    assert total == len(client.get("/pacientes").json())
    assert all(-7.3 < a["lat"] < -7.0 and -35 < a["lng"] < -34.7 for a in r["microareas"])
    assert "Maria" not in str(r)


def test_mapa_calor_respeita_negacao_e_alertas():
    from schemas import Alerta, FichaIA, Paciente, VisitaRegistro
    from territorio import mapa_calor

    p = Paciente(id="p-x", nome_ficticio="X", idade=70, microarea="Torre", condicoes=[], grupo="geral")

    def visita(relato, alertas, prioridade):
        ficha = FichaIA(mobilidade="", sintomas=[], adesao_medicacao="", necessidade_relatada="", proximo_acompanhamento="", resumo="", campos_ausentes=[])
        return VisitaRegistro(id="v-x", paciente_id="p-x", data="2026-11-28T10:00:00", relato_original=relato, ficha=ficha, alertas=alertas, prioridade=prioridade, status="revisado")

    def torre(v):
        return next(a for a in mapa_calor([p], [v])["microareas"] if a["microarea"] == "Torre")["contagens"]

    c = torre(visita("Não teve nenhuma queda. Nega ansiedade.", [], "acompanhamento"))
    assert c["quedas"] == 0 and c["saude_mental"] == 0
    c = torre(visita("Sem febre e ontem de manhã caiu. Não teve febre mas relata ansiedade.", [], "acompanhamento"))
    assert c["quedas"] == 1 and c["saude_mental"] == 1
    assert torre(visita("Tem medo de levar um tombo.", [], "acompanhamento"))["quedas"] == 0
    assert torre(visita("Nega tristeza e ansiedade.", [], "acompanhamento"))["saude_mental"] == 0
    assert torre(visita("Nega tristeza e muita ansiedade.", [], "acompanhamento"))["saude_mental"] == 0
    assert torre(visita("Tem medo desde o tombo de ontem.", [], "acompanhamento"))["quedas"] == 1
    assert torre(visita("Tem medo de cair de novo.", [], "acompanhamento"))["quedas"] == 0
    assert torre(visita("Nega tristeza e também relata ansiedade.", [], "acompanhamento"))["saude_mental"] == 1
    assert torre(visita("Nega tristeza e também qualquer ansiedade.", [], "acompanhamento"))["saude_mental"] == 0
    assert torre(visita("A vacina contra dengue está em dia.", [], "acompanhamento"))["arboviroses"] == 0
    assert torre(visita("Suspeita de dengue, febre alta.", [], "acompanhamento"))["arboviroses"] == 1
    assert torre(visita("Tomou vacina e teve dengue.", [], "acompanhamento"))["arboviroses"] == 1
    assert torre(visita("Tomou a primeira dose da vacina para prevenir dengue.", [], "acompanhamento"))["arboviroses"] == 0
    assert torre(visita("Tosse há 30 dias.", [], "acompanhamento"))["tosse_prolongada"] == 1
    assert torre(visita("Tosse há 3 dias.", [], "acompanhamento"))["tosse_prolongada"] == 0
    assert torre(visita("Está isolada por causa da gripe.", [], "acompanhamento"))["saude_mental"] == 0
    ar = Alerta(categoria="revisao_prioritaria", motivo="relato de falta de ar", trecho="dificuldade para respirar", origem="regra")
    c = torre(visita("Teve dificuldade para respirar ontem.", [ar], "acompanhamento"))
    assert c["febre_respiratorio"] == 1 and c["alarme"] == 1
