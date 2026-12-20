"""Regression tests for parsing the enrichment ("Research") model response.

Run from the repo root: python -m unittest discover tests
"""
import os
import sys
import types
import unittest
from pathlib import Path
from types import SimpleNamespace

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"

# NOTE: models.py opens /data/wines.db at import time and enrichment.py builds
# an Anthropic client at import time, so stub both before importing.
models_stub = types.ModuleType("models")
models_stub.SessionLocal = None
models_stub.Wine = object
sys.modules.setdefault("models", models_stub)
os.environ.setdefault("ANTHROPIC_API_KEY", "test-key")
sys.path.insert(0, str(BACKEND_DIR))

import enrichment  # noqa: E402

PROFILE_JSON = (
    '{\n  "style": "crisp, dry white",\n  "body": "light",\n'
    '  "acidity": "high",\n  "tannins": "low",\n  "sweetness": "dry",\n'
    '  "primary_flavors": ["green apple", "pear"],\n'
    '  "food_pairings": ["oysters"],\n'
    '  "serving_notes": "Serve at 45-50F",\n  "confidence": "medium",\n'
    '  "sources": [{"title": "Naked Wines", "url": "https://example.com/w"}],\n'
    '  "research_method": "web_search"\n}'
)


def make_text_block(text, cited=False):
    citations = [SimpleNamespace(cited_text=text)] if cited else None
    return SimpleNamespace(type="text", text=text, citations=citations)


def make_search_blocks():
    return [
        SimpleNamespace(type="server_tool_use"),
        SimpleNamespace(type="web_search_tool_result", content=[]),
    ]


def parse_response(content_blocks, stop_reason="end_turn"):
    response = SimpleNamespace(content=content_blocks, stop_reason=stop_reason)
    return enrichment._parse_response_profile(response)


class ParseProfileTest(unittest.TestCase):
    def test_plain_json(self):
        profile = parse_response(make_search_blocks() + [make_text_block(PROFILE_JSON)])
        self.assertEqual(profile["style"], "crisp, dry white")

    def test_prose_preamble_before_fenced_json(self):
        # NOTE: shape seen live for wine 99 (L. Rich Unoaked Chardonnay).
        text = (
            'No dedicated web pages for "L. Rich Unoaked Chardonnay" were found. '
            "I'll construct the JSON from comparable wines.\n\n"
            f"```json\n{PROFILE_JSON}\n```"
        )
        profile = parse_response(make_search_blocks() + [make_text_block(text)])
        self.assertEqual(profile["body"], "light")

    def test_citation_split_preamble_before_fenced_json(self):
        # NOTE: shape seen live for wine 107 (Miriam Riesling).
        blocks = make_search_blocks() + [
            make_text_block("Based on my research, here is what I found:\n\n- "),
            make_text_block("The Miriam Riesling is from Dry Creek Valley", cited=True),
            make_text_block(", and is a "),
            make_text_block('"crisp white" wine', cited=True),
            make_text_block(f".\n\n```json\n{PROFILE_JSON}\n```"),
        ]
        profile = parse_response(blocks)
        self.assertEqual(profile["sweetness"], "dry")

    def test_json_split_across_citation_blocks(self):
        start = PROFILE_JSON.index("crisp")
        blocks = make_search_blocks() + [
            make_text_block(PROFILE_JSON[:start]),
            make_text_block("crisp, dry white", cited=True),
            make_text_block(PROFILE_JSON[start + len("crisp, dry white"):]),
        ]
        profile = parse_response(blocks)
        self.assertEqual(profile["style"], "crisp, dry white")

    def test_no_json_raises_with_snippet(self):
        blocks = make_search_blocks() + [make_text_block("I could not find this wine.")]
        with self.assertRaises(ValueError) as context:
            parse_response(blocks)
        self.assertIn("I could not find this wine", str(context.exception))

    def test_malformed_json_raises_with_snippet(self):
        text = 'Here is the profile: {"style": "crisp" "body": "light"}'
        with self.assertRaises(ValueError) as context:
            parse_response(make_search_blocks() + [make_text_block(text)])
        self.assertIn("Here is the profile", str(context.exception))

    def test_max_tokens_raises_clear_error(self):
        truncated = f"Based on my research:\n\n```json\n{PROFILE_JSON[:120]}"
        with self.assertRaises(ValueError) as context:
            parse_response(
                make_search_blocks() + [make_text_block(truncated)],
                stop_reason="max_tokens",
            )
        self.assertIn("max_tokens", str(context.exception))

    def test_refusal_raises_clear_error(self):
        with self.assertRaises(ValueError) as context:
            parse_response([], stop_reason="refusal")
        self.assertIn("declined", str(context.exception))

    def test_unfinished_pause_turn_raises_clear_error(self):
        with self.assertRaises(ValueError) as context:
            parse_response(make_search_blocks(), stop_reason="pause_turn")
        self.assertIn("pause_turn", str(context.exception))


