#!/usr/bin/env python3
"""Unit tests for daily_replay_swarm.py (ICO-212)."""

import gzip
import json
import unittest

import daily_replay_swarm as drs


class TestBlobV2Unpacking(unittest.TestCase):
    def _gzip_latin1(self, obj):
        return gzip.compress(json.dumps(obj).encode("utf-8")).decode("latin-1")

    def test_unpacks_full_and_partial_cv_2024_10_gzip_and_handles_nel_bytes(self):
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

        # Include a literal Unicode NEL (U+0085) in a JSON string to prove b"\n" splitting
        # never breaks NDJSON lines (unlike str.splitlines()).
        ev_nel_marker = {"type": 5, "timestamp": 1900, "data": {"tag": "nel\u0085safe"}}

        lines = [
            json.dumps(["win-main", json.dumps(ev_scroll)]),
            json.dumps(["win-main", ev_meta]),
            json.dumps(["win-main", ev_full]),
            json.dumps(["win-main", ev_inc_partial]),
            json.dumps(["win-main", ev_click]),
            json.dumps(["win-main", ev_nel_marker]),
            json.dumps(["win-aux", ev_other_win]),
        ]
        raw_bytes = ("\n".join(lines) + "\n").encode("utf-8")

        events, stats = drs.unpack_blob_v2_bytes(raw_bytes)
        self.assertEqual(stats["window_count"], 2)
        self.assertEqual(stats["main_window"], "win-main")
        self.assertEqual(stats["parse_errors"], 0)
        self.assertEqual(len(events), 6)
        self.assertEqual([e["timestamp"] for e in events], [1000, 1010, 1250, 1500, 1800, 1900])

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


class TestFunnelClassification(unittest.TestCase):
    def test_pre_wizard_session(self):
        res = drs.classify_funnel_progress([{"event": "$pageview"}, {"event": "scroll_depth_25"}])
        self.assertEqual(res["max_step"], "pre_wizard")
        self.assertEqual(res["drop_off_step"], "pre_wizard")
        self.assertFalse(res["converted"])
        self.assertEqual(res["reached_stages"], [])

    def test_device_drop_off(self):
        res = drs.classify_funnel_progress([{"event": "wizard_entry"}])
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

    def test_fault_drop_off(self):
        res = drs.classify_funnel_progress([
            {"event": "wizard_step", "step": "3.0"},
            {"event": "wizard_step", "step": "4.0"},
        ])
        self.assertEqual(res["max_step"], "fault")
        self.assertEqual(res["drop_off_step"], "fault")
        self.assertEqual(res["reached_stages"], ["device", "model", "fault"])

    def test_price_drop_off_with_implicit_earlier_steps(self):
        res = drs.classify_funnel_progress([
            {"event": "wizard_resolution"},
            {"event": "wizard_out_of_area"},
        ])
        self.assertEqual(res["max_step"], "price")
        self.assertEqual(res["drop_off_step"], "price")
        self.assertFalse(res["converted"])
        self.assertEqual(res["reached_stages"], ["device", "model", "fault", "price"])

    def test_book_conversion(self):
        res = drs.classify_funnel_progress([
            {"event": "wizard_entry"},
            {"event": "wizard_resolution"},
            {"event": "book_now_clicked"},
        ])
        self.assertEqual(res["max_step"], "book")
        self.assertEqual(res["drop_off_step"], "none")
        self.assertTrue(res["converted"])
        self.assertEqual(res["reached_stages"], ["device", "model", "fault", "price", "book"])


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


class TestSlackFormattingAndPrioritisation(unittest.TestCase):
    def test_slack_payload_caps_patterns_at_4_and_enforces_plain_english(self):
        sessions = [
            # Price drop with validation failure & out-of-area
            {
                "short_id": "aaaa1111",
                "focus_path": "/collections/macbook-screen-repair-prices",
                "landing_path": "/collections/macbook-screen-repair-prices",
                "device_type": "mobile",
                "rage_clicks": 2,
                "dead_clicks": 3,
                "max_scroll_pct": 75,
                "validation_failures": 1,
                "validation_reasons": ["missing postcode W1W 7BE for alice@example.com"],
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

        fallback, blocks = drs.build_slack_payload(days=1, summary=summary)
        serialised = fallback + "\n" + json.dumps(blocks)

        self.assertNotIn("->", serialised)
        self.assertNotIn("\u2014", serialised)
        self.assertNotIn("\u2013", serialised)
        self.assertNotIn("alice@example.com", serialised)
        self.assertNotIn("W1W 7BE", serialised)
        self.assertNotIn("deposit", serialised.lower())
        self.assertIn("Top drop-off step", serialised)
        self.assertIn("Concrete Next Action", serialised)
        self.assertIn("3 mobile, 2 desktop", serialised)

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


if __name__ == "__main__":
    unittest.main()
