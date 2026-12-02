#!/usr/bin/env python3
"""
Daily Google Search Console Stock-Watch & SEO Action Alerter (ICO-213).

Queries sc-domain:icorrect.co.uk (dataState="all") across money URLs
(/collections/*, /pages/*, /products/*, /), compares latest 7 days against
prior 7 days, filters out low-volume noise, and posts a crisp Slack Block Kit
digest to #icorrect-seo (C0CNP1NQ490) via the iCorrect Automations bot.

Only surfaces actionable items (max 4 Stock Watch + max 4 SEO Drops):
  1. STOCK WATCH (UP - repair/model pages only):
     - Entered Top 3 / #1 (pos <= 3.5 from > 3.5) with >= 40 impr or >= 5 clicks
     - Page-1 jump (+4.0 pos into <= #8.0) with >= 100 impr and >= 3 clicks
     - Traffic surge (>= 10 clicks & +50%+ clicks WoW, or >= 500 impr & +75%+ impr & >= 5 clicks)
  2. SEO DROP (DOWN - pages with real traffic only, zero 0->0 noise or impression-expansion false positives):
     - Prev clicks >= 10 AND lost >= 20% clicks (min 4 lost clicks), OR
     - Prev clicks >= 10 AND rank dropped >= 3.0 places while impressions ALSO fell (impr <= -10% with >= 2 lost clicks, or impr <= -25%)

Usage:
    python3 scripts/analysis/gsc_rank_alerter.py --dry-run
    python3 scripts/analysis/gsc_rank_alerter.py --post-slack
"""

import argparse
import datetime as dt
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_SITE = "sc-domain:icorrect.co.uk"
DEFAULT_SLACK_CHANNEL = "C0CNP1NQ490"  # #icorrect-seo
SITE_ORIGIN = "https://icorrect.co.uk"

NON_STOCK_PAGES = {
    "/",
    "/pages/contact",
    "/pages/about",
    "/pages/prices",
    "/pages/how-it-works",
    "/pages/our-warranty",
    "/pages/our-services",
    "/pages/our-testing-process",
    "/pages/corporate-service",
    "/pages/privacy-policy",
    "/pages/terms-and-conditions",
}


def load_env_file(path):
    """Read key=value pairs without mutating os.environ or printing secrets."""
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
    """Turn a Shopify URL slug into a clean human-readable page name."""
    if path == "/":
        return "Homepage"
    slug = path.rstrip("/").split("/")[-1].lower()
    if not slug:
        return path

    # Strip URL suffix words
    slug = re.sub(r"-repair-prices$", "", slug)
    slug = re.sub(r"-replacement-london$", "-screen", slug)
    slug = re.sub(r"-repair-london$", "", slug)
    slug = re.sub(r"-repair$", "", slug)
    slug = re.sub(r"-prices$", "", slug)

    repair_map = [
        ("screen-glass-only", "Glass-Only Screen"),
        ("glass-screen", "Glass Screen"),
        ("rear-camera-lens", "Rear Camera Lens"),
        ("rear-camera", "Rear Camera"),
        ("front-camera", "Front Camera"),
        ("charging-port", "Charging Port"),
        ("rear-glass", "Rear Glass"),
        ("liquid-damage", "Liquid Damage"),
        ("logic-board", "Logic Board"),
        ("no-power", "Logic Board / No Power"),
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
    repair = ""
    model_slug = slug
    for key, label in repair_map:
        if slug.endswith("-" + key):
            repair = label
            model_slug = slug[: -(len(key) + 1)]
            break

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

    base = " ".join(pretty).replace("Apple Apple Watch", "Apple Watch")
    if repair:
        return f"{base} {repair} Repair"
    if base.lower().endswith("repairs"):
        return base
    return f"{base} Repairs" if path.startswith("/collections/") else base


def get_google_access_token(file_creds, token_helper="/home/ricky/config/api-keys/google-token.sh"):
    helper = pathlib.Path(token_helper)
    if helper.exists():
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


def gsc_query(access_token, site, start_date, end_date, dimensions, row_limit=5000):
    encoded_site = urllib.parse.quote(site, safe="")
    url = f"https://www.googleapis.com/webmasters/v3/sites/{encoded_site}/searchAnalytics/query"
    payload = {
        "startDate": start_date.isoformat(),
        "endDate": end_date.isoformat(),
        "dimensions": dimensions,
        "rowLimit": row_limit,
        "dataState": "all",
    }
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
    """Merge www / apex / trailing-slash duplicates into canonical paths."""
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
            "position": round(d["pos_weight"] / impr, 1) if impr > 0 else 99.0,
        }
    return out


