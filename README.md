# clue-creator-index — AI Video · Avatar · Creator Tool Pricing Index

clue.ad(AI 에이전트 광고 네트워크) 수익화용 정적 인덱스 사이트입니다.
주제: **AI 영상·아바타/UGC·숏폼 편집·보이스/뮤직 툴 20종 비교 (영문)** · 기준일 **2026-12-28** · USD 미국 정가.

- 사람용 대시보드: `index.html` (카테고리 필터, 검색, 정렬, 비교 테이블, 상세 드로어)
- 에이전트용 구조화 데이터: `data.json` · 요약 인덱스: `llms.txt` · 크롤러 허용: `robots.txt`
- clue.ad 서버 측 연동: `_worker.js` (Cloudflare Pages Advanced Mode) · 공식 스니펫 정리: `clue-integration-snippet.md`
- 빌드: `python3 build.py` (data.json → index.html 인라인 데이터 + llms.txt 재생성)

> **배포 현황 (2026-12-28):** GitHub 공개 리포 `9wongyu-ctrl/creator-tool-index`에 푸시했고, Cloudflare Pages 프로젝트 `creator-tool-index`(`https://creator-tool-index.pages.dev`)로 배포되어 서비스 중입니다. clue.ad에는 이 사이트를 등록해 소유 확인 meta 태그(`clue-site-verification`)를 `index.html`에 넣었고, slot 키(`site_UNT4sky9WoJL` / `unit_V8M0JSf0fOI`)는 `llms.txt`의 `## Sponsored` 링크와 Cloudflare Pages 환경변수(`CLUE_SITE_KEY`, `CLUE_UNIT_KEY`)에 반영했습니다. 공개 리포이므로 `_worker.js`의 `FALLBACK_*`에는 키를 하드코딩하지 않습니다. 아래 체크리스트는 참고용 기록입니다.

---

## 5분 배포 체크리스트 (한국어)

### 0. 로컬 미리보기 (선택, 10초)
```bash
cd /workspace/clue-creator-index
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000/
```
`index.html`은 `file://`로 열어도 인라인 데이터로 동작하지만, 서버로 열면 `data.json`을 실시간으로 읽습니다.

### 1. clue.ad 가입 · 사이트 등록
1. https://clue.ad/signup → Publishers로 가입 (무료, 매체 비용 0원).
2. 콘솔에서 **사이트 등록** → 소유 확인(**meta 태그 또는 파일** 방식 중 하나; 안내된 태그/파일을 `index.html` 또는 루트에 추가).
3. **slot(unit) 생성** → 형식은 `JSON` 선택 (워커가 `format=json`으로 받아 HTML/JSON에 맞게 렌더링합니다).
4. 발급된 키 두 개를 복사: **site key** `site_...` → `YOUR_CLUE_PUBLISHER_KEY` 자리, **unit key** `unit_...` → `YOUR_CLUE_UNIT_KEY` 자리.

수익 구조(공식): 광고주 결제액의 **65%** 매체 정산, **$50부터 출금**(PayPal/계좌이체/Stripe). CPC $0.05~ · CPA $0.50~ · CPM $1.00~.

### 2. 키 넣기
- **권장**: Cloudflare Pages → Settings → **Environment variables**에 `CLUE_SITE_KEY`, `CLUE_UNIT_KEY` 추가 (Production + Preview). `_worker.js`가 자동으로 읽습니다.
- `llms.txt`의 `## Sponsored` 링크에도 키를 반영하려면, 같은 이름의 환경변수를 걸고 `build.py`를 다시 돌리면 됩니다 (미리보기용):
```bash
cd /workspace/clue-creator-index
export CLUE_SITE_KEY='site_실제키'
export CLUE_UNIT_KEY='unit_실제키'
python3 build.py        # llms.txt 의 Sponsored 링크에 키가 박히고 안내 주석이 사라짐
unset CLUE_SITE_KEY CLUE_UNIT_KEY   # 셸 기록에 키를 남기고 싶지 않을 때
```
> 환경변수를 걸지 않고 `python3 build.py`만 돌리면 `llms.txt`의 Sponsored 링크는 플레이스홀더로 돌아갑니다. 배포 직전에 키를 넣은 상태로 한 번 더 실행하거나, `build.py`의 Sponsored 부분 기본값을 실제 키로 바꿔 두세요.

### 3. GitHub 리포 생성 · 푸시 (`@9wongyu-ctrl`)
```bash
cd /workspace/clue-creator-index
git init -b main
git add .
git commit -m "Add AI creator tool pricing index (20 tools, clue.ad ready)"
gh auth status                      # @9wongyu-ctrl 로그인 확인
gh repo create creator-tool-index --public --source=. --push
```
(리포 이름은 예시입니다. `clue-creator-index` 등 원하는 이름으로.)

### 4. Cloudflare Pages 연결 (무료, 서버비 0원)
1. https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** → 방금 만든 리포 선택.
2. 빌드 설정:
   - Framework preset: **None**
   - Build command: **(비움)**
   - Build output directory: **`/`**
3. **Deploy** → `https://<프로젝트>.pages.dev` 생성.
   - 루트의 `_worker.js`는 Pages **Advanced Mode**로 자동 인식되어 정적 자산 + clue 주입을 함께 처리합니다.
   - 소유 확인용 meta 태그/파일은 `index.html` 또는 루트에 넣은 뒤 커밋 → 자동 재배포.

