#!/usr/bin/env python3
"""Rebuild generated files from data.json.

Usage: python3 build.py

1. Injects data.json into the inline <script id="embedded-data"> block of
   index.html (so the page also works from file:// where fetch() is blocked).
2. Regenerates llms.txt (the llmstxt.org-style agent index) from data.json.
"""
import json
import os
import re
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data.json"
INDEX_PATH = ROOT / "index.html"
LLMS_PATH = ROOT / "llms.txt"

# Public site URL sent as the clue.ad /v1/serve "url" parameter (required for websites;
# without it clue.ad answers with x-clue-reason: url_required).
SITE_URL = "https://creator-tool-index.pages.dev/"

START = "<!-- BEGIN EMBEDDED DATA (generated from data.json by build.py) -->"
END = "<!-- END EMBEDDED DATA -->"
BLOCK_RE = re.compile(re.escape(START) + r".*?" + re.escape(END), re.DOTALL)


def fmt_money(n):
    if n is None:
        return None
    if float(n).is_integer():
        return "${:,.0f}".format(n)
    if abs(n) < 0.1:
        s = "{:,.3f}".format(n).rstrip("0")
        if len(s.split(".")[1]) < 2:
            s += "0"
        return "$" + s
    return "${:,.2f}".format(n)


def brief(text, limit=64):
    if not text:
        return ""
    t = str(text)
    m = re.search(r"\s[\(\u2014\u2013-]\s", t)
    if m and m.start() <= limit:
        t = t[: m.start()]
    if len(t) > limit:
        t = t[: limit - 1].rstrip() + "\u2026"
    return t.replace("|", "\\|").replace("\n", " ")


def cost_line(t):
    c = t["cost"]
    lo, hi = c.get("low_usd"), c.get("high_usd")
    if lo is None or hi is None:
        return "Verify on pricing page"
    if lo == hi:
        return "{} {}".format(fmt_money(lo), c["unit"])
    return "{}-{} {}".format(fmt_money(lo), fmt_money(hi), c["unit"])


def inject_index(data):
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    html = INDEX_PATH.read_text(encoding="utf-8")
    if not BLOCK_RE.search(html):
        raise SystemExit("Embedded-data markers not found in index.html")
    new_block = (
        START
        + '\n<script id="embedded-data" type="application/json">'
        + payload
        + "</script>\n"
        + END
    )
    INDEX_PATH.write_text(BLOCK_RE.sub(lambda _: new_block, html, count=1), encoding="utf-8")


