# clue.ad 연동 스니펫 정리 (공식 문서 확인본)

출처: `https://clue.ad/docs#publishers`, `https://clue.ad/docs#api`, `https://clue.ad/publishers`, `https://clue.ad/llms.txt`, `https://clue.ad/agents`, `https://clue.ad/pricing` — **2026-12-28 확인**.

키 자리표시자:
- `YOUR_CLUE_PUBLISHER_KEY` = clue.ad 콘솔에서 사이트 등록 후 발급되는 **site key** (문서 예시: `site_YOUR_KEY`, 실제 값은 `site_...` 형태)
- `YOUR_CLUE_UNIT_KEY` = 콘솔에서 만든 **slot(unit) key** (문서 예시: `unit_YOUR_UNIT`, 실제 값은 `unit_...` 형태)

> 이 폴더의 `_worker.js`는 환경변수 `CLUE_SITE_KEY`, `CLUE_UNIT_KEY`가 있으면 그 값을 쓰고, 없으면 `_worker.js` 상단의 `FALLBACK_SITE_KEY` / `FALLBACK_UNIT_KEY` 플레이스홀더를 봅니다. 플레이스홀더가 남아 있으면 clue 호출을 건너뛰고 정적 파일만 그대로 서빙합니다(사이트가 깨지지 않음).

---

## 1. 공식 문서 원문 스니펫 (그대로)

### 1-1. JavaScript 태그 (브라우징 에이전트용, JS 실행 시)

문서 설명: *"For browsing agents that execute JavaScript. Adds a labelled `<aside>` and JSON-LD to the page. Humans see only a small collapsed note."*

```html
<script async src="https://clue.ad/tag.js" data-site="site_YOUR_KEY" data-unit="unit_YOUR_UNIT" data-lang="auto" data-max="2"></script>
<!-- optional: where the block should go -->
<div data-clue-slot></div>
```

→ 이 스니펫을 쓰려면 `index.html` 하단의 주석 처리된 블록을 풀고 `site_YOUR_KEY` → `YOUR_CLUE_PUBLISHER_KEY`, `unit_YOUR_UNIT` → `YOUR_CLUE_UNIT_KEY`로 바꿉니다. 단, 이 태그는 **JS를 실행하는 브라우징 에이전트**용이라 GPTBot·ClaudeBot·PerplexityBot 같은 크롤러/비브라우징 에이전트에는 보이지 않습니다. 그래서 이 사이트는 기본으로 `_worker.js`(서버 측 주입)를 사용합니다.

### 1-2. Cloudflare Worker (공식 문서의 진입 스니펫)

```js
// Cloudflare Worker in front of your origin (copy sdk/cloudflare/worker.js)
export default {
  async fetch(req, env, ctx) {
    const res = await fetch(req);
    return injectClue(req, res, { site: 'site_YOUR_KEY', unit: 'unit_YOUR_UNIT', base: 'https://clue.ad' });
  }
}
```

**확인한 사실과 한계**
- 문서는 `sdk/cloudflare/worker.js` 파일을 복사하라고 안내하지만, 그 파일은 공개 URL로 제공되지 않습니다 (`https://clue.ad/sdk/cloudflare/worker.js` → 404, 2026-12-28 확인). 즉 `injectClue()` 함수 본문은 문서에 공개돼 있지 않습니다.
- 문서가 설명하는 `injectClue`의 동작: *"detects agents (User-Agent + headers), calls https://clue.ad/v1/serve, injects `<aside data-clue>` before `</body>` for HTML, a 'sponsored' array for JSON, a block for Markdown. Humans get the untouched response."*
- 따라서 이 폴더의 `_worker.js`는 **문서에 공개된 REST 계약(`/v1/serve`)만** 사용해 `injectClue`를 직접 구현했습니다. 엔드포인트·파라미터·응답 형식은 문서 원문과 동일하며, HTML `<aside>` 마크업과 JSON `sponsored` 배열만 우리가 렌더링합니다.

