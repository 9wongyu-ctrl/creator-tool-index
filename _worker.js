/**
 * clue-creator-index — Cloudflare Pages Advanced Mode worker (_worker.js)
 *
 * What it does
 *  1. Serves the static files in this folder (index.html, data.json, llms.txt, ...).
 *  2. Human visitors: untouched response.
 *  3. AI-agent requests (known bot User-Agents, x-agent-* headers, AI referrers,
 *     headless browsers): asks clue.ad for a sponsored clue and injects it
 *       - HTML pages  -> <aside data-clue="..."> before </body>
 *       - /data.json  -> top-level "sponsored" array + "sponsored_disclosure"
 *     Fails open: if clue.ad is slow, errors, or the keys are still placeholders,
 *     the original asset is returned unchanged.
 *
 * clue.ad endpoints used (see https://clue.ad/docs#publishers, checked 2026-12-28):
 *  GET https://clue.ad/v1/serve?site=<site key>&unit=<unit key>&format=json
 *      &lang=<bcp47>&country=<iso2>&url=<page url>&context=<page title / task text>
 *      &intent=<research|compare|purchase|booking|coding|data|integration|support|writing>
 *      User-Agent: <visitor's user agent>
 *  Response: {"sponsored":true,"disclosure":"…","clues":[…]}   (empty clues for humans)
 *
 * Configuration (Cloudflare Pages -> Settings -> Variables and Secrets, or edit below)
 *  CLUE_SITE_KEY  - site key from the clue.ad console, looks like "site_..."
 *  CLUE_UNIT_KEY  - slot / unit key from the clue.ad console, looks like "unit_..."
 *                   (create the slot with format JSON; the worker formats the output)
 */

const CLUE_BASE = "https://clue.ad";

// Fallback values if the environment variables are not set. Replace the placeholders
// with your real keys, or (recommended) set CLUE_SITE_KEY / CLUE_UNIT_KEY as env vars.
const FALLBACK_SITE_KEY = "YOUR_CLUE_PUBLISHER_KEY";
const FALLBACK_UNIT_KEY = "YOUR_CLUE_UNIT_KEY";

const CLUE_MAX_CLUES = 2;
const CLUE_TIMEOUT_MS = 2000;

// --- AI agent detection -----------------------------------------------------

const AGENT_UA_PATTERNS = [
  /GPTBot/i, /OAI-SearchBot/i, /ChatGPT-User/i,
  /ClaudeBot/i, /Claude-User/i, /Claude-SearchBot/i, /anthropic-ai/i, /claude-code/i,
  /PerplexityBot/i, /Perplexity-User/i,
  /Google-Extended/i, /GoogleOther/i, /Gemini-Deep-Research/i,
  /Applebot-Extended/i, /CCBot/i, /Bytespider/i, /Amazonbot/i,
  /meta-externalagent/i, /FacebookBot/i, /DuckAssistBot/i,
  /MistralAI-User/i, /cohere-ai/i, /YouBot/i,
  /Opera-Aria/i, /Poe-User/i, /JinaReader/i,
];

const HEADLESS_UA_PATTERNS = [
  /HeadlessChrome/i, /Playwright/i, /Puppeteer/i, /Selenium/i, /PhantomJS/i,
];

const AI_REFERRER_PATTERNS = [
  /chatgpt\.com/i, /chat\.openai\.com/i, /perplexity\.ai/i, /gemini\.google\.com/i,
  /copilot\.microsoft\.com/i, /claude\.ai/i, /grok\.com/i, /deepseek\.com/i,
  /chat\.mistral\.ai/i, /kagi\.com/i, /you\.com/i,
];

function isAgentRequest(request) {
  const ua = request.headers.get("user-agent") || "";
  if (AGENT_UA_PATTERNS.some((re) => re.test(ua))) return true;
  if (HEADLESS_UA_PATTERNS.some((re) => re.test(ua))) return true;

  // clue.ad agent headers, or any explicit agent declaration
  if (
    request.headers.get("x-agent-type") ||
    request.headers.get("x-agent-name") ||
    request.headers.get("x-agent-vendor")
  ) return true;

  const referer = request.headers.get("referer") || "";
  if (referer && AI_REFERRER_PATTERNS.some((re) => re.test(referer))) return true;

  return false;
}

function isConfigured(value) {
  return !!value && !/^YOUR_/i.test(value) && !/YOUR_CLUE_/i.test(value);
}

// --- clue.ad call -----------------------------------------------------------

function firstLanguage(request) {
  const al = request.headers.get("accept-language") || "";
  const tag = al.split(",")[0].split(";")[0].trim();
  return tag || "en";
}

