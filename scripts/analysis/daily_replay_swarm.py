#!/usr/bin/env python3
"""
Automated Daily PostHog Session Replay & CRO Friction Swarm Runner (ICO-212).

Queries PostHog project 296651 (https://us.posthog.com) for recent non-internal
sessions (duration >= 10s, prioritising MacBook, iPhone, pricing, and homepage
journeys), analyses quote-wizard funnel progress and user friction signals
(rage clicks, dead clicks, validation failures, scroll depth, and drop-off step),
optionally renders keyframes and MP4 clips for top friction sessions via local
Chromium + rrweb Replayer + ffmpeg, and builds a plain-English Slack Block Kit
digest for #icorrect-seo (C0CNP1NQ490).

Privacy guardrails:
  - Never queries, logs, or prints customer names, emails, phone numbers, or postcodes.
  - Redacts any accidental PII patterns before printing or posting to Slack.

Usage:
    python3 scripts/analysis/daily_replay_swarm.py --days 1 --max-sessions 25 --dry-run
    python3 scripts/analysis/daily_replay_swarm.py --days 1 --max-sessions 25 --render-top 2 --dry-run
    python3 scripts/analysis/daily_replay_swarm.py --days 1 --max-sessions 25 --post-slack
"""

import argparse
import datetime as dt
import gzip
import hashlib
import http.client
import http.server
import json
import math
import os
import pathlib
import re
import shutil
import socketserver
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_POSTHOG_HOST = "https://us.posthog.com"
DEFAULT_POSTHOG_PROJECT_ID = "296651"
DEFAULT_SLACK_CHANNEL = "C0CNP1NQ490"  # #icorrect-seo
DEFAULT_ENV_FILE = "/home/ricky/config/api-keys/.env"
DEFAULT_OUTPUT_DIR = "/tmp/icorrect-replay-swarm"
SITE_ORIGIN = "https://icorrect.co.uk"

FUNNEL_STAGES = ("device", "model", "fault", "price", "book")
FUNNEL_STAGE_RANK = {stage: idx + 1 for idx, stage in enumerate(FUNNEL_STAGES)}

STAGE_LABELS = {
    "pre_wizard": "Before starting the quote tool",
    "device": "Device selection",
    "model": "Model selection",
    "fault": "Fault and issue selection",
    "price": "Price and service screen",
    "book": "Booking and checkout",
}

CHECKOUT_CONFIRMED_EVENTS = frozenset({
    "checkout_redirected",
    "Checkout Started",
    "Order Completed",
    "purchase_completed",
})

BOOK_ATTEMPT_EVENTS = frozenset({
    "book_now_clicked",
    "proceed_to_checkout_clicked",
    "wizard_proceed",
})

BOOK_EVENTS = CHECKOUT_CONFIRMED_EVENTS | BOOK_ATTEMPT_EVENTS

BOOK_CONVERSION_ACTIONS = frozenset({
    "book_repair",
    "book_diagnostic",
})

LEAD_CONVERSION_ACTIONS = frozenset({
    "email_quote",
    "question_submit",
    "contact_submit",
})

VALIDATION_REASON_CODES = (
    "out_of_area",
    "invalid_postcode",
    "slot_unavailable",
    "missing_required_field",
    "other_validation",
)

VALIDATION_REASON_PLAIN_ENGLISH = {
    "out_of_area": "address outside the London courier area",
    "invalid_postcode": "an invalid or incomplete postcode",
    "slot_unavailable": "an unavailable appointment slot",
    "missing_required_field": "a missing required booking field",
    "other_validation": "a booking form validation error",
}

PRICE_EVENTS = frozenset({
    "wizard_service_selected",
    "wizard_courier_quoted",
    "wizard_mailin_confirmed",
    "wizard_out_of_area",
    "wizard_slot_selected",
    "book_now_validation_failed",
})

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
ENCODED_EMAIL_RE = re.compile(
    r"[A-Za-z0-9._%+-]+(?:%40|%2540)[A-Za-z0-9.-]+\.[A-Za-z]{2,}",
    re.IGNORECASE,
)
UK_POSTCODE_RE = re.compile(
    r"\b([A-Za-z]{1,2}\d[A-Za-z\d]?[\s._-]*\d[A-Za-z]{2})\b"
)
COMPACT_UK_POSTCODE_RE = re.compile(r"^[A-Za-z]{1,2}\d[A-Za-z\d]?\d[A-Za-z]{2}$")
PHONE_RE = re.compile(
    r"(?<!\w)(?:\+44[\s.-]?(?:\(0\)[\s.-]?)?|0)(?:7\d{3}|[1238]\d{1,3})[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?!\w)"
)
RAW_LONG_DIGITS_RE = re.compile(r"(?<!\w)(?:\+\d{1,3}[\s.-]?)?(?:\d[\s.-]?){10,13}(?!\w)")
STREET_ADDRESS_RE = re.compile(
    r"\b\d{1,4}[A-Za-z]?\s+[A-Za-z][A-Za-z'.-]{1,24}(?:\s+[A-Za-z][A-Za-z'.-]{1,24}){0,2}\s+"
    r"(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Close|Cl|Way|Place|Pl|Court|Ct|"
    r"Gardens|Gdns|Terrace|Square|Sq|Crescent|Cres|Mews|Walk|Row|Hill|Park|Grove)\b",
    re.IGNORECASE,
)
URL_CREDS_RE = re.compile(r"(https?://)([^/\s@]+)@", re.IGNORECASE)
MAILTO_RE = re.compile(r"mailto:[^\s\"'<>]+", re.IGNORECASE)
TEL_RE = re.compile(r"tel:[^\s\"'<>]+", re.IGNORECASE)
EM_EN_DASH_RE = re.compile(r"[\u2014\u2013]")
SAFE_SEGMENT_RE = re.compile(r"^[a-z0-9-]+$")
MODEL_CODE_RE = re.compile(r"^a\d{4}$")
CHIP_GEN_RE = re.compile(r"^m[1-9]$")
YEAR_TOKEN_RE = re.compile(r"^20[12]\d$")
SAFE_PUBLIC_PREFIXES = frozenset({"collections", "pages", "products", "blogs", "cart", "search"})
SENSITIVE_PATH_PREFIXES = frozenset({"account", "orders", "checkouts", "customers"})
STOREFRONT_SLUG_TOKENS = frozenset({
    "macbook", "air", "pro", "iphone", "ipad", "mini", "apple", "watch", "imac",
    "ultra", "se", "plus", "max", "xr", "xs", "inch", "screen", "display", "lcd",
    "oled", "battery", "charging", "port", "logic", "board", "liquid", "water",
    "damage", "keyboard", "trackpad", "speaker", "camera", "glass", "back",
    "housing", "hinge", "no", "power", "not", "turning", "on", "repair", "repairs",
    "replacement", "price", "prices", "pricing", "cost", "service", "services",
    "diagnostic", "diagnostics", "advanced", "london", "fitzrovia", "uk", "mail",
    "in", "courier", "walk", "book", "booking", "quote", "contact", "about", "us",
    "faq", "faqs", "warranty", "reviews", "how", "it", "works", "terms", "privacy",
    "policy", "shipping", "returns", "business", "education", "bulk", "data",
    "recovery", "upgrade", "ssd", "ram", "flexgate", "dustgate", "backlight",
    "touch", "bar", "id", "face", "usb", "c", "hdmi", "audio", "mic", "microphone",
    "fan", "thermal", "overheating", "slow", "boot", "stuck", "logo", "black",
    "cracked", "broken", "smashed", "dead", "swollen", "drain", "draining",
    "series", "gen", "generation", "all", "for", "and", "or", "the", "to", "of",
    "with", "your", "my", "our", "testing", "process", "team", "story", "location",
    "locations", "areas", "covered", "express", "same", "day", "turnaround", "mac",
    "studio", "airpods", "accessories", "true", "tone", "waterproof", "seal", "parts",
    "original", "genuine", "oem", "quality", "standards", "sustainability",
    "recycling", "trade", "corporate", "schools", "universities", "insurance",
    "report", "valuation", "a", "model", "models", "finder", "check", "status",
    "track", "help", "support", "blog", "blogs", "news", "guides", "guide", "case",
    "studies", "study",
    "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17",
    "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th",
})
KNOWN_SLACK_ERROR_CODES = frozenset({
    "invalid_auth",
    "not_authed",
    "account_inactive",
    "token_revoked",
    "token_expired",
    "missing_scope",
    "channel_not_found",
    "not_in_channel",
    "is_archived",
    "msg_too_long",
    "no_text",
    "rate_limited",
    "ratelimited",
    "cant_post_to_channel",
    "restricted_action",
    "invalid_blocks",
    "invalid_blocks_format",
    "internal_error",
    "fatal_error",
    "service_unavailable",
})


def load_env_file(path):
    """Read key=value pairs from a local .env file without printing secrets."""
    out = {}
    p = pathlib.Path(path)
    if not p.exists():
        return out
    for raw in p.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def get_cred(name, file_creds, default=""):
    return os.environ.get(name) or file_creds.get(name) or default


def safe_unquote(text):
    """Repeatedly URL-decode up to 3 passes so single/double-encoded PII is caught."""
    val = str(text or "")
    for _ in range(3):
        decoded = urllib.parse.unquote(val)
        if decoded == val:
            break
        val = decoded
    return val


def redact_pii(text):
    """Scrub emails (raw or URL-encoded), UK phone numbers, and UK postcodes from any text."""
    if not text:
        return ""
    cleaned = str(text)
    cleaned = MAILTO_RE.sub("mailto:[email redacted]", cleaned)
    cleaned = TEL_RE.sub("tel:[phone redacted]", cleaned)
    cleaned = ENCODED_EMAIL_RE.sub("[email redacted]", cleaned)
    cleaned = EMAIL_RE.sub("[email redacted]", cleaned)
    cleaned = UK_POSTCODE_RE.sub("[postcode redacted]", cleaned)
    cleaned = PHONE_RE.sub("[phone redacted]", cleaned)
    cleaned = RAW_LONG_DIGITS_RE.sub("[number redacted]", cleaned)
    return cleaned


def normalise_validation_reason(raw_reason):
    """
    Map any booking validation failure message into a strict closed allowlist of
    fixed reason codes so free-text messages or PII never reach reports or Slack.
    """
    low = safe_unquote(raw_reason).strip().lower()
    if not low:
        return "other_validation"
    if any(tok in low for tok in ("out of area", "out_of_area", "outside", "coverage", "london courier")):
        return "out_of_area"
    if any(tok in low for tok in ("postcode", "post code", "invalid_postcode", "zip")):
        return "invalid_postcode"
    if any(tok in low for tok in ("slot", "slot_unavailable", "appointment", "time", "date", "unavailable", "full")):
        return "slot_unavailable"
    if any(tok in low for tok in (
        "missing_required_field", "required", "missing", "please select",
        "please enter", "empty", "choose", "field", "name", "email", "phone", "address",
    )):
        return "missing_required_field"
    return "other_validation"


def redact_payload(obj):
    """Recursively redact PII from every string in a JSON-serialisable report payload."""
    if isinstance(obj, str):
        return redact_pii(obj)
    if isinstance(obj, list):
        return [redact_payload(item) for item in obj]
    if isinstance(obj, dict):
        return {k: redact_payload(v) for k, v in obj.items()}
    return obj


def sanitise_plain_english(text):
    """Guarantee plain-English copy: no PII, no em/en dashes, and no ASCII arrows."""
    cleaned = redact_pii(text)
    cleaned = EM_EN_DASH_RE.sub("-", cleaned)
    cleaned = re.sub(r"\s*-+>\s*", " to ", cleaned)
    return cleaned


def _segment_has_pii(seg):
    if not seg:
        return False
    if "@" in seg:
        return True
    if EMAIL_RE.search(seg) or UK_POSTCODE_RE.search(seg) or COMPACT_UK_POSTCODE_RE.match(seg):
        return True
    if PHONE_RE.search(seg) or RAW_LONG_DIGITS_RE.search(seg):
        return True
    if sum(1 for ch in seg if ch.isdigit()) >= 6:
        return True
    return False


def _is_known_storefront_slug(decoded_seg):
    low = str(decoded_seg or "").strip().lower()
    if not low or len(low) > 80:
        return False
    if _segment_has_pii(low) or not SAFE_SEGMENT_RE.match(low):
        return False
    parts = [p for p in low.split("-") if p]
    if not parts or len(parts) > 10:
        return False
    for tok in parts:
        if (
            tok not in STOREFRONT_SLUG_TOKENS
            and not MODEL_CODE_RE.match(tok)
            and not CHIP_GEN_RE.match(tok)
            and not YEAR_TOKEN_RE.match(tok)
        ):
            return False
    return True


