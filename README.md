# 오키도키 붕어빵 — GitHub Pages + Firebase(Firestore · Auth) 전환용 PWA 3종

별도 백엔드 서버 없이 **GitHub Pages(정적 호스팅) + Firebase(Firestore + Firebase Authentication)** 만으로 운영하는
오키도키 붕어빵 앱 3종(손님 사전예약 · 가게 앞 테이블오더 · 사장님 관리)과 런처입니다.
기존 Flask + SQLite 버전(`okoki-bungeoppang-apps`)의 메뉴·가격 규칙, 디자인(크림·테라코타·에스프레소), 아이콘, 상호를 그대로 이어받았습니다.

| 화면 | 주소(예정) | 설명 |
|---|---|---|
| 🐟 손님용 사전예약 | `https://g50555404-gif.github.io/okidoki-bungeoppang/customer/` | 동네 손님 모바일 예약 |
| 🐟 가게 앞 테이블오더 | `https://g50555404-gif.github.io/okidoki-bungeoppang/tableorder/` | 가게 앞 태블릿·폰 키오스크 (주문 완료 후 10초 자동 초기화) |
| 🐟 사장님 관리 | `https://g50555404-gif.github.io/okidoki-bungeoppang/owner/` | Firebase 로그인 후 주문·영업·품절·가게 정보 관리 |
| 🏠 런처 | `https://g50555404-gif.github.io/okidoki-bungeoppang/` | 세 앱으로 가는 길 + 홈 화면 추가 안내 |

> ⚠️ 지금은 `js/firebase-config.js` 가 **플레이스홀더** 상태라 모든 화면이 **데모 모드**(그 브라우저에만 저장 + 화면 상단 안내 배너)로 열립니다.
> 아래 1~4단계를 마치면 자동으로 **실제 Firebase 연동 모드**로 바뀝니다. (별도 코드 수정 없음)

---

## 1. 폴더 구성

```
okoki-bungeoppang-firebase/
├─ index.html                 # 런처 (상대 경로 · OG 메타 포함)
├─ manifest.json  sw.js       # 런처 매니페스트 · 서비스워커
├─ icons/                     # customer·tableorder·owner 아이콘 192·512 PNG (기존 그대로)
├─ js/
│   ├─ firebase-config.js     # ★ 유일하게 수정하는 설정 파일 (Firebase 웹 앱 설정)
│   ├─ store.js               # Firestore 실시간 리스너(onSnapshot)·주문 생성·Auth·데모 fallback
│   └─ pricing.js             # 메뉴 7종 · 가격 계산 규칙 (공용) + 기본 가게 정보(계좌·카카오페이) + KST 날짜 도우미
├─ customer/   { index.html, manifest.json, sw.js }   # 손님 사전예약 PWA
├─ tableorder/ { index.html, manifest.json, sw.js }   # 테이블오더 PWA
├─ owner/      { index.html, manifest.json, sw.js }   # 사장님 관리 PWA (로그인 잠금)
├─ firestore.rules            # ★ Firestore 보안 규칙 (기본 거부 포함)
├─ firebase.json              # (선택) firebase CLI 로 규칙 배포할 때 사용
├─ .nojekyll                  # GitHub Pages 에서 Jekyll 처리 없이 그대로 서빙
└─ README.md
```

- 모든 HTML·매니페스트·서비스워커가 **상대 경로**만 사용하므로 GitHub Pages 프로젝트 페이지(`https://<아이디>.github.io/<저장소>/`)의 하위 경로에서도 깨지지 않습니다.
- 서비스워커 캐시 키: `okoki-fb-launcher-*`, `okoki-fb-customer-*`, `okoki-fb-tableorder-*`, `okoki-fb-owner-*` (같은 출처의 정적 파일은 **네트워크 우선**이라 수정 즉시 반영, 오프라인일 때만 캐시 사용. Firebase·gstatic 요청은 건드리지 않음).

---