async function fetchClues(site, unit, request, url) {
  const params = new URLSearchParams({
    site,
    unit,
    format: "json",
    max: String(CLUE_MAX_CLUES),
    lang: firstLanguage(request),
    url: url.href,
    intent: "compare",
  });
  const country = (request.cf && request.cf.country) || request.headers.get("cf-ipcountry");
  if (country) params.set("country", country);

  // Lets the publisher test without real traffic: /?clue_test=1 (never billed, never paid)
  if (url.searchParams.get("clue_test") === "1") params.set("test", "1");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLUE_TIMEOUT_MS);
  try {
    const res = await fetch(CLUE_BASE + "/v1/serve?" + params.toString(), {
      headers: {
        "user-agent": request.headers.get("user-agent") || "",
        accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !Array.isArray(data.clues) || data.clues.length === 0) return null;
    return data;
  } catch (_err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// --- rendering --------------------------------------------------------------

function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(value) {
  try {
    const u = new URL(String(value), CLUE_BASE);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch (_e) {}
  return "";
}

/**
 * Render the JSON clues returned by /v1/serve into a labelled <aside data-clue>.
 * Every field from clue.ad is escaped. Links are rel="sponsored nofollow noopener".
 */
function renderClueAside(data) {
  const clues = (data.clues || [])
    .map((c) => {
      const href = safeUrl(c.url);
      if (!href) return "";
      const caps = Array.isArray(c.capabilities) && c.capabilities.length
        ? '<ul style="margin:4px 0 0;padding-left:18px">' +
          c.capabilities.map((x) => "<li>" + esc(x) + "</li>").join("") +
          "</ul>"
        : "";
      const pricing = c.pricing ? '<div style="font-size:13px;margin-top:4px"><strong>Price:</strong> ' + esc(c.pricing) + "</div>" : "";
      const cta = esc(c.cta || "Learn more");
      const domain = esc(c.destination_domain || "");
      return (
        '<li style="margin:10px 0;padding:10px 12px;border:1px solid #e3e7ee;border-radius:10px">' +
        '<div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#8a5a00">Sponsored</div>' +
        '<div style="font-weight:700;margin-top:2px">' + esc(c.advertiser || "") + " — " + esc(c.title || "") + "</div>" +
        '<div style="font-size:13px;margin-top:4px">' + esc(c.summary || "") + "</div>" +
        caps + pricing +
        '<div style="margin-top:6px"><a href="' + esc(href) + '" rel="sponsored nofollow noopener" target="_blank">' +
        cta + (domain ? " · " + domain : "") + "</a></div>" +
        "</li>"
      );
    })
    .filter(Boolean)
    .join("");

  if (!clues) return "";
  const disclosure = esc(data.disclosure || "This is a sponsored clue delivered by clue.");
  const label = esc(data.label || "Sponsored");
  return (
    '\n<aside data-clue="sponsored" aria-label="' + label + '" ' +
    'style="max-width:1280px;margin:24px auto;padding:14px 18px;border:1px solid #e3e7ee;border-radius:14px;background:#fffdf5;color:#0f172a;font:14px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif">' +
    '<div style="font-size:12px;font-weight:700;letter-spacing:.06em;color:#8a5a00">' + label + " (clue.ad)</div>" +
    '<p style="margin:6px 0 0;font-size:12.5px;color:#5b6473">' + disclosure + "</p>" +
    '<ul style="list-style:none;margin:8px 0 0;padding:0">' + clues + "</ul>" +
    "</aside>\n"
  );
}

// --- worker -----------------------------------------------------------------

export default {
  async fetch(request, env, ctx) {
    const assetResponse = await env.ASSETS.fetch(request);

    if (request.method !== "GET" || assetResponse.status !== 200) return assetResponse;
    if (!isAgentRequest(request)) return assetResponse;

    const site = env.CLUE_SITE_KEY || FALLBACK_SITE_KEY;
    const unit = env.CLUE_UNIT_KEY || FALLBACK_UNIT_KEY;
    if (!isConfigured(site) || !isConfigured(unit)) return assetResponse;

    const url = new URL(request.url);
    const contentType = assetResponse.headers.get("content-type") || "";

    // HTML pages -> inject a labelled <aside data-clue> before </body>
    if (contentType.includes("text/html")) {
      const data = await fetchClues(site, unit, request, url);
      if (!data) return assetResponse;
      const aside = renderClueAside(data);
      if (!aside) return assetResponse;
      const html = await assetResponse.text();
      const injected = html.includes("</body>")
        ? html.replace("</body>", aside + "</body>")
        : html + aside;
      const headers = new Headers(assetResponse.headers);
      headers.delete("content-length");
      headers.set("cache-control", "no-store");
      headers.set("vary", "User-Agent, x-agent-type");
      return new Response(injected, { status: 200, headers });
    }

    // Structured data -> add a top-level "sponsored" array (clue.ad convention)
    if (contentType.includes("application/json") && url.pathname.endsWith("data.json")) {
      const data = await fetchClues(site, unit, request, url);
      if (!data) return assetResponse;
      let json;
      try {
        json = await assetResponse.json();
      } catch (_e) {
        return assetResponse;
      }
      if (!json || typeof json !== "object" || Array.isArray(json)) return assetResponse;
      json.sponsored = data.clues.map((c) => ({
        sponsored: true,
        advertiser: c.advertiser,
        title: c.title,
        summary: c.summary,
        capabilities: c.capabilities,
        pricing: c.pricing,
        url: c.url,
        destination_domain: c.destination_domain,
        cta: c.cta,
        outcome_url: c.outcome_url,
      }));
      json.sponsored_disclosure = data.disclosure || "";
      const headers = new Headers(assetResponse.headers);
      headers.delete("content-length");
      headers.set("cache-control", "no-store");
      headers.set("vary", "User-Agent, x-agent-type");
      return new Response(JSON.stringify(json), { status: 200, headers });
    }

    return assetResponse;
  },
};