def normalise_path(path):
    """
    URL-decode path segments before PII-checking and map paths strictly to
    approved storefront routes and prefixes, redacting PII segments and
    collapsing unknown slugs to [other] so names never leak into reports.
    """
    if not path:
        return "/"
    raw = str(path).split("?", 1)[0].split("#", 1)[0].strip()
    if not raw or raw == "/":
        return "/"

    raw_parts = [seg for seg in raw.split("/") if seg]
    if not raw_parts:
        return "/"

    first_decoded = safe_unquote(raw_parts[0]).strip().lower()
    if first_decoded in SENSITIVE_PATH_PREFIXES:
        return f"/{first_decoded}/[redacted]" if len(raw_parts) > 1 else f"/{first_decoded}"

    if first_decoded not in SAFE_PUBLIC_PREFIXES:
        return "/[redacted]" if any(_segment_has_pii(safe_unquote(s)) for s in raw_parts) else "/[other]"

    if first_decoded in ("cart", "search"):
        return f"/{first_decoded}"

    if len(raw_parts) == 1:
        return f"/{first_decoded}"

    safe_parts = [first_decoded]
    for raw_seg in raw_parts[1:]:
        decoded = safe_unquote(raw_seg).strip()
        if not decoded:
            continue
        if "/" in decoded or _segment_has_pii(decoded):
            return f"/{first_decoded}/[redacted]"
        if not _is_known_storefront_slug(decoded):
            return f"/{first_decoded}/[other]"
        safe_parts.append(decoded.lower())

    return "/" + "/".join(safe_parts)


def path_priority_tier(path):
    """Return numeric priority tier (1 = highest priority commercial pages)."""
    p = normalise_path(path).lower()
    if p.startswith("/collections/macbook-") or p.startswith("/pages/macbook-"):
        return 1
    if p.startswith("/collections/iphone-") or p.startswith("/pages/iphone-"):
        return 2
    if p in ("/pages/prices", "/"):
        return 3
    if p.startswith(("/collections/", "/pages/", "/products/")) and "[redacted]" not in p and "[other]" not in p:
        return 4
    return 5


def friendly_page_name(path):
    """Turn a sanitised Shopify path into a clean human-readable page title."""
    p = normalise_path(path)
    if p == "/":
        return "Homepage"
    if p == "/pages/prices":
        return "All Repair Prices"
    if p == "/cart":
        return "Cart"
    if p == "/search":
        return "Search"
    if "[redacted]" in p or "[other]" in p:
        if p.startswith("/account"):
            return "Account Page"
        if p.startswith("/orders"):
            return "Order Page"
        if p.startswith("/checkouts"):
            return "Checkout Page"
        return "Storefront Page"
    slug = p.rsplit("/", 1)[-1].lower()
    if not slug:
        return "Storefront Page"
    tokens = slug.split("-")
    pretty = []
    for tok in tokens:
        if not tok:
            continue
        if tok == "macbook":
            pretty.append("MacBook")
        elif tok == "iphone":
            pretty.append("iPhone")
        elif tok == "ipad":
            pretty.append("iPad")
        elif re.match(r"^a\d{4}$", tok) or re.match(r"^m\d+$", tok):
            pretty.append(tok.upper())
        elif tok in ("se", "xr", "xs", "uk"):
            pretty.append(tok.upper())
        else:
            pretty.append(tok.capitalize())
    return " ".join(pretty) or "Storefront Page"


def normalise_device_type(raw_device):
    val = str(raw_device or "").strip().lower()
    if "mobile" in val or "phone" in val:
        return "mobile"
    if "tablet" in val or "ipad" in val:
        return "tablet"
    if "desktop" in val or "mac" in val or "windows" in val:
        return "desktop"
    return "desktop" if val == "web" else "unknown"


# ---------------------------------------------------------------------------
# PostHog API & blob_v2 unpacking
# ---------------------------------------------------------------------------

class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Reject HTTP 3xx redirects on authenticated API requests so Authorization headers never cross origins."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, "Redirect rejected", headers, fp)


_AUTH_OPENER = urllib.request.build_opener(_NoRedirectHandler())


def _urlopen_auth(req, timeout):
    """Execute authenticated request without following redirects; preserves monkeypatching of urllib.request.urlopen."""
    if urllib.request.urlopen is _ORIG_URLOPEN:
        return _AUTH_OPENER.open(req, timeout=timeout)
    return urllib.request.urlopen(req, timeout=timeout)


_ORIG_URLOPEN = urllib.request.urlopen


def _validate_posthog_host(raw_host):
    """Validate PostHog API host strictly (HTTPS only, no credentials/query/path) without echoing bad strings."""
    val = str(raw_host or "").strip().rstrip("/")
    try:
        parts = urllib.parse.urlsplit(val)
    except Exception:
        raise ValueError("Invalid PostHog host configuration") from None
    if (
        parts.scheme != "https"
        or not parts.hostname
        or parts.username is not None
        or parts.password is not None
        or parts.query
        or parts.fragment
        or parts.path not in ("", "/")
    ):
        raise ValueError("Invalid PostHog host configuration")
    try:
        port = parts.port
    except ValueError:
        raise ValueError("Invalid PostHog host configuration") from None
    host = parts.hostname
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    netloc = f"{host}:{port}" if port is not None else host
    return f"https://{netloc}"


HEADER_TOKEN_RE = re.compile(r"^[\x21-\x7e]{1,256}$")


class PostHogClient:
    def __init__(self, api_key, project_id=DEFAULT_POSTHOG_PROJECT_ID, host=DEFAULT_POSTHOG_HOST):
        key = str(api_key or "")
        if not HEADER_TOKEN_RE.match(key):
            raise ValueError("Invalid PostHog API key configuration")
        self.api_key = key
        pid = str(project_id or "").strip()
        if not re.match(r"^\d{1,12}$", pid):
            raise ValueError("Invalid PostHog project_id configuration")
        self.project_id = pid
        self.host = _validate_posthog_host(host)
        self.base = f"{self.host}/api/projects/{self.project_id}"

    def _headers(self, content_type=None):
        h = {"Authorization": f"Bearer {self.api_key}"}
        if content_type:
            h["Content-Type"] = content_type
        return h

    def hogql(self, sql, timeout=60):
        body = json.dumps({"query": {"kind": "HogQLQuery", "query": sql}}).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base}/query/",
            data=body,
            headers=self._headers("application/json"),
        )
        try:
            with _urlopen_auth(req, timeout=timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            raise RuntimeError(f"PostHog HogQL HTTP {exc.code}") from None
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError):
            raise RuntimeError("PostHog HogQL query failed (transport_error)") from None
        except (ValueError, UnicodeDecodeError):
            raise RuntimeError("PostHog HogQL query failed") from None
        if not isinstance(data, dict) or data.get("error"):
            raise RuntimeError("PostHog HogQL query failed")
        return data.get("results") or []

    def get_bytes(self, path, params=None, timeout=45):
        url = f"{self.base}{path}"
        if params:
            url += "?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers=self._headers())
        with _urlopen_auth(req, timeout=timeout) as resp:
            return resp.read()

    def fetch_session_blob_keys(self, session_id):
        try:
            raw = self.get_bytes(f"/session_recordings/{session_id}/snapshots/", {"blob_v2": "true"})
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return []
            raise RuntimeError(f"PostHog replay request failed (HTTP {exc.code})") from None
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError, ValueError):
            raise RuntimeError("PostHog replay request failed (transport_error)") from None
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise RuntimeError("PostHog replay response parse failed") from None
        if not isinstance(payload, dict):
            raise RuntimeError("PostHog replay response parse failed")
        sources = payload.get("sources")
        if sources is None:
            sources = []
        elif not isinstance(sources, list):
            raise RuntimeError("PostHog replay response parse failed")
        blob_keys = []
        for s in sources:
            if not isinstance(s, dict):
                raise RuntimeError("PostHog replay response parse failed")
            if s.get("source") == "blob_v2" and "blob_key" in s:
                blob_keys.append(s["blob_key"])
        return blob_keys

    def fetch_session_rrweb_events(self, session_id, max_blobs=24):
        blob_keys = self.fetch_session_blob_keys(session_id)
        if not blob_keys:
            return [], {}
        selected_keys = blob_keys[:max_blobs]
        chunks = []
        partial = len(blob_keys) > max_blobs
        # PostHog limits each blob_v2 range request to ~20 inclusive numeric keys; batch by span <= 15.
        for batch in _batch_blob_keys_by_span(selected_keys, max_span=15):
            try:
                raw = self.get_bytes(
                    f"/session_recordings/{session_id}/snapshots/",
                    {
                        "source": "blob_v2",
                        "start_blob_key": batch[0],
                        "end_blob_key": batch[-1],
                    },
                    timeout=60,
                )
            except urllib.error.HTTPError as exc:
                if exc.code == 404:
                    if chunks:
                        partial = True
                        break
                    return [], {}
                raise RuntimeError(f"PostHog replay request failed (HTTP {exc.code})") from None
            except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError, ValueError):
                raise RuntimeError("PostHog replay request failed (transport_error)") from None
            chunks.append(raw)
        combined = b"\n".join(chunks)
        events, stats = unpack_blob_v2_bytes(combined)
        if stats:
            stats["partial"] = partial
        return events, stats


def _batch_blob_keys_by_span(keys, max_span=15):
    """
    Group PostHog blob_v2 keys so each request's inclusive numeric span
    (end_blob_key - start_blob_key + 1) never exceeds max_span (PostHog caps
    inclusive numeric ranges at ~20 even when keys are sparse).
    """
    batches = []
    current = []
    start_num = None
    for key in keys:
        k_str = str(key)
        try:
            k_num = int(k_str)
        except ValueError:
            k_num = None

        if not current:
            current = [k_str]
            start_num = k_num
            continue

        if k_num is not None and start_num is not None:
            if k_num >= start_num and (k_num - start_num) < max_span and len(current) < max_span:
                current.append(k_str)
            else:
                batches.append(current)
                current = [k_str]
                start_num = k_num
        elif len(current) < max_span:
            current.append(k_str)
        else:
            batches.append(current)
            current = [k_str]
            start_num = k_num

    if current:
        batches.append(current)
    return batches


def decompress_rrweb_event(ev):
    """Decompress PostHog blob_v2 cv='2024-10' latin-1 gzip payloads into standard rrweb JSON."""
    if not isinstance(ev, dict):
        return ev
    if ev.get("cv") == "2024-10":
        ev = dict(ev)
        ev.pop("cv", None)
        data = ev.get("data")
        if isinstance(data, str):
            raw_bytes = data.encode("latin-1")
            ev["data"] = json.loads(gzip.decompress(raw_bytes).decode("utf-8"))
        elif isinstance(data, dict):
            new_data = dict(data)
            for key, val in data.items():
                if (
                    isinstance(val, str)
                    and len(val) >= 2
                    and ord(val[0]) == 0x1F
                    and ord(val[1]) == 0x8B
                ):
                    new_data[key] = json.loads(
                        gzip.decompress(val.encode("latin-1")).decode("utf-8")
                    )
            ev["data"] = new_data
    return ev


