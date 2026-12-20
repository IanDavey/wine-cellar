---
name: research-debugging
description: Diagnose and fix failing wine "Research" (enrichment) in this repo. Use when wines show "Info unavailable", enrichment_status is "failed", enrichment_error is set, or the user says Research/enrichment is failing for some wines.
---

# Debugging Research (enrichment) failures

Research lives in `backend/enrichment.py`. Each wine row records the outcome: `enrichment_status` (`pending` / `complete` / `failed`) and, on failure, the exception text in `enrichment_error`.

## 1. Get the data

Work from a copy of the live DB, never production. If the user hasn't supplied one, ask them to run `./backup.sh ~/Downloads` (it SSHes to the Pi, so it prompts).

```bash
sqlite3 -header ~/Downloads/wines.db \
  "select id, name, producer, vintage, enrichment_error from wines where enrichment_status = 'failed';"
```

## 2. Read the error string

| `enrichment_error` starts with | Meaning | Where to look |
|---|---|---|
| `No JSON object in enrichment response:` / `Invalid JSON in enrichment response` | Model text wasn't the JSON profile; the snippet shows what it wrote | Is `output_config.format` still sent in `_call_enrichment`? |
| `Enrichment response hit max_tokens` | Thinking plus JSON ran out of room | `ENRICHMENT_MAX_TOKENS`, `ENRICHMENT_EFFORT` |
| `Enrichment request was declined (category: …)` | Safety refusal; `fallbacks: "default"` only retries `cyber` and `frontier_llm` | `backend/claude_config.py` |
| `Enrichment still on pause_turn after N resumes` | Server-side tool loop kept pausing | `MAX_PAUSE_CONTINUATIONS`, `WEB_SEARCH_MAX_USES` |
| `Empty response from enrichment model` | No `text` blocks at all | Dump the blocks (step 3) |
| HTTP status / `anthropic.` error text | API key, rate limit, or outage, not the parser | Container logs on the Pi |

The same message on every failed row usually means one systematic cause; check whether it's tied to the wines or random by also running a wine that succeeded.

## 3. Reproduce with the real response

`scripts/diagnose_enrichment.py` makes the exact production call for given wine IDs and prints `model`, `stop_reason`, usage, every content block type, and whether it parses. It costs real money (about $0.10 per wine), so say so before running it.

```bash
python scripts/diagnose_enrichment.py backend ~/Downloads/wines.db 99 107
```

It reads the DB read-only. Its docstring also has the variant that runs inside the production container.

## 4. Fix test-first

Add a failing case to `tests/test_enrichment.py` that mirrors the dumped block shape (helpers: `make_text_block`, `make_search_blocks`, `parse_response`), then fix, then:

```bash
env/bin/python -m unittest discover tests
```

Re-run the diagnostic on the failing IDs plus one well-known wine (e.g. 86) to confirm.

## 5. After the fix ships

The user commits, CI builds the image, and they run `./deploy.sh` (agents are denied it). Then "Enrich All" in the UI (`POST /api/wines/enrich-all`) re-queues every `pending` and `failed` row.

## History

- Dec 2026: 7 wines failed with `Expecting value: line 1 column 1 (char 0)`. After web searches the model wrote prose and a ```` ```json ```` fence before the JSON. The fix was structured outputs plus a tolerant parser. Failures were probabilistic, not tied to specific wines; obscure labels just triggered the preamble more often.
