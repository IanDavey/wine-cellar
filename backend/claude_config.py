"""Claude API settings shared by every call site (scan, pairing, Research)."""

CLAUDE_MODEL = "claude-sonnet-5-5"

# NOTE: "default" fallbacks retry "cyber" and "frontier_llm" declines on
# Anthropic's recommended fallback model; other declines still come back as
# stop_reason "refusal", so every call site checks for it. Requires the
# client.beta.messages API.
FALLBACK_OPTIONS = {
    "betas": ["server-side-fallback-2026-07-01"],
    "fallbacks": "default",
}