def unpack_blob_v2_bytes(raw_bytes):
    """
    Unpack raw PostHog blob_v2 NDJSON bytes into main-window rrweb events.

    Always splits raw bytes on b"\\n" (never str.splitlines()) so latin-1 gzip
    bytes containing 0x85 (NEL) or 0x0B/0x0C never corrupt line boundaries.
    """
    windows = {}
    parse_errors = 0

    for raw_line in raw_bytes.split(b"\n"):
        raw_line = raw_line.strip()
        if not raw_line:
            continue
        try:
            obj = json.loads(raw_line.decode("utf-8"))
        except Exception:
            parse_errors += 1
            continue

        wid = "default"
        candidates = []

        if isinstance(obj, list) and len(obj) == 2 and isinstance(obj[0], str):
            wid, payload = obj[0], obj[1]
            if isinstance(payload, str):
                try:
                    payload = json.loads(payload)
                except Exception:
                    parse_errors += 1
                    continue
            if isinstance(payload, list):
                candidates.extend(payload)
            else:
                candidates.append(payload)
        elif isinstance(obj, dict) and "window_id" in obj and "data" in obj:
            wid = str(obj["window_id"])
            payload = obj["data"]
            if isinstance(payload, list):
                candidates.extend(payload)
            else:
                candidates.append(payload)
        elif isinstance(obj, dict):
            candidates.append(obj)
        else:
            parse_errors += 1
            continue

        if not candidates:
            parse_errors += 1
            continue

        for item in candidates:
            if isinstance(item, str):
                try:
                    item = json.loads(item)
                except Exception:
                    parse_errors += 1
                    continue
            try:
                ev = decompress_rrweb_event(item)
            except Exception:
                parse_errors += 1
                continue
            if _is_valid_rrweb_event(ev):
                windows.setdefault(wid, []).append(ev)
            else:
                parse_errors += 1

    if not windows:
        return [], {"window_count": 0, "parse_errors": parse_errors, "clicks": 0, "max_scroll_y": 0}

    main_wid = max(windows.keys(), key=lambda w: len(windows[w]))
    main_events = sorted(windows[main_wid], key=lambda e: e["timestamp"])

    clicks = [
        e
        for e in main_events
        if e.get("type") == 3
        and isinstance(e.get("data"), dict)
        and e["data"].get("source") == 2
        and e["data"].get("type") == 2
    ]
    scrolls = [
        e
        for e in main_events
        if e.get("type") == 3
        and isinstance(e.get("data"), dict)
        and e["data"].get("source") == 3
    ]
    scroll_ys = [
        y
        for e in scrolls
        for y in (e["data"].get("y"),)
        if _is_bounded_number(y, -1000000, 10000000)
    ]
    max_scroll_y = max(scroll_ys, default=0)

    stats = {
        "window_count": len(windows),
        "main_window": main_wid,
        "event_count": len(main_events),
        "parse_errors": parse_errors,
        "clicks": len(clicks),
        "scroll_events": len(scrolls),
        "max_scroll_y": int(max_scroll_y),
    }
    return main_events, stats


def _is_bounded_number(val, min_val, max_val):
    if isinstance(val, bool):
        return False
    if isinstance(val, int):
        return min_val <= val <= max_val
    if isinstance(val, float):
        return math.isfinite(val) and min_val <= val <= max_val
    return False


def _is_valid_rrweb_event(ev):
    if not isinstance(ev, dict):
        return False
    ev_type = ev.get("type")
    ts = ev.get("timestamp")
    if isinstance(ev_type, bool) or not isinstance(ev_type, int):
        return False
    if not _is_bounded_number(ts, 0, 10**15):
        return False
    return True


RRWEB_URL_KEYS = frozenset({"href", "url", "currentUrl", "src"})
RRWEB_INPUT_TAGS = frozenset({"input", "textarea"})
RRWEB_STYLE_TAGS = frozenset({"style"})
RRWEB_ALLOWED_HTML_TAGS = frozenset({
    "html", "head", "body", "div", "span", "p", "a", "section", "article",
    "header", "footer", "nav", "main", "aside", "h1", "h2", "h3", "h4",
    "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd", "button", "input",
    "textarea", "select", "option", "optgroup", "form", "label", "fieldset",
    "legend", "img", "picture", "source", "svg", "path", "g", "circle",
    "rect", "line", "polyline", "polygon", "defs", "use", "symbol", "table",
    "thead", "tbody", "tfoot", "tr", "th", "td", "link", "style", "meta",
    "title", "br", "hr", "strong", "em", "b", "i", "small", "sup", "sub",
    "code", "pre", "blockquote", "figure", "figcaption", "iframe", "canvas",
    "video", "audio", "details", "summary", "dialog", "template", "noscript",
    "script",
})
RRWEB_ALLOWED_STRUCTURAL_KEYS = frozenset({
    "type", "timestamp", "data", "delay", "width", "height", "href", "node",
    "initialOffset", "left", "top", "id", "childNodes", "tagName", "attributes",
    "textContent", "name", "publicId", "systemId", "rootId", "isSVG", "isStyle",
    "needBlock", "compatMode", "source", "texts", "removes", "adds", "parentId",
    "nextId", "isShadow", "positions", "x", "y", "timeOffset", "pointerType",
    "text", "isChecked", "userTriggered", "_cssText", "cssText",
})
RRWEB_ALLOWED_ATTR_KEYS = frozenset({
    "class", "id", "style", "type", "role", "href", "src", "rel", "media",
    "width", "height", "viewBox", "d", "fill", "stroke", "stroke-width",
    "stroke-linecap", "stroke-linejoin", "xmlns", "tabindex", "disabled",
    "checked", "selected", "open", "hidden", "colspan", "rowspan", "dir",
    "lang", "target", "loading", "decoding", "fetchpriority", "crossorigin",
    "integrity", "as", "charset", "rows", "cols", "min", "max", "step",
})
RRWEB_BOOL_ATTR_KEYS = frozenset({"disabled", "checked", "selected", "open", "hidden"})
RRWEB_NUM_ATTR_KEYS = frozenset({"tabindex", "colspan", "rowspan", "rows", "cols", "min", "max", "step"})
RRWEB_DIM_ATTR_KEYS = frozenset({"width", "height", "stroke-width"})
RRWEB_ATTR_ENUM_ALLOWLIST = {
    "type": frozenset({
        "text", "email", "tel", "number", "search", "url", "password", "checkbox",
        "radio", "submit", "button", "reset", "hidden", "date", "time", "range",
        "file", "text/css", "text/javascript", "application/javascript", "module",
        "image/svg+xml", "image/png", "image/webp", "image/jpeg",
    }),
    "role": frozenset({
        "button", "link", "dialog", "alert", "status", "navigation", "main",
        "banner", "contentinfo", "complementary", "region", "list", "listitem",
        "tablist", "tab", "tabpanel", "menu", "menuitem", "group", "radiogroup",
        "radio", "checkbox", "switch", "progressbar", "presentation", "none",
        "img", "heading", "form", "search", "table", "row", "cell",
    }),
    "xmlns": frozenset({
        "http://www.w3.org/2000/svg",
        "http://www.w3.org/1999/xhtml",
        "http://www.w3.org/1999/xlink",
    }),
    "dir": frozenset({"ltr", "rtl", "auto"}),
    "lang": frozenset({"en", "en-gb", "en-us"}),
    "target": frozenset({"_blank", "_self", "_parent", "_top"}),
    "loading": frozenset({"lazy", "eager"}),
    "decoding": frozenset({"async", "sync", "auto"}),
    "fetchpriority": frozenset({"high", "low", "auto"}),
    "crossorigin": frozenset({"", "anonymous", "use-credentials"}),
    "as": frozenset({"style", "script", "font", "image", "fetch", "document"}),
    "charset": frozenset({"utf-8", "utf8"}),
    "stroke-linecap": frozenset({"butt", "round", "square"}),
    "stroke-linejoin": frozenset({"miter", "round", "bevel"}),
}
RRWEB_REL_TOKENS = frozenset({
    "stylesheet", "preload", "preconnect", "prefetch", "dns-prefetch", "icon",
    "canonical", "noopener", "noreferrer", "nofollow", "external", "alternate",
})
RRWEB_SRI_RE = re.compile(r"^sha(?:256|384|512)-[A-Za-z0-9+/=]{32,128}$")
RRWEB_MEDIA_RE = re.compile(
    r"^(?:(?:all|screen|print|only screen|not print)(?:\s+and\s+\((?:min|max)-(?:width|height):\s*\d+(?:\.\d+)?(?:px|em|rem)\))*|\((?:min|max)-(?:width|height):\s*\d+(?:\.\d+)?(?:px|em|rem)\))$",
    re.IGNORECASE,
)
RRWEB_DIM_RE = re.compile(r"^-?\d+(?:\.\d+)?(?:px|%|em|rem|vw|vh)?$", re.IGNORECASE)
RRWEB_NUM_RE = re.compile(r"^-?\d+(?:\.\d+)?$")
RRWEB_VIEWBOX_RE = re.compile(r"^-?\d+(?:\.\d+)?(?:\s+-?\d+(?:\.\d+)?){3}$")
RRWEB_SVG_PATH_D_RE = re.compile(r"^(?:\s*[MmLlHhVvCcSsQqTtAaZz]\s*(?:-?\d+(?:\.\d+)?[\s,]*)*)+$")
RRWEB_SVG_PAINT_KEYWORDS = frozenset({
    "none", "currentcolor", "transparent", "black", "white", "red", "green", "blue", "gray", "grey",
})
RRWEB_SVG_PAINT_COLOR_RE = re.compile(r"^(?:#[0-9a-f]{3,8}|rgba?\([0-9.,\s%]+\))$", re.IGNORECASE)
RRWEB_ALLOWED_DOM_IDS = frozenset({
    "quote-section", "starting-prices", "process-strip", "compare", "workshop",
    "faqs", "prices-by-model", "bench-cases", "closing-cta", "google-reviews",
    "common-faults", "identify", "prices", "warranty", "hero", "reviews",
    "main-content", "qw-s1", "qw-s2", "qw-s3", "qw-s4", "qwrescard",
    "qwwalkinerr", "qwpostcode", "mobile-sticky-cta", "icp-mobile-sticky-cta",
})
RRWEB_ALLOWED_CLASSES = frozenset({
    "qw-step", "qw-input", "qw-btn", "qw-btn-prompt", "qw-card", "qw-dev",
    "qw-loading", "qw-spinner", "qw-price-total-wrap", "qw-urgent",
    "ico11-shopify", "icp-page", "ic-repair-section", "ic-cta-link",
    "btn-dark", "btn-ghost", "hero-primary-cta", "icp-btn-dark",
    "icp-btn-ghost", "icp-btn-white", "icp-hero-primary-cta",
    "price-chip", "price-chip-top", "price-chip-model", "price-chip-val",
    "icp-price-chip", "icp-price-chip-model", "icp-price-chip-val",
    "icp-price-chip-sub", "wizard-intro-help", "replayer-wrapper",
    "replayer-mouse", "page-width", "hidden", "active", "open",
    "selected", "sel", "disabled", "grid", "flex", "container", "wrapper",
})
RRWEB_CSS_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
RRWEB_CSS_QUOTED_STR_RE = re.compile(r"\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'")
RRWEB_CSS_URL_RE = re.compile(r"url\(\s*(?:\"([^\"]*)\"|'([^']*)'|([^)\s\"']+))\s*\)", re.IGNORECASE)
RRWEB_CSS_IMPORT_RE = re.compile(r"@import\s+[^;]+;?", re.IGNORECASE)
RRWEB_ALLOWED_URL_HOSTS = frozenset({"icorrect.co.uk", "www.icorrect.co.uk", "cdn.shopify.com"})
RRWEB_CDN_EPOCH_V_RE = re.compile(r"^1[5-9]\d{8}$")
RRWEB_CDN_DIM_RE = re.compile(r"^[1-9]\d{1,3}$")
RRWEB_CDN_ALLOWED_FILENAMES = frozenset({
    "base.css",
    "theme.css",
    "application.css",
    "styles.css",
    "ic-brand.css",
    "ico-11-screen-repair.css",
    "ic-repair-kit.css",
    "quote-wizard.css",
    "quote-wizard.js",
    "quote-wizard-walkin.js",
    "posthog-cro-events.js",
    "global.js",
})
RRWEB_CDN_SAFE_SEG_RE = re.compile(r"^(?:s|files|cdn|shop|t|assets|\d{1,10})$")
RRWEB_MASK_NON_WS_RE = re.compile(r"\S")


def _mask_rrweb_visible_text(text):
    """Mask all non-whitespace characters (including Unicode) fail-closed while preserving layout shape."""
    if not text:
        return ""
    return RRWEB_MASK_NON_WS_RE.sub("*", str(text))


def _is_approved_class_token(tok):
    return tok in RRWEB_ALLOWED_CLASSES


