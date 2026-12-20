import json
import logging
import os
from datetime import datetime, timezone

import anthropic
from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from claude_config import CLAUDE_MODEL, FALLBACK_OPTIONS
from models import SessionLocal, Wine

logger = logging.getLogger(__name__)

IDENTITY_FIELDS = ("name", "producer", "varietal", "region", "vintage")
# NOTE: thinking counts toward max_tokens; only tokens actually used are billed.
ENRICHMENT_MAX_TOKENS = 16000
# NOTE: measured on claude-sonnet-5-5 (Dec 2026): "medium" ran one search and
# missed vintage details (~$0.03 per wine); "high" ran 2-3 searches and matched
# the sources (~$0.11 per wine, vs ~$0.16 on claude-sonnet-4-6).
ENRICHMENT_EFFORT = "high"
WEB_SEARCH_MAX_USES = 3
# NOTE: the server-side tool loop can stop with stop_reason "pause_turn";
# re-sending the turn resumes it, up to this many times.
MAX_PAUSE_CONTINUATIONS = 3

client = anthropic.Anthropic()
_in_flight: set[int] = set()

PROFILE_JSON_SCHEMA = (
    "Return a JSON object only (no markdown, no commentary) with these fields:\n"
    '- "style": string describing wine style (e.g. "full-bodied red")\n'
    '- "body": "light" | "medium" | "full"\n'
    '- "acidity": "low" | "medium" | "high"\n'
    '- "tannins": "low" | "medium" | "high" (use "low" for whites/rosés)\n'
    '- "sweetness": "dry" | "off-dry" | "sweet"\n'
    '- "primary_flavors": array of 3-5 flavor strings\n'
    '- "food_pairings": array of 3-5 specific food pairing strings\n'
    '- "serving_notes": string with temperature/decanting advice\n'
    '- "confidence": "high" | "medium" | "low"\n'
    '- "sources": array of {"title": string, "url": string} for sources used\n'
    '- "research_method": "web_search" | "llm_knowledge"'
)

LEVEL_SCHEMA = {"type": "string", "enum": ["low", "medium", "high"]}

# NOTE: sent as output_config.format so the API guarantees schema-valid JSON.
# Keep it in step with PROFILE_JSON_SCHEMA above, which still carries the
# guidance the schema cannot express (3-5 items, "low" tannins for whites).
PROFILE_OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "style": {"type": "string"},
        "body": {"type": "string", "enum": ["light", "medium", "full"]},
        "acidity": LEVEL_SCHEMA,
        "tannins": LEVEL_SCHEMA,
        "sweetness": {"type": "string", "enum": ["dry", "off-dry", "sweet"]},
        "primary_flavors": {"type": "array", "items": {"type": "string"}},
        "food_pairings": {"type": "array", "items": {"type": "string"}},
        "serving_notes": {"type": "string"},
        "confidence": LEVEL_SCHEMA,
        "sources": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "url": {"type": "string"},
                },
                "required": ["title", "url"],
                "additionalProperties": False,
            },
        },
        "research_method": {
            "type": "string",
            "enum": ["web_search", "llm_knowledge"],
        },
    },
    "required": [
        "style",
        "body",
        "acidity",
        "tannins",
        "sweetness",
        "primary_flavors",
        "food_pairings",
        "serving_notes",
        "confidence",
        "sources",
        "research_method",
    ],
    "additionalProperties": False,
}


def web_search_enabled() -> bool:
    return os.getenv("ENRICHMENT_WEB_SEARCH", "true").lower() in (
        "1",
        "true",
        "yes",
        "on",
    )


def build_enrichment_prompt(wine: Wine) -> str:
    vintage = str(wine.vintage) if wine.vintage else "NV"
    return "\n".join(
        [
            f"Name: {wine.name}",
            f"Producer: {wine.producer or 'Unknown'}",
            f"Varietal: {wine.varietal or 'Unknown'}",
            f"Region: {wine.region or 'Unknown'}",
            f"Vintage: {vintage}",
        ]
    )


def parse_enrichment_sources(enrichment_profile: str | None) -> list[dict] | None:
    if not enrichment_profile:
        return None
    try:
        profile = json.loads(enrichment_profile)
    except json.JSONDecodeError:
        return None
    sources = profile.get("sources")
    return sources if sources else None


