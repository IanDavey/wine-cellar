---
name: claude-model-migration
description: Move this repo's Claude API calls (label scan, pairing, Research) to a newer Claude model, or change their effort, token limits, tool versions or fallback settings. Use when the user asks to upgrade, migrate or switch the model, or to tune cost or quality of the Claude calls.
---

# Migrating the Claude calls to a new model

Load the `claude-api` skill first and read its model-migration guide for the target model: breaking request-shape changes differ per model, and that guide is the source of truth for model IDs.

## Where everything lives

| Setting | Location | Current (Dec 2026) |
|---|---|---|
| Model for all three calls | `backend/claude_config.py` `CLAUDE_MODEL` | `claude-sonnet-5-5` |
| Refusal fallback | `backend/claude_config.py` `FALLBACK_OPTIONS` | `fallbacks: "default"` + beta `server-side-fallback-2026-07-01` (needs `client.beta.messages`) |
| Label scan (`/api/scan`) | `backend/main.py` `scan_label` | effort `low`, `SCAN_MAX_TOKENS = 8000` |
| Pairing (`/api/pairing`, streamed) | `backend/main.py` `get_pairing` | effort `low`, `PAIRING_MAX_TOKENS = 16000` |
| Research | `backend/enrichment.py` `_call_enrichment` | effort `high`, `ENRICHMENT_MAX_TOKENS = 16000`, `web_search_20260209`, structured output schema |

The unit tests assert the model, effort, fallback and tool version in `tests/test_enrichment.py` (`CallEnrichmentTest`); update those expectations first so they fail, then change the code.

## Things that broke or mattered last time (Sonnet 4.6 → 5.5)

- Thinking is on by default and counts toward `max_tokens`: the old 500 / 1000 limits would have truncated. Size limits for thinking plus the reply.
- Responses can start with `thinking` blocks: read content by block `type`, never position.
- Check `stop_reason == "refusal"` before reading content; every call site does.
- The newer web search tool runs code under the hood, so more server-side loop iterations; `_call_enrichment` resumes `pause_turn` up to `MAX_PAUSE_CONTINUATIONS` times.
- Effort levels are recalibrated per model. Re-measure rather than carrying them over (see below).

## Verify (real API calls; tell the user they cost money)

1. `env/bin/python -m unittest discover tests`
2. Research on obscure and well-known wines from a DB copy, checking `model=`, `stop_reason`, search count and `PARSE OK`:
   `python scripts/diagnose_enrichment.py backend ~/Downloads/wines.db 99 107 39 86`
3. Scan and pairing in-process against a throwaway DB (needs `httpx`):
   `python scripts/smoke_claude_calls.py label.png "Grilled ribeye with chimichurri"`
   To make a test label: `magick -size 900x1200 xc:'#f4ecd8' -font "$(fc-match 'DejaVu Serif:bold' -f '%{file}')" -fill '#3a1d1d' -gravity north -pointsize 64 -annotate +0+180 'DOMAINE DES\nCOLLINES' -pointsize 40 -annotate +0+420 'Côtes du Rhône Villages' -pointsize 90 -annotate +0+680 '2021' label.png`

## Choosing effort

Measure on a few real wines; record what you measured in the `NOTE:` comment next to the constant. For Research on Sonnet 5.5, `medium` ran one search and got vintage details wrong (~$0.03/wine), while `high` ran 2-3 searches and matched the sources (~$0.11/wine, still cheaper than Sonnet 4.6's ~$0.16). Scan and pairing are latency-sensitive and run at `low`.