RRWEB_ALLOWED_CSS_PROPS = frozenset({
    "display", "visibility", "opacity", "position", "top", "right", "bottom",
    "left", "width", "height", "min-width", "max-width", "min-height",
    "max-height", "margin", "margin-top", "margin-right", "margin-bottom",
    "margin-left", "padding", "padding-top", "padding-right", "padding-bottom",
    "padding-left", "color", "background-color", "border", "border-color",
    "border-width", "border-style", "border-radius", "font-size", "font-weight",
    "line-height", "text-align", "z-index", "overflow", "overflow-x",
    "overflow-y", "flex", "flex-direction", "justify-content", "align-items",
    "gap", "box-sizing", "pointer-events", "cursor",
})
RRWEB_SAFE_CSS_KEYWORDS = frozenset({
    "none", "block", "inline", "inline-block", "flex", "inline-flex", "grid",
    "hidden", "visible", "scroll", "auto", "relative", "absolute", "fixed",
    "sticky", "static", "inherit", "initial", "unset", "center", "left",
    "right", "top", "bottom", "bold", "normal", "solid", "dashed", "dotted",
    "transparent", "currentcolor", "red", "blue", "green", "black", "white",
    "gray", "grey", "row", "column", "wrap", "nowrap", "space-between",
    "space-around", "stretch", "flex-start", "flex-end", "border-box",
    "content-box", "pointer", "default", "!important",
})
RRWEB_SAFE_CSS_ATOM_RE = re.compile(
    r"^(?:#[0-9a-f]{3,8}|-?\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|s|ms)?|rgba?\([0-9.,\s%]+\))$",
    re.IGNORECASE,
)


def _is_safe_css_value(raw_val):
    val = str(raw_val or "").strip()
    if not val or len(val) > 120:
        return False
    if "--" in val or "url(" in val.lower() or "attr(" in val.lower() or '"' in val or "'" in val:
        return False
    # Allow rgb()/rgba() as single token by normalizing inner spaces
    collapsed = re.sub(r"\(\s*([^()]+?)\s*\)", lambda m: "(" + re.sub(r"\s+", "", m.group(1)) + ")", val)
    tokens = collapsed.split()
    if not tokens:
        return False
    for tok in tokens:
        low = tok.lower()
        if low in RRWEB_SAFE_CSS_KEYWORDS or RRWEB_SAFE_CSS_ATOM_RE.match(tok):
            continue
        return False
    return True


def _scrub_rrweb_inline_style(style_text):
    """Rebuild inline style strictly from allowlisted visual CSS properties and safe values."""
    if not style_text:
        return ""
    cleaned = RRWEB_CSS_COMMENT_RE.sub("", str(style_text))
    safe_decls = []
    for decl in cleaned.split(";"):
        if ":" not in decl:
            continue
        prop, val = decl.split(":", 1)
        prop_name = prop.strip().lower()
        val_clean = val.strip()
        if prop_name in RRWEB_ALLOWED_CSS_PROPS and _is_safe_css_value(val_clean):
            safe_decls.append(f"{prop_name}: {val_clean}")
    return "; ".join(safe_decls) + (";" if safe_decls else "")


RRWEB_ALLOWED_CSS_TAGS = frozenset({
    "*", "html", "body", "main", "header", "footer", "nav", "section", "article",
    "aside", "div", "span", "p", "a", "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li", "button", "input", "textarea", "select", "option", "form",
    "label", "img", "svg", "path", "table", "thead", "tbody", "tr", "th", "td",
    "iframe", "canvas",
})
RRWEB_ALLOWED_CSS_PSEUDOS = frozenset({
    "hover", "focus", "active", "disabled", "checked", "first-child", "last-child",
    "before", "after", "root",
})
RRWEB_CSS_SELECTOR_PART_RE = re.compile(r"([.#]?[a-zA-Z0-9_-]+|\*|::?[a-zA-Z-]+|[>+~,])")


def _is_safe_css_selector(selector):
    sel = str(selector or "").strip()
    if not sel or len(sel) > 160:
        return False
    if "[" in sel or "]" in sel or '"' in sel or "'" in sel or "@" in sel:
        return False
    parts = RRWEB_CSS_SELECTOR_PART_RE.findall(sel)
    reconstructed = "".join(parts)
    if re.sub(r"\s+", "", sel) != reconstructed:
        return False
    for tok in parts:
        if tok in (">", "+", "~", ",", "*"):
            continue
        if tok.startswith(":"):
            if tok.lstrip(":").lower() not in RRWEB_ALLOWED_CSS_PSEUDOS:
                return False
        elif tok.startswith("."):
            if tok[1:] not in RRWEB_ALLOWED_CLASSES:
                return False
        elif tok.startswith("#"):
            if tok[1:].lower() not in RRWEB_ALLOWED_DOM_IDS:
                return False
        else:
            if tok.lower() not in RRWEB_ALLOWED_CSS_TAGS:
                return False
    return True


def _scrub_rrweb_css(css_text):
    """Sanitize <style> blocks: allowlist ONLY safe selectors and safe visual declarations."""
    if not css_text:
        return ""
    cleaned = RRWEB_CSS_COMMENT_RE.sub("", str(css_text))
    cleaned = RRWEB_CSS_IMPORT_RE.sub("", cleaned)
    cleaned = RRWEB_CSS_URL_RE.sub("", cleaned)
    cleaned = RRWEB_CSS_QUOTED_STR_RE.sub("", cleaned)
    safe_rules = []
    for match in re.finditer(r"([^{}@]+)\{([^{}]*)\}", cleaned):
        raw_sel = match.group(1).strip()
        raw_body = match.group(2)
        if not _is_safe_css_selector(raw_sel):
            continue
        body = _scrub_rrweb_inline_style(raw_body)
        if body:
            safe_rules.append(f"{raw_sel} {{ {body} }}")
    return " ".join(safe_rules)


def _scrub_rrweb_attributes(attrs):
    """Preserve only explicitly approved structural DOM attributes with strict per-attribute value validation."""
    if not isinstance(attrs, dict):
        return {}
    clean_attrs = {}
    for k, v in attrs.items():
        if not isinstance(k, str) or k not in RRWEB_ALLOWED_ATTR_KEYS:
            continue
        if isinstance(v, bool):
            if k in RRWEB_BOOL_ATTR_KEYS:
                clean_attrs[k] = v
            continue
        if isinstance(v, (int, float)):
            if (k in RRWEB_NUM_ATTR_KEYS or k in RRWEB_DIM_ATTR_KEYS) and _is_bounded_number(v, -10**6, 10**6):
                clean_attrs[k] = v
            continue
        if not isinstance(v, str):
            continue
        s = v.strip()
        low = s.lower()
        if k in ("href", "src"):
            safe_url = scrub_rrweb_url(s, strip_query=False)
            if safe_url:
                clean_attrs[k] = safe_url
        elif k == "style":
            safe_style = _scrub_rrweb_inline_style(s)
            if safe_style:
                clean_attrs[k] = safe_style
        elif k == "id":
            if low in RRWEB_ALLOWED_DOM_IDS:
                clean_attrs[k] = s
        elif k == "class":
            safe_tokens = [tok for tok in s.split() if _is_approved_class_token(tok)]
            if safe_tokens:
                clean_attrs[k] = " ".join(safe_tokens)
        elif k in RRWEB_BOOL_ATTR_KEYS:
            if low in ("", k):
                clean_attrs[k] = low
        elif k in RRWEB_ATTR_ENUM_ALLOWLIST:
            if low in RRWEB_ATTR_ENUM_ALLOWLIST[k]:
                clean_attrs[k] = s if k == "xmlns" else low
        elif k == "rel":
            rel_tokens = [tok for tok in low.split() if tok in RRWEB_REL_TOKENS]
            if rel_tokens:
                clean_attrs[k] = " ".join(rel_tokens)
        elif k == "media":
            if len(s) <= 80 and RRWEB_MEDIA_RE.match(s):
                clean_attrs[k] = s
        elif k == "integrity":
            if RRWEB_SRI_RE.match(s):
                clean_attrs[k] = s
        elif k in RRWEB_DIM_ATTR_KEYS:
            if len(s) <= 16 and RRWEB_DIM_RE.match(s):
                clean_attrs[k] = s
        elif k in RRWEB_NUM_ATTR_KEYS:
            if len(s) <= 16 and RRWEB_NUM_RE.match(s):
                clean_attrs[k] = s
        elif k == "viewBox":
            if len(s) <= 64 and RRWEB_VIEWBOX_RE.match(s):
                clean_attrs[k] = s
        elif k == "d":
            if 0 < len(s) <= 4000 and RRWEB_SVG_PATH_D_RE.match(s):
                clean_attrs[k] = s
        elif k in ("fill", "stroke"):
            if low in RRWEB_SVG_PAINT_KEYWORDS or (len(s) <= 40 and RRWEB_SVG_PAINT_COLOR_RE.match(s)):
                clean_attrs[k] = s
    return clean_attrs


def scrub_rrweb_text(text):
    """Scrub URL credentials, emails, UK postcodes, UK phones, and street addresses from rrweb text."""
    if not text:
        return ""
    cleaned = str(text)
    cleaned = URL_CREDS_RE.sub(r"\1", cleaned)
    cleaned = MAILTO_RE.sub("mailto:[email redacted]", cleaned)
    cleaned = TEL_RE.sub("tel:[phone redacted]", cleaned)
    cleaned = ENCODED_EMAIL_RE.sub("[email redacted]", cleaned)
    cleaned = EMAIL_RE.sub("[email redacted]", cleaned)
    cleaned = UK_POSTCODE_RE.sub("[postcode redacted]", cleaned)
    cleaned = PHONE_RE.sub("[phone redacted]", cleaned)
    cleaned = STREET_ADDRESS_RE.sub("[address redacted]", cleaned)
    return cleaned


def _strip_netloc_credentials(parts):
    host = parts.hostname or ""
    if not host:
        return ""
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    try:
        port = parts.port
    except ValueError:
        port = None
    return f"{host}:{port}" if port is not None else host


def scrub_rrweb_url(raw_url, strip_query=False):
    """
    Constrain recorded URLs to approved storefront/CDN origins, strip URL
    credentials, drop unknown CDN filenames and non-epoch query params, and
    redact PII or non-approved paths before writing/rendering.
    """
    if not raw_url:
        return ""
    val = str(raw_url).strip()
    low = val.lower()
    if low.startswith("mailto:"):
        return "mailto:[email redacted]"
    if low.startswith("tel:"):
        return "tel:[phone redacted]"
    try:
        parts = urllib.parse.urlsplit(val)
    except Exception:
        return ""

    host = (parts.hostname or "").lower()
    clean_netloc = _strip_netloc_credentials(parts)

    if parts.scheme and parts.scheme.lower() not in ("http", "https"):
        return ""

    if host and host not in RRWEB_ALLOWED_URL_HOSTS:
        return "https://[external-origin]"

    is_shopify_asset_url = (
        host == "cdn.shopify.com"
        or (host in ("icorrect.co.uk", "www.icorrect.co.uk") and (parts.path or "").startswith("/cdn/shop/"))
    )
    if is_shopify_asset_url and not strip_query:
        raw_segs = [seg for seg in (parts.path or "").split("/") if seg]
        if (
            len(raw_segs) >= 2
            and all(RRWEB_CDN_SAFE_SEG_RE.match(seg) for seg in raw_segs[:-1])
            and raw_segs[-1].lower() in RRWEB_CDN_ALLOWED_FILENAMES
        ):
            clean_path = "/" + "/".join(raw_segs)
            clean_query = ""
            if parts.query:
                q_pairs = urllib.parse.parse_qsl(parts.query, keep_blank_values=True)
                safe_pairs = []
                for k, v in q_pairs:
                    kl = k.lower()
                    if kl == "v" and RRWEB_CDN_EPOCH_V_RE.match(v):
                        safe_pairs.append(("v", v))
                    elif kl in ("width", "height") and RRWEB_CDN_DIM_RE.match(v):
                        safe_pairs.append((kl, v))
                clean_query = urllib.parse.urlencode(safe_pairs)
            return urllib.parse.urlunsplit(("https", clean_netloc, clean_path, clean_query, ""))
        return f"https://{clean_netloc}/[asset]"

    clean_path = normalise_path(parts.path) if parts.path else "/"
    if parts.scheme and clean_netloc:
        return urllib.parse.urlunsplit((parts.scheme.lower(), clean_netloc, clean_path, "", ""))
    return clean_path


RRWEB_CSS_KEYS = frozenset({"_cssText", "cssText", "rule", "style"})
RRWEB_ALLOWED_INC_SOURCES = frozenset({0, 1, 2, 3, 4, 5, 6})


