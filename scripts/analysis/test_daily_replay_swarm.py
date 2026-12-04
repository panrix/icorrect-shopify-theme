#!/usr/bin/env python3
"""Unit tests for daily_replay_swarm.py and posthog-cro-events.js (ICO-212)."""

import gzip
import http.client
import io
import json
import pathlib
import subprocess
import unittest
import urllib.error
import urllib.request
from unittest import mock

import daily_replay_swarm as drs

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]


class TestBlobV2Unpacking(unittest.TestCase):
    def _gzip_latin1(self, obj):
        return gzip.compress(json.dumps(obj).encode("utf-8")).decode("latin-1")

    def test_unpacks_full_and_partial_cv_2024_10_gzip_and_handles_raw_nel_bytes(self):
        # Construct payloads that exercise both full-data gzip and partial dict-field gzip
        full_snapshot_data = {
            "node": {"type": 0, "id": 1, "childNodes": [{"type": 1, "name": "html"}]},
            "initialOffset": {"left": 0, "top": 0},
        }
        inc_adds = [{"parentId": 1, "node": {"type": 2, "tagName": "div", "textContent": "MacBook Pro" * 20}}]

        ev_meta = {"type": 4, "timestamp": 1000, "data": {"width": 390, "height": 844, "href": "https://icorrect.co.uk/collections/macbook-screen-repair-prices"}}
        ev_full = {"type": 2, "timestamp": 1010, "cv": "2024-10", "data": self._gzip_latin1(full_snapshot_data)}
        ev_inc_partial = {
            "type": 3,
            "timestamp": 1250,
            "cv": "2024-10",
            "data": {
                "source": 0,
                "adds": self._gzip_latin1(inc_adds),
                "removes": [],
            },
        }
        ev_click = {"type": 3, "timestamp": 1500, "data": {"source": 2, "type": 2, "id": 10, "x": 120, "y": 240}}
        ev_scroll = {"type": 3, "timestamp": 1800, "data": {"source": 3, "id": 1, "x": 0, "y": 920}}
        # Secondary window with fewer events (should not be chosen as main window)
        ev_other_win = {"type": 4, "timestamp": 1005, "data": {"width": 390, "height": 844}}

        # Embed actual raw UTF-8 NEL bytes (U+0085 -> b"\xc2\x85") inside a JSON line
        # using ensure_ascii=False to prove str.splitlines() WOULD break the line while
        # raw_bytes.split(b"\n") preserves it cleanly.
        ev_nel_marker = {"type": 5, "timestamp": 1900, "data": {"tag": "nel\u0085safe"}}

        lines = [
            json.dumps(["win-main", json.dumps(ev_scroll)], ensure_ascii=False),
            json.dumps(["win-main", ev_meta], ensure_ascii=False),
            json.dumps(["win-main", ev_full], ensure_ascii=False),
            json.dumps(["win-main", ev_inc_partial], ensure_ascii=False),
            json.dumps(["win-main", ev_click], ensure_ascii=False),
            json.dumps(["win-main", ev_nel_marker], ensure_ascii=False),
            json.dumps(["win-aux", ev_other_win], ensure_ascii=False),
        ]
        raw_bytes = ("\n".join(lines) + "\n").encode("utf-8")

        # Prove the fixture actually contains raw UTF-8 NEL bytes that break str.splitlines()
        self.assertIn(b"\xc2\x85", raw_bytes)
        self.assertGreater(
            len(raw_bytes.decode("utf-8").splitlines()),
            len([ln for ln in raw_bytes.split(b"\n") if ln.strip()]),
        )

        events, stats = drs.unpack_blob_v2_bytes(raw_bytes)
        self.assertEqual(stats["window_count"], 2)
        self.assertEqual(stats["main_window"], "win-main")
        self.assertEqual(stats["parse_errors"], 0)
        self.assertEqual(len(events), 6)
        self.assertEqual([e["timestamp"] for e in events], [1000, 1010, 1250, 1500, 1800, 1900])
        self.assertEqual(events[-1]["data"]["tag"], "nel\u0085safe")

        # Verify full decompression and cv removal
        full_ev = events[1]
        self.assertNotIn("cv", full_ev)
        self.assertEqual(full_ev["data"]["node"]["id"], 1)

        # Verify partial sub-field decompression
        inc_ev = events[2]
        self.assertNotIn("cv", inc_ev)
        self.assertIsInstance(inc_ev["data"]["adds"], list)
        self.assertEqual(inc_ev["data"]["adds"][0]["parentId"], 1)

        # Verify interaction stats
        self.assertEqual(stats["clicks"], 1)
        self.assertEqual(stats["max_scroll_y"], 920)

    def test_malformed_timestamp_null_and_bad_scroll_y_do_not_abort_replay(self):
        valid_a = {"type": 4, "timestamp": 1000, "data": {"width": 390, "height": 844}}
        bad_null_ts = {"type": 3, "timestamp": None, "data": {"source": 2}}
        bad_bool_ts = {"type": 3, "timestamp": True, "data": {"source": 2}}
        bad_scroll = {"type": 3, "timestamp": 1200, "data": {"source": 3, "y": "not-a-number"}}
        good_scroll = {"type": 3, "timestamp": 1300, "data": {"source": 3, "y": 420}}
        valid_b = {"type": 3, "timestamp": 1500, "data": {"source": 2, "type": 2}}
        raw = "\n".join([
            json.dumps(["win-1", valid_b]),
            json.dumps(["win-1", bad_null_ts]),
            json.dumps(["win-1", bad_bool_ts]),
            '["win-1", {"type": 3, "timestamp": 1e309, "data": {"source": 2}}]',
            f'["win-1", {{"type": 3, "timestamp": {10**400}, "data": {{"source": 2}}}}]',
            '["win-1", {"type": 3, "timestamp": 1250, "data": {"source": 3, "y": 1e309}}]',
            f'["win-1", {{"type": 3, "timestamp": 1260, "data": {{"source": 3, "y": {10**400}}}}}]',
            "42",
            '"unexpected-scalar"',
            '["win-1", []]',
            json.dumps(["win-1", bad_scroll]),
            json.dumps(["win-1", good_scroll]),
            json.dumps(["win-1", valid_a]),
        ]).encode("utf-8")
        events, stats = drs.unpack_blob_v2_bytes(raw)
        self.assertEqual([e["timestamp"] for e in events], [1000, 1200, 1250, 1260, 1300, 1500])
        self.assertEqual(stats["parse_errors"], 7)
        self.assertEqual(stats["max_scroll_y"], 420)
        # Scrubbing normalises overflowing/non-finite numbers so strict RFC JSON serialization succeeds
        scrubbed = drs.scrub_rrweb_events(events)
        strict_json = json.dumps(scrubbed, allow_nan=False)
        self.assertNotIn("Infinity", strict_json)
        self.assertNotIn("NaN", strict_json)


