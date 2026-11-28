import hmac
import os
import threading
import time
from collections import defaultdict, deque
from typing import Literal, Optional

from fastapi import Depends, Header, HTTPException, Request
from pydantic import BaseModel

Papel = Literal["acs", "ubs"]


class Usuario(BaseModel):
    nome: str
    papel: Papel


def _tokens() -> list[tuple[str, Usuario]]:
    """API_TOKENS="token:Nome:papel,token2:Nome 2:papel". Vazio = modo demo aberto."""
    tokens = []
    for item in filter(None, (t.strip() for t in os.getenv("API_TOKENS", "").split(","))):
        token, nome, papel = item.split(":", 2)
        tokens.append((token, Usuario(nome=nome, papel=papel)))
    return tokens


def usuario_atual(authorization: Optional[str] = Header(None)) -> Optional[Usuario]:
    tokens = _tokens()
    if not tokens:
        return None
    enviado = (authorization or "").removeprefix("Bearer ").strip()
    for token, usuario in tokens:
        if enviado and hmac.compare_digest(enviado.encode(), token.encode()):
            return usuario
    raise HTTPException(401, "Token de acesso inválido ou ausente", headers={"WWW-Authenticate": "Bearer"})


def exigir(*papeis: Papel):
    def dependencia(usuario: Optional[Usuario] = Depends(usuario_atual)) -> Optional[Usuario]:
        if usuario is not None and usuario.papel not in papeis:
            raise HTTPException(403, "Perfil sem permissão para esta ação")
        return usuario

    return dependencia


class LimiteRequisicoes:
    def __init__(self, maximo: int, janela_s: float):
        self.maximo, self.janela_s = maximo, janela_s
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def __call__(self, request: Request) -> None:
        chave = request.client.host if request.client else "?"
        agora = time.monotonic()
        with self._lock:
            hits = self._hits[chave]
            while hits and agora - hits[0] > self.janela_s:
                hits.popleft()
            if len(hits) >= self.maximo:
                raise HTTPException(429, "Muitas requisições; aguarde um minuto")
            hits.append(agora)


limite_visitas = LimiteRequisicoes(int(os.getenv("LIMITE_VISITAS_POR_MINUTO", "10")), 60)