def _scrub_rrweb_value(obj, parent_key=None, event_type=None, in_input=False, in_style=False):
    if isinstance(obj, bool):
        return obj
    if isinstance(obj, (int, float)):
        if _is_bounded_number(obj, -10**15, 10**15):
            return obj
        return 0
    if isinstance(obj, str):
        if in_input and parent_key in ("textContent", "value", "text"):
            return "[input redacted]" if obj.strip() else ""
        if parent_key in RRWEB_CSS_KEYS:
            return _scrub_rrweb_css(obj)
        if parent_key in RRWEB_URL_KEYS:
            return scrub_rrweb_url(obj, strip_query=(event_type == 4 and parent_key == "href"))
        if parent_key == "tagName":
            tag_low = obj.strip().lower()
            return tag_low if tag_low in RRWEB_ALLOWED_HTML_TAGS else "div"
        if parent_key == "name":
            return "html" if obj.strip().lower() == "html" else ""
        if parent_key in ("publicId", "systemId", "compatMode"):
            return "CSS1Compat" if parent_key == "compatMode" and obj.strip() == "CSS1Compat" else ""
        if parent_key == "textContent":
            if in_style:
                return _scrub_rrweb_css(obj)
            return _mask_rrweb_visible_text(obj)
        return _mask_rrweb_visible_text(obj)
    if isinstance(obj, list):
        return [
            _scrub_rrweb_value(
                item,
                parent_key=parent_key,
                event_type=event_type,
                in_input=in_input,
                in_style=in_style,
            )
            for item in obj
        ]
    if isinstance(obj, dict):
        tag_name = str(obj.get("tagName") or "").lower()
        next_in_input = in_input or (tag_name in RRWEB_INPUT_TAGS)
        next_in_style = in_style or (tag_name in RRWEB_STYLE_TAGS) or bool(obj.get("isStyle"))
        if event_type == 3 and obj.get("source") == 5:
            next_in_input = True
        out = {}
        for k, v in obj.items():
            if not isinstance(k, str) or k not in RRWEB_ALLOWED_STRUCTURAL_KEYS:
                continue
            if k == "attributes" and isinstance(v, dict):
                out[k] = _scrub_rrweb_attributes(v)
            elif k == "text" and event_type == 3 and obj.get("source") == 5 and isinstance(v, str):
                out[k] = "[input redacted]" if v.strip() else ""
            elif k == "texts" and event_type == 3 and obj.get("source") == 0 and isinstance(v, list):
                masked_texts = []
                for entry in v:
                    if (
                        isinstance(entry, dict)
                        and _is_bounded_number(entry.get("id"), 0, 10**9)
                        and isinstance(entry.get("value"), str)
                    ):
                        masked_texts.append({
                            "id": int(entry["id"]),
                            "value": _mask_rrweb_visible_text(entry["value"]),
                        })
                out[k] = masked_texts
            else:
                out[k] = _scrub_rrweb_value(
                    v,
                    parent_key=k,
                    event_type=event_type,
                    in_input=next_in_input,
                    in_style=next_in_style,
                )
        return out
    return obj


def scrub_rrweb_events(events):
    """
    Allowlist only visual rrweb event types (0..4, dropping type=5 Custom events
    and non-visual incremental sources such as StyleSheetRule/AdoptedStyleSheet),
    mask user inputs and visible DOM text, strip URL credentials and CSS strings,
    and normalise non-finite numbers before writing events.json or rendering HTML.
    """
    scrubbed = []
    for ev in events or []:
        if not isinstance(ev, dict):
            continue
        ev_type = ev.get("type")
        if isinstance(ev_type, bool) or not isinstance(ev_type, int) or not (0 <= ev_type <= 4):
            continue
        if ev_type == 3:
            data = ev.get("data")
            if not isinstance(data, dict):
                continue
            src = data.get("source")
            if isinstance(src, bool) or not isinstance(src, int) or src not in RRWEB_ALLOWED_INC_SOURCES:
                continue
        scrubbed.append(_scrub_rrweb_value(ev, event_type=ev_type))
    return scrubbed


# ---------------------------------------------------------------------------
# Funnel & friction classification
# ---------------------------------------------------------------------------

def classify_funnel_from_counts(
    reached_device=0,
    reached_model=0,
    reached_fault=0,
    reached_price=0,
    reached_book=0,
    lead_actions=0,
    book_attempts=0,
):
    """Compute canonical funnel progress from full-session stage counts."""
    attempts_count = int(book_attempts or 0)
    if int(reached_book or 0) > 0:
        highest_rank = FUNNEL_STAGE_RANK["book"]
    elif int(reached_price or 0) > 0 or attempts_count > 0:
        highest_rank = FUNNEL_STAGE_RANK["price"]
    elif int(reached_fault or 0) > 0:
        highest_rank = FUNNEL_STAGE_RANK["fault"]
    elif int(reached_model or 0) > 0:
        highest_rank = FUNNEL_STAGE_RANK["model"]
    elif int(reached_device or 0) > 0:
        highest_rank = FUNNEL_STAGE_RANK["device"]
    else:
        highest_rank = 0

    lead_count = int(lead_actions or 0)
    if highest_rank == 0:
        return {
            "max_step": "pre_wizard",
            "drop_off_step": "pre_wizard",
            "converted": False,
            "reached_stages": [],
            "lead_action": lead_count > 0,
            "lead_actions": lead_count,
            "book_attempts": attempts_count,
            "attempted_book": attempts_count > 0,
        }

    max_step = FUNNEL_STAGES[highest_rank - 1]
    converted = max_step == "book"
    drop_off_step = "none" if converted else max_step
    reached_stages = list(FUNNEL_STAGES[:highest_rank])
    return {
        "max_step": max_step,
        "drop_off_step": drop_off_step,
        "converted": converted,
        "reached_stages": reached_stages,
        "lead_action": lead_count > 0,
        "lead_actions": lead_count,
        "book_attempts": attempts_count,
        "attempted_book": attempts_count > 0,
    }


def classify_funnel_progress(events_list):
    """
    Classify quote-wizard funnel progress across:
    device, model, fault, price, book.

    Accepts a list of event dicts:
      {"event": str, "step": Any, "action": Any, "reason": Any, "properties": dict}
    Only confirmed checkout events (`checkout_redirected`, `Checkout Started`,
    `Order Completed`, `purchase_completed`) count as `book` (`converted=True`).
    Pre-checkout click events (`book_now_clicked`, `proceed_to_checkout_clicked`,
    `wizard_proceed`, and `wizard_conversion` with action in
    ('book_repair', 'book_diagnostic')) are tracked separately as `book_attempts`
    so failed cart/checkout attempts remain visible in the `price` drop-off report.
    `email_quote`, `question_submit`, and `contact_submit` are tracked as `lead_action`.
    """
    reached_device = 0
    reached_model = 0
    reached_fault = 0
    reached_price = 0
    checkout_confirmed = 0
    book_attempts = 0
    lead_actions = 0

    for item in events_list:
        ev_name = str(item.get("event") or "").strip()
        props = item.get("properties") if isinstance(item.get("properties"), dict) else {}
        step_val = item.get("step") if item.get("step") is not None else props.get("step")
        raw_action = item.get("action") if item.get("action") is not None else props.get("action")
        action = str(raw_action or "").strip().lower()

        if ev_name in CHECKOUT_CONFIRMED_EVENTS:
            checkout_confirmed += 1
        elif ev_name in BOOK_ATTEMPT_EVENTS:
            book_attempts += 1
            reached_price += 1
        elif ev_name == "wizard_conversion":
            if action in BOOK_CONVERSION_ACTIONS:
                book_attempts += 1
                reached_price += 1
            elif action == "email_quote":
                reached_price += 1
                lead_actions += 1
            elif action in LEAD_CONVERSION_ACTIONS:
                reached_device += 1
                lead_actions += 1
        elif ev_name == "book_now_validation_failed":
            reached_price += 1
        elif ev_name in ("wizard_resolution", "wizard_resolution_abandoned", "wizard_postcode_entered", "email_quote_clicked"):
            reached_fault += 1
        elif ev_name in PRICE_EVENTS:
            reached_price += 1
        elif ev_name == "wizard_step":
            step_str = str(step_val).strip().lower() if step_val is not None else ""
            if step_str in ("price", "quote"):
                reached_price += 1
            elif step_str in ("3", "3.0", "4", "4.0", "fault", "issue", "resolution"):
                reached_fault += 1
            elif step_str in ("2", "2.0", "model"):
                reached_model += 1
            else:
                reached_device += 1
        elif ev_name == "wizard_series_preselect":
            reached_model += 1
        elif ev_name == "wizard_abandoned":
            reached_device += 1

    return classify_funnel_from_counts(
        reached_device=reached_device,
        reached_model=reached_model,
        reached_fault=reached_fault,
        reached_price=reached_price,
        reached_book=checkout_confirmed,
        lead_actions=lead_actions,
        book_attempts=book_attempts,
    )


def score_session_friction(session):
    """Compute a deterministic friction priority score so --render-top picks high-signal replays."""
    score = 0
    score += int(session.get("rage_clicks", 0)) * 30
    score += int(session.get("dead_clicks", 0)) * 15
    score += int(session.get("validation_failures", 0)) * 25
    score += int(session.get("out_of_area_hits", 0)) * 12
    if int(session.get("book_attempts", 0)) > 0 and not session.get("converted"):
        score += 22

    drop = session.get("drop_off_step", "pre_wizard")
    if drop == "price":
        score += 28
    elif drop == "fault":
        score += 20
    elif drop == "model":
        score += 16
    elif drop == "device":
        score += 12

    tier = session.get("priority_tier", 5)
    if tier == 1:
        score += 18
    elif tier == 2:
        score += 12
    elif tier == 3:
        score += 8

    if session.get("device_type") == "mobile" and score > 0:
        score += 6

    return score


def _safe_hogql_int(val):
    """Convert a HogQL numeric cell safely without echoing malformed upstream values in exceptions."""
    if val is None:
        return 0
    if isinstance(val, bool):
        return int(val)
    if isinstance(val, int) and -10**12 <= val <= 10**12:
        return val
    if isinstance(val, float) and math.isfinite(val) and -10**12 <= val <= 10**12:
        return int(val)
    if isinstance(val, str):
        s = val.strip()
        if re.match(r"^-?\d{1,12}$", s):
            return int(s)
    raise RuntimeError("PostHog HogQL row parse failed")


def _unpack_hogql_session_row(row):
    if not isinstance(row, (list, tuple)) or len(row) != 22:
        raise RuntimeError("PostHog HogQL row parse failed")
    return row


