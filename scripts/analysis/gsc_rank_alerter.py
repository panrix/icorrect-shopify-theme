#!/usr/bin/env python3
"""
Daily Google Search Console Stock-Surge & SEO Regression Alerter (ICO-213).

Queries sc-domain:icorrect.co.uk (dataState="all") across all money URLs
(/collections/*, /pages/*, /products/*), compares the latest 7 days against
the prior 7 days, and posts actionable alerts to Slack (#icorrect-seo, C0CNP1NQ490):

  1. STOCK SURGE ALERTS (UP):
     - Position improved >= 3.0 places (default), OR
     - Newly entered Top 3 / #1 (cur_pos <= 3.0 and prev_pos > 3.0), OR
     - Impressions or clicks jumped >= +50% WoW
     Names the exact Device + Model + Repair so parts stock can be ordered early.

  2. SEO REGRESSION ALERTS (DOWN):
     - Position dropped >= 3.0 places, OR
     - Impressions dropped > 25% WoW

Usage:
    python3 scripts/analysis/gsc_rank_alerter.py --dry-run
    python3 scripts/analysis/gsc_rank_alerter.py --post-slack
    python3 scripts/analysis/gsc_rank_alerter.py --post-slack --channel C0CNP1NQ490

Credentials read from environment variables (or --env-file):
    GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN
    GOOGLE_SEARCH_CONSOLE_SITE (default: sc-domain:icorrect.co.uk)
    SLACK_BOT_TOKEN (preferred if in channel) / SLACK_USER_TOKEN (fallback)
"""

import argparse
import datetime as dt
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_SITE = "sc-domain:icorrect.co.uk"
DEFAULT_SLACK_CHANNEL = "C0CNP1NQ490"  # #icorrect-seo
MONEY_PREFIXES = ("/collections/", "/pages/", "/products/", "/")


def load_env_file(path):
    """Read key=value pairs into a dict without mutating os.environ or printing secrets."""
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


def normalize_path(full_url):
    parsed = urllib.parse.urlparse(full_url)
    path = parsed.path or "/"
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]
    return path


def is_money_path(path):
    if path == "/":
        return True
    return path.startswith(("/collections/", "/pages/", "/products/"))


def parse_stock_label(path):
    """Turn a Shopify repair URL into a human-readable Device / Model / Repair stock label."""
    if path == "/":
        return "Homepage"
    slug = path.rstrip("/").split("/")[-1].lower()
    if not slug:
        return path

    # Strip boilerplate suffixes
    slug = re.sub(r"-repair-prices$", "", slug)
    slug = re.sub(r"-replacement-london$", "-screen", slug)
    slug = re.sub(r"-repair-london$", "", slug)
    slug = re.sub(r"-repair$", "", slug)
    slug = re.sub(r"-prices$", "", slug)

    repair_map = [
        ("screen-glass-only", "Glass Only"),
        ("glass-screen", "Glass Screen"),
        ("rear-camera-lens", "Rear Camera Lens"),
        ("rear-camera", "Rear Camera"),
        ("front-camera", "Front Camera"),
        ("charging-port", "Charging Port"),
        ("rear-glass", "Rear Glass"),
        ("liquid-damage", "Liquid Damage"),
        ("logic-board", "Logic Board"),
        ("no-power", "No Power / Logic Board"),
        ("touch-bar", "Touch Bar"),
        ("touchbar", "Touch Bar"),
        ("display", "Display"),
        ("screen", "Screen"),
        ("battery", "Battery"),
        ("keyboard", "Keyboard"),
        ("trackpad", "Trackpad"),
        ("diagnostic", "Diagnostic"),
        ("flexgate", "Flexgate"),
        ("dustgate", "Dustgate"),
        ("face-id", "Face ID"),
        ("loudspeaker", "Loudspeaker"),
        ("earpiece", "Earpiece"),
        ("microphone", "Microphone"),
    ]
    repair = "General"
    model_slug = slug
    for key, label in repair_map:
        if slug.endswith("-" + key):
            repair = label
            model_slug = slug[: -(len(key) + 1)]
            break
        elif key in slug.split("-") and repair == "General":
            repair = label

    tokens = model_slug.split("-")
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
        elif tok == "watch":
            pretty.append("Apple Watch")
        elif re.match(r"^a\d{4}$", tok):
            pretty.append(tok.upper())
        elif re.match(r"^m\d+$", tok):
            pretty.append(tok.upper())
        elif tok in ("pro", "air", "max", "mini", "plus", "ultra", "se", "xr", "xs"):
            pretty.append(tok.upper() if tok in ("se", "xr", "xs") else tok.capitalize())
        else:
            pretty.append(tok.capitalize())

    model_name = " ".join(pretty).replace("Apple Apple Watch", "Apple Watch")
    return f"{model_name} | {repair}"