def classify_movers(cur_pages, prev_pages):
    """
    Strict signal-over-noise classifier:
    - Stock Watch (UP): only repair/model pages with real demand risk.
    - SEO Drop (DOWN): only pages that actually had traffic (>= 10 prev clicks) and lost clicks or rank+impressions.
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
        pos_gain = round(prev_pos - cur_pos, 1)

        impr_pct = round(100.0 * (cur_impr - prev_impr) / prev_impr, 1) if prev_impr > 0 else 0.0
        clicks_pct = round(100.0 * (cur_clicks - prev_clicks) / prev_clicks, 1) if prev_clicks > 0 else 0.0

        # --- 1. STOCK WATCH (UP — repair/model pages only) ---
        if path not in NON_STOCK_PAGES:
            entered_top3 = prev_impr > 0 and cur_pos <= 3.5 and prev_pos > 3.5 and (cur_impr >= 40 or cur_clicks >= 5)
            page1_jump = prev_impr > 0 and pos_gain >= 4.0 and cur_pos <= 8.0 and cur_impr >= 100 and cur_clicks >= 3
            click_surge = cur_clicks >= 10 and prev_clicks > 0 and clicks_pct >= 50.0 and (cur_clicks - prev_clicks) >= 4
            impr_surge = cur_impr >= 500 and prev_impr > 0 and impr_pct >= 75.0 and cur_clicks >= 5

            reasons = []
            if entered_top3:
                reasons.append(
                    f"Climbed into the Google top 3 (up from position {round(prev_pos)} to {round(cur_pos)})"
                )
            elif page1_jump:
                reasons.append(
                    f"Jumped onto Google page 1 (up from position {round(prev_pos)} to {round(cur_pos)})"
                )
            if click_surge:
                reasons.append(
                    f"Google clicks up {clicks_pct:.0f}% (from {prev_clicks} to {cur_clicks} this week)"
                )
            if impr_surge:
                reasons.append(
                    f"Google views up {impr_pct:.0f}% (from {prev_impr:,} to {cur_impr:,} this week)"
                )

            if reasons:
                score = (
                    (120 if entered_top3 else 0)
                    + (50 if "macbook" in path else 15)
                    + (cur_clicks - prev_clicks) * 6
                    + max(0.0, pos_gain) * 4
                )
                label = parse_stock_label(path)
                surges.append({
                    "path": path,
                    "label": label,
                    "prev_pos": prev_pos,
                    "cur_pos": cur_pos,
                    "pos_gain": pos_gain,
                    "prev_impr": prev_impr,
                    "cur_impr": cur_impr,
                    "prev_clicks": prev_clicks,
                    "cur_clicks": cur_clicks,
                    "reasons": reasons,
                    "next_step": f"Check workshop stock for {label}; tell me 'drill down {path}' to see exact models & queries.",
                    "score": round(score, 1),
                })
                continue

        # --- 2. SEO DROP (DOWN - real traffic pages only; never flag rank drop when impressions grew) ---
        if prev_clicks >= 10:
            lost_clicks = prev_clicks - cur_clicks
            click_drop = lost_clicks >= 4 and clicks_pct <= -20.0
            # Never trigger a rank-drop alert when impressions are flat or growing
            # (Google expanding impressions onto broader queries naturally lowers avg position).
            rank_drop = (
                pos_gain <= -3.0
                and impr_pct <= -10.0
                and (lost_clicks >= 2 or impr_pct <= -25.0)
            )
            if click_drop or rank_drop:
                reasons = []
                if pos_gain <= -3.0 and impr_pct <= 0.0:
                    reasons.append(
                        f"Average Google rank fell from position {round(prev_pos)} to {round(cur_pos)}"
                    )
                if click_drop:
                    reasons.append(
                        f"Google clicks fell {abs(clicks_pct):.0f}% (from {prev_clicks} down to {cur_clicks} this week)"
                    )
                if impr_pct <= -25.0:
                    reasons.append(
                        f"Google views fell {abs(impr_pct):.0f}% (from {prev_impr:,} down to {cur_impr:,} this week)"
                    )

                score = (
                    (50 if path == "/" or "macbook" in path else 15)
                    + max(0, lost_clicks) * 5
                    + abs(min(0.0, pos_gain)) * 4
                )
                label = parse_stock_label(path)
                drops.append({
                    "path": path,
                    "label": label,
                    "prev_pos": prev_pos,
                    "cur_pos": cur_pos,
                    "pos_gain": pos_gain,
                    "prev_impr": prev_impr,
                    "cur_impr": cur_impr,
                    "prev_clicks": prev_clicks,
                    "cur_clicks": cur_clicks,
                    "reasons": reasons,
                    "next_step": f"Tell me 'audit {path}' to check which queries dropped and whether a recent PR touched meta/H1.",
                    "score": round(score, 1),
                })

    surges.sort(key=lambda x: x["score"], reverse=True)
    drops.sort(key=lambda x: x["score"], reverse=True)
    return surges, drops


def attach_top_queries(access_token, site, start_date, end_date, items, max_items=10):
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


def build_slack_payload(cur_range, prev_range, surges, drops, max_rows=4):
    cur_s, cur_e = cur_range
    prev_s, prev_e = prev_range
    top_surges = surges[:max_rows]
    top_drops = drops[:max_rows]

    blocks = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": "Daily Search & Stock Watch (icorrect.co.uk)", "emoji": True},
        },
        {
            "type": "context",
            "elements": [
                {
                    "type": "mrkdwn",
                    "text": f"7d window `{cur_s}` to `{cur_e}` vs `{prev_s}` to `{prev_e}` | Filtered to actionable movers only",
                }
            ],
        },
        {"type": "divider"},
    ]

    # Stock Watch section
    if top_surges:
        blocks.append({
            "type": "section",
            "text": {"type": "mrkdwn", "text": f"*:rotating_light: Stock Watch: Demand Moving Up ({len(top_surges)} priority)*"},
        })
        for it in top_surges:
            url = f"{SITE_ORIGIN}{it['path']}"
            q_line = f"\nTop search: _{it['top_query']}_ (Google position {round(it['top_query_pos'])})" if it.get("top_query") else ""
            blocks.append({
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": (
                        f"*<{url}|{it['label']}>* (`{it['path']}`)\n"
                        f"• *What moved:* {'; '.join(it['reasons'])}{q_line}\n"
                        f"• *Next step:* {it['next_step']}"
                    ),
                },
            })
    else:
        blocks.append({
            "type": "section",
            "text": {"type": "mrkdwn", "text": ":white_check_mark: *Stock Watch:* No sudden ranking or demand spikes today."},
        })

    blocks.append({"type": "divider"})

    # SEO Action section
    if top_drops:
        blocks.append({
            "type": "section",
            "text": {"type": "mrkdwn", "text": f"*:warning: SEO Drops: Needs a Look ({len(top_drops)} priority)*"},
        })
        for it in top_drops:
            url = f"{SITE_ORIGIN}{it['path']}"
            q_line = f"\nTop search: _{it['top_query']}_" if it.get("top_query") else ""
            blocks.append({
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": (
                        f"*<{url}|{it['label']}>* (`{it['path']}`)\n"
                        f"• *What dropped:* {'; '.join(it['reasons'])}{q_line}\n"
                        f"• *Next step:* {it['next_step']}"
                    ),
                },
            })
    else:
        blocks.append({
            "type": "section",
            "text": {"type": "mrkdwn", "text": ":white_check_mark: *SEO Health:* No significant traffic or ranking drops today."},
        })

    # Plain-text fallback for notifications & terminal dry-run
    fallback_lines = [f"Daily Search & Stock Watch ({cur_s} to {cur_e} vs {prev_s} to {prev_e})"]
    fallback_lines.append(f"Stock Watch ({len(top_surges)}):")
    for it in top_surges:
        fallback_lines.append(f"  - {it['label']} ({it['path']}): {'; '.join(it['reasons'])} | Next: {it['next_step']}")
    fallback_lines.append(f"SEO Drops ({len(top_drops)}):")
    for it in top_drops:
        fallback_lines.append(f"  - {it['label']} ({it['path']}): {'; '.join(it['reasons'])} | Next: {it['next_step']}")

    return "\n".join(fallback_lines), blocks


def post_to_slack(text, blocks, channel, file_creds):
    """Prefer iCorrect Automations bot token, then Jarvis bot, then user fallback."""
    tokens = [
        ("SLACK_AUTOMATIONS_BOT_TOKEN", get_cred("SLACK_AUTOMATIONS_BOT_TOKEN", file_creds)),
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
        with urllib.request.urlopen(req, timeout=20) as r:
            res = json.load(r)
        if res.get("ok"):
            return name, res.get("ts")
        last_err = f"{name}: {res.get('error')}"
    raise RuntimeError(f"Slack post failed ({last_err})")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Daily GSC Stock-Watch & SEO Action Alerter")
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
    attach_top_queries(token, site, cur_start, cur_end, surges[:4] + drops[:4], max_items=8)

    fallback_text, blocks = build_slack_payload((cur_start, cur_end), (prev_start, prev_end), surges, drops)
    print(fallback_text)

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
        used_tok, ts = post_to_slack(fallback_text, blocks, args.channel, file_creds)
        print(f"\nPosted to Slack channel {args.channel} via {used_tok} (ts={ts})")

    return 0


if __name__ == "__main__":
    sys.exit(main())