## 2. 메뉴 · 가격 규칙 (그대로 유지)

| 메뉴 | 가격 규칙 |
|---|---|
| 팥 · 슈크림 붕어빵 (섞어 담기) | 합쳐서 **3개당 2,000원** — 3의 배수가 아니면 주문 불가 + 부족 개수 안내 |
| 피자 붕어빵 | 1개 2,000원 / **3개 5,000원 자동 할인** (4개 7,000 · 6개 10,000) |
| 누텔라 초코 붕어빵 | 1개 2,000원 |
| 김치 붕어빵 | **2개 1세트 3,000원** (수량 단위 = 세트) |
| 애플시나몬호떡 | 1개 3,000원 |
| 쫀득한 찹쌀꿀호떡 | 1개 2,000원 |

- 오뎅·군고구마·군밤은 없습니다.
- 결제는 **현금(현장 결제) · 계좌이체**만 가능하며 **카드 결제는 불가**(규칙에서도 카드 결제 문자열 차단).
- 테이블오더는 주문 완료 후 **10초 카운트다운 → 자동 초기화**.
- 주문번호는 한국 시간(KST) 날짜 기준 매일 `01`부터 다시 시작합니다 (`counters/{YYYY-MM-DD}` 문서를 트랜잭션으로 +1).
- 사장님 화면(`/owner/`)의 주문 목록·KPI·새 주문 알림은 **오늘(KST) 주문만** 보여 줍니다. 어제·이전 날짜 주문은 Firestore에서 지우지 않고 그대로 보존하되 목록에서는 숨깁니다. 화면을 켜 둔 채 자정을 넘겨도 자동으로 새 날짜로 바뀌어 새 주문 `#01`부터 표시·알림됩니다.
- `초코 붕어빵`(`id: choco`, 1,000원)은 2027-01-02 메뉴에서 삭제했습니다(누텔라 초코 붕어빵은 유지).

### 기본 가게 정보 (이미 반영됨 · `/owner/` 에서 언제든 수정)

| 항목 | 기본값 |
|---|---|
| 입금 은행 | 토스뱅크 |
| 계좌번호 | 1000-3501-5328 |
| 예금주 | 채옥희 |
| 카카오페이 송금 링크 | https://qr.kakaopay.com/Ej7tGNJcx |
| 가게 공지 | (비어 있음) |
| 영업 상태 / 품절 | 영업 ON / 품절 없음 |

- 이 값들은 `js/pricing.js` 의 `DEFAULT_SETTINGS` 에 들어 있고, Firebase `settings/shop` 문서가 아직 없을 때 기본값으로 쓰입니다.
- 사장님이 `/owner/` → **가게 정보 · 공지 설정**에서 저장하면 손님 화면(계좌이체 주문 접수 뒤 완료 화면의 **카카오페이로 송금하기** 버튼)에 바로 반영됩니다. 비워 두면 손님 화면에 표시되지 않습니다.
- 카카오페이 송금 링크/QR 이미지는 링크(`https://qr.kakaopay.com/Ej7tGNJcx`)만으로 송금 페이지가 열립니다. QR 이미지를 따로 인쇄하고 싶다면 카카오페이 앱의 해당 링크를 QR로 저장해 두세요.

---

## 3. 동작 모드 (데모 / Firebase)

| | 데모 모드 (`firebaseConfig` 에 `REPLACE_WITH...` 가 남아 있을 때) | Firebase 모드 (설정을 모두 채웠을 때) |
|---|---|---|
| 데이터 저장 | 브라우저 `localStorage` (같은 브라우저의 탭끼리 실시간 공유) | Cloud Firestore (`settings/shop`, `orders`, `counters`) |
| 사장님 로그인 | 아무 이메일 + 4자 이상 비밀번호 또는 **데모 모드로 미리보기** 버튼 (실제 인증 아님) | Firebase Authentication 이메일/비밀번호 (관리자 계정) |
| 상단 배너 | "데모 모드 — …" 안내 표시 | 표시 없음 |
| Firebase SDK 로드 실패 시 | — | 자동으로 데모 모드로 열고 "Firebase에 연결하지 못해…" 안내 |

