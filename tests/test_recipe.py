"""Regression tests for the SSRF guard on recipe links in pairing requests.

Run from the repo root: python -m unittest discover tests
"""
import ipaddress
import socket
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

import httpx

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"

# NOTE: recipe.py imports both page scrapers at import time. These tests only
# exercise fetching, so stub the scrapers and assert on the requests sent.
recipe_scrapers_stub = types.ModuleType("recipe_scrapers")
recipe_scrapers_stub.scrape_html = mock.Mock(side_effect=ValueError("not a recipe"))
trafilatura_stub = types.ModuleType("trafilatura")
trafilatura_stub.extract = mock.Mock(return_value=None)
sys.modules.setdefault("recipe_scrapers", recipe_scrapers_stub)
sys.modules.setdefault("trafilatura", trafilatura_stub)
sys.path.insert(0, str(BACKEND_DIR))

import recipe  # noqa: E402

REAL_CLIENT = httpx.Client


def resolve_with(answers_by_host):
    """Stand in for socket.getaddrinfo.

    Each host maps to the addresses returned by successive lookups; the last
    one repeats. IP literals resolve to themselves, as they do for real.
    """
    lookups = {host: list(answers) for host, answers in answers_by_host.items()}

    def getaddrinfo(host, port, *args, **kwargs):
        try:
            ipaddress.ip_address(host)
            address = host
        except ValueError:
            answers = lookups.get(host)
            if not answers:
                raise socket.gaierror(f"Unknown host {host}")
            address = answers.pop(0) if len(answers) > 1 else answers[0]
        family = socket.AF_INET6 if ":" in address else socket.AF_INET
        return [(family, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", (address, port))]

    return getaddrinfo


def serve_page(request):
    return httpx.Response(200, text="<html><body>Braised short ribs</body></html>")


def redirect_to(location):
    def handler(request):
        if request.url.path == "/start":
            return httpx.Response(302, headers={"Location": location})
        return serve_page(request)

    return handler


def fetch(url, answers_by_host, handler=serve_page):
    """Run fetch_recipe against fake DNS and a fake network.

    Returns the requests that reached the network, and the exception raised
    (None if the fetch succeeded).
    """
    requests = []

    def record(request):
        requests.append(request)
        return handler(request)

    transport = httpx.MockTransport(record)
    with (
        mock.patch.object(socket, "getaddrinfo", resolve_with(answers_by_host)),
        mock.patch.object(
            httpx, "Client", lambda **kwargs: REAL_CLIENT(transport=transport, **kwargs)
        ),
    ):
        try:
            recipe.fetch_recipe(url)
        except Exception as exc:
            return requests, exc
    return requests, None


class BlockedAddressTest(unittest.TestCase):
    def test_non_public_addresses_are_never_requested(self):
        for address in [
            "127.0.0.1",
            "10.0.0.5",
            "172.16.0.1",
            "192.168.1.1",
            "100.64.0.1",  # Tailscale / CGNAT
            "169.254.169.254",  # cloud metadata
            "0.0.0.0",  # reaches localhost on Linux
            "224.0.0.1",  # multicast
            "::1",
            "::",
            "fc00::1",
            "fe80::1",
            "::ffff:127.0.0.1",  # IPv4-mapped IPv6
            "::ffff:192.168.1.1",
        ]:
            with self.subTest(address=address):
                requests, error = fetch(
                    "http://target.example/recipe", {"target.example": [address]}
                )
                self.assertIsInstance(error, ValueError)
                self.assertEqual(requests, [])

    def test_ip_literal_url_is_checked(self):
        requests, error = fetch("http://0.0.0.0:8000/api/wines", {})
        self.assertIsInstance(error, ValueError)
        self.assertEqual(requests, [])

    def test_public_addresses_are_fetched(self):
        for address in ["8.8.8.8", "2001:4860:4860::8888"]:
            with self.subTest(address=address):
                requests, error = fetch(
                    "http://target.example/recipe", {"target.example": [address]}
                )
                self.assertIsNone(error)
                self.assertEqual(len(requests), 1)


class PinnedAddressTest(unittest.TestCase):
    def test_request_goes_to_the_checked_address(self):
        # NOTE: DNS rebinding: the first lookup passes the check, and later
        # lookups point back at the host itself.
        requests, error = fetch(
            "http://rebind.example/recipe",
            {"rebind.example": ["8.8.8.8", "127.0.0.1"]},
        )
        self.assertIsNone(error)
        self.assertEqual(requests[0].url.host, "8.8.8.8")
        self.assertEqual(requests[0].headers["host"], "rebind.example")

    def test_https_request_verifies_the_hostname(self):
        requests, error = fetch(
            "https://public.example/recipe", {"public.example": ["8.8.8.8"]}
        )
        self.assertIsNone(error)
        self.assertEqual(requests[0].extensions.get("sni_hostname"), "public.example")


class RedirectTest(unittest.TestCase):
    def test_redirect_to_private_address_is_never_requested(self):
        requests, error = fetch(
            "http://public.example/start",
            {"public.example": ["8.8.8.8"], "internal.example": ["192.168.1.1"]},
            redirect_to("http://internal.example/admin"),
        )
        self.assertIsInstance(error, ValueError)
        self.assertEqual([r.headers["host"] for r in requests], ["public.example"])

    def test_relative_redirect_stays_on_the_same_host(self):
        requests, error = fetch(
            "https://public.example/start",
            {"public.example": ["8.8.8.8"]},
            redirect_to("/recipe"),
        )
        self.assertIsNone(error)
        self.assertEqual(
            [(r.headers["host"], r.url.path) for r in requests],
            [("public.example", "/start"), ("public.example", "/recipe")],
        )

    def test_redirect_loop_stops_with_an_error(self):
        requests, error = fetch(
            "http://public.example/start",
            {"public.example": ["8.8.8.8"]},
            redirect_to("/start"),
        )
        self.assertIsInstance(error, ValueError)


if __name__ == "__main__":
    unittest.main()
