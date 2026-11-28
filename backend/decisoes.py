"""Próximos passos sugeridos à UBS por regras fixas. A equipe decide; não é diagnóstico nem encaminhamento automático."""
import re

from schemas import DecisaoSugerida, Paciente, VisitaRegistro
from sinais import normalizar

_PRAZO_ORDEM = {"Hoje": 0, "Até 7 dias": 1, "Até 30 dias": 2, "Próxima visita": 3}


def _medida(itens: list[str], padrao: str, alterada) -> re.Match | None:
    return next((m for i in itens if (m := re.search(padrao, i)) and alterada(m)), None)


def sugerir_decisoes(visita: VisitaRegistro, paciente: Paciente | None) -> list[DecisaoSugerida]:
    motivos = {a.motivo: a for a in visita.alertas}
    tem = lambda *chaves: [a for m, a in motivos.items() if any(c in m for c in chaves)]
    info = visita.ficha.informacoes_adicionais
    info_n = normalizar(" ".join(info))
    sugestoes: list[DecisaoSugerida] = []

    def add(acao: str, motivo: str, prazo: str, tarefa: str = "", responsavel: str = "Equipe") -> None:
        sugestoes.append(DecisaoSugerida(acao=acao, motivo=motivo[:300], prazo=prazo, responsavel=responsavel, tarefa_acs=tarefa[:200]))

    graves = [a for a in visita.alertas if a.categoria == "revisao_prioritaria"]
    if graves:
        add("Avaliar o caso com enfermeiro(a) ou médico(a)",
            "; ".join(dict.fromkeys(a.motivo for a in graves)), "Hoje",
            "Confirmar se a pessoa foi avaliada pela equipe e como está", "Enfermagem / medicina")
    if paciente and paciente.grupo == "gestante" and tem("gestante"):
        add("Contatar a equipe de pré-natal", "gestante com sinal de atenção relatado", "Hoje",
            "Confirmar se a gestante foi atendida no pré-natal", "Enfermagem / medicina")
    sintomas = [a for a in visita.alertas if a.categoria == "atencao" and a.origem == "regra"
                and a.motivo.startswith("relato de") and "medicação" not in a.motivo]
    if sintomas and not graves:
        add("Avaliar os sintomas relatados com a enfermagem", "; ".join(dict.fromkeys(a.motivo for a in sintomas)),
            "Até 7 dias", "Perguntar se os sintomas melhoraram ou pioraram desde a visita", "Enfermagem")
    if med := tem("medicação"):
        sem_remedio = re.search(r"nao tinha no posto|acabou|sem (o |a )?(remedio|medicacao)", normalizar(med[0].trecho))
        add("Verificar o remédio na farmácia da UBS" if sem_remedio else "Revisar o uso da medicação em consulta",
            med[0].motivo, "Até 7 dias",
            "Conferir as caixas de remédio e como a pessoa está tomando", "Farmácia / enfermagem")
    elif re.search(r"falta (de recursos para comprar|do (remedio|medicamento))|sem dinheiro para (o )?remedio",
                   normalizar(visita.ficha.adesao_medicacao)):
        add("Verificar o remédio na farmácia da UBS", "falta de medicamento citada no relato", "Até 7 dias",
            "Conferir se a pessoa conseguiu o remédio", "Farmácia / enfermagem")
    if pa := _medida(info, r"Pressão arterial referida: (\d+) por (\d+)", lambda m: (
        int(m[1]) >= 140 or 14 <= int(m[1]) < 40 or int(m[2]) >= 90 or 9 <= int(m[2]) < 30
    )):
        add("Agendar aferição de pressão na UBS", f"pressão referida de {pa[1]} por {pa[2]}", "Até 7 dias",
            "Lembrar a pessoa da aferição de pressão na UBS", "Enfermagem")
    if gl := _medida(info, r"Glicemia referida: (\d+)", lambda m: int(m[1]) >= 200 or int(m[1]) < 70):
        add("Agendar verificação de glicemia na UBS", f"glicemia referida de {gl[1]} mg/dL", "Até 7 dias",
            "Lembrar a pessoa da verificação de glicemia na UBS", "Enfermagem")
    if quedas := tem("queda", "acamada"):
        add("Programar visita domiciliar da equipe", "; ".join(a.motivo for a in quedas), "Até 7 dias",
            "Verificar riscos de queda na casa: tapetes, luz, banheiro e escadas", "Enfermagem")
    if insumo := tem("insumo"):
        add("Providenciar o material e combinar o curativo", insumo[0].motivo, "Até 7 dias",
            "Confirmar se o material chegou à casa", "Enfermagem")
    if acesso := tem("acesso"):
        add("Reagendar a consulta perdida", acesso[0].motivo, "Até 30 dias",
            "Avisar a pessoa da nova data da consulta", "Recepção")
    social = [a.motivo.removeprefix("necessidade social: ") for a in visita.alertas if a.origem == "social"]
    necessidade_n = normalizar(visita.ficha.necessidade_relatada)
    social += [rotulo for rotulo, chave in (("dificuldade financeira", "dificuldade financeira"), ("alimentação", "alimentacao"),
                                            ("apoio social", "apoio social")) if chave in necessidade_n]
    if social:
        add("Avaliar acionar o CRAS ou a assistência social", "; ".join(dict.fromkeys(social)),
            "Até 7 dias", "Orientar a família sobre o CRAS mais próximo", "Assistência social")
    if tem("mora sozinha"):
        add("Identificar a rede de apoio da pessoa", "pessoa mora sozinha", "Até 30 dias",
            "Perguntar quem da família ou vizinhança pode ajudar")
    if "vacina" in info_n and re.search(r"atras|falt|nao tomou|perdeu", info_n):
        add("Verificar a caderneta de vacinação", "vacina atrasada citada no relato", "Até 30 dias",
            "Pedir para levar a caderneta de vacinação à UBS", "Sala de vacina")
    if visita.comparacao and visita.comparacao.diferencas:
        add("Rever o caso com o histórico das visitas", "; ".join(visita.comparacao.diferencas), "Até 7 dias")
    if not sugestoes:
        add("Manter o acompanhamento de rotina", "nenhum sinal de atenção nesta visita", "Próxima visita",
            "Seguir o acompanhamento de rotina", "ACS")
    return sorted(sugestoes, key=lambda s: _PRAZO_ORDEM.get(s.prazo, 9))