---

## 4. Firebase 설정 (① 프로젝트 · Firestore · Auth · 관리자 계정)

> Firebase 프로젝트용 Google 계정: **g50555404@gmail.com** / `/owner/` 기본 관리자 이메일: **g50555404@gmail.com**

1. https://console.firebase.google.com 에 접속해 Google 계정(`g50555404@gmail.com`)으로 로그인합니다.
2. **프로젝트 추가** → 이름 예: `okidoki-bungeoppang` → Google Analytics는 켜지 않아도 됩니다.
3. **빌드 > Firestore Database** → **데이터베이스 만들기** → **프로덕션 모드로 시작** → 위치는 `asia-northeast3 (서울)` 권장 → 만들기.
4. **빌드 > Authentication** → **시작하기** → **Sign-in method** 탭 → **이메일/비밀번호** → 사용 설정 → 저장.
5. **Authentication > Users** 탭 → **사용자 추가** →
   - 이메일: `g50555404@gmail.com`
   - 비밀번호: 사장님이 직접 정한 안전한 비밀번호 (이 파일·채팅·저장소에 남기지 마세요)
   - 추가 후 이 계정이 **유일한 관리자 계정**이 됩니다. 공개 회원가입(가입 화면)은 이 앱에 없으며, Users 탭에서 직접 만든 계정만 로그인됩니다.
6. **프로젝트 설정(⚙️) > 내 앱** → 웹 앱 아이콘 `</>` → 앱 이름 예: `오키도키 붕어빵` → 등록 → 화면에 나오는 `firebaseConfig { ... }` 값을 복사해 둡니다. (5단계에서 아래 ③에 붙여넣습니다.)

> 선택(권장): Firebase 콘솔 **Authentication > Settings > 사용자 작업** 에서 "사용자 계정 만들기(자동 가입)" 관련 옵션은 켜지 마세요. 관리자 계정은 Users 탭에서만 추가합니다.

---

## 5. ② `firestore.rules` 배포

**방법 A — 콘솔에서 붙여넣기 (가장 간단)**
1. Firebase 콘솔 → **Firestore Database** → **규칙(Rules)** 탭.
2. 이 저장소의 `firestore.rules` 파일 **전체 내용**을 복사해 붙여넣고 **게시(Publish)**.

**방법 B — Firebase CLI**
```bash
npm install -g firebase-tools
firebase login
cd okoki-bungeoppang-firebase
firebase use --add          # 위에서 만든 프로젝트 선택 (예: okidoki-bungeoppang)
firebase deploy --only firestore:rules
```

### 규칙 요약

| 경로 | 읽기 | 쓰기 |
|---|---|---|
| `settings/shop` | 누구나 | 관리자(`isAdmin()`)만 — 필드·타입·길이 검증 |
| `orders/{orderId}` | 관리자만 | **생성만 누구나** — 필수 필드, `status == 'pending'` 강제, 결제 수단은 현금/계좌이체만(카드 차단), 이름·연락처·픽업 필수(사전예약), 테이블오더는 개인정보 빈 값, `items` 메뉴 id만, 금액 정수·범위, 서버 시각(`serverTimestamp`)만 |
| `orders/{orderId}` 수정 | — | 관리자만, `status`(pending·preparing·done·canceled)와 `updated_at`만 변경 가능 |
| `orders/{orderId}` 삭제 | — | 관리자만 |
| `counters/{YYYY-MM-DD}` | 숫자 1개 공개 | `seq == 1` 생성 / `현재값 + 1` 만 수정 (삭제 불가) |
| 그 밖의 모든 경로 | ❌ | ❌ (기본 거부) |