def query_recent_sessions(ph, days=1, max_sessions=25):
    """
    Query recent non-internal sessions (duration >= 10s), prioritising key
    commercial journeys (/collections/macbook-*, /pages/macbook-*,
    /collections/iphone-*, /pages/prices, /).

    Computes all funnel stage reach and friction flags directly across ALL
    session events via HogQL countIf(...) (never from a capped event sample).
    """
    candidate_limit = max(max_sessions * 4, 80)
    sql = f"""
    SELECT
      properties.$session_id AS sid,
      min(timestamp) AS first_ts,
      dateDiff('second', min(timestamp), max(timestamp)) AS dur_s,
      argMin(properties.$pathname, timestamp) AS landing_path,
      groupUniqArray(12)(properties.$pathname) AS visited_paths,
      any(coalesce(properties.device_type, lower(properties.$device_type), 'unknown')) AS dev_type,
      countIf(event = '$rageclick') AS rage_clicks,
      countIf(event = '$dead_click') AS dead_clicks,
      max(
        multiIf(
          event = 'scroll_depth_75', 75,
          event = 'scroll_depth_50', 50,
          event = 'scroll_depth_25', 25,
          0
        )
      ) AS max_scroll_pct,
      countIf(event = 'book_now_validation_failed') AS validation_failures,
      countIf(event = 'wizard_out_of_area') AS out_of_area_hits,
      countIf(
        event IN ('wizard_abandoned', 'wizard_step', 'wizard_series_preselect')
        OR (
          event = 'wizard_conversion'
          AND lower(coalesce(toString(properties.action), '')) IN ('question_submit', 'contact_submit')
        )
      ) AS reached_device,
      countIf(
        event = 'wizard_series_preselect'
        OR (
          event = 'wizard_step'
          AND lower(coalesce(toString(properties.step), '')) IN ('2', '2.0', 'model')
        )
      ) AS reached_model,
      countIf(
        event IN ('wizard_resolution', 'wizard_resolution_abandoned', 'wizard_postcode_entered', 'email_quote_clicked')
        OR (
          event = 'wizard_step'
          AND lower(coalesce(toString(properties.step), '')) IN ('3', '3.0', '4', '4.0', 'fault', 'issue', 'resolution')
        )
      ) AS reached_fault,
      countIf(
        event IN (
          'wizard_service_selected', 'wizard_courier_quoted',
          'wizard_mailin_confirmed', 'wizard_out_of_area',
          'wizard_slot_selected', 'book_now_validation_failed',
          'book_now_clicked', 'proceed_to_checkout_clicked', 'wizard_proceed'
        )
        OR (
          event = 'wizard_step'
          AND lower(coalesce(toString(properties.step), '')) IN ('price', 'quote')
        )
        OR (
          event = 'wizard_conversion'
          AND lower(coalesce(toString(properties.action), '')) IN ('email_quote', 'book_repair', 'book_diagnostic')
        )
      ) AS reached_price,
      countIf(
        event IN ('checkout_redirected', 'Checkout Started', 'Order Completed', 'purchase_completed')
      ) AS reached_book,
      countIf(
        event IN ('book_now_clicked', 'proceed_to_checkout_clicked', 'wizard_proceed')
        OR (
          event = 'wizard_conversion'
          AND lower(coalesce(toString(properties.action), '')) IN ('book_repair', 'book_diagnostic')
        )
      ) AS book_attempts,
      countIf(
        event = 'wizard_conversion'
        AND lower(coalesce(toString(properties.action), '')) IN ('email_quote', 'question_submit', 'contact_submit')
      ) AS lead_actions,
      countIf(event = 'wizard_out_of_area') > 0 AS has_out_of_area,
      countIf(event = '$rageclick') > 0 AS has_rage_click,
      countIf(event = 'book_now_validation_failed') > 0 AS has_validation_fail,
      groupUniqArray(12)(
        multiIf(
          event = 'book_now_validation_failed',
          coalesce(toString(properties.reason), ''),
          ''
        )
      ) AS raw_validation_reasons
    FROM events
    WHERE timestamp >= now() - INTERVAL {int(days)} DAY
      AND properties.$session_id IS NOT NULL
      AND properties.$host IN ('icorrect.co.uk', 'www.icorrect.co.uk')
      AND event IN (
        '$pageview', '$pageleave', '$rageclick', '$dead_click',
        'scroll_depth_25', 'scroll_depth_50', 'scroll_depth_75',
        'faq_expanded',
        'wizard_entry', 'wizard_step', 'wizard_series_preselect',
        'wizard_resolution', 'wizard_service_selected',
        'wizard_postcode_entered', 'wizard_courier_quoted',
        'wizard_mailin_confirmed', 'wizard_out_of_area',
        'wizard_slot_selected', 'wizard_abandoned',
        'wizard_resolution_abandoned', 'book_now_validation_failed',
        'email_quote_clicked', 'book_now_clicked',
        'proceed_to_checkout_clicked', 'wizard_proceed',
        'checkout_redirected', 'wizard_conversion',
        'Checkout Started', 'Order Completed', 'purchase_completed'
      )
    GROUP BY sid
    HAVING dur_s >= 10
      AND countIf(
        coalesce(properties.$current_url, '') LIKE '%preview_theme_id%'
        OR coalesce(properties.$current_url, '') LIKE '%_ab=0%'
      ) = 0
      AND countIf(distinct_id LIKE '%@icorrect.co.uk%') = 0
    ORDER BY first_ts DESC
    LIMIT {int(candidate_limit)}
    """
    rows = ph.hogql(sql)
    sessions = []

    for row in rows:
        (
            sid,
            first_ts,
            dur_s,
            landing_path,
            visited_paths,
            dev_type,
            rage_clicks,
            dead_clicks,
            max_scroll_pct,
            validation_failures,
            out_of_area_hits,
            reached_device,
            reached_model,
            reached_fault,
            reached_price,
            reached_book,
            book_attempts,
            lead_actions,
            has_out_of_area,
            has_rage_click,
            has_validation_fail,
            raw_validation_reasons,
        ) = _unpack_hogql_session_row(row)

        if not isinstance(sid, str) or not sid.strip():
            raise RuntimeError("PostHog HogQL row parse failed")

        dur_i = _safe_hogql_int(dur_s)
        rage_i = _safe_hogql_int(rage_clicks)
        dead_i = _safe_hogql_int(dead_clicks)
        scroll_i = _safe_hogql_int(max_scroll_pct)
        val_fail_i = _safe_hogql_int(validation_failures)
        ooa_i = _safe_hogql_int(out_of_area_hits)
        r_dev_i = _safe_hogql_int(reached_device)
        r_mod_i = _safe_hogql_int(reached_model)
        r_flt_i = _safe_hogql_int(reached_fault)
        r_prc_i = _safe_hogql_int(reached_price)
        r_bok_i = _safe_hogql_int(reached_book)
        book_att_i = _safe_hogql_int(book_attempts)
        lead_i = _safe_hogql_int(lead_actions)

        landing = normalise_path(landing_path)
        paths = [normalise_path(p) for p in (visited_paths or []) if p]
        if landing not in paths:
            paths.insert(0, landing)

        best_tier = min((path_priority_tier(p) for p in paths), default=5)
        focus_path = min(paths, key=lambda p: (path_priority_tier(p), paths.index(p)))

        val_reasons = [
            normalise_validation_reason(reason_val)
            for reason_val in (raw_validation_reasons or [])
            if str(reason_val or "").strip()
        ]

        funnel = classify_funnel_from_counts(
            reached_device=r_dev_i,
            reached_model=r_mod_i,
            reached_fault=r_flt_i,
            reached_price=r_prc_i,
            reached_book=r_bok_i,
            lead_actions=lead_i,
            book_attempts=book_att_i,
        )
        sess = {
            "session_id": str(sid),
            "short_id": hashlib.sha256(str(sid).encode("utf-8")).hexdigest()[:12],
            "first_ts": str(first_ts),
            "duration_s": dur_i,
            "landing_path": landing,
            "focus_path": focus_path,
            "priority_tier": best_tier,
            "device_type": normalise_device_type(dev_type),
            "rage_clicks": rage_i,
            "dead_clicks": dead_i,
            "max_scroll_pct": scroll_i,
            "validation_failures": val_fail_i,
            "validation_reasons": val_reasons,
            "out_of_area_hits": ooa_i,
            "has_out_of_area": bool(has_out_of_area) or ooa_i > 0,
            "has_rage_click": bool(has_rage_click) or rage_i > 0,
            "has_validation_fail": bool(has_validation_fail) or val_fail_i > 0,
            **funnel,
        }
        sess["friction_score"] = score_session_friction(sess)
        sessions.append(sess)

    # Prioritise commercial tier first, then friction score, then recency
    sessions.sort(
        key=lambda s: (s["priority_tier"], -s["friction_score"], s["first_ts"]),
    )
    return sessions[:max_sessions]


def summarise_sessions(sessions):
    """Aggregate funnel counts, device splits, top drop-off step, and max 4 top friction patterns."""
    total = len(sessions)
    device_counts = {"mobile": 0, "desktop": 0, "tablet": 0, "unknown": 0}
    funnel_counts = {stage: 0 for stage in FUNNEL_STAGES}
    drop_counts = {stage: 0 for stage in ("device", "model", "fault", "price")}
    pre_wizard_count = 0

    for s in sessions:
        dev = s.get("device_type", "unknown")
        device_counts[dev] = device_counts.get(dev, 0) + 1
        for st in s.get("reached_stages", []):
            if st in funnel_counts:
                funnel_counts[st] += 1
        drop = s.get("drop_off_step", "pre_wizard")
        if drop in drop_counts:
            drop_counts[drop] += 1
        elif drop == "pre_wizard":
            pre_wizard_count += 1

    all_drops = {**drop_counts, "pre_wizard": pre_wizard_count}
    top_drop_step = None
    top_drop_count = 0
    for stage in ("price", "fault", "model", "device", "pre_wizard"):
        if all_drops[stage] > top_drop_count:
            top_drop_step = stage
            top_drop_count = all_drops[stage]

    patterns = []

    def _top_page(subset):
        counts = {}
        for item in subset:
            p = normalise_path(item.get("focus_path") or item.get("landing_path") or "/")
            counts[p] = counts.get(p, 0) + 1
        if not counts:
            return "/", 0
        best_p = max(counts.keys(), key=lambda k: counts[k])
        return best_p, counts[best_p]

    def _dev_split(subset):
        m = sum(1 for item in subset if item.get("device_type") == "mobile")
        d = sum(1 for item in subset if item.get("device_type") == "desktop")
        return f"{m} mobile, {d} desktop"

    def _plural(count, singular):
        return f"{count} {singular}" if count == 1 else f"{count} {singular}s"

    # Pattern 1: Price screen abandonment (saw quote, did not book)
    price_drops = [s for s in sessions if s.get("drop_off_step") == "price"]
    if price_drops:
        pg, pg_cnt = _top_page(price_drops)
        ooa = sum(1 for s in price_drops if s.get("out_of_area_hits", 0) > 0)
        val_fail = sum(1 for s in price_drops if s.get("validation_failures", 0) > 0)
        extra_bits = []
        if ooa:
            extra_bits.append(f"{ooa} hit London courier out-of-area")
        if val_fail:
            extra_bits.append(f"{val_fail} hit booking form validation errors")
        extra_note = f" ({'; '.join(extra_bits)})" if extra_bits else ""
        patterns.append({
            "key": "price_drop_off",
            "severity": len(price_drops) * 35 + val_fail * 20,
            "count": len(price_drops),
            "title": "Visitors saw their repair price and left without booking",
            "detail": (
                f"{_plural(len(price_drops), 'session')} ({_dev_split(price_drops)}) reached the price screen "
                f"and stopped{extra_note}. Most common page: {friendly_page_name(pg)} ({pg}, {_plural(pg_cnt, 'session')})."
            ),
            "next_action": (
                "Review the price screen trust proof, courier/mail-in clarity, and booking CTA contrast "
                f"on {pg}."
            ),
        })

    # Pattern 2: Rage clicks or dead clicks (broken/confusing tap targets)
    frustrated = [
        s for s in sessions if s.get("rage_clicks", 0) > 0 or s.get("dead_clicks", 0) > 0
    ]
    if frustrated:
        pg, pg_cnt = _top_page(frustrated)
        total_rage = sum(s.get("rage_clicks", 0) for s in frustrated)
        total_dead = sum(s.get("dead_clicks", 0) for s in frustrated)
        patterns.append({
            "key": "rage_dead_clicks",
            "severity": total_rage * 30 + total_dead * 18 + len(frustrated) * 15,
            "count": len(frustrated),
            "title": "Repeated clicks on unresponsive elements",
            "detail": (
                f"{_plural(len(frustrated), 'session')} ({_dev_split(frustrated)}) triggered "
                f"{_plural(total_rage, 'rage click')} and {_plural(total_dead, 'dead click')}. "
                f"Most affected page: {friendly_page_name(pg)} ({pg}, {_plural(pg_cnt, 'session')})."
            ),
            "next_action": (
                f"Inspect the rendered replay keyframes for {pg} to see which card, tab, or button "
                "users expected to respond."
            ),
        })

    # Pattern 3: Booking validation errors
    val_sessions = [s for s in sessions if s.get("validation_failures", 0) > 0]
    if val_sessions:
        pg, _ = _top_page(val_sessions)
        reasons = {}
        for s in val_sessions:
            for r in s.get("validation_reasons", []):
                code = normalise_validation_reason(r)
                reasons[code] = reasons.get(code, 0) + 1
        top_reason_code = max(reasons.keys(), key=lambda k: reasons[k]) if reasons else "missing_required_field"
        top_reason_plain = VALIDATION_REASON_PLAIN_ENGLISH.get(
            top_reason_code,
            "a booking form validation error",
        )
        patterns.append({
            "key": "booking_validation",
            "severity": len(val_sessions) * 40,
            "count": len(val_sessions),
            "title": "Booking form validation blocked ready-to-book visitors",
            "detail": (
                f"{_plural(len(val_sessions), 'session')} ({_dev_split(val_sessions)}) hit booking validation failures "
                f"(most common reason: {top_reason_plain}) on {friendly_page_name(pg)} ({pg})."
            ),
            "next_action": (
                f"Clarify inline field guidance for {top_reason_plain} before the Book button so high-intent "
                "users can complete checkout on the first attempt."
            ),
        })

    # Pattern 4: Mid-wizard drop-off (model or fault step)
    mid_drops = [s for s in sessions if s.get("drop_off_step") in ("model", "fault")]
    if mid_drops:
        pg, pg_cnt = _top_page(mid_drops)
        model_cnt = sum(1 for s in mid_drops if s.get("drop_off_step") == "model")
        fault_cnt = sum(1 for s in mid_drops if s.get("drop_off_step") == "fault")
        patterns.append({
            "key": "mid_wizard_drop",
            "severity": len(mid_drops) * 24,
            "count": len(mid_drops),
            "title": "Shoppers stalled while picking their model or fault",
            "detail": (
                f"{_plural(len(mid_drops), 'session')} ({_dev_split(mid_drops)}) left mid-quote "
                f"({model_cnt} at model selection, {fault_cnt} at fault selection). "
                f"Top page: {friendly_page_name(pg)} ({pg}, {_plural(pg_cnt, 'session')})."
            ),
            "next_action": (
                "Make the A-number model helper and common fault labels clearer above the fold "
                f"on {pg}."
            ),
        })

    # Pattern 5: Landing without starting quote tool (with shallow scroll)
    pre_drops = [s for s in sessions if s.get("drop_off_step") == "pre_wizard"]
    if pre_drops:
        pg, pg_cnt = _top_page(pre_drops)
        shallow = sum(1 for s in pre_drops if s.get("max_scroll_pct", 0) < 50)
        patterns.append({
            "key": "pre_wizard_bounce",
            "severity": len(pre_drops) * 14,
            "count": len(pre_drops),
            "title": "Engaged visitors left without starting the quote tool",
            "detail": (
                f"{_plural(len(pre_drops), 'session')} ({_dev_split(pre_drops)}) stayed 10s+ without entering "
                f"the quote tool ({shallow} scrolled under 50%). "
                f"Most common landing page: {friendly_page_name(pg)} ({pg}, {_plural(pg_cnt, 'session')})."
            ),
            "next_action": (
                f"Check hero price clarity and the primary quote button visibility on mobile for {pg}."
            ),
        })

    patterns.sort(key=lambda p: p["severity"], reverse=True)
    top_patterns = patterns[:4]

    if top_patterns:
        concrete_next_action = top_patterns[0]["next_action"]
    else:
        concrete_next_action = "No critical friction spikes detected today; continue monitoring quote conversion rate."

    lead_action_sessions = sum(
        1 for s in sessions if s.get("lead_action") or int(s.get("lead_actions", 0)) > 0
    )

    return {
        "total_sessions": total,
        "device_counts": device_counts,
        "funnel_counts": funnel_counts,
        "lead_action_sessions": lead_action_sessions,
        "drop_counts": drop_counts,
        "pre_wizard_count": pre_wizard_count,
        "top_drop_off_step": top_drop_step or "none",
        "top_drop_off_label": STAGE_LABELS.get(top_drop_step or "", "No single dominant drop-off"),
        "top_drop_off_count": top_drop_count,
        "top_patterns": top_patterns,
        "concrete_next_action": concrete_next_action,
    }