def get_google_access_token(file_creds, token_helper="/home/ricky/config/api-keys/google-token.sh"):
    # Prefer the VPS's sanctioned Google token helper when present (handles GSC service/OAuth scope cleanly)
    helper = pathlib.Path(token_helper)
    if helper.exists():
        import subprocess
        env = dict(os.environ)
        for k, v in file_creds.items():
            env.setdefault(k, v)
        out = subprocess.check_output(["bash", str(helper)], env=env, timeout=25)
        tok = out.decode("utf-8", errors="replace").strip().splitlines()[-1].strip()
        if len(tok) >= 20:
            return tok

    cid = get_cred("GOOGLE_CLIENT_ID", file_creds)
    csec = get_cred("GOOGLE_CLIENT_SECRET", file_creds)
    for rkey in ("GOOGLE_REFRESH_TOKEN", "JARVIS_GOOGLE_REFRESH_TOKEN", "EDGE_GOOGLE_REFRESH_TOKEN"):
        rtok = get_cred(rkey, file_creds)
        if not (cid and csec and rtok):
            continue
        body = urllib.parse.urlencode({
            "client_id": cid,
            "client_secret": csec,
            "refresh_token": rtok,
            "grant_type": "refresh_token",
        }).encode("utf-8")
        req = urllib.request.Request("https://oauth2.googleapis.com/token", data=body)
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)["access_token"]
    raise RuntimeError("Missing Google Search Console credentials")


def gsc_query(access_token, site, start_date, end_date, dimensions, row_limit=5000, filters=None):
    encoded_site = urllib.parse.quote(site, safe="")
    url = f"https://www.googleapis.com/webmasters/v3/sites/{encoded_site}/searchAnalytics/query"
    payload = {
        "startDate": start_date.isoformat(),
        "endDate": end_date.isoformat(),
        "dimensions": dimensions,
        "rowLimit": row_limit,
        "dataState": "all",
    }
    if filters:
        payload["dimensionFilterGroups"] = [{"filters": filters}]
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r).get("rows", [])


def aggregate_pages(rows):
    """Merge www / apex / trailing-slash duplicates into canonical paths using impression-weighted position."""
    acc = {}
    for row in rows:
        path = normalize_path(row["keys"][0])
        if not is_money_path(path):
            continue
        clicks = float(row.get("clicks", 0))
        impr = float(row.get("impressions", 0))
        pos = float(row.get("position", 0))
        if path not in acc:
            acc[path] = {"clicks": 0.0, "impressions": 0.0, "pos_weight": 0.0}
        acc[path]["clicks"] += clicks
        acc[path]["impressions"] += impr
        acc[path]["pos_weight"] += pos * impr

    out = {}
    for path, d in acc.items():
        impr = d["impressions"]
        out[path] = {
            "path": path,
            "clicks": int(round(d["clicks"])),
            "impressions": int(round(impr)),
            "position": round(d["pos_weight"] / impr, 2) if impr > 0 else 99.0,
        }
    return out