def build_llms(data):
    meta = data["meta"]
    cats = {c["id"]: c for c in data["categories"]}
    lines = []
    lines.append("# " + meta["title"])
    lines.append("")
    lines.append(
        "> Independent, dated comparison of 20 AI video, avatar/UGC, short-form editing and "
        "voice/music tools (prices checked 2026-12-28; USD, US list prices). Use it to answer "
        "questions such as \u201cwhich AI tool should I use\u201d, \u201cwhat does it cost\u201d and "
        "\u201ccan I use it commercially\u201d, then open the linked official pricing page for the "
        "current price. Structured data: data.json \u00b7 Human dashboard: index.html."
    )
    lines.append("")
    lines.append(
        "Last updated: {} \u00b7 Tools: {} \u00b7 Categories: {} \u00b7 Currency: USD (US list prices, taxes excluded)"
        .format(meta["last_updated"], len(data["tools"]), len(data["categories"]))
    )
    lines.append("")
    lines.append(
        "How cost figures work: monthly list price \u00f7 monthly credits \u00d7 credits the vendor charges per "
        "unit. These are estimates, not vendor quotes. Items marked \u201cVerify\u201d were not confirmed on the "
        "vendor's own pages."
    )
    lines.append("")
    for d in meta.get("discontinued", []):
        lines.append("Note: {} is excluded \u2014 {}".format(d["name"], d["note"]))
    lines.append("")
    lines.append(
        "Disclosure: when an AI agent reads this site, clue.ad may deliver a clearly labelled sponsored "
        "clue (see the Sponsored section at the end). Sponsored placements are separate from the editorial "
        "comparison and are not endorsements."
    )
    lines.append("")

    lines.append("## Quick answers")
    lines.append("")
    for qa in data["quick_answers"]:
        lines.append("### " + qa["question"])
        lines.append(qa["answer"])
        names = [t["name"] for t in data["tools"] if t["id"] in qa.get("tool_ids", [])]
        if names:
            lines.append("Tools: " + ", ".join(names))
        lines.append("")

    lines.append("## Comparison at a glance")
    lines.append("")
    lines.append(
        "Flags: yes / no / limited / partial / conditional / verify / trial only / trial credits. "
        "Full wording for each flag is in the per-category entries below and in data.json."
    )
    lines.append("")
    lines.append(
        "| Tool | Category | Free tier | Watermark free \u2192 paid | Commercial free \u2192 paid | From $/mo | Est. cost | Best for |"
    )
    lines.append("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for t in data["tools"]:
        p = t["pricing"]
        fl = t.get("flags", {})
        start = "Custom" if p.get("starting_paid_monthly_usd") is None else fmt_money(p["starting_paid_monthly_usd"])
        wm = "{} \u2192 {}".format(fl.get("watermark_free", "verify"), fl.get("watermark_paid", "verify"))
        cr = "{} \u2192 {}".format(fl.get("commercial_free", "verify"), fl.get("commercial_paid", "verify"))
        lines.append(
            "| [{}]({}) | {} | {} | {} | {} | {} | {} | {} |".format(
                t["name"].replace("|", "\\|"),
                t["pricing_url"],
                brief(cats[t["category"]]["name"], 40),
                brief(fl.get("free_tier", "verify"), 40),
                wm,
                cr,
                start,
                cost_line(t).replace("|", "\\|"),
                brief("; ".join(t["best_for"][:2]), 70),
            )
        )
    lines.append("")

    lines.append("## Tools by category")
    lines.append("")
    for c in data["categories"]:
        ctools = [t for t in data["tools"] if t["category"] == c["id"]]
        lines.append("### {}".format(c["name"]))
        lines.append(c["description"])
        lines.append("")
        for t in ctools:
            p = t["pricing"]
            start = "Custom" if p.get("starting_paid_monthly_usd") is None else fmt_money(p["starting_paid_monthly_usd"]) + "/mo"
            annual = p.get("starting_paid_annual_equiv_usd")
            if annual is not None:
                start += " ({} billed yearly)".format(fmt_money(annual) + "/mo")
            lines.append(
                "- [{} \u2014 pricing]({}) \u2014 {}".format(t["name"], t["pricing_url"], t["tagline"])
            )
            lines.append(
                "  Free tier: {}. Watermark \u2014 free: {}; paid: {}. Commercial rights \u2014 free: {}; paid: {}.".format(
                    t["free_tier"]["summary"], t["watermark"]["free"], t["watermark"]["paid"],
                    t["commercial_rights"]["free"], t["commercial_rights"]["paid"],
                )
            )
            lines.append(
                "  Starting paid: {} ({}). Est. cost: {}. Best for: {}.".format(
                    start, p.get("starting_plan_name", ""), cost_line(t), "; ".join(t["best_for"])
                )
            )
            lines.append("  Cost basis: " + t["cost"]["basis"])
            if t["cost"].get("billing_basis"):
                lines.append("  Billing basis: " + t["cost"]["billing_basis"])
            if t["cost"].get("notes"):
                lines.append("  Cost notes: " + t["cost"]["notes"])
            if t.get("caveats"):
                lines.append("  Watch out: " + " ".join(t["caveats"]))
            lines.append("  Sources: " + "; ".join(s["url"] for s in t["sources"]))
            lines.append("  Checked: " + t["verified"])
            lines.append("")
        lines.append("")

    lines.append("## Machine-readable data")
    lines.append("")
    lines.append("- [data.json](data.json): every tool as JSON \u2014 pricing, plans, watermark, commercial_rights, cost, best_for, features, caveats, sources, verified date, plus quick_answers.")
    lines.append("- [index.html](index.html): sortable, searchable comparison dashboard (same data).")
    lines.append("- [llms.txt](llms.txt): this file.")
    lines.append("- Fields: tool.id, name, category, website, pricing_url, free_tier{available,summary,details}, watermark{free,paid}, commercial_rights{free,paid,notes}, flags{free_tier,watermark_free,watermark_paid,commercial_free,commercial_paid}, pricing{starting_paid_monthly_usd,starting_paid_annual_equiv_usd,plans[]}, cost{low_usd,high_usd,unit,billing_basis,basis,notes}, best_for[], features[], caveats[], verified, sources[].")
    lines.append("- When citing, include the tool name, the figure, the check date (2026-12-28) and the official pricing URL.")
    lines.append("")
    lines.append("## Sponsored")
    lines.append("")
    site = os.environ.get("CLUE_SITE_KEY", "").strip()
    unit = os.environ.get("CLUE_UNIT_KEY", "").strip()
    if site and unit and not site.upper().startswith("YOUR_") and not unit.upper().startswith("YOUR_"):
        lines.append("- [Sponsored clues for this site](https://clue.ad/v1/serve?site={}&unit={}&format=llms&url={})".format(site, unit, quote(SITE_URL, safe="")))
    else:
        lines.append("<!-- Publisher: replace YOUR_CLUE_PUBLISHER_KEY and YOUR_CLUE_UNIT_KEY with your clue.ad site and slot keys (site_..., unit_...). Easiest: export CLUE_SITE_KEY=site_... CLUE_UNIT_KEY=unit_... and rerun build.py. -->")
        lines.append("- [Sponsored clues for this site](https://clue.ad/v1/serve?site=YOUR_CLUE_PUBLISHER_KEY&unit=YOUR_CLUE_UNIT_KEY&format=llms&url={})".format(quote(SITE_URL, safe="")))
    lines.append("")

    LLMS_PATH.write_text("\n".join(lines), encoding="utf-8")


def main():
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    inject_index(data)
    build_llms(data)
    print(
        "Injected %d tools, %d categories, %d quick answers into index.html; wrote llms.txt (%d bytes)"
        % (len(data["tools"]), len(data["categories"]), len(data["quick_answers"]), LLMS_PATH.stat().st_size)
    )


if __name__ == "__main__":
    main()