- 관리자 판별 `isAdmin()` 은 `request.auth != null` (Firebase Auth 로그인 계정). 특정 이메일 하나로 더 좁히고 싶으면 `firestore.rules` 주석의 예시처럼 `request.auth.token.email == 'g50555404@gmail.com'` 조건을 추가하세요. (추가하면 앱 코드는 그대로여도 됩니다.)
- 주문 금액의 정확성은 앱의 공용 가격 계산(`js/pricing.js`)이 담당하고, 규칙은 구조·타입·허용 값·범위를 검증합니다.
- `counters` 문서는 매일 01부터 주문번호를 매기기 위한 숫자 카운터입니다. 익명 주문자도 +1만 가능하도록 열려 있어 누군가 번호를 건너뛰게 할 수는 있지만, **데이터 접근·열람은 불가**합니다.

---

## 6. ③ `js/firebase-config.js` 입력

`js/firebase-config.js` 를 열어 `firebaseConfig` 안의 `REPLACE_WITH_...` 6개를 4단계에서 복사한 값으로 바꿉니다.

```js
export const firebaseConfig = {
  apiKey: "AIza...",                                  // ← 내 웹 앱 설정값
  authDomain: "okidoki-bungeoppang.firebaseapp.com",
  projectId: "okidoki-bungeoppang",
  storageBucket: "okidoki-bungeoppang.appspot.com",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef1234567890"
};
```

- 이 파일 **하나만** 바꾸면 됩니다. (다른 파일에 Firebase 키를 넣는 곳은 없습니다.)
- `REPLACE_WITH` 가 하나라도 남아 있으면 자동으로 데모 모드로 동작합니다.
- Firebase 웹 설정 값(`apiKey` 등)은 공개되어도 되는 식별자이며, 실제 보안은 위 `firestore.rules` 와 Authentication 이 담당합니다.
- 저장 후 GitHub Pages 에 반영(commit/push)하면 앱이 Firebase 모드로 바뀝니다.

---

## 7. ④ GitHub Pages 배포

기본 예정 주소: **https://g50555404-gif.github.io/okidoki-bungeoppang/** (GitHub 계정 `@g50555404-gif`, 저장소 이름 `okidoki-bungeoppang`)

**방법 A — 웹에서 업로드**
1. GitHub → 새 저장소 `okidoki-bungeoppang` (Public) 생성.
2. **Add file → Upload files** 로 이 폴더의 **내용물 전체**(index.html, customer/, tableorder/, owner/, js/, icons/, sw.js, manifest.json, firestore.rules, firebase.json, .nojekyll, README.md)을 끌어다 놓고 Commit.
3. 저장소 **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main` / `/ (root)` → **Save**.
4. 1~2분 뒤 `https://g50555404-gif.github.io/okidoki-bungeoppang/` 접속.

**방법 B — 명령줄(git)**
```bash
cd okoki-bungeoppang-firebase
git init
git add .
git commit -m "오키도키 붕어빵 GitHub Pages + Firebase 버전"
git branch -M main
git remote add origin https://github.com/g50555404-gif/okidoki-bungeoppang.git
git push -u origin main
```
그다음 저장소 **Settings → Pages → Deploy from a branch → main / (root) → Save**.

- GitHub Pages 는 Public 저장소에서 무료입니다. 배포 후 수정은 `git push`(또는 파일 재업로드)만 하면 되고, 서비스워커가 네트워크 우선 캐시라 손님·사장님 앱에 바로 반영됩니다.
- 배포 주소가 위와 다르면 `index.html`·`customer/index.html`·`tableorder/index.html`·`owner/index.html` 의 `og:url`·`og:image` 도 같은 주소로 바꿔 주세요.

---

## 8. ⑤ 실운영 전 체크리스트