class CallEnrichmentTest(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.responses = []
        self.original_client = enrichment.client
        enrichment.client = SimpleNamespace(
            beta=SimpleNamespace(messages=SimpleNamespace(create=self.create_message))
        )

    def tearDown(self):
        enrichment.client = self.original_client

    def create_message(self, **kwargs):
        self.calls.append(kwargs)
        if self.responses:
            return self.responses.pop(0)
        return SimpleNamespace(content=[make_text_block(PROFILE_JSON)], stop_reason="end_turn")

    def test_uses_current_model_with_fallbacks_and_effort(self):
        enrichment._call_enrichment("Name: Test", use_web_search=True)
        request = self.calls[0]
        self.assertEqual(request["model"], "claude-sonnet-5-5")
        self.assertEqual(request["fallbacks"], "default")
        self.assertIn("server-side-fallback-2026-07-01", request["betas"])
        self.assertEqual(request["output_config"]["effort"], "high")
        self.assertEqual(request["tools"][0]["type"], "web_search_20260209")

    def test_pause_turn_is_resumed_and_content_combined(self):
        first_blocks = make_search_blocks()
        self.responses = [
            SimpleNamespace(content=first_blocks, stop_reason="pause_turn"),
            SimpleNamespace(content=[make_text_block(PROFILE_JSON)], stop_reason="end_turn"),
        ]
        response = enrichment._call_enrichment("Name: Test", use_web_search=True)
        self.assertEqual(len(self.calls), 2)
        resumed_messages = self.calls[1]["messages"]
        self.assertEqual(resumed_messages[-1], {"role": "assistant", "content": first_blocks})
        self.assertEqual(len(resumed_messages), 2)
        self.assertEqual(response.stop_reason, "end_turn")
        self.assertEqual(enrichment._parse_response_profile(response)["body"], "light")
        self.assertEqual(len(response.content), len(first_blocks) + 1)

    def assert_profile_schema(self, request):
        output_format = request["output_config"]["format"]
        self.assertEqual(output_format["type"], "json_schema")
        schema = output_format["schema"]
        self.assertFalse(schema["additionalProperties"])
        self.assertEqual(set(schema["required"]), set(schema["properties"]))
        source_schema = schema["properties"]["sources"]["items"]
        self.assertFalse(source_schema["additionalProperties"])

    def test_web_search_requests_structured_output(self):
        enrichment._call_enrichment("Name: Test", use_web_search=True)
        self.assert_profile_schema(self.calls[0])
        self.assertEqual(self.calls[0]["tools"][0]["name"], "web_search")

    def test_llm_only_requests_structured_output(self):
        enrichment._call_enrichment("Name: Test", use_web_search=False)
        self.assert_profile_schema(self.calls[0])
        self.assertNotIn("tools", self.calls[0])


if __name__ == "__main__":
    unittest.main()
