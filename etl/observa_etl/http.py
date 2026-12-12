"""Cliente HTTP mínimo (só biblioteca padrão) com novas tentativas e cache em disco."""

from __future__ import annotations

import hashlib
import http.client
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

USER_AGENT = "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"
CACHE_DIR = Path(os.environ.get("OBSERVA_ETL_CACHE", Path(__file__).resolve().parent.parent / ".cache"))


def _cache_path(url: str) -> Path:
    return CACHE_DIR / hashlib.sha256(url.encode()).hexdigest()


def _retry_after(error: urllib.error.HTTPError, attempt: int) -> float:
    """Espera para 429: o Retry-After do servidor ou 15 s, 30 s, 60 s... até 2 min."""
    header = error.headers.get("Retry-After") if error.headers else None
    if header and header.strip().isdigit():
        return min(float(header), 120.0)
    return min(15.0 * 2 ** attempt, 120.0)


def fetch_bytes(url: str, *, retries: int = 6, timeout: int = 120, use_cache: bool = True) -> bytes:
    path = _cache_path(url)
    if use_cache and path.exists():
        return path.read_bytes()

    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = response.read()
            if use_cache:
                CACHE_DIR.mkdir(parents=True, exist_ok=True)
                path.write_bytes(body)
            return body
        except urllib.error.HTTPError as error:
            last_error = error
            if error.code == 429:
                # Limite de pedidos da API (o SICONFI responde 429 sob carga).
                time.sleep(_retry_after(error, attempt))
                continue
            # Outros 4xx não melhoram com nova tentativa.
            if 400 <= error.code < 500:
                break
        # IncompleteRead/RemoteDisconnected: o servidor (ex.: PNCP) corta a resposta no meio.
        except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException) as error:
            last_error = error
        time.sleep(2 ** attempt)
    raise RuntimeError(f"Falha ao baixar {url}: {last_error}")


def fetch_json(url: str, **kwargs):
    return json.loads(fetch_bytes(url, **kwargs))
