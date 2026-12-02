#!/usr/bin/env python3
"""Unit tests for gsc_rank_alerter.py and seo_preservation_check.py (ICO-213)."""

import unittest
import gsc_rank_alerter as gsc
import seo_preservation_check as seo


class TestGscRankAlerter(unittest.TestCase):
    def test_parse_stock_label_macbook_product(self):
        self.assertEqual(
            gsc.parse_stock_label("/products/macbook-air-15-m3-a3114-2024-screen-repair"),
            "MacBook Air 15 M3 A3114 2024 Screen Repair",
        )

    def test_parse_stock_label_iphone_collection(self):
        self.assertEqual(
            gsc.parse_stock_label("/collections/iphone-16-pro-screen-repair-prices"),
            "iPhone 16 Pro Screen Repair",
        )

    def test_parse_stock_label_logic_board_page(self):
        self.assertEqual(
            gsc.parse_stock_label("/pages/macbook-logic-board-repair"),
            "MacBook Logic Board Repair",
        )

    def test_classify_stock_surge_top3_jump(self):
        prev = {
            "/products/macbook-air-15-m3-a3114-2024-screen-repair": {
                "path": "/products/macbook-air-15-m3-a3114-2024-screen-repair",
                "clicks": 2,
                "impressions": 60,
                "position": 9.2,
            }
        }
        cur = {
            "/products/macbook-air-15-m3-a3114-2024-screen-repair": {
                "path": "/products/macbook-air-15-m3-a3114-2024-screen-repair",
                "clicks": 11,
                "impressions": 190,
                "position": 1.3,
            }
        }
        surges, drops = gsc.classify_movers(cur, prev)
        self.assertEqual(len(surges), 1)
        self.assertEqual(len(drops), 0)
        self.assertIn("Climbed into the Google top 3", surges[0]["reasons"][0])
        self.assertNotIn("->", " ".join(surges[0]["reasons"]))
        self.assertEqual(surges[0]["label"], "MacBook Air 15 M3 A3114 2024 Screen Repair")

    def test_impression_expansion_does_not_trigger_false_positive_rank_drop(self):
        prev = {
            "/collections/iphone-repair-prices": {
                "path": "/collections/iphone-repair-prices",
                "clicks": 38,
                "impressions": 2400,
                "position": 9.1,
            },
            "/": {
                "path": "/",
                "clicks": 121,
                "impressions": 3542,
                "position": 7.3,
            },
        }
        cur = {
            "/collections/iphone-repair-prices": {
                "path": "/collections/iphone-repair-prices",
                "clicks": 35,
                "impressions": 3040,
                "position": 16.2,
            },
            "/": {
                "path": "/",
                "clicks": 99,
                "impressions": 3541,
                "position": 15.5,
            },
        }
        surges, drops = gsc.classify_movers(cur, prev)
        self.assertEqual(len(surges), 0)
        self.assertEqual(len(drops), 0)

    def test_classify_seo_regression_drop_requires_real_traffic(self):
        prev = {
            "/collections/macbook-screen-repair-prices": {
                "path": "/collections/macbook-screen-repair-prices",
                "clicks": 95,
                "impressions": 5800,
                "position": 5.2,
            },
            "/products/apple-watch-series-5-44mm-display-screen-repair": {
                "path": "/products/apple-watch-series-5-44mm-display-screen-repair",
                "clicks": 0,
                "impressions": 138,
                "position": 12.0,
            },
        }
        cur = {
            "/collections/macbook-screen-repair-prices": {
                "path": "/collections/macbook-screen-repair-prices",
                "clicks": 50,
                "impressions": 3600,
                "position": 9.5,
            },
            "/products/apple-watch-series-5-44mm-display-screen-repair": {
                "path": "/products/apple-watch-series-5-44mm-display-screen-repair",
                "clicks": 0,
                "impressions": 75,
                "position": 15.0,
            },
        }
        surges, drops = gsc.classify_movers(cur, prev)
        self.assertEqual(len(surges), 0)
        self.assertEqual(len(drops), 1)
        self.assertEqual(drops[0]["path"], "/collections/macbook-screen-repair-prices")

    def test_non_stock_pages_excluded_from_stock_watch(self):
        prev = {"/pages/prices": {"path": "/pages/prices", "clicks": 9, "impressions": 500, "position": 5.0}}
        cur = {"/pages/prices": {"path": "/pages/prices", "clicks": 20, "impressions": 1200, "position": 2.0}}
        surges, drops = gsc.classify_movers(cur, prev)
        self.assertEqual(len(surges), 0)

    def test_aggregate_merges_www_and_apex(self):
        rows = [
            {"keys": ["https://icorrect.co.uk/collections/macbook-screen-repair-prices"], "clicks": 60, "impressions": 3000, "position": 6.0},
            {"keys": ["https://www.icorrect.co.uk/collections/macbook-screen-repair-prices/"], "clicks": 40, "impressions": 1000, "position": 4.0},
        ]
        agg = gsc.aggregate_pages(rows)
        self.assertIn("/collections/macbook-screen-repair-prices", agg)
        p = agg["/collections/macbook-screen-repair-prices"]
        self.assertEqual(p["clicks"], 100)
        self.assertEqual(p["impressions"], 4000)
        self.assertEqual(p["position"], 5.5)


class TestSeoPreservationCheck(unittest.TestCase):
    def test_detects_missing_alt_and_banned_copy(self):
        bad = '<img src="a.jpg"><p>Zero deposits — ★★★★★</p><script>{"@type":"AggregateRating"}</script>'
        res = seo.scan_file_content("sections/test.liquid", bad)
        self.assertEqual(res["imgs_missing_alt"], 1)
        self.assertEqual(res["em_en_dashes"], 1)
        self.assertEqual(res["deposit_hits"], 1)
        self.assertEqual(res["aggregate_rating_hits"], 1)
        self.assertEqual(res["amber_star_hits"], 1)

    def test_clean_markup_passes(self):
        good = '<img src="a.jpg" alt="MacBook M3 display panel"><a href="/products/macbook-air-13-m3">M3</a>'
        res = seo.scan_file_content("sections/test.liquid", good)
        self.assertEqual(res["imgs_missing_alt"], 0)
        self.assertEqual(res["alt_count"], 1)
        self.assertEqual(res["product_links"], 1)
        self.assertEqual(res["em_en_dashes"], 0)
        self.assertEqual(res["deposit_hits"], 0)


if __name__ == "__main__":
    unittest.main()