# ---------------------------------------------------------------------------
# Slack Block Kit digest formatting & delivery
# ---------------------------------------------------------------------------

def build_slack_payload(days, summary, rendered_sessions=None):
    """
    Build a crisp, plain-English Slack Block Kit digest:
      - Max 4 top friction patterns
      - Top drop-off step
      - Single concrete next action
      - ZERO '->' arrows, ZERO em/en dashes, ZERO PII
    """
    rendered_sessions = rendered_sessions or []
    total = summary.get("total_sessions", 0)
    dev = summary.get("device_counts", {})
    fc = summary.get("funnel_counts", {})
    top_patterns = (summary.get("top_patterns") or [])[:4]
    drop_label = sanitise_plain_english(summary.get("top_drop_off_label", "None"))
    drop_count = int(summary.get("top_drop_off_count", 0))
    next_action = sanitise_plain_english(summary.get("concrete_next_action", ""))

    window_label = "Last 24 hours" if int(days) == 1 else f"Last {int(days)} days"
    header_text = "Daily Session Replay & CRO Digest (icorrect.co.uk)"
    context_text = sanitise_plain_english(
        f"{window_label} | {total} sessions reviewed "
        f"({dev.get('mobile', 0)} mobile, {dev.get('desktop', 0)} desktop, {dev.get('tablet', 0)} tablet) | "
        "Non-internal visits 10s+"
    )

    lead_action_sessions = int(summary.get("lead_action_sessions", 0))
    funnel_text = sanitise_plain_english(
        "*Quote Funnel Snapshot*\n"
        f"• Entered quote tool: *{fc.get('device', 0)}*\n"
        f"• Reached model picker: *{fc.get('model', 0)}*\n"
        f"• Reached fault selection: *{fc.get('fault', 0)}*\n"
        f"• Saw price screen: *{fc.get('price', 0)}*\n"
        f"• Clicked book or checkout: *{fc.get('book', 0)}*\n"
        f"• Lead actions (email quote or enquiry): *{lead_action_sessions}*\n"
        f"• *Top drop-off step:* {drop_label} ({drop_count} sessions)"
    )

    blocks = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": header_text, "emoji": True},
        },
        {
            "type": "context",
            "elements": [{"type": "mrkdwn", "text": context_text}],
        },
        {"type": "divider"},
        {
            "type": "section",
            "text": {"type": "mrkdwn", "text": funnel_text},
        },
        {"type": "divider"},
    ]

    if top_patterns:
        blocks.append({
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"*:mag: Top Friction Patterns ({len(top_patterns)} priority)*",
            },
        })
        for idx, pat in enumerate(top_patterns, start=1):
            title = sanitise_plain_english(pat["title"])
            detail = sanitise_plain_english(pat["detail"])
            action = sanitise_plain_english(pat["next_action"])
            blocks.append({
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": (
                        f"*{idx}. {title}*\n"
                        f"• *What happened:* {detail}\n"
                        f"• *Suggested fix:* {action}"
                    ),
                },
            })
    else:
        blocks.append({
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": ":white_check_mark: *Session Health:* No major friction patterns flagged today.",
            },
        })

    blocks.append({"type": "divider"})
    blocks.append({
        "type": "section",
        "text": {
            "type": "mrkdwn",
            "text": f"*:dart: Concrete Next Action*\n{next_action}",
        },
    })

    if rendered_sessions:
        render_lines = [
            f"Session `{r['short_id']}` on `{normalise_path(r.get('focus_path', '/'))}` ({r['device_type']}, {r['keyframe_count']} keyframes)"
            for r in rendered_sessions
        ]
        blocks.append({
            "type": "context",
            "elements": [
                {
                    "type": "mrkdwn",
                    "text": sanitise_plain_english("Rendered locally for review: " + "; ".join(render_lines)),
                }
            ],
        })

    # Plain-text fallback for notifications and terminal dry-run output
    fallback = [
        header_text,
        context_text,
        "",
        "Quote Funnel Snapshot:",
        f"  - Entered quote tool: {fc.get('device', 0)}",
        f"  - Reached model picker: {fc.get('model', 0)}",
        f"  - Reached fault selection: {fc.get('fault', 0)}",
        f"  - Saw price screen: {fc.get('price', 0)}",
        f"  - Clicked book or checkout: {fc.get('book', 0)}",
        f"  - Lead actions (email quote or enquiry): {lead_action_sessions}",
        f"  - Top drop-off step: {drop_label} ({drop_count} sessions)",
        "",
        f"Top Friction Patterns ({len(top_patterns)}):",
    ]
    for idx, pat in enumerate(top_patterns, start=1):
        fallback.append(
            f"  {idx}. {sanitise_plain_english(pat['title'])}: {sanitise_plain_english(pat['detail'])}"
        )
        fallback.append(f"     Suggested fix: {sanitise_plain_english(pat['next_action'])}")
    fallback.append("")
    fallback.append(f"Concrete Next Action: {next_action}")

    return sanitise_plain_english("\n".join(fallback)), blocks


SLACK_RETRYABLE_REJECTION_ERRORS = frozenset({
    "invalid_auth",
    "not_authed",
    "account_inactive",
    "token_revoked",
    "token_expired",
    "missing_scope",
    "channel_not_found",
    "not_in_channel",
    "is_archived",
    "cant_post_to_channel",
    "restricted_action",
})


def _safe_slack_error_code(raw_err):
    val = str(raw_err or "").strip().lower()
    if val in KNOWN_SLACK_ERROR_CODES:
        return val
    return "api_error"


def post_to_slack(text, blocks, channel, file_creds):
    """
    Prefer SLACK_AUTOMATIONS_BOT_TOKEN, then SLACK_BOT_TOKEN, then SLACK_USER_TOKEN.

    Falls back to the next token ONLY after a definitive rejection (HTTP 401/403
    or a Slack auth/permission rejection error code). Stops immediately on
    timeouts or ambiguous transport errors so a digest is never delivered twice.
    Records only fixed error codes and never raw response bodies or tokens.
    """
    tokens = [
        ("SLACK_AUTOMATIONS_BOT_TOKEN", get_cred("SLACK_AUTOMATIONS_BOT_TOKEN", file_creds)),
        ("SLACK_BOT_TOKEN", get_cred("SLACK_BOT_TOKEN", file_creds)),
        ("SLACK_USER_TOKEN", get_cred("SLACK_USER_TOKEN", file_creds)),
    ]
    errors = []
    for name, tok in tokens:
        if not tok:
            continue
        if not HEADER_TOKEN_RE.match(str(tok)):
            errors.append(f"{name}: invalid_token")
            continue
        payload = json.dumps({
            "channel": channel,
            "text": text,
            "blocks": blocks,
            "unfurl_links": False,
            "unfurl_media": False,
        }).encode("utf-8")
        req = urllib.request.Request(
            "https://slack.com/api/chat.postMessage",
            data=payload,
            headers={
                "Authorization": f"Bearer {tok}",
                "Content-Type": "application/json; charset=utf-8",
            },
        )
        try:
            with _urlopen_auth(req, timeout=20) as resp:
                res = json.load(resp)
        except urllib.error.HTTPError as exc:
            errors.append(f"{name}: http_{exc.code}")
            if exc.code in (401, 403):
                continue
            raise RuntimeError(f"Slack post failed ({'; '.join(errors)})") from None
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError):
            errors.append(f"{name}: transport_error")
            raise RuntimeError(f"Slack post failed ({'; '.join(errors)})") from None
        except (ValueError, UnicodeDecodeError):
            errors.append(f"{name}: invalid_response")
            raise RuntimeError(f"Slack post failed ({'; '.join(errors)})") from None
        if isinstance(res, dict) and res.get("ok"):
            raw_ts = str(res.get("ts") or "").strip()
            safe_ts = raw_ts if re.match(r"^\d{10}\.\d{6}$", raw_ts) else "unknown"
            return name, safe_ts
        err_code = _safe_slack_error_code(res.get("error") if isinstance(res, dict) else None)
        errors.append(f"{name}: {err_code}")
        if err_code not in SLACK_RETRYABLE_REJECTION_ERRORS:
            raise RuntimeError(f"Slack post failed ({'; '.join(errors)})")
    if not errors:
        raise RuntimeError("Slack post failed (no_tokens_configured)")
    raise RuntimeError(f"Slack post failed ({'; '.join(errors)})")


# ---------------------------------------------------------------------------
# Local rrweb Replayer visual renderer (Playwright Chromium + ffmpeg)
# ---------------------------------------------------------------------------