def classify_movers(
    cur_pages,
    prev_pages,
    pos_delta_threshold=3.0,
    impr_surge_pct=50.0,
    impr_drop_pct=25.0,
    min_impr_surge=40,
    min_impr_drop=80,
):
    """
    Detect Stock Surges (UP) and SEO Regressions (DOWN) across all money URLs.

    Noise floors prevent 2-impression random URLs from spamming Slack while still
    catching individual product pages (e.g. MacBook Air 15" / iPhone 16 Pro) that
    jump into Top 3 or surge in impressions.
    """
    surges = []
    drops = []
    all_paths = set(cur_pages.keys()) | set(prev_pages.keys())

    for path in all_paths:
        cur = cur_pages.get(path, {"clicks": 0, "impressions": 0, "position": 99.0})
        prev = prev_pages.get(path, {"clicks": 0, "impressions": 0, "position": 99.0})

        cur_impr, prev_impr = cur["impressions"], prev["impressions"]
        cur_clicks, prev_clicks = cur["clicks"], prev["clicks"]
        cur_pos, prev_pos = cur["position"], prev["position"]
        pos_gain = round(prev_pos - cur_pos, 1)  # positive = improved rank (e.g. 9 -> 1 = +8.0)

        impr_pct = round(100.0 * (cur_impr - prev_impr) / prev_impr, 1) if prev_impr > 0 else (100.0 if cur_impr >= min_impr_surge else 0.0)
        clicks_pct = round(100.0 * (cur_clicks - prev_clicks) / prev_clicks, 1) if prev_clicks > 0 else (100.0 if cur_clicks >= 3 else 0.0)

        # --- STOCK SURGE (UP) ---
        surge_reasons = []
        is_new_url = prev_impr == 0 and cur_impr >= min_impr_surge and cur_pos <= 15.0
        entered_top3 = not is_new_url and cur_pos <= 3.5 and prev_pos > 3.5 and cur_impr >= 20
        jumped_pos = not is_new_url and pos_gain >= pos_delta_threshold and cur_pos <= 15.0 and cur_impr >= min_impr_surge
        impr_spike = not is_new_url and impr_pct >= impr_surge_pct and cur_impr >= min_impr_surge and (cur_impr - prev_impr) >= 30
        click_spike = not is_new_url and clicks_pct >= impr_surge_pct and cur_clicks >= 5 and (cur_clicks - prev_clicks) >= 3

        if is_new_url:
            surge_reasons.append(f"NEW in GSC (#{cur_pos:.1f}, 0 -> {cur_impr} impr)")
        if entered_top3:
            surge_reasons.append(f"Entered Top 3 (#{cur_pos:.1f} from #{prev_pos:.1f})")
        if jumped_pos and not entered_top3:
            surge_reasons.append(f"Rank +{pos_gain:.1f} (#{prev_pos:.1f} -> #{cur_pos:.1f})")
        if impr_spike:
            surge_reasons.append(f"Impr +{impr_pct:.0f}% ({prev_impr} -> {cur_impr})")
        if click_spike:
            surge_reasons.append(f"Clicks +{clicks_pct:.0f}% ({prev_clicks} -> {cur_clicks})")

        if surge_reasons:
            priority_score = (
                (100 if cur_pos <= 3.5 else 0)
                + (40 if "macbook" in path else 15)
                + (25 if is_new_url else max(0.0, pos_gain) * 5)
                + min(cur_impr, 2000) / 50.0
                + cur_clicks * 3
            )
            surges.append({
                "path": path,
                "stock_label": parse_stock_label(path),
                "prev_pos": prev_pos,
                "cur_pos": cur_pos,
                "pos_gain": pos_gain,
                "prev_impr": prev_impr,
                "cur_impr": cur_impr,
                "impr_pct": impr_pct,
                "prev_clicks": prev_clicks,
                "cur_clicks": cur_clicks,
                "reasons": surge_reasons,
                "score": round(priority_score, 1),
            })
            continue

        # --- SEO REGRESSION (DOWN) ---
        drop_reasons = []
        if prev_impr >= min_impr_drop:
            if pos_gain <= -pos_delta_threshold and prev_pos <= 20.0:
                drop_reasons.append(f"Rank {pos_gain:.1f} (#{prev_pos:.1f} -> #{cur_pos:.1f})")
            if impr_pct <= -impr_drop_pct and (prev_impr - cur_impr) >= 50:
                drop_reasons.append(f"Impr {impr_pct:.0f}% ({prev_impr} -> {cur_impr})")
            if prev_clicks >= 8 and cur_clicks <= prev_clicks * 0.65:
                drop_reasons.append(f"Clicks {prev_clicks} -> {cur_clicks}")

        if drop_reasons:
            sev_score = (
                (40 if "macbook" in path else 15)
                + abs(min(0.0, pos_gain)) * 5
                + (prev_impr - cur_impr) / 25.0
                + max(0, prev_clicks - cur_clicks) * 5
            )
            drops.append({
                "path": path,
                "stock_label": parse_stock_label(path),
                "prev_pos": prev_pos,
                "cur_pos": cur_pos,
                "pos_gain": pos_gain,
                "prev_impr": prev_impr,
                "cur_impr": cur_impr,
                "impr_pct": impr_pct,
                "prev_clicks": prev_clicks,
                "cur_clicks": cur_clicks,
                "reasons": drop_reasons,
                "score": round(sev_score, 1),
            })

    surges.sort(key=lambda x: x["score"], reverse=True)
    drops.sort(key=lambda x: x["score"], reverse=True)
    return surges, drops


