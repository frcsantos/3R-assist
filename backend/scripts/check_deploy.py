#!/usr/bin/env python3
"""Post-deploy check: the API answers under /api with JSON and non-empty vocabularies.

Usage: python scripts/check_deploy.py [BASE_URL ...]   (default http://localhost:8000)
Read-only; uses the standard library only.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request

ATTEMPTS = 10
WAIT_SECONDS = 3

# path -> key of the response that must be non-empty
CHECKS = {
    "/api/health": "status",
    "/api/vocabularies/applications": "items",
    "/api/vocabularies/routes": "items",
    "/api/vocabularies/species": "items",
    "/api/vocabularies/endpoints": "items",
    "/api/vocabularies/enums": "domains",
}


def check(url: str, key: str) -> str | None:
    """Return None when the response is good, otherwise what is wrong with it."""
    request = urllib.request.Request(url, headers={"User-Agent": "deploy-check"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            content_type = response.headers.get("Content-Type", "")
            raw = response.read()
    except urllib.error.HTTPError as exc:
        return f"HTTP {exc.code}"
    except (urllib.error.URLError, OSError) as exc:
        return f"unreachable ({getattr(exc, 'reason', exc)})"
    if "json" not in content_type:
        return f"not JSON ({content_type or 'no content type'}): check proxy/tunnel routing"
    try:
        value = json.loads(raw).get(key)
    except (ValueError, AttributeError):
        return "invalid JSON body"
    return None if value else f"empty or missing '{key}'"


def wait_for(base: str) -> None:
    """Give a server that is still starting some time to answer."""
    for _ in range(ATTEMPTS):
        if check(f"{base}/api/health", "status") is None:
            return
        time.sleep(WAIT_SECONDS)


def main(argv: list[str]) -> int:
    failures = 0
    for base in argv or ["http://localhost:8000"]:
        base = base.rstrip("/")
        print(f"Checking {base}")
        wait_for(base)
        for path, key in CHECKS.items():
            problem = check(base + path, key)
            failures += problem is not None
            print(f"  {'FAIL' if problem else 'ok  '} {path}" + (f": {problem}" if problem else ""))
    print(f"{failures} check(s) failed" if failures else "All checks passed")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