def _parse_profile_json(text: str) -> dict:
    # NOTE: after web searches the model often writes up its findings (and
    # sometimes a ```json fence) before the JSON, despite the prompt asking for
    # JSON only, so parse the outermost {...} rather than the whole text.
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end < start:
        raise ValueError(f"No JSON object in enrichment response: {text[:200]!r}")
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError as error:
        raise ValueError(
            f"Invalid JSON in enrichment response ({error}): {text[:200]!r}"
        ) from error


def _parse_response_profile(response) -> dict:
    if response.stop_reason == "refusal":
        stop_details = getattr(response, "stop_details", None)
        category = getattr(stop_details, "category", None)
        raise ValueError(f"Enrichment request was declined (category: {category})")
    if response.stop_reason == "pause_turn":
        raise ValueError(
            f"Enrichment still on pause_turn after {MAX_PAUSE_CONTINUATIONS} resumes"
        )
    if response.stop_reason == "max_tokens":
        raise ValueError(
            f"Enrichment response hit max_tokens ({ENRICHMENT_MAX_TOKENS})"
        )
    raw = _extract_text_from_response(response)
    if not raw:
        raise ValueError("Empty response from enrichment model")
    return _parse_profile_json(raw)


def _extract_text_from_response(response) -> str:
    parts = []
    for block in response.content:
        if block.type == "text":
            parts.append(block.text)

    # NOTE: citations split one passage into several consecutive text blocks,
    # so join them without a separator to rebuild the text the model wrote.
    return "".join(parts).strip()


def _extract_sources_from_response(response) -> list[dict]:
    sources: list[dict] = []
    seen_urls: set[str] = set()
    for block in response.content:
        if block.type != "web_search_tool_result":
            continue
        items = block.content if isinstance(block.content, list) else []
        for item in items:
            if isinstance(item, dict):
                url = item.get("url")
                title = item.get("title") or url
            else:
                url = getattr(item, "url", None)
                title = getattr(item, "title", None) or url
            if url and url not in seen_urls:
                seen_urls.add(url)
                sources.append({"title": title or url, "url": url})
    return sources


def _merge_sources(profile: dict, response_sources: list[dict]) -> dict:
    profile_sources = profile.get("sources") or []
    if not isinstance(profile_sources, list):
        profile_sources = []
    seen = {s.get("url") for s in profile_sources if isinstance(s, dict)}
    for source in response_sources:
        url = source.get("url")
        if url and url not in seen:
            profile_sources.append(source)
            seen.add(url)
    if profile_sources:
        profile["sources"] = profile_sources
    return profile


def _build_summary(profile: dict) -> str:
    parts = []
    if profile.get("style"):
        parts.append(profile["style"].capitalize())
    for key in ("body", "acidity", "tannins", "sweetness"):
        if profile.get(key):
            parts.append(f"{key}: {profile[key]}")
    flavors = profile.get("primary_flavors") or []
    if flavors:
        parts.append("Flavors: " + ", ".join(flavors))
    pairings = profile.get("food_pairings") or []
    if pairings:
        parts.append("Pairs with: " + ", ".join(pairings))
    if profile.get("serving_notes"):
        parts.append(profile["serving_notes"])
    if profile.get("confidence", "medium") != "high":
        parts.append(f"(confidence: {profile['confidence']})")
    sources = profile.get("sources") or []
    if profile.get("research_method") == "web_search" and sources:
        n = len(sources)
        parts.append(f"Researched from {n} source{'s' if n != 1 else ''}")
    return ". ".join(parts) + "." if parts else ""


def _llm_only_prompt(wine_prompt: str) -> str:
    return (
        "You are a wine expert. Based on your knowledge of this wine, "
        f"{PROFILE_JSON_SCHEMA}\n\n"
        'Set "research_method" to "llm_knowledge". Include any known sources in '
        '"sources" if you have them; otherwise use an empty array.\n'
        "If the wine name is generic or unknown, set confidence to "
        '"low" and infer from varietal/region when possible.\n\n'
        f"Wine:\n{wine_prompt}"
    )


def _web_search_prompt(wine_prompt: str) -> str:
    return (
        "You are a wine expert with access to web search. Research this specific "
        "wine on the web before answering. Prefer official winery/producer pages, "
        "reputable reviewers (Wine Spectator, Decanter, Jancis Robinson, etc.), "
        "and specialist wine sites.\n\n"
        f"{PROFILE_JSON_SCHEMA}\n\n"
        'Set "research_method" to "web_search" when you used web results; '
        'otherwise "llm_knowledge" with confidence "low".\n'
        "If the wine name is generic or unknown, search by varietal and region, "
        "keep pairings broad, and set confidence to low.\n\n"
        f"Wine:\n{wine_prompt}"
    )