class TestFunnelClassification(unittest.TestCase):
    def test_pre_wizard_session(self):
        res = drs.classify_funnel_progress([{"event": "$pageview"}, {"event": "scroll_depth_25"}])
        self.assertEqual(res["max_step"], "pre_wizard")
        self.assertEqual(res["drop_off_step"], "pre_wizard")
        self.assertFalse(res["converted"])
        self.assertFalse(res["lead_action"])
        self.assertEqual(res["reached_stages"], [])

    def test_passive_wizard_entry_alone_stays_pre_wizard(self):
        res = drs.classify_funnel_progress([
            {"event": "$pageview"},
            {"event": "wizard_entry", "properties": {"entrySource": "fresh"}},
        ])
        self.assertEqual(res["max_step"], "pre_wizard")
        self.assertEqual(res["drop_off_step"], "pre_wizard")
        self.assertFalse(res["converted"])
        self.assertEqual(res["reached_stages"], [])

    def test_device_drop_off(self):
        res = drs.classify_funnel_progress([{"event": "wizard_abandoned"}])
        self.assertEqual(res["max_step"], "device")
        self.assertEqual(res["drop_off_step"], "device")
        self.assertEqual(res["reached_stages"], ["device"])

    def test_model_drop_off(self):
        res = drs.classify_funnel_progress([
            {"event": "wizard_entry"},
            {"event": "wizard_step", "step": "2"},
        ])
        self.assertEqual(res["max_step"], "model")
        self.assertEqual(res["drop_off_step"], "model")
        self.assertEqual(res["reached_stages"], ["device", "model"])

    def test_wizard_series_preselect_counts_as_model_stage(self):
        res = drs.classify_funnel_progress([{"event": "wizard_series_preselect"}])
        self.assertEqual(res["max_step"], "model")
        self.assertEqual(res["drop_off_step"], "model")
        self.assertEqual(res["reached_stages"], ["device", "model"])

    def test_fault_drop_off(self):
        res = drs.classify_funnel_progress([
            {"event": "wizard_step", "step": "3.0"},
            {"event": "wizard_step", "step": "4.0"},
        ])
        self.assertEqual(res["max_step"], "fault")
        self.assertEqual(res["drop_off_step"], "fault")
        self.assertEqual(res["reached_stages"], ["device", "model", "fault"])

    def test_price_drop_off_requires_price_visible_signal(self):
        # wizard_step: resolution, wizard_resolution (before reveal), and email_quote_clicked (modal open) stay at fault
        non_price = drs.classify_funnel_progress([
            {"event": "wizard_step", "step": "resolution"},
            {"event": "wizard_resolution", "properties": {"route": "repair"}},
            {"event": "wizard_resolution", "properties": {"route": "diagnostic"}},
            {"event": "wizard_resolution", "properties": {"route": "contact"}},
            {"event": "wizard_postcode_entered"},
            {"event": "email_quote_clicked"},
        ])
        self.assertEqual(non_price["max_step"], "fault")
        self.assertFalse(non_price["lead_action"])
        self.assertNotIn("price", non_price["reached_stages"])

        res = drs.classify_funnel_progress([
            {"event": "wizard_resolution", "properties": {"route": "repair"}},
            {"event": "wizard_courier_quoted"},
        ])
        self.assertEqual(res["max_step"], "price")
        self.assertEqual(res["drop_off_step"], "price")
        self.assertFalse(res["converted"])
        self.assertEqual(res["reached_stages"], ["device", "model", "fault", "price"])

    def test_wizard_conversion_email_quote_not_counted_as_book(self):
        res = drs.classify_funnel_progress([
            {"event": "wizard_entry"},
            {"event": "wizard_resolution"},
            {"event": "wizard_conversion", "properties": {"action": "email_quote"}},
        ])
        self.assertEqual(res["max_step"], "price")
        self.assertEqual(res["drop_off_step"], "price")
        self.assertFalse(res["converted"])
        self.assertTrue(res["lead_action"])
        self.assertEqual(res["lead_actions"], 1)
        self.assertNotIn("book", res["reached_stages"])

    def test_wizard_conversion_question_and_contact_not_counted_as_book(self):
        for act in ("question_submit", "contact_submit"):
            res = drs.classify_funnel_progress([
                {"event": "wizard_entry"},
                {"event": "wizard_conversion", "action": act},
            ])
            self.assertFalse(res["converted"])
            self.assertTrue(res["lead_action"])
            self.assertNotIn("book", res["reached_stages"])

    def test_wizard_conversion_book_repair_and_diagnostic_tracked_as_attempt_until_checkout_confirmed(self):
        for act in ("book_repair", "book_diagnostic"):
            # Pre-checkout click alone (e.g., failed cart request) stays in price drop-off report
            attempt_only = drs.classify_funnel_progress([
                {"event": "wizard_entry"},
                {"event": "wizard_resolution"},
                {"event": "book_now_clicked"},
                {"event": "wizard_conversion", "properties": {"action": act}},
            ])
            self.assertEqual(attempt_only["max_step"], "price")
            self.assertEqual(attempt_only["drop_off_step"], "price")
            self.assertFalse(attempt_only["converted"])
            self.assertTrue(attempt_only["attempted_book"])
            self.assertEqual(attempt_only["book_attempts"], 2)
            self.assertFalse(attempt_only["lead_action"])
            self.assertNotIn("book", attempt_only["reached_stages"])

            # Confirmed checkout marks session as converted
            confirmed = drs.classify_funnel_progress([
                {"event": "wizard_entry"},
                {"event": "wizard_resolution"},
                {"event": "wizard_conversion", "properties": {"action": act}},
                {"event": "checkout_redirected"},
            ])
            self.assertEqual(confirmed["max_step"], "book")
            self.assertEqual(confirmed["drop_off_step"], "none")
            self.assertTrue(confirmed["converted"])
            self.assertTrue(confirmed["attempted_book"])
            self.assertFalse(confirmed["lead_action"])
            self.assertEqual(confirmed["reached_stages"], ["device", "model", "fault", "price", "book"])

    def test_confirmed_checkout_events_counted_as_book_while_click_attempts_stay_in_dropoff(self):
        for ev in ("checkout_redirected", "Checkout Started", "Order Completed", "purchase_completed"):
            res = drs.classify_funnel_progress([{"event": ev}])
            self.assertTrue(res["converted"], f"{ev} should count as confirmed book")
            self.assertEqual(res["max_step"], "book")

        for attempt_ev in ("book_now_clicked", "proceed_to_checkout_clicked", "wizard_proceed"):
            res = drs.classify_funnel_progress([{"event": attempt_ev}])
            self.assertFalse(res["converted"], f"{attempt_ev} without checkout should remain unconfirmed")
            self.assertEqual(res["max_step"], "price")
            self.assertEqual(res["drop_off_step"], "price")
            self.assertEqual(res["book_attempts"], 1)

    def test_failed_booking_validation_not_counted_as_conversion(self):
        res = drs.classify_funnel_progress([
            {"event": "wizard_courier_quoted"},
            {"event": "book_now_clicked"},
            {"event": "wizard_conversion", "properties": {"action": "book_repair"}},
            {"event": "book_now_validation_failed"},
        ])
        self.assertFalse(res["converted"])
        self.assertEqual(res["max_step"], "price")
        self.assertEqual(res["drop_off_step"], "price")

    def test_query_recent_sessions_uses_full_session_countif_without_60_event_cap(self):
        captured_sql = []

        class FakePH:
            def hogql(self, sql, timeout=60):
                captured_sql.append(sql)
                return [
                    (
                        "0194b1d2-0001-7000-8000-000000000001",
                        "2026-12-01T10:00:00Z",
                        120,
                        "/pages/alice%40example.com",
                        ["/pages/alice%40example.com", "/collections/macbook-screen-repair-prices"],
                        "mobile",
                        2,
                        1,
                        75,
                        1,
                        1,
                        1,  # reached_device
                        1,  # reached_model
                        1,  # reached_fault
                        1,  # reached_price
                        0,  # reached_book
                        1,  # book_attempts
                        1,  # lead_actions
                        1,  # has_out_of_area
                        1,  # has_rage_click
                        1,  # has_validation_fail
                        ["", "Customer John Smith entered invalid postcode W1W 7BE"],
                    ),
                    (
                        "0194b1d2-0001-7000-8000-000000000002",
                        "2026-12-01T10:00:05Z",
                        60,
                        "/pages/prices",
                        ["/pages/prices"],
                        "desktop",
                        0,
                        0,
                        50,
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        [],
                    ),
                ]

        sessions = drs.query_recent_sessions(FakePH(), days=1, max_sessions=10)
        self.assertEqual(len(captured_sql), 1)
        sql = captured_sql[0]
        self.assertNotIn("groupArray(60)", sql)
        self.assertNotIn("cro_cta_clicked", sql)
        for col in (
            "reached_device",
            "reached_model",
            "reached_fault",
            "reached_price",
            "reached_book",
            "book_attempts",
            "has_out_of_area",
            "has_rage_click",
            "has_validation_fail",
        ):
            self.assertIn(col, sql)
        self.assertIn("book_repair", sql)
        self.assertIn("book_diagnostic", sql)
        # Session-level preview exclusion in HAVING and preselect in reached_model
        having_part = sql.split("HAVING", 1)[1]
        self.assertIn("preview_theme_id", having_part)
        self.assertIn("_ab=0", having_part)
        self.assertIn("wizard_series_preselect", sql.split("AS reached_model", 1)[0].split("AS reached_device", 1)[1])

        self.assertEqual(len(sessions), 2)
        # Two UUIDv7 sessions sharing the same 8-char prefix must produce distinct collision-resistant short_ids
        self.assertNotEqual(sessions[0]["short_id"], sessions[1]["short_id"])
        s = sessions[0]
        self.assertEqual(s["landing_path"], "/pages/[redacted]")
        self.assertEqual(s["focus_path"], "/collections/macbook-screen-repair-prices")
        self.assertEqual(s["validation_reasons"], ["invalid_postcode"])
        self.assertEqual(s["max_step"], "price")
        self.assertFalse(s["converted"])
        self.assertTrue(s["attempted_book"])
        self.assertTrue(s["lead_action"])

        # Malformed HogQL row raises fixed error without echoing raw upstream value
        class BadRowPH:
            def hogql(self, sql, timeout=60):
                return [
                    ("0194b1d2-0001-7000-8000-000000000003", "2026-12-01T10:00:00Z", "SENSITIVE_UPSTREAM_VALUE") + (0,) * 19
                ]

        with self.assertRaises(RuntimeError) as ctx_bad:
            drs.query_recent_sessions(BadRowPH(), days=1, max_sessions=5)
        self.assertEqual(str(ctx_bad.exception), "PostHog HogQL row parse failed")
        self.assertNotIn("SENSITIVE_UPSTREAM_VALUE", str(ctx_bad.exception))


