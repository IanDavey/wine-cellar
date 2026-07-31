import ipaddress
import logging
import re
import socket
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx
import trafilatura
from recipe_scrapers import scrape_html

logger = logging.getLogger(__name__)

URL_PATTERN = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
MAX_BODY_BYTES = 1_000_000
FETCH_TIMEOUT = 10.0
MAX_PROMPT_CHARS = 3000
USER_AGENT = "WineCellar/1.0 (personal recipe pairing)"

BLOCKED_NETWORKS = [
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
]


@dataclass
class RecipeContext:
    url: str
    title: str | None
    ingredients: list[str] | None
    instructions: str | None
    source: str


def extract_urls(text: str) -> list[str]:
    return URL_PATTERN.findall(text)


def _is_blocked_ip(addr: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return any(addr in net for net in BLOCKED_NETWORKS)


def validate_url(url: str) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only http and https URLs are allowed")
    if not parsed.hostname:
        raise ValueError("URL must include a hostname")

    hostname = parsed.hostname.lower()
    if hostname in ("localhost", "metadata.google.internal"):
        raise ValueError("Blocked hostname")

    try:
        addr_infos = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve hostname: {hostname}") from exc

    for info in addr_infos:
        ip_str = info[4][0]
        try:
            addr = ipaddress.ip_address(ip_str)
        except ValueError:
            continue
        if _is_blocked_ip(addr):
            raise ValueError(f"Blocked address: {ip_str}")

    return url


def _truncate(text: str, limit: int = MAX_PROMPT_CHARS) -> str:
    if len(text) <= limit:
        return text
    return text[: limit - 3].rstrip() + "..."


def _extract_with_recipe_scrapers(html: str, url: str) -> RecipeContext | None:
    try:
        scraper = scrape_html(html, org_url=url, wild_mode=True)
        ingredients = scraper.ingredients()
        instructions = scraper.instructions()
        return RecipeContext(
            url=url,
            title=scraper.title() or None,
            ingredients=ingredients if ingredients else None,
            instructions=instructions or None,
            source="recipe_scrapers",
        )
    except Exception:
        return None


def _extract_with_trafilatura(html: str, url: str) -> RecipeContext | None:
    try:
        text = trafilatura.extract(html, include_comments=False, include_tables=True)
        if not text or not text.strip():
            return None
        return RecipeContext(
            url=url,
            title=None,
            ingredients=None,
            instructions=text.strip(),
            source="trafilatura",
        )
    except Exception:
        return None


def fetch_recipe(url: str) -> RecipeContext | None:
    safe_url = validate_url(url)
    with httpx.Client(
        timeout=FETCH_TIMEOUT,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT},
    ) as client:
        response = client.get(safe_url)
        response.raise_for_status()
        validate_url(str(response.url))

        content = response.content
        if len(content) > MAX_BODY_BYTES:
            content = content[:MAX_BODY_BYTES]

        html = content.decode(response.encoding or "utf-8", errors="replace")

    ctx = _extract_with_recipe_scrapers(html, safe_url)
    if ctx and (ctx.ingredients or ctx.instructions):
        return ctx

    return _extract_with_trafilatura(html, safe_url)


def format_recipe_for_pairing(ctx: RecipeContext) -> str:
    lines = [f"Recipe (from {ctx.url}):"]
    if ctx.title:
        lines.append(f"Title: {ctx.title}")
    if ctx.ingredients:
        lines.append("Ingredients:")
        for item in ctx.ingredients:
            lines.append(f"- {item}")
    if ctx.instructions:
        lines.append(f"Instructions:\n{_truncate(ctx.instructions)}")
    return "\n".join(lines)


def strip_urls(text: str) -> str:
    return URL_PATTERN.sub("", text).strip()


def build_meal_context(meal: str) -> str:
    """Build pairing meal context from free text, optionally fetching a recipe URL."""
    urls = extract_urls(meal)
    description = strip_urls(meal)

    if not urls:
        return meal.strip()

    url = urls[0]
    parts: list[str] = []

    if description:
        parts.append(f"User description: {description}")

    try:
        recipe = fetch_recipe(url)
    except Exception as exc:
        logger.warning("Failed to fetch recipe from %s: %s", url, exc)
        recipe = None

    if recipe:
        parts.append(format_recipe_for_pairing(recipe))
    else:
        parts.append(
            "[Recipe link could not be read — pairing based on description only.]"
        )

    return "\n\n".join(parts)