def _call_enrichment(wine_prompt: str, use_web_search: bool):
    user_content = (
        _web_search_prompt(wine_prompt)
        if use_web_search
        else _llm_only_prompt(wine_prompt)
    )
    user_message = {"role": "user", "content": user_content}
    kwargs = {
        "model": CLAUDE_MODEL,
        "max_tokens": ENRICHMENT_MAX_TOKENS,
        "messages": [user_message],
        "output_config": {
            "effort": ENRICHMENT_EFFORT,
            "format": {"type": "json_schema", "schema": PROFILE_OUTPUT_SCHEMA},
        },
        **FALLBACK_OPTIONS,
    }
    if use_web_search:
        kwargs["tools"] = [
            {
                "type": "web_search_20260209",
                "name": "web_search",
                "max_uses": WEB_SEARCH_MAX_USES,
            }
        ]
    response = client.beta.messages.create(**kwargs)
    content = list(response.content)

    # NOTE: a resumed turn returns only the blocks produced after the pause, so
    # the blocks are accumulated to keep every web_search_tool_result source.
    for _ in range(MAX_PAUSE_CONTINUATIONS):
        if response.stop_reason != "pause_turn":
            break
        kwargs["messages"] = [user_message, {"role": "assistant", "content": content}]
        response = client.beta.messages.create(**kwargs)
        content = content + list(response.content)
    response.content = content
    return response


def enrich_wine(wine_id: int, force: bool = False) -> None:
    if wine_id in _in_flight:
        return
    _in_flight.add(wine_id)
    db: Session = SessionLocal()
    try:
        wine = db.query(Wine).filter(Wine.id == wine_id).first()
        if not wine:
            return
        if wine.enrichment_status == "complete" and not force:
            return
        if wine.enrichment_status == "pending" and not force:
            pass
        else:
            wine.enrichment_status = "pending"
            wine.enrichment_error = None
            db.commit()

        wine_prompt = build_enrichment_prompt(wine)
        use_web_search = web_search_enabled()
        response = _call_enrichment(wine_prompt, use_web_search)
        profile = _parse_response_profile(response)
        if use_web_search:
            response_sources = _extract_sources_from_response(response)
            profile = _merge_sources(profile, response_sources)
            if response_sources and profile.get("research_method") != "web_search":
                profile["research_method"] = "web_search"
        elif "research_method" not in profile:
            profile["research_method"] = "llm_knowledge"

        summary = _build_summary(profile)

        wine.enrichment_profile = json.dumps(profile)
        wine.enrichment_summary = summary
        wine.enrichment_status = "complete"
        wine.enriched_at = datetime.now(timezone.utc)
        wine.enrichment_error = None
        db.commit()
        logger.info(
            "Enriched wine %s (%s) via %s",
            wine_id,
            wine.name,
            profile.get("research_method", "unknown"),
        )

    except Exception as exc:
        logger.exception("Failed to enrich wine %s", wine_id)
        db.rollback()
        wine = db.query(Wine).filter(Wine.id == wine_id).first()
        if wine:
            wine.enrichment_status = "failed"
            wine.enrichment_error = str(exc)[:500]
            db.commit()
    finally:
        db.close()
        _in_flight.discard(wine_id)


def schedule_enrichment(wine_id: int, background_tasks: BackgroundTasks) -> None:
    background_tasks.add_task(enrich_wine, wine_id)


def schedule_force_enrichment(
    wine_id: int, background_tasks: BackgroundTasks
) -> bool:
    db: Session = SessionLocal()
    try:
        wine = db.query(Wine).filter(Wine.id == wine_id).first()
        if not wine:
            return False
        if wine.enrichment_status == "pending" and wine_id in _in_flight:
            return True
        wine.enrichment_status = "pending"
        wine.enrichment_error = None
        db.commit()
    finally:
        db.close()
    background_tasks.add_task(enrich_wine, wine_id, True)
    return True


def identity_fields_changed(wine: Wine, updates: dict) -> bool:
    for field in IDENTITY_FIELDS:
        if field in updates and getattr(wine, field) != updates[field]:
            return True
    return False
