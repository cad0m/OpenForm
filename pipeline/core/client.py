import asyncio
import os
import random
import time
from pathlib import Path
from urllib.parse import quote

from curl_cffi import requests

from core.files import ROOT

USER_AGENT = "OpenForm-research/0.1 (contact: erraouy.ayoub@ensam-casa.ma)"


def proxies() -> dict:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            key, sep, value = line.partition("=")
            if sep and not key.startswith("#"):
                os.environ.setdefault(key.strip(), value.strip())
    user = f"customer-{os.environ['OXYLABS_USERNAME']}"
    if country := os.environ.get("OXYLABS_COUNTRY"):
        user += f"-country-{country}"
    host = os.environ.get("OXYLABS_HOST", "dc.oxylabs.io:8000")
    url = f"http://{quote(user, safe='')}:{quote(os.environ['OXYLABS_PASSWORD'], safe='')}@{host}"
    return {"http": url, "https": url}


def session_options(headers: dict | None, proxy: bool, impersonate: str | None) -> dict:
    headers = headers or {}
    return {
        "headers": headers if impersonate else {"User-Agent": USER_AGENT, **headers},
        "proxies": proxies() if proxy else None,
        "impersonate": impersonate,
    }


class Client:

    def __init__(self, headers: dict | None = None, delay: float = 1, retries: int = 3,
                 proxy: bool = False, impersonate: str | None = "chrome"):
        self.session = requests.Session(**session_options(headers, proxy, impersonate))
        self.delay = delay
        self.retries = retries

    def request(self, method: str, url: str, timeout: int = 60, **kwargs):
        for attempt in range(self.retries + 1):
            response = self.session.request(method, url, timeout=timeout, **kwargs)
            time.sleep(self.delay)
            if response.status_code != 429:
                return response
            retry_after = response.headers.get("Retry-After", "")
            time.sleep(int(retry_after) if retry_after.isdigit() else random.uniform(5, 10) * (attempt + 1))
        return response

    def get(self, url: str, **kwargs):
        return self.request("GET", url, **kwargs)

    def post(self, url: str, **kwargs):
        return self.request("POST", url, **kwargs)

    def download(self, url: str, path: Path) -> int:
        part = path.with_name(path.name + ".part")
        response = self.session.get(url, stream=True, timeout=300)
        try:
            if response.status_code != 200:
                raise RuntimeError(f"HTTP {response.status_code}")
            with part.open("wb") as out:
                for chunk in response.iter_content(chunk_size=1 << 20):
                    out.write(chunk)
        finally:
            response.close()
            time.sleep(self.delay)
        part.replace(path)
        return path.stat().st_size

    def close(self):
        self.session.close()


class AsyncClient:
    """Async session: at most `concurrency` requests in flight, retries on 429/5xx."""

    def __init__(self, headers: dict | None = None, concurrency: int = 8, retries: int = 3,
                 proxy: bool = False, impersonate: str | None = "chrome"):
        self.session = requests.AsyncSession(**session_options(headers, proxy, impersonate))
        self.slots = asyncio.Semaphore(concurrency)
        self.retries = retries

    async def request(self, method: str, url: str, timeout: int = 120, **kwargs):
        for attempt in range(self.retries + 1):
            async with self.slots:
                response = await self.session.request(method, url, timeout=timeout, **kwargs)
            if response.status_code != 429 and response.status_code < 500 or attempt == self.retries:
                return response
            await asyncio.sleep(random.uniform(5, 10) * (attempt + 1))

    async def post(self, url: str, **kwargs):
        return await self.request("POST", url, **kwargs)

    async def close(self):
        await self.session.close()