REPLAYER_HTML = """<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/rrweb@2.0.0-alpha.14/dist/style.min.css" />
  <script src="https://cdn.jsdelivr.net/npm/rrweb@2.0.0-alpha.14/dist/rrweb.min.js"></script>
  <style>
    html, body { margin: 0; padding: 0; background: #111; overflow: hidden; }
    #stage { position: relative; transform-origin: top left; }
    .replayer-wrapper { position: relative !important; width: fit-content; height: fit-content; }
    .replayer-wrapper > iframe { display: block !important; border: 0 !important; background: #fff !important; }
    .replayer-wrapper > canvas { position: absolute !important; top: 0 !important; left: 0 !important; pointer-events: none !important; z-index: 999990 !important; }
    .replayer-mouse {
      position: absolute !important;
      width: 20px !important; height: 20px !important;
      margin-left: -10px !important; margin-top: -10px !important;
      background: rgba(255, 45, 85, 0.85) !important;
      border: 2px solid #fff !important;
      border-radius: 50% !important;
      box-shadow: 0 0 8px rgba(0,0,0,0.6) !important;
      z-index: 999999 !important;
      pointer-events: none !important;
    }
    #hud {
      position: fixed; top: 8px; right: 12px; z-index: 9999999;
      background: rgba(17,24,39,0.88); color: #fff;
      font: 600 13px/1.3 monospace; padding: 6px 10px; border-radius: 6px;
    }
  </style>
</head>
<body>
  <div id="hud">loading...</div>
  <div id="stage"></div>
  <script>
    window.__ready = false;
    window.__err = null;
    (async () => {
      try {
        const res = await fetch('/events.json');
        const events = await res.json();
        const clean = events.filter(e => e && typeof e.type === 'number' && e.type >= 0 && e.type <= 5);
        window.__t0 = clean[0].timestamp;
        window.__t1 = clean[clean.length - 1].timestamp;
        window.__dur = window.__t1 - window.__t0;
        const meta = clean.find(e => e.type === 4)?.data || { width: 1280, height: 720 };
        window.__meta = meta;
        const stage = document.getElementById('stage');
        const scale = Math.min(1280 / (meta.width || 1280), 720 / (meta.height || 720));
        stage.style.transform = `scale(${scale})`;
        window.__replayer = new rrweb.Replayer(clean, {
          root: stage,
          UNSAFE_replayCanvas: false,
          mouseTail: { duration: 600, lineCap: 'round', lineWidth: 3, strokeStyle: 'rgba(255,45,85,0.6)' },
          loadTimeout: 3000,
          skipInactive: false,
          insertStyleRules: [
            '.qw-step { animation: none !important; opacity: 1 !important; transform: none !important; }',
            '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; }'
          ],
        });
        window.__replayer.pause(0);
        window.__seek = (ms) => {
          window.__replayer.pause(ms);
          document.getElementById('hud').textContent = `t=${(ms/1000).toFixed(1)}s / ${(window.__dur/1000).toFixed(1)}s | ${meta.width}x${meta.height}`;
        };
        window.__ready = true;
      } catch (e) {
        window.__err = String(e && e.stack || e);
      }
    })();
  </script>
</body>
</html>
"""


def render_rrweb_session(events, out_dir, short_id, max_mp4_seconds=45):
    """
    Render decompressed rrweb events into labelled keyframe PNGs and an MP4 video
    using local Playwright Chromium + rrweb Replayer + ffmpeg.
    """
    from playwright.sync_api import sync_playwright

    clean = [e for e in events if _is_valid_rrweb_event(e) and 0 <= e["type"] <= 4]
    has_full_snapshot = any(e.get("type") == 2 for e in clean)
    if len(clean) < 2 or not has_full_snapshot:
        raise RuntimeError("Recording does not contain a renderable FullSnapshot")

    clean = scrub_rrweb_events(clean)

    session_dir = pathlib.Path(out_dir) / f"session_{short_id}"
    frames_dir = session_dir / "frames"
    session_dir.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(frames_dir, ignore_errors=True)
    frames_dir.mkdir(parents=True, exist_ok=True)

    events_path = session_dir / "events.json"
    events_path.write_text(json.dumps(clean, allow_nan=False), encoding="utf-8")

    t0, t1 = clean[0]["timestamp"], clean[-1]["timestamp"]
    dur_ms = max(1000, int(t1 - t0))
    clicks_ms = sorted(set(
        int(e["timestamp"] - t0)
        for e in clean
        if e.get("type") == 3
        and isinstance(e.get("data"), dict)
        and e["data"].get("source") == 2
        and e["data"].get("type") == 2
    ))

    class _Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/":
                body = REPLAYER_HTML.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif self.path == "/events.json":
                body = events_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_response(404)
                self.end_headers()

        def log_message(self, *args):
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), _Handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    keyframes = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.goto(f"http://127.0.0.1:{port}/", wait_until="networkidle")
            page.wait_for_function("window.__ready === true || window.__err !== null", timeout=25000)
            err = page.evaluate("window.__err")
            if err:
                raise RuntimeError("rrweb Replayer init failed")
            time.sleep(2.0)

            # Capture 1fps frames up to max_mp4_seconds for compact MP4 playback
            capped_ms = min(dur_ms, int(max_mp4_seconds * 1000))
            step_ms = max(1000, int(capped_ms / max(1, max_mp4_seconds)))
            times_ms = list(range(0, capped_ms + 1, step_ms))
            if times_ms[-1] < capped_ms:
                times_ms.append(capped_ms)

            for idx, ms in enumerate(times_ms):
                page.evaluate(f"window.__seek({ms})")
                time.sleep(0.06)
                page.screenshot(path=str(frames_dir / f"frame_{idx:03d}.png"))

            # Save labelled keyframes: start, up to 6 clicks (+350ms), and end
            key_moments = [("00_start", min(dur_ms, 500))]
            for idx, cms in enumerate(clicks_ms[:6], start=1):
                key_moments.append((f"click{idx}_{cms / 1000:.1f}s", min(dur_ms, cms + 350)))
            key_moments.append(("99_end", dur_ms))

            for label, ms in key_moments:
                page.evaluate(f"window.__seek({ms})")
                time.sleep(0.12)
                png_path = session_dir / f"key_{label}.png"
                page.screenshot(path=str(png_path))
                keyframes.append(str(png_path))

            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()

    mp4_path = session_dir / f"replay_{short_id}.mp4"
    mp4_created = None
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-framerate", "2",
                "-i", str(frames_dir / "frame_%03d.png"),
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                str(mp4_path),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        mp4_created = str(mp4_path)
    except Exception:
        mp4_created = None

    return {
        "session_dir": str(session_dir),
        "keyframes": keyframes,
        "keyframe_count": len(keyframes),
        "mp4_path": mp4_created,
        "duration_s": round(dur_ms / 1000.0, 1),
    }


FIXED_RENDER_ERRORS = frozenset({
    "PostHog replay request failed (transport_error)",
    "PostHog replay response parse failed",
    "Recording does not contain a renderable FullSnapshot",
    "rrweb Replayer init failed",
})


def _safe_render_error_code(exc):
    """Map renderer exceptions to fixed codes so raw exception text never leaks to stderr."""
    msg = str(exc)
    if msg in FIXED_RENDER_ERRORS:
        return msg
    if re.match(r"^PostHog replay request failed \(HTTP \d{3}\)$", msg):
        return msg
    if isinstance(exc, ImportError):
        return "renderer_dependency_missing"
    if isinstance(exc, TimeoutError):
        return "render_timeout"
    return "render_failed"


def render_top_sessions(ph, sessions, render_top, output_dir, failed_out=None):
    """Render up to render_top highest-friction sessions that have valid blob_v2 snapshots."""
    if render_top <= 0:
        return []
    ranked = sorted(
        sessions,
        key=lambda s: (-s.get("friction_score", 0), s.get("priority_tier", 5), -s.get("duration_s", 0)),
    )
    rendered = []
    for sess in ranked:
        if len(rendered) >= render_top:
            break
        sid = sess["session_id"]
        short_id = sess["short_id"]
        try:
            events, stats = ph.fetch_session_rrweb_events(sid)
            if not events:
                if isinstance(stats, dict) and int(stats.get("parse_errors", 0)) > 0:
                    raise RuntimeError("PostHog replay response parse failed")
                continue
            artifact = render_rrweb_session(events, output_dir, short_id)
            rendered.append({
                "short_id": short_id,
                "focus_path": sess["focus_path"],
                "device_type": sess["device_type"],
                "drop_off_step": sess["drop_off_step"],
                "friction_score": sess["friction_score"],
                "rrweb_stats": stats,
                **artifact,
            })
        except Exception as exc:
            err_code = _safe_render_error_code(exc)
            if isinstance(failed_out, list):
                failed_out.append({"short_id": short_id, "error": err_code})
            sys.stderr.write(
                f"[render] skipped session {short_id}: {err_code}\n"
            )
    return rendered


# ---------------------------------------------------------------------------
# CLI entrypoint
# ---------------------------------------------------------------------------

def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Automated Daily PostHog Session Replay & CRO Friction Swarm Runner (ICO-212)"
    )
    ap.add_argument("--days", type=int, default=1, help="Lookback window in days (default: 1)")
    ap.add_argument("--max-sessions", type=int, default=25, help="Max prioritised sessions to analyse (default: 25)")
    ap.add_argument("--render-top", type=int, default=0, help="Render keyframes/MP4 for top N friction sessions (default: 0)")
    ap.add_argument("--output-dir", default=DEFAULT_OUTPUT_DIR, help="Local output directory for rendered keyframes/MP4")
    ap.add_argument("--env-file", default=DEFAULT_ENV_FILE, help="Optional .env file path")
    ap.add_argument("--channel", default=DEFAULT_SLACK_CHANNEL, help="Slack channel ID (#icorrect-seo)")
    ap.add_argument("--dry-run", action="store_true", help="Print digest without posting to Slack")
    ap.add_argument("--post-slack", action="store_true", help="Post Slack Block Kit digest to Slack")
    ap.add_argument("--save-report", default="", help="Optional path to save redacted JSON report")
    args = ap.parse_args(argv)

    file_creds = load_env_file(args.env_file)
    api_key = get_cred("POSTHOG_API_KEY", file_creds)
    project_id = get_cred("POSTHOG_PROJECT_ID", file_creds, DEFAULT_POSTHOG_PROJECT_ID)
    host = get_cred("POSTHOG_HOST", file_creds, DEFAULT_POSTHOG_HOST)
    if not api_key:
        raise SystemExit("POSTHOG_API_KEY is required (set in environment or --env-file)")

    ph = PostHogClient(api_key=api_key, project_id=project_id, host=host)
    sessions = query_recent_sessions(ph, days=args.days, max_sessions=args.max_sessions)
    summary = summarise_sessions(sessions)
    render_failures = []
    rendered = render_top_sessions(ph, sessions, args.render_top, args.output_dir, failed_out=render_failures)

    if args.render_top > 0 and render_failures and not rendered:
        sys.stderr.write(
            f"[render] all {len(render_failures)} attempted session renders failed\n"
        )
        return 1

    fallback_text, blocks = build_slack_payload(args.days, summary, rendered_sessions=rendered)
    print(fallback_text)

    if rendered:
        print("\nRendered replay artefacts:")
        for item in rendered:
            print(
                f"  - Session {item['short_id']} ({item['focus_path']}, {item['device_type']}, "
                f"drop-off: {item['drop_off_step']}): "
                f"{item['keyframe_count']} keyframes in {item['session_dir']}"
                + (f", MP4: {item['mp4_path']}" if item.get("mp4_path") else "")
            )

    if args.save_report:
        out = pathlib.Path(args.save_report)
        out.parent.mkdir(parents=True, exist_ok=True)
        # Strip full session IDs and local replay artifact paths, then recursively redact all strings
        safe_sessions = []
        for s in sessions:
            row_copy = {k: v for k, v in s.items() if k != "session_id"}
            if "landing_path" in row_copy:
                row_copy["landing_path"] = normalise_path(row_copy["landing_path"])
            if "focus_path" in row_copy:
                row_copy["focus_path"] = normalise_path(row_copy["focus_path"])
            if "validation_reasons" in row_copy:
                row_copy["validation_reasons"] = [
                    normalise_validation_reason(r) for r in (row_copy["validation_reasons"] or [])
                ]
            safe_sessions.append(row_copy)
        safe_rendered = [
            {
                "short_id": r.get("short_id", ""),
                "focus_path": normalise_path(r.get("focus_path", "/")),
                "device_type": r.get("device_type", ""),
                "drop_off_step": r.get("drop_off_step", ""),
                "keyframe_count": r.get("keyframe_count", 0),
            }
            for r in rendered
        ]
        report_payload = redact_payload({
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "days": args.days,
            "project_id": project_id,
            "summary": summary,
            "sessions": safe_sessions,
            "rendered": safe_rendered,
        })
        out.write_text(json.dumps(report_payload, indent=2), encoding="utf-8")
        print(f"\nSaved report to {out}")

    if args.post_slack and not args.dry_run:
        used_tok, ts = post_to_slack(fallback_text, blocks, args.channel, file_creds)
        safe_ts = ts if isinstance(ts, str) and re.match(r"^\d{10}\.\d{6}$", ts) else "unknown"
        print(f"\nPosted digest to Slack channel {args.channel} via {used_tok} (ts={safe_ts})")

    return 0


if __name__ == "__main__":
    sys.exit(main())
