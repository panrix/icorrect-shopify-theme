#!/usr/bin/env python3
"""
PR SEO Preservation Linter & SEO Diff Card generator (ICO-213).

Prevents accidental ranking drops when upgrading Shopify theme templates,
sections, snippets, or layout/theme.liquid (e.g. stripping product/collection
image alt attributes, dropping crawlable /products/ links, deleting SEO title/meta
overrides, reintroducing aggregateRating spam, or introducing banned copy).

Usage:
    python3 scripts/analysis/seo_preservation_check.py --base origin/main
    python3 scripts/analysis/seo_preservation_check.py --base origin/main --allow-seo-change
"""

import argparse
import re
import subprocess
import sys

EM_EN_DASH_RE = re.compile(r"[\u2014\u2013]")
DEPOSIT_RE = re.compile(r"\b(no|zero)\s+deposits?\b|\bdeposit\s+required\b", re.IGNORECASE)
AGGREGATE_RATING_RE = re.compile(r'"@type"\s*:\s*"AggregateRating"|aggregateRating', re.IGNORECASE)
ALT_ATTR_RE = re.compile(r'\balt\s*=\s*["\'][^"\']+["\']', re.IGNORECASE)
IMG_TAG_RE = re.compile(r"<img\b[^>]*>", re.IGNORECASE)
PRODUCT_LINK_RE = re.compile(r"(/products/|product\.url|ico-11-model-url)", re.IGNORECASE)
META_OVERRIDE_RE = re.compile(r"(page_title|page_description|<title>|<meta\s+name=[\"']description[\"']|<link\s+rel=[\"']canonical[\"'])", re.IGNORECASE)
AMBER_STAR_RE = re.compile(r"(#f59e0b|#fbbf24|#facc15|★{3,})", re.IGNORECASE)


def git_output(args, cwd="."):
    res = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)
    if res.returncode != 0:
        return ""
    return res.stdout


def scan_file_content(path, content):
    """Extract SEO & policy invariants from a theme file."""
    imgs = IMG_TAG_RE.findall(content)
    imgs_missing_alt = sum(1 for tag in imgs if not re.search(r'\balt\s*=', tag, re.IGNORECASE))
    return {
        "alt_count": len(ALT_ATTR_RE.findall(content)),
        "imgs_missing_alt": imgs_missing_alt,
        "product_links": len(PRODUCT_LINK_RE.findall(content)),
        "meta_overrides": len(META_OVERRIDE_RE.findall(content)),
        "em_en_dashes": len(EM_EN_DASH_RE.findall(content)),
        "deposit_hits": len(DEPOSIT_RE.findall(content)),
        "aggregate_rating_hits": len(AGGREGATE_RATING_RE.findall(content)),
        "amber_star_hits": len(AMBER_STAR_RE.findall(content)),
    }


def evaluate_diff(base_ref, head_ref="HEAD", cwd="."):
    changed_raw = git_output(["diff", "--name-status", f"{base_ref}...{head_ref}"], cwd=cwd)
    findings = []
    rows = []

    for line in changed_raw.splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        status = parts[0]
        path = parts[-1]
        if not path.startswith(("layout/", "sections/", "snippets/", "templates/")):
            continue

        base_content = "" if status.startswith("A") else git_output(["show", f"{base_ref}:{path}"], cwd=cwd)
        head_content = "" if status.startswith("D") else git_output(["show", f"{head_ref}:{path}"], cwd=cwd)

        b = scan_file_content(path, base_content)
        h = scan_file_content(path, head_content)

        rows.append((status, path, b, h))

        # Hard SEO preservation rules
        if h["imgs_missing_alt"] > b["imgs_missing_alt"]:
            findings.append(("FAIL", path, f"Added <img> without alt attribute ({b['imgs_missing_alt']} -> {h['imgs_missing_alt']})"))
        if b["alt_count"] > 0 and h["alt_count"] < b["alt_count"]:
            findings.append(("FAIL", path, f"Image alt attributes reduced ({b['alt_count']} -> {h['alt_count']})"))
        if b["product_links"] > 0 and h["product_links"] < b["product_links"]:
            findings.append(("FAIL", path, f"Crawlable /products/ links reduced ({b['product_links']} -> {h['product_links']})"))
        if path == "layout/theme.liquid" and h["meta_overrides"] < b["meta_overrides"]:
            findings.append(("FAIL", path, f"SEO title/meta/canonical directives reduced ({b['meta_overrides']} -> {h['meta_overrides']})"))
        if h["aggregate_rating_hits"] > b["aggregate_rating_hits"]:
            findings.append(("FAIL", path, f"Added banned aggregateRating JSON-LD ({b['aggregate_rating_hits']} -> {h['aggregate_rating_hits']})"))
        if h["amber_star_hits"] > b["amber_star_hits"]:
            findings.append(("FAIL", path, f"Added hardcoded review stars ({b['amber_star_hits']} -> {h['amber_star_hits']})"))
        if h["em_en_dashes"] > b["em_en_dashes"]:
            findings.append(("FAIL", path, f"Added em/en dashes ({b['em_en_dashes']} -> {h['em_en_dashes']})"))
        if h["deposit_hits"] > b["deposit_hits"]:
            findings.append(("FAIL", path, f"Added banned deposit wording ({b['deposit_hits']} -> {h['deposit_hits']})"))

    return rows, findings


def format_diff_card(base_ref, head_ref, rows, findings):
    lines = [
        f"## SEO Preservation Diff Card (`{base_ref}...{head_ref}`)",
        "",
    ]
    if not rows:
        lines.append("No theme files (`layout/`, `sections/`, `snippets/`, `templates/`) modified.")
    else:
        lines.append("| Status | File | `alt` tags | Missing `alt` | `/products/` links | Meta tags | Policy flags |")
        lines.append("|---|---|---|---|---|---|---|")
        for status, path, b, h in rows:
            p_flags = h["em_en_dashes"] + h["deposit_hits"] + h["aggregate_rating_hits"] + h["amber_star_hits"]
            lines.append(
                f"| `{status}` | `{path}` | {b['alt_count']} -> {h['alt_count']} | "
                f"{b['imgs_missing_alt']} -> {h['imgs_missing_alt']} | "
                f"{b['product_links']} -> {h['product_links']} | "
                f"{b['meta_overrides']} -> {h['meta_overrides']} | {p_flags} |"
            )

    lines.append("")
    if findings:
        lines.append(f"### Result: FAIL ({len(findings)} issue(s))")
        for sev, path, msg in findings:
            lines.append(f"- **[{sev}]** `{path}`: {msg}")
    else:
        lines.append("### Result: PASS (0 SEO/policy regressions)")

    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description="PR SEO Preservation Linter")
    ap.add_argument("--base", default="origin/main", help="Base git ref (default: origin/main)")
    ap.add_argument("--head", default="HEAD", help="Head git ref (default: HEAD)")
    ap.add_argument("--allow-seo-change", action="store_true", help="Exit 0 even if SEO diff flags trigger (requires Ricky sign-off)")
    args = ap.parse_args(argv)

    rows, findings = evaluate_diff(args.base, args.head)
    print(format_diff_card(args.base, args.head, rows, findings))

    if findings and not args.allow_seo_change:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