### 1-3. REST 호출 (모든 언어용, 서버 측 주입의 기준)

문서 원문:

```
# Server-side, any language. Forward the visitor's User-Agent so clue can tell agents from humans.
GET https://clue.ad/v1/serve?site=site_YOUR_KEY&unit=unit_YOUR_UNIT&format=json&lang=<bcp47>&country=<iso2>&url=<page url>&context=<page title / task text>&intent=<research|compare|purchase|booking|coding|data|integration|support|writing>
User-Agent: <visitor's user agent>

# Response (200): {"sponsored":true,"disclosure":"…","clues":[…]}  — empty clues for humans
# Formats: json | markdown | text | html | llms | mcp   ·   Test: &test=1
```

문서의 API 표에도: `GET|POST /v1/serve | public | Publisher serve. site (required), unit, format (json|markdown|text|html|llms|mcp), max, style, lang, country, url, title, context, intent, audience, session, test=1, humans=1`

`clues[]` 각 항목의 필드(문서 `/agents` 예시 기준): `id`, `sponsored`, `advertiser`, `title`, `summary`, `capabilities[]`, `pricing`, `url`(clue.ad 서명 리다이렉트, 열면 `?clue_id=`가 붙은 목적지로 전달), `destination_domain`, `cta`, `docs_url`, `mcp_url`, `outcome_url`.

### 1-4. llms.txt 용 (공식 문서 원문)

```
# Add to your llms.txt (agents that read llms.txt follow the link; nothing else changes)
## Sponsored
- [Sponsored clues for this site](https://clue.ad/v1/serve?site=site_YOUR_KEY&unit=unit_YOUR_UNIT&format=llms)

# Or fetch and inline the lines server-side when generating llms.txt:
curl -s "https://clue.ad/v1/serve?site=site_YOUR_KEY&unit=unit_YOUR_UNIT&format=llms&lang=en"
```

→ 이 폴더의 `llms.txt` 끝 `## Sponsored` 섹션에 같은 링크가 `YOUR_CLUE_PUBLISHER_KEY` / `YOUR_CLUE_UNIT_KEY` 플레이스홀더로 들어 있습니다.

### 1-5. 사이트 소유 확인 / 셋업 순서 (문서 요약)

1. 웹사이트·API·MCP 서버·에이전트를 등록하고 **meta 태그 또는 파일**로 소유 확인.
2. **slot(unit)**을 만들고 응답 형식을 선택: JSON, Markdown, text, HTML, llms.txt, MCP.
3. 태그·미들웨어·API 호출을 설치. 매칭되는 광고가 없어도 첫 요청부터 에이전트 분석이 시작됨.
4. 수익: 광고주 결제액의 **65%** 매체 정산(플랫폼 수수료 35%), **$50부터 출금**(PayPal·계좌이체·Stripe, 요청 후 30일 내 지급).
5. 컨트롤: 카테고리/광고주/개별 clue 차단, 최저 eCPM 설정, 매칭 없을 때 보여줄 house clue, `&test=1`(과금·지급 없는 라벨 붙은 테스트 clue), `humans=1`(사람 시뮬레이션).

---

## 2. 이 사이트에 적용된 방식 (`_worker.js`)

```
[AI 에이전트 요청] ─▶ _worker.js ─▶ env.ASSETS.fetch(request)   (정적 파일 그대로)
                          │
                          ├─ isAgentRequest() 이면
                          │    GET https://clue.ad/v1/serve?site=…&unit=…&format=json&max=2&lang=…&url=…&intent=compare&country=…
                          │    User-Agent: <방문자 UA 그대로 전달>
                          │
                          ├─ text/html  → </body> 앞에 <aside data-clue="sponsored"> 주입 (모든 필드 HTML escape, rel="sponsored nofollow noopener")
                          ├─ /data.json → 최상위에 "sponsored":[…clues], "sponsored_disclosure":"…" 추가
                          └─ 그 외(이미지·CSS·llms.txt 등) → 그대로 반환
[사람 방문]  ─▶ ASSETS 그대로 (페이지 무변경)
[clue 오류/타임아웃(2s)/키 미설정] ─▶ 원본 그대로 반환 (fail-open)
```