- [ ] **Firebase 설정 3가지**: `firestore.rules` 게시 완료 / `js/firebase-config.js` 값 입력 / Authentication > Users 에 관리자 계정(`g50555404@gmail.com`) 추가 및 이메일·비밀번호 로그인 사용 설정.
- [ ] **첫 로그인 확인**: `https://g50555404-gif.github.io/okidoki-bungeoppang/owner/` → 사장님 로그인 화면 → 관리자 계정으로 로그인 → 사장님 화면이 열리고 설정 문서(`settings/shop`)가 자동 생성됨. (로그아웃 버튼으로 잠금 상태 복귀 확인)
- [ ] **계좌 정보**: 토스뱅크 / `1000-3501-5328` / 예금주 `채옥희` — 기본값으로 반영됨. `/owner/` 가게 정보에서 실제와 같은지 확인.
- [ ] **카카오페이 송금 링크/QR**: `https://qr.kakaopay.com/Ej7tGNJcx` — 기본값으로 반영됨. 손님 사전예약·테이블오더에서 **계좌이체**를 고르면 안내 박스와 **카카오페이로 송금하기** 버튼이 이 링크로 열리는지 실제 폰에서 확인. (QR 이미지 인쇄가 필요하면 같은 링크를 QR로 저장)
- [ ] **카카오톡 공유 미리보기(OG)**: 4개 화면의 `og:title/description/image/url` 이 예정 주소 `https://g50555404-gif.github.io/okidoki-bungeoppang/...` 기준으로 들어가 있음. 배포 후 카카오톡에서 링크를 공유해 미리보기를 확인하고, 기본 아이콘 이미지(512×512) 대신 **대표 이미지(1200×600 권장)** 를 쓰고 싶으면 `og:image` 와 `icons/` 파일을 교체.
- [ ] **첫 테스트 주문**: 손님 화면으로 예약 1건 → 사장님 화면에 실시간 표시 → 상태 변경(접수 → 준비중 → 완료) → 테스트 주문 삭제. (테이블오더 주문 후 10초 자동 초기화도 확인)
- [ ] **실기기 설치**: 손님 폰 `/customer/`, 가게 태블릿 `/tableorder/`, 사장님 폰 `/owner/` 를 각각 열어 홈 화면에 추가 (아이콘 색: 빨강=예약, 주황=테이블오더, 갈색=사장님).
- [ ] **행복한잉어빵 계약 조건 4가지 확인** (계약서·문자 확인 후 필요 시 상호·메뉴·가격 조정):
  1. 예약 페이지·홍보에 `오키도키 붕어빵` 같은 **별도 상호 사용 가능 여부**
  2. 자체 메뉴(피자·김치·누텔라·호떡 등) 및 재료 추가 제한 / **최소 발주 조건** 여부
  3. 장비 **무상임대 기간 · 반납 보증금 · 훼손 변상 · 휴업 시 회수** 조건
  4. `피자 3개 5,000원` 등 **세트 할인 및 가격 자율권** 여부
- [ ] **운영 보안**: 관리자 비밀번호는 Firebase 콘솔에서만 관리하고 파일·채팅에 남기지 않기. `owner` 주소는 손님에게 공유하지 않기. (로그인하지 않으면 주문 목록·개인정보는 Firestore 규칙상 읽기조차 불가)

---

## 9. Firestore 데이터 구조

### `settings/shop` (문서 1개 — 누구나 읽기 / 관리자만 쓰기)
```json
{
  "shop_open": true,
  "sold_out": ["pizza"],
  "bank_name": "토스뱅크",
  "account_number": "1000-3501-5328",
  "account_holder": "채옥희",
  "kakao_link": "https://qr.kakaopay.com/Ej7tGNJcx",
  "notice": "",
  "updated_at": "<serverTimestamp>"
}
```