class TestPiiRedactionAndPlainEnglish(unittest.TestCase):
    def test_redacts_email_phone_and_uk_postcode(self):
        raw = "Customer jane.doe@example.com called 07700 900123 and +44 20 7946 0958 from W1W 7BE and SW1A 1AA."
        redacted = drs.redact_pii(raw)
        self.assertNotIn("jane.doe@example.com", redacted)
        self.assertNotIn("07700 900123", redacted)
        self.assertNotIn("7946", redacted)
        self.assertNotIn("W1W 7BE", redacted)
        self.assertNotIn("SW1A 1AA", redacted)
        self.assertIn("[email redacted]", redacted)
        self.assertIn("[postcode redacted]", redacted)
        self.assertIn("[phone redacted]", redacted)

    def test_sanitise_removes_arrows_and_em_en_dashes(self):
        dirty = "device -> model \u2014 fault \u2013 price (test@example.com)"
        clean = drs.sanitise_plain_english(dirty)
        self.assertNotIn("->", clean)
        self.assertNotIn("\u2014", clean)
        self.assertNotIn("\u2013", clean)
        self.assertNotIn("test@example.com", clean)
        self.assertEqual(drs.sanitise_plain_english("Device->Model"), "Device to Model")
        self.assertEqual(drs.sanitise_plain_english("Device\u2013>Model"), "Device to Model")
        self.assertEqual(drs.sanitise_plain_english("Device\u2014>Model"), "Device to Model")

    def test_redact_payload_recursively_scrubs_nested_strings(self):
        nested = {
            "summary": {"note": "Contact user@example.com at SW1A 1AA"},
            "sessions": [{"reason": "Called 07700 900123", "count": 2}],
        }
        cleaned = drs.redact_payload(nested)
        self.assertNotIn("user@example.com", cleaned["summary"]["note"])
        self.assertNotIn("SW1A 1AA", cleaned["summary"]["note"])
        self.assertNotIn("07700 900123", cleaned["sessions"][0]["reason"])
        self.assertEqual(cleaned["sessions"][0]["count"], 2)

    def test_validation_reason_maps_to_closed_allowlist(self):
        self.assertEqual(drs.normalise_validation_reason("John Smith is outside London courier area"), "out_of_area")
        self.assertEqual(drs.normalise_validation_reason("Invalid postcode W1W 7BE for Jane"), "invalid_postcode")
        self.assertEqual(drs.normalise_validation_reason("Selected appointment slot unavailable"), "slot_unavailable")
        self.assertEqual(drs.normalise_validation_reason("Please enter required name field"), "missing_required_field")
        self.assertEqual(drs.normalise_validation_reason("Unexpected error for John Smith"), "other_validation")
        for msg in (
            "John Smith",
            "Jane Doe custom error",
            "alice@example.com",
            "postcode broken",
        ):
            self.assertIn(drs.normalise_validation_reason(msg), drs.VALIDATION_REASON_CODES)

    def test_scrub_rrweb_events_scrubs_urls_credentials_inputs_and_addresses(self):
        raw_events = [
            {
                "type": 4,
                "timestamp": 1000,
                "data": {
                    "width": 390,
                    "height": 844,
                    "href": "https://user:secretpass@icorrect.co.uk/pages/alice%40example.com?email=bob@example.com&utm_campaign=carol@example.com",
                },
            },
            {
                "type": 2,
                "timestamp": 1010,
                "data": {
                    "node": {
                        "type": 0,
                        "id": 1,
                        "childNodes": [
                            {
                                "type": 2,
                                "id": 2,
                                "tagName": "input",
                                "attributes": {
                                    "id": "customer-jane-example",
                                    "class": "qw-input qw-jane-smith customer-jane-example",
                                    "type": "Synthetic Customer Name",
                                    "integrity": "Synthetic Customer Integrity",
                                    "role": "customer-role-secret",
                                    "media": "screen and (customer: Jane Example)",
                                    "lang": "en-JaneExample",
                                    "d": "M3 12 Jane Example Z",
                                    "style": '--customer-name: Alice Example; background: url(https://evil.example/track?token=CSS_SECRET_TOKEN); content: "Jane Smith"; color: red;',
                                    "value": "Jane Example",
                                    "placeholder": "Call 07700 900123",
                                    "data-customer": "Jane Example",
                                    "aria-description": "Account for José García",
                                },
                            },
                            {
                                "type": 2,
                                "id": 9,
                                "tagName": "link",
                                "attributes": {
                                    "id": "quote-section",
                                    "rel": "stylesheet bad-rel-secret",
                                    "type": "text/css",
                                    "integrity": "sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                                    "href": "https://cdn.shopify.com/s/files/1/0123/t/4/assets/quote-wizard.css?v=07700900123",
                                },
                            },
                            {
                                "type": 2,
                                "id": 12,
                                "tagName": "path",
                                "attributes": {
                                    "d": "M3 12 L9 9 Z",
                                    "fill": "none",
                                    "stroke": "currentColor",
                                },
                                "extra_unknown_key": "Leaked Extra Name",
                            },
                            {
                                "type": 2,
                                "id": 10,
                                "tagName": "img",
                                "attributes": {
                                    "src": "https://cdn.shopify.com/s/files/1/0123/files/jane-example-photo.jpg?v=1745678901",
                                },
                            },
                            {
                                "type": 2,
                                "id": 11,
                                "tagName": "link",
                                "attributes": {
                                    "rel": "stylesheet",
                                    "href": "https://cdn.shopify.com/s/files/1/0123/t/4/assets/jane-example.css?v=1745678901",
                                },
                            },
                            {
                                "type": 2,
                                "id": 4,
                                "tagName": "textarea",
                                "childNodes": [
                                    {"type": 3, "id": 5, "textContent": "Jane Example, 12 Baker Street, London"}
                                ],
                            },
                            {
                                "type": 3,
                                "id": 3,
                                "textContent": "Welcome Dr Alistair Vance & José García (Åsa Østergaard), pickup from 12 Baker Street W1W 7BE or call 020 7946 0958 / +44 20 7946 0958 or email bob@example.com",
                            },
                            {
                                "type": 2,
                                "id": 6,
                                "tagName": "a",
                                "attributes": {"href": "https://evil.example/customer/jane?x=1"},
                                "childNodes": [],
                            },
                            {
                                "type": 2,
                                "id": 7,
                                "tagName": "style",
                                "childNodes": [{"type": 3, "id": 8, "textContent": '.customer-alice-example { color: red; } .btn-dark { color: #000; content: "Jane Smith"; background: url(\'https://evil.example/bg?token=STYLE_TOKEN\'); }', "isStyle": True}],
                            },
                        ],
                    },
                    "initialOffset": {"left": 0, "top": 0},
                },
            },
            {
                "type": 3,
                "timestamp": 1200,
                "data": {
                    "source": 5,
                    "id": 2,
                    "text": "Jane Example 42 High Road",
                    "isChecked": False,
                },
            },
            {
                "type": 3,
                "timestamp": 1250,
                "data": {
                    "source": 0,
                    "texts": [{"id": 5, "value": "Jane Example 12 Baker Street", "extra_secret": "Dr Hidden Name"}],
                },
            },
            {
                "type": 3,
                "timestamp": 1260,
                "data": {"source": [], "id": 99},
            },
            {
                "type": 3,
                "timestamp": 1275,
                "data": {
                    "source": 8,
                    "id": 7,
                    "adds": [{"rule": '.x::after { content: "Clara Vance"; }'}],
                },
            },
            {
                "type": 5,
                "timestamp": 1300,
                "data": {"tag": "custom", "payload": {"customer": "Dr Evelyn Vance"}},
            },
        ]
        scrubbed = drs.scrub_rrweb_events(raw_events)
        blob = json.dumps(scrubbed)
        for leak in (
            "secretpass", "user:", "Jane Example", "jane-example", "Jane Smith", "qw-jane-smith",
            "Alice Example", "--customer-name", "Synthetic Customer", "customer-role-secret",
            "en-JaneExample", "bad-rel-secret", "Leaked Extra Name", "extra_unknown_key",
            "Alistair", "Evelyn", "Clara", "Vance", "Hidden Name", "extra_secret", "Jos", "Garc", "Østergaard", "Åsa",
            "CSS_SECRET_TOKEN", "STYLE_TOKEN", "data-customer", "aria-description", "evil.example", "07700900123",
            "12 Baker Street", "42 High Road",
            "alice", "bob@example.com", "carol@example.com", "07700 900123", "7946", "W1W 7BE", "%40",
        ):
            self.assertNotIn(leak, blob)
        self.assertTrue(all(e["type"] <= 4 for e in scrubbed))
        self.assertTrue(all(e["data"].get("source") != 8 for e in scrubbed if e["type"] == 3))
        # Verify structural keys, approved id/class, scrubbed inline style, valid SRI/SVG attrs, CDN CSS path, and <style> block
        self.assertEqual(scrubbed[0]["type"], 4)
        self.assertEqual(scrubbed[0]["data"]["width"], 390)
        self.assertEqual(scrubbed[0]["data"]["href"], "https://icorrect.co.uk/pages/[redacted]")
        self.assertEqual(scrubbed[1]["data"]["node"]["childNodes"][0]["tagName"], "input")
        self.assertEqual(scrubbed[1]["data"]["node"]["childNodes"][0]["attributes"]["class"], "qw-input")
        self.assertNotIn("id", scrubbed[1]["data"]["node"]["childNodes"][0]["attributes"])
        self.assertNotIn("type", scrubbed[1]["data"]["node"]["childNodes"][0]["attributes"])
        self.assertNotIn("integrity", scrubbed[1]["data"]["node"]["childNodes"][0]["attributes"])
        self.assertIn("color: red;", scrubbed[1]["data"]["node"]["childNodes"][0]["attributes"]["style"])
        self.assertEqual(
            scrubbed[1]["data"]["node"]["childNodes"][1]["attributes"]["href"],
            "https://cdn.shopify.com/s/files/1/0123/t/4/assets/quote-wizard.css",
        )
        self.assertEqual(scrubbed[1]["data"]["node"]["childNodes"][1]["attributes"]["id"], "quote-section")
        self.assertEqual(scrubbed[1]["data"]["node"]["childNodes"][1]["attributes"]["rel"], "stylesheet")
        self.assertEqual(scrubbed[1]["data"]["node"]["childNodes"][1]["attributes"]["type"], "text/css")
        self.assertEqual(
            scrubbed[1]["data"]["node"]["childNodes"][1]["attributes"]["integrity"],
            "sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        )
        self.assertEqual(scrubbed[1]["data"]["node"]["childNodes"][2]["attributes"]["d"], "M3 12 L9 9 Z")
        self.assertEqual(
            scrubbed[1]["data"]["node"]["childNodes"][3]["attributes"]["src"],
            "https://cdn.shopify.com/[asset]",
        )
        self.assertEqual(
            scrubbed[1]["data"]["node"]["childNodes"][4]["attributes"]["href"],
            "https://cdn.shopify.com/[asset]",
        )
        self.assertEqual(scrubbed[1]["data"]["node"]["childNodes"][7]["attributes"]["href"], "https://[external-origin]")
        self.assertIn(".btn-dark { color: #000;", scrubbed[1]["data"]["node"]["childNodes"][8]["childNodes"][0]["textContent"])
        self.assertNotIn("customer-alice-example", scrubbed[1]["data"]["node"]["childNodes"][8]["childNodes"][0]["textContent"])
        self.assertEqual(scrubbed[2]["data"]["source"], 5)
        self.assertFalse(scrubbed[2]["data"]["isChecked"])


class TestSafeErrorHandlingAndTransportFailures(unittest.TestCase):
    def test_hogql_http_error_does_not_echo_response_body_or_secrets(self):
        client = drs.PostHogClient(api_key="phx_client_secret")
        body = io.BytesIO(b'{"detail": "token phx_LEAKED_BODY_TOKEN_12345 failed for alice@example.com"}')
        http_err = urllib.error.HTTPError(
            url="https://us.posthog.com/api/projects/296651/query/",
            code=500,
            msg="Internal Server Error",
            hdrs=None,
            fp=body,
        )
        with mock.patch("urllib.request.urlopen", side_effect=http_err):
            with self.assertRaises(RuntimeError) as ctx:
                client.hogql("SELECT 1")
        msg = str(ctx.exception)
        self.assertEqual(msg, "PostHog HogQL HTTP 500")
        self.assertNotIn("phx_LEAKED_BODY_TOKEN_12345", msg)
        self.assertNotIn("alice@example.com", msg)

        # Truncated response (IncompleteRead) maps to fixed transport error
        with mock.patch("urllib.request.urlopen", side_effect=http.client.IncompleteRead(b"partial")):
            with self.assertRaises(RuntimeError) as ctx2:
                client.hogql("SELECT 1")
        self.assertEqual(str(ctx2.exception), "PostHog HogQL query failed (transport_error)")

        # Plain HTTP host and malformed host both reject without echoing secrets
        with self.assertRaises(ValueError):
            drs.PostHogClient(api_key="phx_client_secret", host="http://us.posthog.com")
        with self.assertRaises(ValueError) as ctx3:
            drs.PostHogClient(api_key="phx_client_secret", host="example.invalid/?token=SYNTHETIC_SECRET_MARKER")
        self.assertEqual(str(ctx3.exception), "Invalid PostHog host configuration")
        self.assertNotIn("SYNTHETIC_SECRET_MARKER", str(ctx3.exception))

        # Redirect handler rejects 302 redirects so Authorization headers never cross origins
        handler = drs._NoRedirectHandler()
        dummy_req = urllib.request.Request("https://us.posthog.com/api/projects/296651/query/")
        with self.assertRaises(urllib.error.HTTPError) as ctx_red:
            handler.redirect_request(dummy_req, io.BytesIO(b""), 302, "Found", {}, "https://evil.example/steal")
        self.assertEqual(ctx_red.exception.code, 302)

        # Embedded newline in API key rejects cleanly without echoing key
        with self.assertRaises(ValueError) as ctx4:
            drs.PostHogClient(api_key="phx_LEAKED_NEWLINE_KEY\r\nX-Test: 1")
        self.assertEqual(str(ctx4.exception), "Invalid PostHog API key configuration")
        self.assertNotIn("phx_LEAKED_NEWLINE_KEY", str(ctx4.exception))

    def test_replay_discovery_distinguishes_404_from_transport_and_http_errors(self):
        client = drs.PostHogClient(api_key="phx_client_secret")

        err_404 = urllib.error.HTTPError(
            url="https://us.posthog.com/api/projects/296651/session_recordings/abc/snapshots/",
            code=404,
            msg="Not Found",
            hdrs=None,
            fp=io.BytesIO(b"not found"),
        )
        with mock.patch("urllib.request.urlopen", side_effect=err_404):
            self.assertEqual(client.fetch_session_blob_keys("abc"), [])

        err_502 = urllib.error.HTTPError(
            url="https://us.posthog.com/api/projects/296651/session_recordings/abc/snapshots/",
            code=502,
            msg="Bad Gateway",
            hdrs=None,
            fp=io.BytesIO(b"secret_upstream_token"),
        )
        with mock.patch("urllib.request.urlopen", side_effect=err_502):
            with self.assertRaises(RuntimeError) as ctx:
                client.fetch_session_blob_keys("abc")
        self.assertEqual(str(ctx.exception), "PostHog replay request failed (HTTP 502)")
        self.assertNotIn("secret_upstream_token", str(ctx.exception))

        with mock.patch("urllib.request.urlopen", side_effect=urllib.error.URLError("connection reset")):
            with self.assertRaises(RuntimeError) as ctx:
                client.fetch_session_blob_keys("abc")
        self.assertEqual(str(ctx.exception), "PostHog replay request failed (transport_error)")

        # Later blob range 404 preserves earlier range data and flags partial=True
        ev_line = json.dumps(["win-1", {"type": 4, "timestamp": 1000, "data": {"width": 390, "height": 844}}]).encode("utf-8")
        keys_16 = [str(i) for i in range(16)]
        with mock.patch.object(client, "fetch_session_blob_keys", return_value=keys_16):
            with mock.patch.object(client, "get_bytes", side_effect=[ev_line, err_404]):
                events, stats = client.fetch_session_rrweb_events("abc", max_blobs=24)
        self.assertEqual(len(events), 1)
        self.assertTrue(stats["partial"])

        # Capped 25-blob recording (max_blobs=24) flags partial=True
        keys_25 = [str(i) for i in range(25)]
        with mock.patch.object(client, "fetch_session_blob_keys", return_value=keys_25):
            with mock.patch.object(client, "get_bytes", side_effect=[ev_line, ev_line]):
                events2, stats2 = client.fetch_session_rrweb_events("abc", max_blobs=24)
        self.assertEqual(len(events2), 2)
        self.assertTrue(stats2["partial"])

        # Sparse numeric blob keys ["0", "25"] split by numeric span into separate requests (0..0 and 25..25)
        sparse_calls = []

        def _capture_sparse(path, params=None, timeout=60):
            sparse_calls.append((params["start_blob_key"], params["end_blob_key"]))
            return ev_line

        with mock.patch.object(client, "fetch_session_blob_keys", return_value=["0", "25"]):
            with mock.patch.object(client, "get_bytes", side_effect=_capture_sparse):
                events3, stats3 = client.fetch_session_rrweb_events("abc", max_blobs=24)
        self.assertEqual(sparse_calls, [("0", "0"), ("25", "25")])
        self.assertEqual(len(events3), 2)
        self.assertFalse(stats3["partial"])

        # Malformed successful discovery payloads raise fixed parse error (never [] or TypeError)
        for bad_body in (b"42", b'{"sources": 42}', b'{"sources": ["not-a-dict"]}'):
            with mock.patch.object(client, "get_bytes", return_value=bad_body):
                with self.assertRaises(RuntimeError) as ctx_mal:
                    client.fetch_session_blob_keys("abc")
            self.assertEqual(str(ctx_mal.exception), "PostHog replay response parse failed")

    def test_slack_transport_error_falls_through_to_next_token_without_leaking_secrets(self):
        creds = {
            "SLACK_AUTOMATIONS_BOT_TOKEN": "xoxb-secret-first",
            "SLACK_BOT_TOKEN": "xoxb-secret-second",
            "SLACK_USER_TOKEN": "xoxp-secret-third",
        }

        class FakeResp:
            def __init__(self, payload):
                self._payload = payload

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps(self._payload).encode("utf-8")

        # Definitive auth rejection falls back cleanly to the next token
        side_effects = [
            FakeResp({"ok": False, "error": "invalid_auth"}),
            FakeResp({"ok": True, "ts": "1700000000.000100"}),
        ]
        with mock.patch("urllib.request.urlopen", side_effect=side_effects):
            tok_name, ts = drs.post_to_slack("hello", [], "C123", creds)
        self.assertEqual(tok_name, "SLACK_BOT_TOKEN")
        self.assertEqual(ts, "1700000000.000100")

        # Arbitrary non-timestamp ts in Slack response is replaced with "unknown"
        with mock.patch("urllib.request.urlopen", return_value=FakeResp({"ok": True, "ts": "arbitrary_untrusted_text"})):
            _, bad_ts = drs.post_to_slack("hello", [], "C123", creds)
        self.assertEqual(bad_ts, "unknown")

        # Ambiguous TimeoutError stops immediately without retrying another token (prevents duplicate posts)
        calls = []

        def _timeout_once(req, timeout=20):
            calls.append(req.get_header("Authorization"))
            raise TimeoutError("timeout xoxb-secret-first")

        with mock.patch("urllib.request.urlopen", side_effect=_timeout_once):
            with self.assertRaises(RuntimeError) as ctx_to:
                drs.post_to_slack("hello", [], "C123", creds)
        self.assertEqual(len(calls), 1)
        self.assertEqual(str(ctx_to.exception), "Slack post failed (SLACK_AUTOMATIONS_BOT_TOKEN: transport_error)")
        self.assertNotIn("xoxb-secret-first", str(ctx_to.exception))

        # Definitive rejections across all tokens emit only fixed codes and zero secrets
        all_reject = [
            urllib.error.HTTPError("https://slack.com/api/chat.postMessage", 401, "Unauthorized", None, io.BytesIO(b"xoxb-secret-first")),
            FakeResp({"ok": False, "error": "not_in_channel"}),
            FakeResp({"ok": False, "error": "invalid_auth"}),
        ]
        with mock.patch("urllib.request.urlopen", side_effect=all_reject):
            with self.assertRaises(RuntimeError) as ctx:
                drs.post_to_slack("hello", [], "C123", creds)
        msg = str(ctx.exception)
        self.assertIn("SLACK_AUTOMATIONS_BOT_TOKEN: http_401", msg)
        self.assertIn("SLACK_BOT_TOKEN: not_in_channel", msg)
        self.assertIn("SLACK_USER_TOKEN: invalid_auth", msg)
        for secret in ("xoxb-secret-first", "xoxb-secret-second", "xoxp-secret-third"):
            self.assertNotIn(secret, msg)

    def test_slack_error_filter_rejects_token_shaped_strings_and_render_logs_fixed_codes(self):
        self.assertEqual(drs._safe_slack_error_code("xoxb-123456-secret"), "api_error")
        self.assertEqual(drs._safe_slack_error_code("invalid_auth"), "invalid_auth")
        self.assertEqual(
            drs._safe_render_error_code(RuntimeError("raw Playwright error with phx_secret_999")),
            "render_failed",
        )
        self.assertEqual(
            drs._safe_render_error_code(RuntimeError("PostHog replay request failed (HTTP 502)")),
            "PostHog replay request failed (HTTP 502)",
        )

        # CLI returns non-zero exit status when --render-top > 0 and all attempted renders fail
        fake_session = [{
            "session_id": "0194b1d2-0001-7000-8000-000000000099",
            "short_id": "deadbeef1234",
            "first_ts": "2026-12-01T10:00:00Z",
            "duration_s": 60,
            "landing_path": "/pages/prices",
            "focus_path": "/pages/prices",
            "priority_tier": 3,
            "device_type": "mobile",
            "rage_clicks": 1,
            "dead_clicks": 0,
            "max_scroll_pct": 50,
            "validation_failures": 0,
            "validation_reasons": [],
            "out_of_area_hits": 0,
            "drop_off_step": "pre_wizard",
            "reached_stages": [],
            "friction_score": 40,
        }]
        with mock.patch.dict("os.environ", {"POSTHOG_API_KEY": "phx_valid_key"}):
            with mock.patch.object(drs, "query_recent_sessions", return_value=fake_session):
                with mock.patch.object(drs.PostHogClient, "fetch_session_rrweb_events", side_effect=RuntimeError("PostHog replay request failed (HTTP 502)")):
                    exit_code = drs.main(["--days", "1", "--render-top", "1", "--dry-run"])
        self.assertEqual(exit_code, 1)

        # Corrupt blob_v2 returning 0 events + parse_errors > 0 also fails the render run (not silently skipped)
        with mock.patch.dict("os.environ", {"POSTHOG_API_KEY": "phx_valid_key"}):
            with mock.patch.object(drs, "query_recent_sessions", return_value=fake_session):
                with mock.patch.object(drs.PostHogClient, "fetch_session_rrweb_events", return_value=([], {"parse_errors": 1})):
                    exit_code_corrupt = drs.main(["--days", "1", "--render-top", "1", "--dry-run"])
        self.assertEqual(exit_code_corrupt, 1)


class TestSlackFormattingAndPrioritisation(unittest.TestCase):
    def test_slack_payload_caps_patterns_at_4_and_redacts_encoded_email_paths_and_names(self):
        sessions = [
            # Price drop with validation failure containing synthetic name + URL-encoded email path
            {
                "short_id": "aaaa1111",
                "focus_path": "/pages/alice%40example.com",
                "landing_path": "/pages/alice%40example.com",
                "device_type": "mobile",
                "rage_clicks": 2,
                "dead_clicks": 3,
                "max_scroll_pct": 75,
                "validation_failures": 1,
                "validation_reasons": ["Customer John Smith missing postcode W1W 7BE for alice@example.com"],
                "out_of_area_hits": 1,
                "drop_off_step": "price",
                "reached_stages": ["device", "model", "fault", "price"],
            },
            # Mid-wizard fault drop
            {
                "short_id": "bbbb2222",
                "focus_path": "/pages/macbook-logic-board-repair",
                "landing_path": "/pages/macbook-logic-board-repair",
                "device_type": "desktop",
                "rage_clicks": 0,
                "dead_clicks": 1,
                "max_scroll_pct": 50,
                "validation_failures": 0,
                "validation_reasons": [],
                "out_of_area_hits": 0,
                "drop_off_step": "fault",
                "reached_stages": ["device", "model", "fault"],
            },
            # Pre-wizard bounce
            {
                "short_id": "cccc3333",
                "focus_path": "/collections/iphone-screen-repair-prices",
                "landing_path": "/collections/iphone-screen-repair-prices",
                "device_type": "mobile",
                "rage_clicks": 0,
                "dead_clicks": 0,
                "max_scroll_pct": 25,
                "validation_failures": 0,
                "validation_reasons": [],
                "out_of_area_hits": 0,
                "drop_off_step": "pre_wizard",
                "reached_stages": [],
            },
            # Price drop #2
            {
                "short_id": "dddd4444",
                "focus_path": "/collections/macbook-screen-repair-prices",
                "landing_path": "/collections/macbook-screen-repair-prices",
                "device_type": "mobile",
                "rage_clicks": 0,
                "dead_clicks": 0,
                "max_scroll_pct": 75,
                "validation_failures": 0,
                "validation_reasons": [],
                "out_of_area_hits": 0,
                "drop_off_step": "price",
                "reached_stages": ["device", "model", "fault", "price"],
            },
            # Converted session
            {
                "short_id": "eeee5555",
                "focus_path": "/pages/prices",
                "landing_path": "/pages/prices",
                "device_type": "desktop",
                "rage_clicks": 0,
                "dead_clicks": 0,
                "max_scroll_pct": 75,
                "validation_failures": 0,
                "validation_reasons": [],
                "out_of_area_hits": 0,
                "drop_off_step": "none",
                "reached_stages": ["device", "model", "fault", "price", "book"],
            },
        ]

        summary = drs.summarise_sessions(sessions)
        # 5 distinct patterns could match, must be capped at 4
        self.assertLessEqual(len(summary["top_patterns"]), 4)
        self.assertEqual(summary["top_drop_off_step"], "price")

        fallback, blocks = drs.build_slack_payload(
            days=1,
            summary=summary,
            rendered_sessions=[
                {
                    "short_id": "aaaa1111",
                    "focus_path": "/pages/alice%40example.com",
                    "device_type": "mobile",
                    "keyframe_count": 4,
                }
            ],
        )
        def _collect_strings(obj):
            if isinstance(obj, str):
                yield obj
            elif isinstance(obj, list):
                for item in obj:
                    yield from _collect_strings(item)
            elif isinstance(obj, dict):
                for val in obj.values():
                    yield from _collect_strings(val)

        raw_block_text = "\n".join(_collect_strings(blocks))
        serialised = fallback + "\n" + raw_block_text

        self.assertNotIn("->", serialised)
        self.assertNotIn("\u2014", serialised)
        self.assertNotIn("\u2013", serialised)
        self.assertNotIn("alice", serialised.lower())
        self.assertNotIn("example.com", serialised.lower())
        self.assertNotIn("%40", serialised)
        self.assertNotIn("John Smith", serialised)
        self.assertNotIn("W1W 7BE", serialised)
        self.assertNotIn("deposit", serialised.lower())
        self.assertNotIn("invalid_postcode", serialised)
        self.assertIn("an invalid or incomplete postcode", serialised)
        self.assertIn("/pages/[redacted]", serialised)
        self.assertIn("Top drop-off step", serialised)
        self.assertIn("Concrete Next Action", serialised)
        self.assertIn("3 mobile, 2 desktop", serialised)

    def test_top_drop_off_includes_pre_wizard_and_redacts_name_slugs(self):
        sessions = [
            {
                "short_id": f"pre{i:05d}",
                "focus_path": "/pages/jane-example",
                "landing_path": "/pages/jane-example",
                "device_type": "mobile",
                "rage_clicks": 0,
                "dead_clicks": 0,
                "max_scroll_pct": 25,
                "validation_failures": 0,
                "validation_reasons": [],
                "out_of_area_hits": 0,
                "drop_off_step": "pre_wizard",
                "reached_stages": [],
            }
            for i in range(24)
        ] + [
            {
                "short_id": "price001",
                "focus_path": "/collections/macbook-screen-repair-prices",
                "landing_path": "/collections/macbook-screen-repair-prices",
                "device_type": "desktop",
                "rage_clicks": 0,
                "dead_clicks": 0,
                "max_scroll_pct": 75,
                "validation_failures": 0,
                "validation_reasons": [],
                "out_of_area_hits": 0,
                "drop_off_step": "price",
                "reached_stages": ["device", "model", "fault", "price"],
            }
        ]
        summary = drs.summarise_sessions(sessions)
        self.assertEqual(summary["top_drop_off_step"], "pre_wizard")
        self.assertEqual(summary["top_drop_off_count"], 24)
        fallback, blocks = drs.build_slack_payload(days=1, summary=summary)
        def _collect_strings(obj):
            if isinstance(obj, str):
                yield obj
            elif isinstance(obj, list):
                for item in obj:
                    yield from _collect_strings(item)
            elif isinstance(obj, dict):
                for val in obj.values():
                    yield from _collect_strings(val)

        raw_block_text = "\n".join(_collect_strings(blocks))
        serialised = fallback + "\n" + raw_block_text
        self.assertNotIn("jane-example", serialised.lower())
        self.assertNotIn("jane", serialised.lower())
        self.assertIn("Before starting the quote tool (24 sessions)", serialised)

    def test_commercial_path_priority_tiers(self):
        self.assertEqual(drs.path_priority_tier("/collections/macbook-screen-repair-prices"), 1)
        self.assertEqual(drs.path_priority_tier("/pages/macbook-logic-board-repair"), 1)
        self.assertEqual(drs.path_priority_tier("/collections/iphone-16-pro-screen-repair-prices"), 2)
        self.assertEqual(drs.path_priority_tier("/pages/prices"), 3)
        self.assertEqual(drs.path_priority_tier("/"), 3)
        self.assertEqual(drs.path_priority_tier("/blogs/news/something"), 5)

    def test_replayer_html_contains_canvas_and_qw_step_css_fixes(self):
        self.assertIn(".replayer-wrapper > canvas { position: absolute !important;", drs.REPLAYER_HTML)
        self.assertIn(".qw-step { animation: none !important; opacity: 1 !important;", drs.REPLAYER_HTML)


class TestCroEventsAssetAndSnippet(unittest.TestCase):
    def test_snippet_idle_loads_static_asset_after_window_load(self):
        snippet = (REPO_ROOT / "snippets" / "posthog-cro-events.liquid").read_text(encoding="utf-8")
        self.assertIn("posthog-cro-events.js", snippet)
        self.assertIn("window.addEventListener('load'", snippet)
        self.assertIn("requestIdleCallback", snippet)
        self.assertIn("s.async=true", snippet)
        self.assertNotIn("defer", snippet)
        self.assertIn("data-template-name", snippet)
        self.assertIn("data-template-suffix", snippet)
        self.assertNotIn("\u2014", snippet)
        self.assertNotIn("\u2013", snippet)
        self.assertLess(len(snippet), 1500)

        # Verify layout/theme.liquid does not override PostHog's project heatmap setting
        theme_src = (REPO_ROOT / "layout" / "theme.liquid").read_text(encoding="utf-8")
        self.assertNotIn("enable_heatmaps", theme_src)
        self.assertIn("__icorrectFlushCroQueue", theme_src)

        # Exercise loader callbacks with a throwing appendChild AND verify early CTA clicks
        # are buffered before idle load, replayed once when posthog-cro-events.js loads, and not double-counted
        rendered_js = (
            snippet.split("<script>", 1)[1].split("</script>", 1)[0]
            .replace("{{ 'posthog-cro-events.js' | asset_url | json }}", '"/assets/posthog-cro-events.js"')
            .replace("{{ template.name | default: '' | json }}", '"page"')
            .replace("{{ template.suffix | default: '' | json }}", '""')
        )
        asset_path = REPO_ROOT / "assets" / "posthog-cro-events.js"
        loader_harness = """
const fs = require('fs');
const vm = require('vm');
const snippetCode = process.argv[1];
const assetCode = fs.readFileSync(process.argv[2], 'utf8');
let loadCb = null;
let idleCb = null;
const clickListeners = [];
const captured = [];
const fakeSection = { id: 'starting-prices', tagName: 'SECTION' };
const fakeQuoteBtn = {
  tagName: 'A',
  nodeType: 1,
  classList: { contains: (c) => c === 'btn-dark' },
  getAttribute: (k) => (k === 'href' ? '#quote-section' : null),
  childNodes: [{ nodeType: 3, nodeValue: 'Get a Quote' }],
  parentElement: fakeSection,
  closest: function () { return this; },
};
const sandbox = {
  URL,
  URLSearchParams,
  setTimeout: (fn) => 1,
  location: { origin: 'https://icorrect.co.uk', pathname: '/pages/prices', search: '' },
  document: {
    readyState: 'loading',
    referrer: '',
    body: {},
    documentElement: { clientWidth: 390, clientHeight: 844 },
    currentScript: { getAttribute: (k) => (k === 'data-template-name' ? 'page' : '') },
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ setAttribute: () => {} }),
    head: { appendChild: () => { throw new Error('DOM insert failed'); } },
    addEventListener: (ev, fn) => { if (ev === 'click') clickListeners.push(fn); },
    removeEventListener: (ev, fn) => {
      if (ev === 'click') {
        const idx = clickListeners.indexOf(fn);
        if (idx !== -1) clickListeners.splice(idx, 1);
      }
    },
  },
  window: {
    innerWidth: 390,
    innerHeight: 844,
    location: { origin: 'https://icorrect.co.uk', pathname: '/pages/prices', search: '' },
    addEventListener: (ev, fn) => { if (ev === 'load') loadCb = fn; },
    posthog: {
      __loaded: true,
      capture: (name, props) => captured.push({ name, props }),
    },
  },
  requestIdleCallback: (fn) => { idleCb = fn; },
};
sandbox.window.requestIdleCallback = sandbox.requestIdleCallback;
vm.runInNewContext(snippetCode, sandbox);
// Simulate early CTA click BEFORE window.load + idle load
clickListeners.slice().forEach((fn) => fn({ target: fakeQuoteBtn }));
const bufferedBeforeLoad = (sandbox.window.__icorrectEarlyClicks || []).length;
loadCb();
idleCb();
// Now simulate asset load
vm.runInNewContext(assetCode, sandbox);
// Simulate a second click AFTER asset load (should fire once, not twice!)
clickListeners.slice().forEach((fn) => fn({ target: fakeQuoteBtn }));
const ctaEvents = captured.filter((e) => e.name === 'cro_cta_clicked');
console.log(JSON.stringify({
  bufferedBeforeLoad,
  listenerCountAfterLoad: clickListeners.length,
  ctaCount: ctaEvents.length,
  firstLabel: ctaEvents[0] && ctaEvents[0].props.label,
  firstHref: ctaEvents[0] && ctaEvents[0].props.href,
}));
"""
        proc = subprocess.run(
            ["node", "-e", loader_harness, rendered_js, str(asset_path)],
            check=True,
            capture_output=True,
            text=True,
        )
        res = json.loads(proc.stdout)
        self.assertEqual(res["bufferedBeforeLoad"], 1)
        self.assertEqual(res["listenerCountAfterLoad"], 1)
        self.assertEqual(res["ctaCount"], 2)
        self.assertEqual(res["firstLabel"], "get_a_quote")
        self.assertEqual(res["firstHref"], "#quote-section")

    def test_cro_js_threshold_and_pii_allowlists_in_node(self):
        asset_path = REPO_ROOT / "assets" / "posthog-cro-events.js"
        self.assertTrue(asset_path.exists())
        source = asset_path.read_text(encoding="utf-8")
        self.assertIn("entry.intersectionRatio < 0.35", source)

        harness = r"""
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');

const captured = [];
const regOnce = [];
const reg = [];
let clickHandler = null;
let ioCallback = null;
const unobserved = [];

const fakeSection = { id: 'starting-prices', tagName: 'SECTION' };
const fakeBtnBad = {
  tagName: 'A',
  nodeType: 1,
  classList: { contains: (c) => c === 'btn-dark' },
  getAttribute: (k) => (k === 'href' ? '#john-smith-secret' : null),
  childNodes: [{ nodeType: 3, nodeValue: 'Email alice@example.com now' }],
  parentElement: fakeSection,
  closest: function () { return this; },
};
const fakePhone = {
  tagName: 'A',
  nodeType: 1,
  classList: { contains: () => false },
  getAttribute: (k) => (k === 'href' ? 'tel:+442079460958' : null),
  childNodes: [{ nodeType: 3, nodeValue: '020 7946 0958' }],
  parentElement: fakeSection,
  closest: function () { return this; },
};
const fakeWhatsapp = {
  tagName: 'A',
  nodeType: 1,
  classList: { contains: () => false },
  getAttribute: (k) => (k === 'href' ? 'https://wa.me/447700900123?text=hello' : null),
  childNodes: [{ nodeType: 3, nodeValue: 'WhatsApp 07700 900123' }],
  parentElement: fakeSection,
  closest: function () { return this; },
};

const scriptEl = {
  getAttribute: (k) => (k === 'data-template-name' ? 'collection' : (k === 'data-template-suffix' ? 'macbook' : '')),
};

const sandbox = {
  URL,
  URLSearchParams,
  setTimeout: (fn) => fn(),
  requestIdleCallback: (fn) => fn(),
  IntersectionObserver: function (cb) {
    ioCallback = cb;
    return {
      observe: () => {},
      unobserve: (el) => unobserved.push(el.id),
    };
  },
  document: {
    readyState: 'complete',
    referrer: 'https://chatgpt.com/',
    currentScript: scriptEl,
    body: {},
    documentElement: { clientWidth: 390, clientHeight: 844 },
    querySelector: (sel) => (sel === '.ico11-shopify' ? {} : null),
    querySelectorAll: () => [fakeSection],
    addEventListener: (ev, fn) => { if (ev === 'click') clickHandler = fn; },
  },
  window: {
    innerWidth: 390,
    innerHeight: 844,
    location: {
      origin: 'https://icorrect.co.uk',
      pathname: '/pages/jane-example',
      search: '?utm_source=Jane-Example&utm_medium=cpc&utm_campaign=alice%40example.com',
    },
    posthog: {
      __loaded: true,
      capture: (name, props) => captured.push({ name, props }),
      register_once: (props) => regOnce.push(props),
      register: (props) => reg.push(props),
    },
  },
};
sandbox.window.requestIdleCallback = sandbox.requestIdleCallback;
vm.runInNewContext(code, sandbox);

// 1. Trigger section observer at 1% (must NOT emit or unobserve)
ioCallback([{ isIntersecting: true, intersectionRatio: 0.01, target: fakeSection }]);
const after1Pct = captured.filter((e) => e.name === 'section_viewed').length;
const unobs1Pct = unobserved.length;

// 2. Trigger section observer at 35% (MUST emit once and unobserve)
ioCallback([{ isIntersecting: true, intersectionRatio: 0.35, target: fakeSection }]);
const after35Pct = captured.filter((e) => e.name === 'section_viewed').length;
const unobs35Pct = unobserved.length;

// 3. Trigger CTA clicks
clickHandler({ target: fakeBtnBad });
clickHandler({ target: fakePhone });
clickHandler({ target: fakeWhatsapp });

// 4. Exercise fail-closed before_send helper on identified shopper CRO + CTA + $$heatmap events (preserving SDK token & whatsapp href)
const VALID_UUID = '0194b1d2-3456-7890-abcd-ef1234567890';
const cleanedIdentifiedCro = sandbox.window.__icorrectSanitisePostHogEvent({
  event: 'cro_page_context',
  distinct_id: 'alice@example.com',
  $set: { email: 'alice@example.com', name: 'Alice' },
  $set_once: { initial_email: 'alice@example.com' },
  properties: {
    token: 'phc_TestProjectToken123456',
    distinct_id: 'alice@example.com',
    $user_id: 'alice@example.com',
    $device_id: VALID_UUID,
    $session_id: '07700900123',
    $session_entry_url: 'https://icorrect.co.uk/pages/prices?email=alice@example.com',
    $current_url: 'https://user:pass@icorrect.co.uk/pages/jane-example?email=alice@example.com',
    $referrer: 'https://customer-private.example/inbox?email=alice@example.com',
    $pathname: '/pages/jane-example',
    utm_source: 'Jane-Example',
    template_variant: 'ico-11',
    label: 'Jane Example',
  },
});
const cleanedPhoneDeviceIdCro = sandbox.window.__icorrectSanitisePostHogEvent({
  event: 'cro_page_context',
  distinct_id: 'alice@example.com',
  properties: {
    token: 'phc_TestProjectToken123456',
    $device_id: '07700900123',
  },
});
const whatsappCtaCaptured = captured.find((e) => e.name === 'cro_cta_clicked' && e.props.cta_type === 'whatsapp');
const cleanedWhatsappCta = sandbox.window.__icorrectSanitisePostHogEvent({
  event: 'cro_cta_clicked',
  properties: Object.assign({ token: 'phc_TestProjectToken123456' }, whatsappCtaCaptured.props),
});
const cleanedHeatmap = sandbox.window.__icorrectSanitisePostHogEvent({
  event: '$$heatmap',
  distinct_id: 'alice@example.com',
  properties: {
    token: 'phc_TestProjectToken123456',
    distinct_id: 'alice@example.com',
    $user_id: 'alice@example.com',
    $device_id: VALID_UUID,
    $current_url: 'https://user:pass@icorrect.co.uk/pages/our-services?email=alice@example.com',
    $referrer: 'https://google.com/search?q=alice@example.com',
    $pathname: '/pages/our-services',
    utm_source: 'Jane-Example',
    $heatmap_data: {
      'https://icorrect.co.uk/pages/our-services?email=alice@example.com': [
        { x: 10, y: 20, target_fixed: false, type: 'click', secret_note: 'Jane Example' },
      ],
      'https://icorrect.co.uk/pages/our-testing-process': [
        { x: 30, y: 40, target_fixed: true, type: 'rageclick' },
      ],
      'https://icorrect.co.uk/pages/jane-example': [
        { x: 5, y: 5, target_fixed: false, type: 'click' },
      ],
    },
  },
});

// 5. Verify fail-closed return null if sanitizer throws
const throwingEvent = {
  event: 'cro_page_context',
  get properties() { throw new Error('boom'); },
};
const failedClosed = sandbox.window.__icorrectSanitisePostHogEvent(throwingEvent);

console.log(JSON.stringify({ captured, regOnce, reg, after1Pct, unobs1Pct, after35Pct, unobs35Pct, cleanedIdentifiedCro, cleanedPhoneDeviceIdCro, cleanedWhatsappCta, cleanedHeatmap, failedClosed }));
"""
        proc = subprocess.run(
            ["node", "-e", harness, str(asset_path)],
            check=True,
            capture_output=True,
            text=True,
        )
        out = json.loads(proc.stdout)
        serialised = json.dumps(out)

        # Zero PII, names, emails, shared device/session IDs, unapproved external hosts, credentials, or arbitrary strings
        for forbidden in (
            "alice", "example.com", "customer-private.example", "jane-example", "jane example",
            "jane", "07700900123", "7946", "john-smith", "user:pass", "secret_note",
            "0194b1d2-3456-7890-abcd-ef1234567890",
        ):
            self.assertNotIn(forbidden, serialised.lower())

        # Fail-closed CRO sanitizer isolates telemetry with ephemeral cro-* ID & $process_person_profile=false,
        # preserves SDK token & whatsapp:[redacted], drops shared $device_id/$session_id & synthetic label, and fails closed
        cro_ev = out["cleanedIdentifiedCro"]
        self.assertTrue(cro_ev["distinct_id"].startswith("cro-"))
        self.assertEqual(cro_ev["properties"]["distinct_id"], cro_ev["distinct_id"])
        self.assertFalse(cro_ev["properties"]["$process_person_profile"])
        self.assertTrue(cro_ev["properties"]["$geoip_disable"])
        self.assertEqual(cro_ev["properties"]["token"], "phc_TestProjectToken123456")
        self.assertEqual(cro_ev["properties"]["$referrer"], "https://[external]")
        self.assertNotIn("$device_id", cro_ev["properties"])
        self.assertNotIn("$session_id", cro_ev["properties"])
        self.assertNotIn("label", cro_ev["properties"])
        self.assertNotIn("$set", cro_ev)
        self.assertNotIn("$set_once", cro_ev)
        self.assertNotIn("$user_id", cro_ev["properties"])
        self.assertNotIn("$session_entry_url", cro_ev["properties"])
        self.assertEqual(cro_ev["properties"]["template_variant"], "ico-11")
        self.assertTrue(out["cleanedPhoneDeviceIdCro"]["distinct_id"].startswith("cro-"))
        self.assertNotIn("$device_id", out["cleanedPhoneDeviceIdCro"]["properties"])
        self.assertEqual(out["cleanedWhatsappCta"]["properties"]["href"], "whatsapp:[redacted]")
        self.assertEqual(out["cleanedWhatsappCta"]["properties"]["label"], "whatsapp_link")
        self.assertIsNone(out["failedClosed"])

        # CRO keeps attribution isolated from shared posthog.register / register_once (zero wizard side effects)
        self.assertEqual(out["regOnce"], [])
        self.assertEqual(out["reg"], [])

        ctx_ev = next(e for e in out["captured"] if e["name"] == "cro_page_context")
        self.assertEqual(ctx_ev["props"]["page_path"], "/pages/[other]")
        self.assertEqual(ctx_ev["props"].get("utm_medium"), "cpc")
        self.assertEqual(ctx_ev["props"].get("cro_first_utm_medium"), "cpc")
        self.assertNotIn("utm_source", ctx_ev["props"])
        self.assertNotIn("utm_campaign", ctx_ev["props"])
        self.assertNotIn("cro_first_utm_source", ctx_ev["props"])
        self.assertNotIn("cro_first_utm_campaign", ctx_ev["props"])

        # Heatmap keeps distinct known public pages separate, drops unknown routes, and rebuilds points strictly
        hm_props = out["cleanedHeatmap"]["properties"]
        self.assertEqual(hm_props["token"], "phc_TestProjectToken123456")
        self.assertTrue(hm_props["$geoip_disable"])
        self.assertEqual(hm_props["$current_url"], "https://icorrect.co.uk/pages/our-services")
        self.assertEqual(hm_props["$referrer"], "https://google.com")
        self.assertNotIn("utm_source", hm_props)
        self.assertEqual(
            sorted(hm_props["$heatmap_data"].keys()),
            ["https://icorrect.co.uk/pages/our-services", "https://icorrect.co.uk/pages/our-testing-process"],
        )
        self.assertEqual(
            hm_props["$heatmap_data"]["https://icorrect.co.uk/pages/our-services"],
            [{"x": 10, "y": 20, "target_fixed": False, "type": "click"}],
        )

        # Section observer enforces intersectionRatio >= 0.35
        self.assertEqual(out["after1Pct"], 0)
        self.assertEqual(out["unobs1Pct"], 0)
        self.assertEqual(out["after35Pct"], 1)
        self.assertEqual(out["unobs35Pct"], 1)

        # CTA clicks strictly allowlisted/redacted
        ctas = [e["props"] for e in out["captured"] if e["name"] == "cro_cta_clicked"]
        self.assertEqual(ctas[0]["label"], "primary_cta")
        self.assertEqual(ctas[0]["href"], "")
        self.assertEqual(ctas[1]["label"], "phone_link")
        self.assertEqual(ctas[1]["href"], "tel:[redacted]")
        self.assertEqual(ctas[2]["label"], "whatsapp_link")
        self.assertEqual(ctas[2]["href"], "whatsapp:[redacted]")

    def test_late_posthog_readiness_drains_queued_events_without_subsequent_clicks(self):
        asset_path = REPO_ROOT / "assets" / "posthog-cro-events.js"
        harness = r"""
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');

const captured = [];
const configCalls = [];
const timers = [];

const sandbox = {
  URL,
  URLSearchParams,
  setTimeout: (fn) => { timers.push(fn); return timers.length; },
  requestIdleCallback: (fn) => fn(),
  document: {
    readyState: 'complete',
    referrer: '',
    currentScript: { getAttribute: () => '' },
    body: {},
    documentElement: { clientWidth: 390, clientHeight: 844 },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  },
  window: {
    innerWidth: 390,
    innerHeight: 844,
    location: { origin: 'https://icorrect.co.uk', pathname: '/pages/prices', search: '' },
    posthog: {
      __loaded: false,
      capture: (name, props) => captured.push({ name, props }),
      register_once: () => {},
      register: () => {},
      set_config: (cfg) => configCalls.push(cfg),
    },
  },
};
sandbox.window.requestIdleCallback = sandbox.requestIdleCallback;
vm.runInNewContext(code, sandbox);

// Exhaust all 50 flush attempts while PostHog is not yet loaded
while (timers.length > 0) {
  const fn = timers.shift();
  fn();
}

// Now PostHog finishes loading late and invokes its loaded callback (no subsequent clicks!)
sandbox.window.posthog.__loaded = true;
sandbox.window.__icorrectFlushCroQueue();

console.log(JSON.stringify({ names: captured.map((e) => e.name), configCalls }));
"""
        proc = subprocess.run(
            ["node", "-e", harness, str(asset_path)],
            check=True,
            capture_output=True,
            text=True,
        )
        res = json.loads(proc.stdout)
        self.assertEqual(res["names"], ["cro_page_context"])
        self.assertEqual(res["configCalls"], [])


if __name__ == "__main__":
    unittest.main()