def attach_top_queries(access_token, site, start_date, end_date, items, max_items=10):
    """Fetch the single highest-impression query for each top alerting URL."""
    if not items:
        return
    rows = gsc_query(access_token, site, start_date, end_date, ["page", "query"], row_limit=5000)
    best = {}
    for row in rows:
        path = normalize_path(row["keys"][0])
        q = row["keys"][1]
        impr = row.get("impressions", 0)
        if path not in best or impr > best[path][0]:
            best[path] = (impr, q, round(row.get("position", 0), 1))
    for item in items[:max_items]:
        hit = best.get(item["path"])
        if hit:
            item["top_query"] = hit[1]
            item["top_query_pos"] = hit[2]


def format_slack_message(cur_range, prev_range, surges, drops, max_rows=8):
    cur_s, cur_e = cur_range
    prev_s, prev_e = prev_range
    lines = [
        f"*Daily GSC Stock-Surge & SEO Alert (`sc-domain:icorrect.co.uk`)*",
        f"Window: `{cur_s}` to `{cur_e}` vs prior `{prev_s}` to `{prev_e}`",
        "",
    ]

    if surges:
        lines.append(f":chart_with_upwards_trend: *STOCK SURGE ALERTS (UP - check parts stock):* ({len(surges)} URLs)")
        for it in surges[:max_rows]:
            q_txt = f" | top query: _{it['top_query']}_ (#{it['top_query_pos']})" if it.get("top_query") else ""
            cl_word = "click" if it["cur_clicks"] == 1 else "clicks"
            cl_txt = "" if any(r.startswith("Clicks ") for r in it["reasons"]) else f" | {it['cur_clicks']} {cl_word}"
            lines.append(
                f"- *{it['stock_label']}* (`{it['path']}`): "
                f"{'; '.join(it['reasons'])}{cl_txt}{q_txt}"
            )
    else:
        lines.append(":white_check_mark: *STOCK SURGE ALERTS (UP):* None above threshold today.")

    lines.append("")

    if drops:
        lines.append(f":warning: *SEO REGRESSION ALERTS (DOWN - check recent PRs/meta):* ({len(drops)} URLs)")
        for it in drops[:max_rows]:
            q_txt = f" | top query: _{it['top_query']}_" if it.get("top_query") else ""
            cl_txt = "" if any(r.startswith("Clicks ") for r in it["reasons"]) else f" | {it['prev_clicks']} -> {it['cur_clicks']} clicks"
            lines.append(
                f"- *{it['stock_label']}* (`{it['path']}`): "
                f"{'; '.join(it['reasons'])}{cl_txt}{q_txt}"
            )
    else:
        lines.append(":white_check_mark: *SEO REGRESSION ALERTS (DOWN):* None above threshold today.")

    return "\n".join(lines)