### `orders/{orderId}` (손님·테이블오더는 생성만 / 읽기·수정·삭제는 관리자만)
```json
{
  "order_no": "01",
  "day": "2027-01-01",
  "source": "customer",
  "status": "pending",
  "payment": "계좌이체",
  "customer_name": "김민수",
  "customer_phone": "1234",
  "pickup_time": "바로 (10~15분)",
  "memo": "바삭하게 구워주세요",
  "items": { "redbean": 2, "cream": 1, "pizza": 3 },
  "lines": [
    { "key": "mix", "label": "팥·슈크림 붕어빵 (팥 2 + 슈크림 1)", "name": "팥·슈크림 붕어빵", "detail": "팥 2 + 슈크림 1", "qty": 3, "qty_text": "3개 (1세트)", "raw": 2000, "final": 2000, "discount": 0 },
    { "key": "pizza", "label": "피자 붕어빵", "name": "피자 붕어빵", "detail": "", "qty": 3, "qty_text": "3개", "raw": 6000, "final": 5000, "discount": 1000 }
  ],
  "total_price": 7000,
  "discount_total": 1000,
  "created_at": "<serverTimestamp>",
  "updated_at": "<serverTimestamp>"
}
```
- `source`: `customer`(사전예약) | `tableorder`(테이블오더)
- `status`: `pending`(접수) → `preparing`(준비중) → `done`(완료) / `canceled`(취소) — 사장님 화면에서 변경, 새 주문은 항상 `pending`
- `payment`: `현금 (현장 결제)` | `현금` | `계좌이체` 만 허용 (카드 불가)

### `counters/{YYYY-MM-DD}` (주문번호 카운터)
```json
{ "seq": 3 }
```
- 주문 생성 시 클라이언트 트랜잭션으로 `seq` 를 +1 하고 그 값을 `order_no` 로 사용합니다. 실패 시 트랜잭션 전체가 롤백됩니다.

---

## 10. 앱별 기능 요약

