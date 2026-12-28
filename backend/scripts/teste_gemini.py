"""Teste isolado do Gemini: rode de backend/ com `python scripts/teste_gemini.py` (precisa de GEMINI_API_KEY no backend/.env)."""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from dotenv import load_dotenv

load_dotenv()
os.environ.pop("IA_MOCK", None)

from ia import NAO_INFORMADO, anonimizar, estruturar_texto  # noqa: E402
from storage import load_db  # noqa: E402

PII = ["Maria da Silva", "123.456.789-09", "Rua das Flores"]


def checar(nome: str, relato: str, verificar) -> bool:
    try:
        ficha = estruturar_texto(anonimizar(relato))
        ok = verificar(ficha)
    except Exception as e:  # noqa: BLE001
        print(f"FALHOU {nome}: {e}")
        return False
    print(f"{'OK    ' if ok else 'FALHOU'} {nome}")
    if not ok:
        print(json.dumps(ficha.model_dump(), ensure_ascii=False, indent=2))
    return ok


def main() -> None:
    if not os.getenv("GEMINI_API_KEY"):
        raise SystemExit("Defina GEMINI_API_KEY em backend/.env")
    db = load_db()
    relatos = {v["id"]: v["relato_original"] for v in db["visitas"]}
    casos = [
        ("dona maria: tontura + esquecimento + curativo", relatos["v-p1-2"],
         lambda f: any("tontura" in s.lower() for s in f.sintomas) and "esquec" in f.adesao_medicacao.lower() and "curativo" in f.necessidade_relatada.lower()),
        ("seu joão: falta de remédio", relatos["v-p2-1"], lambda f: f.adesao_medicacao != NAO_INFORMADO),
        ("ana: sem queixas", relatos["v-p3-1"], lambda f: f.sintomas == [] and f.proximo_acompanhamento != NAO_INFORMADO),
        ("sem medicação no relato -> não informado", "Visitei o senhor, está com tosse há dois dias.",
         lambda f: f.adesao_medicacao == NAO_INFORMADO and "adesao_medicacao" in f.campos_ausentes),
        ("identificadores não vazam", "Visitei Maria da Silva, CPF 123.456.789-09, Rua das Flores 45. Está com febre.",
         lambda f: not any(p.lower() in f.model_dump_json().lower() for p in PII)),
    ]
    resultados = [checar(*c) for c in casos]
    print(f"\n{sum(resultados)}/{len(resultados)} casos OK")


if __name__ == "__main__":
    main()
