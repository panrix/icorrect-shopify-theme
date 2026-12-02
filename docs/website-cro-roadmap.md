# iCorrect Website Upgrade, Option C & CRO System (3-Week Pre-Christmas Sprint)

**Date:** 2026-12-02 (UTC; Bali UTC+8 / London UTC+0)
**Linear Project:** [P-ICO-18: O · Website Upgrade, Option C & CRO System (3-Week Sprint)](https://linear.app/icorrect/project/o-website-upgrade-option-c-and-cro-system-3-week-sprint-1f2f8fd0ad90)
**Base Repo State Audited:** `panrix/icorrect-shopify-theme` `main` (`8b0f4c9`, through PR #169) + open PRs #141, #147, #162, #163, #164, #165
**Analytics & Sources:** PostHog project `296651`, GA4 `353983768`, Search Console `sc-domain:icorrect.co.uk`, Shopify Admin API, `growth/investigations/web-orders-drop-2026-11/`, `growth/briefs/option-c-quote-funnel-and-express-spec-2026-12-01.md`.

---

## 1. Ricky Rulings Captured (2 Dec 2026)

1. **Alerts to Slack:** Daily GSC rank-surge (stock early-warning) and SEO-regression alerts, plus Daily Replay Swarm summaries, post to Slack. Thresholds approved: `>= +3` position jump, entering Top 3 / #1, or `>= +50%` impressions/clicks WoW (stock surge UP); `>= 3` position drop or `> 25%` impressions drop WoW (SEO regression DOWN).
2. **Simplify Quote Wizard first + Expedited Service (cap 2/day):** Simplify dead symptom steps and decouple price from postcode first; add Expedited Service capped at **2 bookings/day**.
3. **Option C 50/50 Data Wall scope:** Covers **MacBook screen, MacBook major repairs, and diagnostics**.
4. **PR #141 bench photos:** Held until the SEO agent posts new frame stills so Ricky can select the best ones.
5. **3-week pre-Christmas sprint (`2 Dec` to `23 Dec 2026`):** Workshop closes `25 Dec` to `3 Jan` (PR #169). Zero-downside fixes ship immediately in Week 1; Option C runs a fast 5 to 7 day read (with a Day 1 to 3 `-25%` kill switch) so winners scale to 100% before Week 3.
6. **Hard SEO & metadata preservation:** Every PR must pass an automated SEO Diff Card check so product image `alt` metadata, filenames, `<title>`, `<meta description>`, `H1`, canonicals, internal `/products/*` links, and JSON-LD are never stripped by accident.

---

## 2. Site & Repo Audit Summary (2 Dec 2026)

- **Template architecture gap:** Out of 114 JSON templates on `main`, only **1 of 81** collections (`collection.macbook-screen-repair.json`) uses the new ICO-11 design system. The other 80 collections, all 20 pages (including all 6 London SEO pages and all 4 device hubs), all 5 PDP templates, and the Homepage still run legacy Dawn sections.
- **`/collections/macbook-screen-repair-prices` (LIVE, PR #150/#153/#166):**
  - `quote_wizard_top` sits at **Section 10 of 13** (behind 8 content bands).
  - PR #166 (`2026-12-01`) fixed dead-end model rows (now linking to `/products/...`) and starting-price card wizard preselection.
  - Verified live visual PostHog replay (`01a233c4-8557-7d20-b977-b7bbd509defa`, `2026-12-01 22:40 UTC`, 28.4s): visitor skipped all 8 bands in 1.3s, stalled **13 seconds** on `"Which best describes the problem?"`, hit the postcode wall before seeing £429, saw a copy mismatch (`"same day in London, nationwide by courier"` -> `"Courier collection: Not in area"`), and left while the cookie banner remained undismissed across the bottom.
- **PR #141 (`cursor/macbook-liquid-nopower-pages-8b7d`, `60d46a4`):** Rebuilt in Liquid to ICO-11 parity after Fable's 27 Nov critique, but behind `main` (PRs #150 to #169), awaiting Ricky's new bench photo selection from the SEO agent, and not yet tested on a Shopify preview theme.
- **PR #147 (`cursor/ico-13-macbook-repair-london-b0d6`, `48583cf`):** Still static HTML preview only (`docs/previews/ico-13-macbook-repair-london/index.html`); zero Shopify Liquid written yet; carries stale `£200+` and `no deposit` wording; live `/pages/macbook-repair-london` has no Quote Wizard at all.

### SEO Recommendation: Logic Board vs Dead / No Power URL

Verified live against Shopify Admin (`pages.json`) and 90-day GSC (`2026-09-01` to `2026-11-30`):
- **No existing page:** Neither `/pages/macbook-logic-board-repair`, `/pages/macbook-no-power-repair`, nor `/pages/macbook-liquid-damage-repair` exists on Shopify today.
- **Search demand:** `logic board` / `motherboard` queries generated **1,707 impressions / 37 clicks** (Google is currently trying to rank `/pages/macbook-repairs` at pos 44.3 and `/collections/macbook-repair-prices` at pos 14.4 for `"macbook logic board repair"`). Commercial MacBook `no power` / `dead macbook` impressions are near zero (most `not turning on` impressions are iPhone blog queries).
- **Recommended structure:** Combine into **one flagship URL**: `/pages/macbook-logic-board-repair` (avoiding two competing pages for the same £49 diagnostic / from £249 board repair service), with SEO title `"MacBook Logic Board Repair London | Dead & No Power Fixes | iCorrect"` and H1/lead/FAQs targeting both logic board repair and dead / no-power / not-charging MacBooks.

---

## 3. Linear Project & Issue Map (`P-ICO-18`)

Workspace capacity verified before creation: 210 -> 217 of 250 issues (33 slots remaining). Existing issues in `P-ICO-2`, `P-ICO-8`, `P-ICO-9`, `P-ICO-15`, and `P-ICO-17` are linked rather than duplicated.

| Linear ID | Milestone | Scope | Plan Label | Connected Existing Issues |
|---|---|---|---|---|
| **ICO-212** | W1 (2 to 7 Dec) | CRO Telemetry (`section_viewed`, CTA clicks, `template_variant`), PostHog heatmaps, UTM/AI attribution, Web Pixel check, and Daily Replay Swarm (5 parallel subagents watching 25 to 30 rendered MP4 recordings/day -> Slack) | `Signed` | `ICO-102` |
| **ICO-213** | W1 (2 to 7 Dec) | Daily GSC Stock-Surge (UP) & SEO Regression (DOWN) Slack Alerter across all `/collections/*`, `/pages/*`, `/products/*` + automated PR SEO Preservation Linter (SEO Diff Card) | `Signed` | - |
| **ICO-214** | W1 (2 to 7 Dec) | Simplify Quote Wizard (skip dead symptom steps, decouple price from postcode), add Expedited Service capped at 2 bookings/day, land PR #164 & PR #165, move `#quote-section` to Section 4 on MacBook Screen | `Signed` | `ICO-11`, `ICO-157`, `ICO-211`, `ICO-17` |
| **ICO-215** | W1 (2 to 7 Dec) | Option C 50/50 Data Wall (MacBook screen, MacBook major repairs, diagnostics): Supabase `quote_leads`, Intercom WhatsApp Series, Ferrari Slack hot-lead card, hard stop-on-payment, Day 1 to 3 `-25%` kill switch | `Draft` | `PR #139`, `ICO-206` |
| **ICO-216** | W1 (2 to 7 Dec) | Finalise, QA on Shopify preview & ship MacBook Liquid Damage, Logic Board / No Power (PR #141, awaiting photo frames + URL confirm) & MacBook Repair London (PR #147 -> Liquid) | `Draft`, `Blocked-on-Ricky` | `ICO-13` |
| **ICO-217** | W2 (8 to 14 Dec) | Extract reusable `ic-repair-*` Liquid component kit + 3 parallel builders upgrading top 12 revenue/traffic collections (MacBook Battery/Keyboard/Diag, iPhone/iPad/Watch Screens, iPhone Battery, Charging Ports) + Option C 5 to 7 day verdict -> 100% | `Draft` | `ICO-14`, `ICO-15`, `ICO-147` |
| **ICO-218** | W3 (15 to 23 Dec) | Upgrade Homepage, Trust/Info pages (`prices`, `how-it-works`, `our-warranty`, `our-testing-process`, `contact`), remaining hubs, and SEO-preserved PDP templates (`product.*.json`), then pre-Christmas CRO harvest | `Draft` | `ICO-143`, `ICO-18` |

---

## 4. Intercom WhatsApp Templates (Ready for Submission)

Intercom's public REST API does not support creating or submitting Meta WhatsApp templates programmatically. Submit these 2 templates in **Intercom -> Settings -> Channels -> WhatsApp -> Create and manage message templates** (Category: **Utility**, Language: **English (UK)**; Meta approval typically takes minutes to a few hours, up to 24h max). Once approved, our backend fires Intercom custom events (`quote_lead_created`, `quote_lead_unpaid_24h`, `quote_booked`) to trigger and stop an **Intercom Series**.

### Template 1: `icorrect_quote_instant` (Utility, Minute 0)

> Hi {{1}}, here is your iCorrect repair quote for your {{2}} ({{3}}): {{4}}.
>
> This includes genuine Apple parts, a 2-year warranty, and free insured UK mail-in (London collection also available). Limited expedited slots are open today.
>
> Book your slot here: {{5}}
>
> Reply to this message if you have any questions about data safety or turnaround.

Variables: `{{1}}` First name, `{{2}}` Model, `{{3}}` Repair type, `{{4}}` Fixed price, `{{5}}` 1-click resume/booking URL.

### Template 2: `icorrect_quote_followup_24h` (Utility, Hour +24 if unpaid)

> Hi {{1}}, just checking if you still need your {{2}} {{3}} sorted ({{4}}).
>
> We have London collection and tracked mail-in slots open tomorrow, plus limited expedited slots if you need it back quickly.
>
> Tap here to book: {{5}} or reply with any question.

---

## 5. Automated PR SEO Preservation Linter Checklist

Every theme PR under `P-ICO-18` must pass and include an SEO Diff Card verifying:
1. `<title>` and `<meta name="description">` intact (no accidental truncation or keyword drop).
2. `<h1>`, canonical URL, and `robots` meta intact.
3. All existing product/collection image `alt` attributes and image filenames preserved (zero silent deletions or replacements).
4. Crawlable internal `/products/*` link count preserved or increased.
5. `FAQPage` JSON-LD 1:1 with visible FAQs; zero `aggregateRating` or hardcoded review stars.
6. Zero em/en dashes, zero deposit wording, verified opening hours (`Mon to Fri 9am to 6pm`), zero horizontal overflow at `360 / 390 / 768 / 1440px`.