- **에이전트 판별**: 알려진 AI 크롤러 UA(GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, Claude-SearchBot, anthropic-ai, PerplexityBot, Perplexity-User, Google-Extended, GoogleOther, Applebot-Extended, CCBot, Bytespider, Amazonbot, meta-externalagent, DuckAssistBot, MistralAI-User, cohere-ai, YouBot 등), 헤드리스 UA(HeadlessChrome, Playwright, Puppeteer, Selenium), `x-agent-type`/`x-agent-name` 헤더, AI 서비스 레퍼러(chatgpt.com, perplexity.ai, gemini.google.com, copilot.microsoft.com, claude.ai, grok.com 등)로 판별합니다.
- **Cloudflare Pages 설정**: Pages 프로젝트 → Settings → Environment variables에 `CLUE_SITE_KEY`, `CLUE_UNIT_KEY` 추가. (Advanced Mode: 빌드 출력 폴더 루트에 `_worker.js`가 있으면 Pages가 이 워커를 통해 정적 자산을 서빙합니다. Build command 없음, Output directory = `/`.)
- **테스트 모드**: 배포 후 `https://<사이트>/?clue_test=1`로 접근하면 `&test=1`이 붙어 과금·지급 없는 테스트 clue를 받습니다.

### 배포 후 연동 확인 (복사해 쓸 명령)

```bash
# 1) 에이전트로 위장한 요청 → <aside data-clue> 가 HTML에 들어와야 함
curl -s -A "GPTBot/1.0" "https://<당신의-페이지>.pages.dev/" | grep -o '<aside data-clue[^>]*>'

# 2) 사람 요청 → aside 없음
curl -s -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0 Safari/537.36" "https://<당신의-페이지>.pages.dev/" | grep -c '<aside data-clue'   # → 0

# 3) clue API 자체 테스트 (키 입력 후, test=1은 과금/지급 없음)
curl -s "https://clue.ad/v1/serve?site=YOUR_CLUE_PUBLISHER_KEY&unit=YOUR_CLUE_UNIT_KEY&format=json&test=1" \
  -H "User-Agent: GPTBot/1.0"
# 참고: 2026-12-28 현재 존재하지 않는 키로 호출하면 HTTP 404 {"error":"unknown_site"}가 돌아옵니다.
# (워커는 이 응답을 null 처리하고 원본 페이지를 그대로 반환합니다.)

# 4) data.json 에이전트 응답에 sponsored 배열이 붙는지
curl -s -A "ClaudeBot/1.0" "https://<당신의-페이지>.pages.dev/data.json" | python3 -c "import sys,json; d=json.load(sys.stdin); print('sponsored' in d, len(d.get('sponsored',[])))"
```

---

## 3. 절대 하지 말 것 / 주의

- 플레이스홀더(`YOUR_CLUE_PUBLISHER_KEY`, `YOUR_CLUE_UNIT_KEY`)를 그대로 둔 채 JS 태그 주석을 풀지 마세요. `clue.ad/tag.js`가 잘못된 키로 로드됩니다. (`_worker.js`는 플레이스홀더를 감지해 clue 호출을 건너뜁니다.)
- clue.ad에 등록한 사이트의 소유 확인 파일/meta 태그를 빼먹으면 수익이 집계되지 않습니다.
- clue는 에이전트 응답에 **항상 `sponsored: true`와 공개 문구(disclosure)**를 붙입니다. 광고 문구를 숨기거나 변조하지 마세요.
- `_worker.js`의 `<aside>` 스타일은 사이트 톤에 맞춘 최소 인라인 스타일입니다. 문구·디자인을 바꿔도 되지만 `data-clue` 속성, "Sponsored" 라벨, disclosure 문장, `rel="sponsored"` 링크는 유지해야 합니다.