### `/customer/` 손님용 사전예약
- 팥·슈크림 섞어 담기 3개 단위 실시간 검증(부족 개수 안내), 피자 3개 자동 할인, 김치 세트, 호떡
- 픽업 시간(바로/20분/30분/직접 입력), 닉네임·휴대폰 번호(라벨 `휴대폰 번호 (픽업·노쇼 연락용)`, 사장님 화면에만 표시)·요청사항 (테이블오더는 전화번호를 받지 않음)
- 결제: **선(先) 주문 접수 → 후(後) 입금 안내** — 제출 전 폼에서 계좌이체를 고르면 `주문하기 (입금 전)` 버튼과 안내 한 줄만 표시하고 계좌번호·카카오페이 버튼은 숨깁니다. 주문이 저장된 뒤 완료 화면에서 주문번호·픽업 시간·결제 금액·주문 내역과 함께 입금 정보(입금 은행·계좌번호+복사·예금주·카카오페이로 송금하기)를 보여 줍니다. 현금(현장 결제)은 완료 화면에 `픽업 시 현금으로 결제해 주세요` 안내만 표시합니다.
- 가게 공지·영업 상태·품절 **실시간 반영(Firestore onSnapshot)** — 품절된 메뉴는 장바구니에서 자동 제거
- 예약 완료 시 주문번호(#01…) 영수증 화면

### `/tableorder/` 가게 앞 테이블오더
- 큰 터치 버튼, 넓은 화면(≥820px) 오른쪽 고정 장바구니, 좁은 화면 하단 바 + 결제 모달
- 주문 완료 → 대기번호 큰 표시 + **10초 카운트다운 후 자동 초기화**
- 영업 마감·품절 실시간 동기화, 관리 버튼 없음(손님 전용)

### `/owner/` 사장님 관리 (**Firebase 로그인 잠금**)
- 로그인 전에는 **로그인 화면만** 표시 (이메일/비밀번호 → Firebase Authentication)
- 로그인 후: KPI(**오늘 주문 · 준비 중 · 오늘 매출**), 영업 ON/OFF, **오늘 들어온 주문만** 목록 표시(전체/사전예약/테이블오더 필터 · 상단에 `오늘 · YYYY-MM-DD (요일)` 표시), 상태 변경(준비 시작 → 완료 → 되돌리기 / 취소), 삭제, 품절 스위치 7종, 가게 정보·공지 저장, 로그아웃
- `status`가 `pending`이면서 결제가 `계좌이체`인 주문 카드에는 **`입금 확인 필요`** 배지를 함께 표시합니다(입금 확인 후 `준비 시작`을 누르면 사라짐). Firestore에 쓰는 상태값·필드는 기존 그대로라 `firestore.rules` 재게시 없이 동작합니다.
- 자정(KST) 날짜 전환: 30초마다 날짜를 확인하고 화면을 다시 열 때도 즉시 확인해, 어제 주문은 목록에서 빠지고 오늘 `#01` 주문은 새 주문 알림으로 울립니다.
- 실시간 `onSnapshot` 이라 새로고침 버튼·폴링 없이 바로 반영. 연결이 끊기면 상단에 안내 표시.

### `/` 런처
- 세 앱 소개·바로 열기, 홈 화면 추가 방법 안내, 현재 영업 상태 실시간 표시

---

## 11. 검증 결과와 한계

**검증 환경**: Python 로컬 정적 서버를 GitHub Pages 와 같은 하위 경로(`/okidoki-bungeoppang/`)로 띄우고, Playwright Chromium(헤드리스)으로 실제 렌더링·조작·연동 확인. 결과는 `okoki-bungeoppang-firebase-preview/verify_results.json`, 스크린샷은 같은 폴더 `screenshots/` 에 있습니다. (`verify.py` 재실행 가능)

- 정적 검사: 4개 화면 200, 모든 상대 링크 200, 루트 절대 경로 없음, OG 메타 5종·`og:url`/`og:image` 값, 매니페스트 필드·상대 start_url/scope·아이콘 규격(192/512), 서비스워커 4종 상대 경로, `firestore.rules` 주요 규칙, 기본 계좌·카카오페이 값 — **통과**
- 데모 모드 실브라우저: 팥·슈크림 3개 2,000원·부족 개수 안내, 피자 3개 5,000원 자동 할인(−1,000원), 주문 요약·영수증 금액, 계좌이체 안내(토스뱅크·1000-3501-5328·채옥희·카카오페이 링크 `https://qr.kakaopay.com/Ej7tGNJcx`), 주문번호 #01·#02, 테이블오더 10초 자동 초기화(9.9초), 사장님 로그인 잠금(진입 시 로그인 화면·로그아웃), 상태 변경(접수→준비중→완료→취소)·삭제·KPI, 품절/영업 OFF·ON/공지의 다른 화면 실시간 반영, 서비스워커 4개 scope·캐시 생성, Firebase SDK ES Module CDN import(app/firestore/auth), 콘솔 에러 0건 — **통과**
- 가격 계산 모듈(`js/pricing.js`) 단위 검증: 초코(`choco`) 주문 거부 · 누텔라 2,000 · 김치 1세트 3,000(2개)/2세트 6,000(4개) · 애플시나몬호떡 3,000 · 찹쌀꿀호떡 2,000 · 피자 1개 2,000/2개 4,000/4개 7,000/6개 10,000 · 팥·슈크림 3개 2,000/6개 4,000 · 4개는 3의 배수 오류(2개 부족) · 수량 0/없는 메뉴(오뎅) 거부 — **통과**
- 날짜 필터(2027-01-02 수정): 어제(`day: 2027-01-01`)와 오늘(`day: 2027-01-02`) 주문을 섞어 넣었을 때 `/owner/` 목록·KPI·알림 기준이 **오늘 주문만** 사용하는지, `day`가 없는 예전 문서는 `created_at`의 KST 날짜로 판별하는지, 자정 전환 시 이전 날짜 주문이 사라지고 오늘 `#01` 주문이 새 주문 알림으로 울리는지, 세 화면에 `초코 붕어빵`(1,000원)이 없고 `누텔라 초코 붕어빵`(2,000원)은 남아 있는지, 콘솔 에러 0건 — **통과**
- 선주문·후결제 개편(2027-01-02 수정, 데모 모드 실브라우저 `verify_preorder_transfer.py` 96/96 항목 통과): 제출 전 계좌이체 선택 시 `카카오페이로 송금하기`·계좌번호가 보이지 않고 `주문하기 (입금 전)` 버튼과 안내 한 줄만 표시, 제출 후 완료 화면에 `#01`·금액·`토스뱅크 · 1000-3501-5328 · 채옥희`·복사 버튼·카카오페이 버튼(`target=_blank`, `rel=noopener noreferrer`)·`10~15분 내 미입금` 안내 표시, 현금 주문 완료 화면에는 계좌·카카오페이 없이 `픽업 시 현금으로 결제해 주세요`만 표시, 휴대폰 번호 라벨·플레이스홀더·안내문구·빈 값/형식 거부, `/owner/`에서 `pending`+`계좌이체` 카드에만 `입금 확인 필요` 배지(준비 시작 후 사라짐), 주문 스키마·상태값 변화 없음, 캐시 버전 루트 v3·앱 v4, 콘솔 에러 0건
- Firebase 설정을 채웠지만 SDK 로드가 실패하는 상황(라우팅 차단)에서 데모 모드 fallback·안내 배너·기능 유지 — **통과**
- 가짜 Firebase 설정(SDK 로드 성공)으로 Firebase 모드 진입·로그인 화면 유지·잘못된 apiKey 로그인 시 한국어 오류 안내 — **통과**
- **총 224/224 항목 통과**

**미검증 / 한계 (솔직하게)**
- 실제 Firebase 프로젝트가 아직 연결되지 않아 **실제 Firestore 읽기/쓰기·실시간 동기화·Firebase Authentication 로그인 성공 경로는 미검증**입니다. `firestore.rules` 도 실제 프로젝트/에뮬레이터에 게시해 검증하지 않았습니다. (규칙 문법은 Firebase 문서의 표준 패턴을 따랐습니다.)
- Firestore 보안 규칙은 주문 금액의 산술적 정확성까지 계산해 검증하지는 않습니다(구조·타입·허용 값·범위 검증). 금액 계산은 `js/pricing.js` 가 담당하며, 손님이 브라우저에서 금액을 조작해도 규칙의 범위(0~1,000,000원) 안에서는 막지 못합니다. 필요하면 규칙에 `total_price` 계산식을 추가하거나 Cloud Function 으로 옮길 수 있습니다.
- `counters` 문서는 익명도 +1 증가만 가능하도록 열려 있어 주문번호 건너뛰기(장난) 가능성이 있습니다(데이터 열람·수정은 불가).
- 실제 카카오톡 공유 미리보기 이미지(썸네일)는 실제 배포 후 카카오톡에서 확인해야 합니다. 현재 `og:image` 는 512×512 앱 아이콘입니다.
- 실제 폰 홈 화면 설치(설치 배너, iOS Safari 홈 화면 추가)는 실제 HTTPS 배포 후 확인이 필요합니다.

---

## 12. 로컬에서 미리보기

```bash
cd okoki-bungeoppang-firebase
python3 -m http.server 8000
# 브라우저: http://localhost:8000/  (런처)
#           http://localhost:8000/customer/ · /tableorder/ · /owner/
```
- `file://` 로 직접 열면 ES 모듈이 동작하지 않으므로 반드시 위처럼 작은 HTTP 서버로 열어 주세요.
- 현재는 설정 전이라 **데모 모드**로 열립니다. 같은 브라우저의 탭끼리(손님·테이블오더·사장님) 주문·품절·영업 상태가 실시간으로 공유됩니다.
- 데모 데이터 초기화: 브라우저 개발자 도구 → Application → Local Storage → `okoki-bungeoppang-demo-v1`, `okoki-bungeoppang-demo-auth-v1` 삭제.