def post_to_slack(text, channel, file_creds):
    """Post message using SLACK_BOT_TOKEN (preferred if in channel) or SLACK_USER_TOKEN fallback."""
    tokens = [
        ("SLACK_BOT_TOKEN", get_cred("SLACK_BOT_TOKEN", file_creds)),
        ("SLACK_USER_TOKEN", get_cred("SLACK_USER_TOKEN", file_creds)),
    ]
    last_err = None
    for name, tok in tokens:
        if not tok:
            continue
        payload = json.dumps({
            "channel": channel,
            "text": text,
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
        with urllib.request.urlopen(req, timeout=20) as r:
            res = json.load(r)
        if res.get("ok"):
            return name, res.get("ts")
        last_err = f"{name}: {res.get('error')}"
    raise RuntimeError(f"Slack post failed ({last_err})")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Daily GSC Stock-Surge & SEO Regression Alerter")
    ap.add_argument("--env-file", default="/home/ricky/config/api-keys/.env", help="Optional .env file path")
    ap.add_argument("--site", default=DEFAULT_SITE, help="GSC property")
    ap.add_argument("--channel", default=DEFAULT_SLACK_CHANNEL, help="Slack channel ID (#icorrect-seo)")
    ap.add_argument("--days", type=int, default=7, help="Comparison window length in days (default: 7)")
    ap.add_argument("--lag-days", type=int, default=2, help="GSC freshness lag in days (default: 2)")
    ap.add_argument("--post-slack", action="store_true", help="Post alert digest to Slack")
    ap.add_argument("--dry-run", action="store_true", help="Print digest without posting to Slack")
    ap.add_argument("--save-snapshot", default="", help="Optional path to save JSON report")
    args = ap.parse_args(argv)

    file_creds = load_env_file(args.env_file)
    site = get_cred("GOOGLE_SEARCH_CONSOLE_SITE", file_creds, args.site)
    today = dt.datetime.now(dt.timezone.utc).date()
    cur_end = today - dt.timedelta(days=args.lag_days)
    cur_start = cur_end - dt.timedelta(days=args.days - 1)
    prev_end = cur_start - dt.timedelta(days=1)
    prev_start = prev_end - dt.timedelta(days=args.days - 1)

    token = get_google_access_token(file_creds)
    cur_rows = gsc_query(token, site, cur_start, cur_end, ["page"])
    prev_rows = gsc_query(token, site, prev_start, prev_end, ["page"])

    cur_pages = aggregate_pages(cur_rows)
    prev_pages = aggregate_pages(prev_rows)
    surges, drops = classify_movers(cur_pages, prev_pages)
    attach_top_queries(token, site, cur_start, cur_end, surges + drops, max_items=16)

    msg = format_slack_message((cur_start, cur_end), (prev_start, prev_end), surges, drops)
    print(msg)

    if args.save_snapshot:
        out = pathlib.Path(args.save_snapshot)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "site": site,
            "current_window": [cur_start.isoformat(), cur_end.isoformat()],
            "previous_window": [prev_start.isoformat(), prev_end.isoformat()],
            "surges": surges,
            "drops": drops,
        }, indent=2), encoding="utf-8")
        print(f"\nSaved snapshot -> {out}")

    if args.post_slack and not args.dry_run:
        used_tok, ts = post_to_slack(msg, args.channel, file_creds)
        print(f"\nPosted to Slack channel {args.channel} via {used_tok} (ts={ts})")

    return 0


if __name__ == "__main__":
    sys.exit(main())
