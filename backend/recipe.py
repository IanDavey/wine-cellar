import ipaddress
import logging
import re
import socket
from dataclasses import dataclass

import httpx
import trafilatura
from recipe_scrapers import scrape_html

logger = logging.getLogger(__name__)

URL_PATTERN = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
MAX_BODY_BYTES = 1_000_000
FETCH_TIMEOUT = 10.0
MAX_REDIRECTS = 5
MAX_PROMPT_CHARS = 3000
USER_AGENT = "WineCellar/1.0 (personal recipe pairing)"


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
    # NOTE: is_global is False for private, loopback, link-local, CGNAT
    # (Tailscale), unspecified (0.0.0.0, ::) and reserved ranges.
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    return not addr.is_global or addr.is_multicast


def _resolve_public_address(url: httpx.URL) -> str:
    """Check the URL and return a public IP address its host resolves to."""
    if url.scheme not in ("http", "https"):
        raise ValueError("Only http and https URLs are allowed")
    if not url.raw_host:
        raise ValueError("URL must include a hostname")

    hostname = url.raw_host.decode("ascii")
    if hostname in ("localhost", "metadata.google.internal"):
        raise ValueError("Blocked hostname")

    try:
        addr_infos = socket.getaddrinfo(hostname, url.port or (443 if url.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve hostname: {hostname}") from exc

    public_addresses = []
    for info in addr_infos:
        ip_str = info[4][0]
        try:
            addr = ipaddress.ip_address(ip_str)
        except ValueError:
            continue
        if _is_blocked_ip(addr):
            raise ValueError(f"Blocked address: {ip_str}")
        public_addresses.append(ip_str)

    if not public_addresses:
        raise ValueError(f"No usable address for hostname: {hostname}")
    return public_addresses[0]


def _get_pinned(url: httpx.URL) -> httpx.Response:
    """GET one URL, connecting to the address that was checked.

    Connecting by IP stops a second DNS answer (DNS rebinding) from pointing
    the request somewhere else. The Host header and TLS keep the real
    hostname, so virtual hosting and certificate checks work as usual.
    """
    address = _resolve_public_address(url)

    # NOTE: one client per request, so a pooled TLS connection opened for one
    # hostname is never reused for a different hostname on the same address.
    with httpx.Client(
        timeout=FETCH_TIMEOUT,
        headers={"User-Agent": USER_AGENT},
    ) as client:
        return client.get(
            url.copy_with(host=address),
            headers={"Host": url.netloc.decode("ascii")},
            extensions={"sni_hostname": url.raw_host.decode("ascii")},
        )


def _fetch_html(url: str) -> str:
    """Fetch a page, checking every redirect hop before requesting it."""
    current_url = httpx.URL(url)
    for _ in range(MAX_REDIRECTS + 1):
        response = _get_pinned(current_url)
        if not response.has_redirect_location:
            response.raise_for_status()
            content = response.content[:MAX_BODY_BYTES]
            return content.decode(response.encoding or "utf-8", errors="replace")
        current_url = current_url.join(response.headers["Location"])
    raise ValueError(f"More than {MAX_REDIRECTS} redirects")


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
    html = _fetch_html(url)

    ctx = _extract_with_recipe_scrapers(html, url)
    if ctx and (ctx.ingredients or ctx.instructions):
        return ctx

    return _extract_with_trafilatura(html, url)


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
