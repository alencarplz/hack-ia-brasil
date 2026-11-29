import getpass
import hashlib
import hmac
import json
import os
import secrets
import sys
import threading
import time
from collections import defaultdict, deque
from datetime import datetime
from schemas import agora_local
from functools import lru_cache
from pathlib import Path
from typing import Literal, Optional

from fastapi import Depends, HTTPException, Request, Response
from pydantic import BaseModel

Papel = Literal["acs", "ubs"]
COOKIE = "sessao"
HEADER_CSRF = "X-Requested-With"


class Usuario(BaseModel):
    nome: str
    papel: Papel
    login: str = ""
    microarea: Optional[str] = None


class Conta(BaseModel):
    login: str
    usuario: Usuario
    senha_hash: str


def gerar_hash(senha: str) -> str:
    sal = secrets.token_bytes(16)
    h = hashlib.scrypt(senha.encode(), salt=sal, n=2**14, r=8, p=1)
    return f"scrypt${sal.hex()}${h.hex()}"


def conferir_senha(senha: str, senha_hash: str) -> bool:
    _, sal, h = senha_hash.split("$")
    calc = hashlib.scrypt(senha.encode(), salt=bytes.fromhex(sal), n=2**14, r=8, p=1)
    return hmac.compare_digest(calc, bytes.fromhex(h))


@lru_cache
def _parse_contas(cfg: str) -> dict[str, Conta]:
    contas = {}
    for item in filter(None, (t.strip() for t in cfg.split(";"))):
        partes = item.split("|")
        if len(partes) != 4 or not partes[3].startswith("scrypt$") or partes[3].count("$") != 2:
            raise RuntimeError("USUARIOS mal formatado: use login|Nome|papel|hash separados por ';'")
        login, nome, papel, senha_hash = partes
        if papel not in ("acs", "ubs"):
            raise RuntimeError(f"USUARIOS: papel inválido para {login!r} (use acs ou ubs)")
        contas[login] = Conta(login=login, usuario=Usuario(nome=nome, papel=papel, login=login), senha_hash=senha_hash)
    return contas


def contas() -> dict[str, Conta]:
    """Contas do .env (USUARIOS="login|Nome|papel|hash;...", hash de `python seguranca.py`) mais as criadas na tela de cadastro.
    Sem nenhuma conta, o app fica aberto em modo demo."""
    from storage import load_db

    cadastradas = {c["login"]: Conta(**c) for c in load_db().get("usuarios", [])}
    return {**cadastradas, **_parse_contas(os.getenv("USUARIOS", ""))}


def login_obrigatorio() -> bool:
    return bool(contas())


class _Sessoes:
    def __init__(self):
        self._dados: dict[str, tuple[Usuario, float]] = {}
        self._lock = threading.Lock()

    def criar(self, usuario: Usuario) -> str:
        sid = secrets.token_urlsafe(32)
        with self._lock:
            self._dados[sid] = (usuario, time.time() + float(os.getenv("SESSAO_HORAS", "8")) * 3600)
        return sid

    def obter(self, sid: str) -> Optional[Usuario]:
        with self._lock:
            usuario, expira = self._dados.get(sid, (None, 0))
            if usuario and time.time() > expira:
                del self._dados[sid]
                return None
            return usuario

    def revogar(self, sid: str) -> None:
        with self._lock:
            self._dados.pop(sid, None)


sessoes = _Sessoes()


def abrir_sessao(response: Response, usuario: Usuario) -> None:
    response.set_cookie(
        COOKIE,
        sessoes.criar(usuario),
        max_age=int(float(os.getenv("SESSAO_HORAS", "8")) * 3600),
        httponly=True,
        secure=os.getenv("COOKIE_SECURE", "1") == "1",
        samesite="strict",
    )


def fechar_sessao(request: Request, response: Response) -> None:
    sessoes.revogar(request.cookies.get(COOKIE, ""))
    response.delete_cookie(COOKIE)


def usuario_atual(request: Request) -> Optional[Usuario]:
    if not login_obrigatorio():
        return None
    if request.method not in ("GET", "HEAD") and request.headers.get(HEADER_CSRF) != "copiloto":
        raise HTTPException(403, "Requisição sem cabeçalho de origem do app")
    usuario = sessoes.obter(request.cookies.get(COOKIE, ""))
    if usuario is None:
        raise HTTPException(401, "Sessão inválida ou expirada; faça login")
    return usuario


def exigir(*papeis: Papel):
    def dependencia(usuario: Optional[Usuario] = Depends(usuario_atual)):
        if usuario is not None and usuario.papel not in papeis:
            raise HTTPException(403, "Perfil sem permissão para esta ação")
        return usuario

    return dependencia


class LimiteRequisicoes:
    def __init__(self, maximo: int, janela_s: float):
        self.maximo, self.janela_s = maximo, janela_s
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def registrar(self, chave: str) -> None:
        agora = time.monotonic()
        with self._lock:
            hits = self._hits[chave]
            while hits and agora - hits[0] > self.janela_s:
                hits.popleft()
            if len(hits) >= self.maximo:
                raise HTTPException(429, "Muitas requisições; aguarde um minuto")
            hits.append(agora)

    def __call__(self, request: Request) -> None:
        sid = request.cookies.get(COOKIE)
        usuario = sessoes.obter(sid) if sid else None
        self.registrar(f"u:{usuario.nome}" if usuario else f"ip:{request.client.host if request.client else '?'}")


limite_visitas = LimiteRequisicoes(int(os.getenv("LIMITE_VISITAS_POR_MINUTO", "10")), 60)
limite_login = LimiteRequisicoes(5, 60)


def _caminho_auditoria() -> Path:
    return Path(os.getenv("AUDITORIA_PATH", Path(__file__).parent / "data" / "acessos.local.jsonl"))


_audit_lock = threading.Lock()


def auditar(usuario: Optional[Usuario], acao: str, alvo: str = "") -> None:
    linha = {"data": agora_local().isoformat(timespec="seconds"), "usuario": usuario.nome if usuario else "demo",
             "papel": usuario.papel if usuario else None, "acao": acao, "alvo": alvo}
    caminho = _caminho_auditoria()
    with _audit_lock:
        novo = not caminho.exists()
        with caminho.open("a", encoding="utf-8") as f:
            f.write(json.dumps(linha, ensure_ascii=False) + "\n")
        if novo:
            os.chmod(caminho, 0o600)


if __name__ == "__main__":
    senha = getpass.getpass("Senha: ")
    if len(senha) < 8:
        sys.exit("Use ao menos 8 caracteres")
    print(gerar_hash(senha))