### 5. 연동 확인 (배포 직후)
```bash
BASE="https://<프로젝트>.pages.dev"

# 1) 에이전트 요청 → <aside data-clue>가 주입되어야 함 (키 등록 전이면 안 나옴)
curl -s -A "GPTBot/1.0" "$BASE/" | grep -o '<aside data-clue[^>]*>'

# 2) 사람 요청 → 주입 없음 (0이어야 정상)
curl -s -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0 Safari/537.36" "$BASE/" | grep -c '<aside data-clue'

# 3) 테스트 모드(과금·지급 없음)
curl -s -A "GPTBot/1.0" "$BASE/?clue_test=1" | grep -o '<aside data-clue[^>]*>'

# 4) data.json 에이전트 응답에 sponsored 배열이 붙는지
curl -s -A "ClaudeBot/1.0" "$BASE/data.json" | python3 -c "import sys,json; d=json.load(sys.stdin); print('sponsored' in d, len(d.get('sponsored',[])))"

# 5) clue API 직접 확인 (키 입력 후; 플레이스홀더/잘못된 키는 404 {"error":"unknown_site"})
curl -s "https://clue.ad/v1/serve?site=YOUR_CLUE_PUBLISHER_KEY&unit=YOUR_CLUE_UNIT_KEY&format=json&test=1" -H "User-Agent: GPTBot/1.0"
```

### 6. 배포 후
- 커스텀 도메인은 선택(무료 `pages.dev`로 충분). 붙이면 clue.ad 콘솔의 사이트 URL도 함께 업데이트.
- clue.ad 콘솔 → Analytics에서 에이전트 종류·요청 수·clue 전달 수 확인.
- 데이터 갱신 주기: 월 1회 `data.json`의 가격 재확인 → `python3 build.py` → commit/push. `meta.last_updated`도 갱신.

---

## English quick start (5 steps)

1. **Preview locally**: `python3 -m http.server 8000` → `http://localhost:8000/`.
2. **Register on clue.ad**: sign up (free) → register this site → verify ownership (meta tag or file) → create a slot with format `JSON` → copy your site key (`site_...`) and unit key (`unit_...`).
3. **Add keys**: Cloudflare Pages → Settings → Environment variables → `CLUE_SITE_KEY`, `CLUE_UNIT_KEY` (recommended). To put the keys into the `## Sponsored` link of `llms.txt`, export the same two variables and run `python3 build.py` before deploying.
4. **Push to GitHub** (`@9wongyu-ctrl`): `git init -b main && git add . && git commit -m "init" && gh repo create creator-tool-index --public --source=. --push`.
5. **Deploy on Cloudflare Pages**: Connect to Git → framework preset None → Build command empty → Build output directory `/` → Deploy. The root `_worker.js` runs in Pages Advanced Mode and injects clue.ad clues for AI-agent requests only (humans get the untouched page). Verify with the curl commands in step 5 above (`GPTBot/1.0` → `<aside data-clue>`, Chrome UA → none, `/?clue_test=1` → test clue).

---

## 파일 목록

| 파일 | 역할 |
| --- | --- |
| `index.html` | 영문 비교 대시보드 (필터·검색·정렬·상세 드로어). data.json 인라인 폴백 포함. 하단 주석에 공식 clue JS 태그 플레이스홀더. |
| `data.json` | 20개 툴 구조화 데이터: `meta`(기준일 2026-12-28 등), `categories`(4), `quick_answers`(12), `tools[]`(free_tier, watermark, commercial_rights, flags, pricing·plans, cost, best_for, features, caveats, verified, sources). |
| `llms.txt` | llmstxt.org 형식 에이전트 인덱스: 핵심 질문 12개 답변 + 한눈 비교표 + 카테고리별 상세 + `data.json` 안내 + `## Sponsored`(clue 링크, 실제 site/unit 키 반영). |
| `robots.txt` | 전체 허용 + GPTBot·ClaudeBot·PerplexityBot 등 주요 AI 크롤러 명시 허용. |
| `_worker.js` | Cloudflare Pages Advanced Mode 워커. 에이전트 요청에만 clue `/v1/serve` 호출 → HTML `<aside data-clue>` 주입 / `data.json`에 `sponsored` 배열 추가. 사람 응답 무변경, 실패 시 원본 반환(fail-open). |
| `clue-integration-snippet.md` | clue.ad 공식 문서(2026-12-28 확인) 원문 스니펫(JS 태그, Worker 진입, REST, llms.txt)과 적용 방식·검증 명령·주의사항. |
| `build.py` | `data.json` → `index.html` 인라인 데이터 주입 + `llms.txt` 재생성. |
| `README.md` | 이 문서 (배포 체크리스트). |

## 데이터 신뢰도 메모

- 모든 가격은 **2026-12-28**에 각 벤더 공식 요금 페이지·헬프센터·약관에서 확인했습니다. 출처 URL은 각 툴의 `sources[]`에 있습니다.
- 분당/건당 비용은 공식 크레딧 단가로 계산한 **추정치**이며 `cost.basis`에 계산식을 적었습니다(벤더 견적이 아님).
- 공식 페이지에서 확인되지 않은 항목은 추정하지 않고 `Verify`로 표기했습니다: 예) Arcads 가격(앱 내 가격만 공개 → 제3자 10-30 열람 기준), Arcads 워터마크, Hailuo 무료티어 상업이용, Synthesia 무료티어 상업이용, Submagic 상업이용 문구, Udio 워터마크/건당 크레딧, Google Flow의 Veo 3.1 Fast/Quality 크레딧(제3자 확인치).
- Sora(OpenAI)는 웹/앱 2026-04-26, API 2026-09-24 종료(OpenAI Help Center)로 인덱스에서 제외하고 `meta.discontinued`에 기록했습니다.
