/* ============================================================
   오키도키 붕어빵 — 데이터 레이어 (js/store.js)

   · Firebase 모드 : js/firebase-config.js 에 실제 Firebase 설정을 넣으면
       - Firestore 실시간 리스너(onSnapshot)로 settings/shop · orders 를 구독
       - Firebase Authentication(이메일/비밀번호)으로 사장님 화면 로그인
       - 주문 생성은 counters/{YYYY-MM-DD} 트랜잭션으로 매일 01부터 주문번호 발급
   · 데모 모드 : firebaseConfig 가 아직 플레이스홀더면
       - 브라우저 localStorage 에만 저장 + 탭끼리(storage 이벤트) 실시간 동기화
       - 화면·가격 계산·사장님 로그인 흐름을 그대로 미리 확인 가능
   ============================================================ */

import { firebaseConfig, FIREBASE_SDK_VERSION, isFirebaseConfigured } from "./firebase-config.js";
import {
  MENU_BY_ID,
  OrderError,
  DEFAULT_SETTINGS,
  SETTING_LIMITS,
  PAYMENT_CASH_CUSTOMER,
  PAYMENT_CASH_TABLEORDER,
  PAYMENT_TRANSFER,
  priceOrderItems,
  kstDayString,
  kstTimeLabel
} from "./pricing.js";

export { OrderError };

export const ORDER_STATUSES = ["pending", "preparing", "done", "canceled"];
export const STATUS_LABELS = { pending: "접수", preparing: "준비중", done: "완료", canceled: "취소" };

const ORDERS_LIMIT = 200;
const DEMO_KEY = "okoki-bungeoppang-demo-v1";
const DEMO_AUTH_KEY = "okoki-bungeoppang-demo-auth-v1";

let mode = null;           // "firebase" | "demo"
let modeDetail = "";       // "firebase" | "not-configured" | "init-failed"
let fb = null;             // { app, db, auth, fs, authFns }
let currentShop = null;    // 마지막으로 받은 settings/shop 값

/* ---------- 데모 모드 상태 ---------- */
let demoState = null;
const demoShopListeners = new Set();
const demoOrderListeners = new Set();
const demoAuthListeners = new Set();
let demoStorageBound = false;

/* ============================================================
   초기화 / 모드
   ============================================================ */
export async function initStore() {
  if (mode) return mode;
  if (!isFirebaseConfigured()) {
    mode = "demo";
    modeDetail = "not-configured";
    bindDemoStorage();
    return mode;
  }
  try {
    const base = "https://www.gstatic.com/firebasejs/" + FIREBASE_SDK_VERSION;
    const [appMod, fsMod, authMod] = await Promise.all([
      import(base + "/firebase-app.js"),
      import(base + "/firebase-firestore.js"),
      import(base + "/firebase-auth.js")
    ]);
    const app = appMod.initializeApp(firebaseConfig);
    const db = fsMod.getFirestore(app);
    const auth = authMod.getAuth(app);
    fb = { app: app, db: db, auth: auth, fs: fsMod, authFns: authMod };
    mode = "firebase";
    modeDetail = "firebase";
  } catch (err) {
    console.warn("[store] Firebase 초기화 실패 — 데모 모드로 전환합니다.", err);
    fb = null;
    mode = "demo";
    modeDetail = "init-failed";
    bindDemoStorage();
  }
  return mode;
}

export function getMode() { return mode; }
export function isDemo() { return mode === "demo"; }
export function getModeDetail() { return modeDetail; }

export function getModeMessage() {
  if (mode !== "demo") return "";
  if (modeDetail === "init-failed") {
    return "Firebase에 연결하지 못해 데모 모드로 열었어요. 인터넷 연결과 js/firebase-config.js 설정을 확인해 주세요.";
  }
  return "데모 모드 — 아직 Firebase 설정 전이라 이 브라우저에만 저장돼요. js/firebase-config.js에 Firebase 웹 설정을 넣으면 실제 연동으로 바뀝니다.";
}

function firebaseReady() {
  return mode === "firebase" && !!fb;
}

/* ============================================================
   공통 유틸
   ============================================================ */
function cleanText(value, label, maxLen, required) {
  let s = value == null ? "" : String(value);
  s = s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").replace(/[ \t]{2,}/g, " ").trim();
  if (required && !s) throw new OrderError(label + "을(를) 입력해 주세요.", "missing_field");
  if (s.length > maxLen) throw new OrderError(label + "은(는) " + maxLen + "자 이내로 입력해 주세요.", "field_too_long");
  return s;
}

function mapShopData(data) {
  // 문서가 아직 없을 때는 기본 가게 정보(입금 계좌 포함)로 시작합니다.
  const d = data && typeof data === "object" ? data : DEFAULT_SETTINGS;
  const soldOut = Array.isArray(d.sold_out)
    ? Array.from(new Set(d.sold_out.filter(function (id) { return typeof id === "string" && MENU_BY_ID[id]; }))).sort()
    : [];
  return {
    shop_open: d.shop_open !== false,
    sold_out: soldOut,
    bank_name: typeof d.bank_name === "string" ? d.bank_name : "",
    account_number: typeof d.account_number === "string" ? d.account_number : "",
    account_holder: typeof d.account_holder === "string" ? d.account_holder : "",
    kakao_link: typeof d.kakao_link === "string" ? d.kakao_link : "",
    notice: typeof d.notice === "string" ? d.notice : ""
  };
}

function normalizePayment(pay, source) {
  const p = String(pay == null ? "" : pay).trim();
  if (p === "현금" || p === PAYMENT_CASH_CUSTOMER) {
    return source === "customer" ? PAYMENT_CASH_CUSTOMER : PAYMENT_CASH_TABLEORDER;
  }
  if (p === PAYMENT_TRANSFER) return PAYMENT_TRANSFER;
  throw new OrderError("카드 결제는 지원하지 않아요. 현금 또는 계좌이체만 선택해 주세요.", "invalid_payment");
}

function normalizeStoreError(err) {
  if (!err) return new OrderError("알 수 없는 오류가 발생했어요.", "unknown");
  if (err instanceof OrderError) return err;
  const code = err.code || "";
  if (code === "permission-denied") {
    return new OrderError("Firestore 권한이 없어요. firestore.rules 배포와 관리자 로그인 상태를 확인해 주세요.", code);
  }
  if (code === "unavailable" || code === "deadline-exceeded" || code === "network-request-failed") {
    return new OrderError("Firebase에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.", code);
  }
  if (code === "unauthenticated") {
    return new OrderError("로그인이 필요해요. 사장님 계정으로 다시 로그인해 주세요.", code);
  }
  return new OrderError(err.message || "요청을 처리하지 못했어요.", code || "unknown");
}

function decorateOrder(o) {
  const base = Object.assign({}, o);
  if (!base.time) {
    if (base.created_at) {
      const dt = new Date(base.created_at);
      base.time = isNaN(dt.getTime()) ? "" : kstTimeLabel(dt);
    } else {
      base.time = "";
    }
  }
  base.display_no = "#" + (base.order_no || "");
  return base;
}

function mapOrderDoc(id, data) {
  const d = data && typeof data === "object" ? data : {};
  let createdAtIso = "";
  let time = "";
  const created = d.created_at;
  if (created && typeof created.toDate === "function") {
    const dt = created.toDate();
    createdAtIso = dt.toISOString();
    time = kstTimeLabel(dt);
  } else if (typeof created === "string") {
    createdAtIso = created;
    const dt = new Date(created);
    if (!isNaN(dt.getTime())) time = kstTimeLabel(dt);
  }
  let updatedAtIso = "";
  const updated = d.updated_at;
  if (updated && typeof updated.toDate === "function") updatedAtIso = updated.toDate().toISOString();
  else if (typeof updated === "string") updatedAtIso = updated;
  return {
    id: id,
    order_no: typeof d.order_no === "string" ? d.order_no : "",
    day: typeof d.day === "string" ? d.day : "",
    source: d.source === "tableorder" ? "tableorder" : "customer",
    status: ORDER_STATUSES.indexOf(d.status) >= 0 ? d.status : "pending",
    payment: typeof d.payment === "string" ? d.payment : "",
    customer_name: typeof d.customer_name === "string" ? d.customer_name : "",
    customer_phone: typeof d.customer_phone === "string" ? d.customer_phone : "",
    pickup_time: typeof d.pickup_time === "string" ? d.pickup_time : "",
    memo: typeof d.memo === "string" ? d.memo : "",
    items: d.items && typeof d.items === "object" ? d.items : {},
    lines: Array.isArray(d.lines) ? d.lines : [],
    total_price: Number(d.total_price) || 0,
    discount_total: Number(d.discount_total) || 0,
    created_at: createdAtIso,
    updated_at: updatedAtIso,
    time: time
  };
}

/* ============================================================
   데모 모드 (localStorage + 탭 간 storage 이벤트 동기화)
   ============================================================ */
function demoDefaults() {
  return {
    settings: mapShopData(DEFAULT_SETTINGS),
    orders: [],
    counters: {}
  };
}

function loadDemoState() {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        demoState = {
          settings: mapShopData(parsed.settings),
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          counters: parsed.counters && typeof parsed.counters === "object" ? parsed.counters : {}
        };
        return demoState;
      }
    }
  } catch (err) {
    /* 저장값이 깨졌으면 기본값으로 다시 시작 */
  }
  if (!demoState) demoState = demoDefaults();
  return demoState;
}

function persistDemo() {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(demoState));
  } catch (err) {
    console.warn("[store] 데모 데이터를 저장하지 못했습니다.", err);
  }
}

function sortedDemoOrders() {
  return demoState.orders.slice().sort(function (a, b) {
    const ta = String(a.created_at || "");
    const tb = String(b.created_at || "");
    if (ta === tb) return String(b.id).localeCompare(String(a.id));
    return tb.localeCompare(ta);
  });
}

function emitShop() {
  const shop = mapShopData(demoState.settings);
  currentShop = shop;
  demoShopListeners.forEach(function (fn) {
    try { fn(mapShopData(shop), { exists: true, demo: true }); } catch (err) { console.warn(err); }
  });
}

function emitOrders() {
  const list = sortedDemoOrders().map(function (o) { return decorateOrder(o); });
  demoOrderListeners.forEach(function (fn) {
    try { fn(list.map(function (o) { return Object.assign({}, o); })); } catch (err) { console.warn(err); }
  });
}

function demoUser() {
  try {
    const raw = localStorage.getItem(DEMO_AUTH_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw);
    return u && u.email ? u : null;
  } catch (err) {
    return null;
  }
}

function emitDemoAuth() {
  const u = demoUser();
  demoAuthListeners.forEach(function (fn) {
    try { fn(u ? Object.assign({}, u) : null); } catch (err) { console.warn(err); }
  });
}

function bindDemoStorage() {
  if (demoStorageBound || typeof window === "undefined") return;
  demoStorageBound = true;
  window.addEventListener("storage", function (e) {
    if (e.key === DEMO_KEY) {
      loadDemoState();
      emitShop();
      emitOrders();
    }
    if (e.key === DEMO_AUTH_KEY) {
      emitDemoAuth();
    }
  });
}

async function demoCreateOrder(payload) {
  loadDemoState();
  const settings = demoState.settings;
  if (!settings.shop_open) {
    throw new OrderError(
      payload.source === "customer"
        ? "지금은 예약이 마감되었어요. 잠시 후 다시 이용해 주세요."
        : "지금은 주문이 마감되었습니다. 사장님께 문의해 주세요.",
      "shop_closed"
    );
  }
  for (const id of Object.keys(payload.priced.qtyMap)) {
    if (settings.sold_out.indexOf(id) >= 0) {
      throw new OrderError("'" + MENU_BY_ID[id].name + "'은(는) 품절되어 주문할 수 없어요.", "item_sold_out", { item_id: id });
    }
  }
  const day = kstDayString();
  const seq = (Number(demoState.counters[day]) || 0) + 1;
  demoState.counters[day] = seq;
  const now = new Date();
  const order = {
    id: "demo-" + now.getTime().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
    order_no: String(seq).padStart(2, "0"),
    day: day,
    source: payload.source,
    status: "pending",
    payment: payload.payment,
    customer_name: payload.fields.customer_name,
    customer_phone: payload.fields.customer_phone,
    pickup_time: payload.fields.pickup_time,
    memo: payload.fields.memo,
    items: payload.priced.qtyMap,
    lines: payload.priced.lines,
    total_price: payload.priced.totalPrice,
    discount_total: payload.priced.discountTotal,
    created_at: now.toISOString(),
    updated_at: now.toISOString()
  };
  demoState.orders.push(order);
  persistDemo();
  emitOrders();
  return decorateOrder(order);
}

/* ============================================================
   settings/shop 구독
   ============================================================ */
export function subscribeShop(cb, onError) {
  if (firebaseReady()) {
    const db = fb.db;
    const fs = fb.fs;
    const ref = fs.doc(db, "settings", "shop");
    return fs.onSnapshot(
      ref,
      function (snap) {
        const exists = snap.exists();
        const shop = mapShopData(exists ? snap.data() : null);
        currentShop = shop;
        cb(shop, { exists: exists, demo: false });
      },
      function (err) {
        if (onError) onError(normalizeStoreError(err));
      }
    );
  }
  loadDemoState();
  const push = function () {
    const shop = mapShopData(demoState.settings);
    currentShop = shop;
    cb(mapShopData(shop), { exists: true, demo: true });
  };
  demoShopListeners.add(push);
  Promise.resolve().then(push);
  return function () { demoShopListeners.delete(push); };
}

/* ============================================================
   orders 구독 — 사장님 로그인 후에만 사용 (Firestore 규칙: 관리자만 읽기)
   · 최신 ORDERS_LIMIT건을 created_at 내림차순으로 받아옵니다.
     (단일 필드 정렬만 사용하므로 복합 인덱스가 필요 없습니다.)
   · '오늘(KST) 주문만' 표시·집계는 사장님 화면(/owner/)에서
     js/pricing.js 의 isOrderOnDay(order, kstDayString()) 로 걸러서 처리합니다.
     날짜가 바뀌면 다시 구독하지 않아도 화면에서 오늘 주문만 남습니다.
   ============================================================ */
export function subscribeOrders(cb, onError) {
  if (firebaseReady()) {
    const db = fb.db;
    const fs = fb.fs;
    const q = fs.query(fs.collection(db, "orders"), fs.orderBy("created_at", "desc"), fs.limit(ORDERS_LIMIT));
    return fs.onSnapshot(
      q,
      function (snap) {
        const list = [];
        snap.forEach(function (d) {
          list.push(decorateOrder(mapOrderDoc(d.id, d.data())));
        });
        cb(list);
      },
      function (err) {
        if (onError) onError(normalizeStoreError(err));
      }
    );
  }
  loadDemoState();
  const push = function () {
    cb(sortedDemoOrders().map(function (o) { return decorateOrder(o); }));
  };
  demoOrderListeners.add(push);
  Promise.resolve().then(push);
  return function () { demoOrderListeners.delete(push); };
}

/* ============================================================
   주문 생성
   ============================================================ */
export async function createOrder(draft) {
  try {
    if (!draft || typeof draft !== "object") {
      throw new OrderError("요청 형식이 올바르지 않습니다.", "invalid_json");
    }
    const source = draft.source;
    if (source !== "customer" && source !== "tableorder") {
      throw new OrderError("주문 출처가 올바르지 않습니다.", "invalid_source");
    }
    const priced = priceOrderItems(draft.items);
    const payment = normalizePayment(draft.payment, source);

    const fields = {
      customer_name: source === "customer" ? cleanText(draft.customer_name, "닉네임 또는 성함", 30, true) : "",
      customer_phone: source === "customer" ? cleanText(draft.customer_phone, "연락처", 20, true) : "",
      pickup_time: source === "customer" ? (cleanText(draft.pickup_time, "픽업 시간", 40, false) || "바로 (10~15분)") : "",
      memo: source === "customer" ? cleanText(draft.memo, "요청사항", 200, false) : ""
    };
    if (source === "customer" && !/^[0-9][0-9\-\s+]{1,19}$/.test(fields.customer_phone)) {
      throw new OrderError("연락처는 숫자와 하이픈(-)으로 입력해 주세요. (예: 1234, 010-1234-5678)", "invalid_phone");
    }

    const payload = { source: source, payment: payment, fields: fields, priced: priced };
    if (mode === "demo") return await demoCreateOrder(payload);
    if (mode === "firebase") return await firebaseCreateOrder(payload);
    throw new OrderError("앱이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.", "not_ready");
  } catch (err) {
    throw normalizeStoreError(err);
  }
}

async function firebaseCreateOrder(payload) {
  const db = fb.db;
  const fs = fb.fs;
  const day = kstDayString();
  const orderRef = fs.doc(fs.collection(db, "orders"));
  const counterRef = fs.doc(db, "counters", day);
  let orderNo = "";

  await fs.runTransaction(db, async function (tx) {
    const snap = await tx.get(counterRef);
    const prev = snap.exists() ? (Number(snap.data().seq) || 0) : 0;
    const seq = prev + 1;
    orderNo = String(seq).padStart(2, "0");
    tx.set(counterRef, { seq: seq });
    tx.set(orderRef, {
      order_no: orderNo,
      day: day,
      source: payload.source,
      status: "pending",
      payment: payload.payment,
      customer_name: payload.fields.customer_name,
      customer_phone: payload.fields.customer_phone,
      pickup_time: payload.fields.pickup_time,
      memo: payload.fields.memo,
      items: payload.priced.qtyMap,
      lines: payload.priced.lines,
      total_price: payload.priced.totalPrice,
      discount_total: payload.priced.discountTotal,
      created_at: fs.serverTimestamp(),
      updated_at: fs.serverTimestamp()
    });
  });

  const now = new Date();
  return decorateOrder({
    id: orderRef.id,
    order_no: orderNo,
    day: day,
    source: payload.source,
    status: "pending",
    payment: payload.payment,
    customer_name: payload.fields.customer_name,
    customer_phone: payload.fields.customer_phone,
    pickup_time: payload.fields.pickup_time,
    memo: payload.fields.memo,
    items: payload.priced.qtyMap,
    lines: payload.priced.lines,
    total_price: payload.priced.totalPrice,
    discount_total: payload.priced.discountTotal,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    time: kstTimeLabel(now)
  });
}

/* ============================================================
   사장님: 주문 상태 변경 / 삭제
   ============================================================ */
export async function updateOrderStatus(orderId, status) {
  try {
    if (!orderId) throw new OrderError("주문을 찾을 수 없습니다.", "order_not_found");
    if (ORDER_STATUSES.indexOf(status) < 0) {
      throw new OrderError("허용되지 않는 주문 상태예요.", "invalid_status");
    }
    if (mode === "demo") {
      loadDemoState();
      const order = demoState.orders.find(function (o) { return o.id === orderId; });
      if (!order) throw new OrderError("주문을 찾을 수 없습니다.", "order_not_found");
      order.status = status;
      order.updated_at = new Date().toISOString();
      persistDemo();
      emitOrders();
      return;
    }
    if (!firebaseReady()) throw new OrderError("앱이 아직 준비되지 않았어요.", "not_ready");
    await fb.fs.updateDoc(fb.fs.doc(fb.db, "orders", orderId), {
      status: status,
      updated_at: fb.fs.serverTimestamp()
    });
  } catch (err) {
    throw normalizeStoreError(err);
  }
}

export async function deleteOrder(orderId) {
  try {
    if (!orderId) throw new OrderError("주문을 찾을 수 없습니다.", "order_not_found");
    if (mode === "demo") {
      loadDemoState();
      const before = demoState.orders.length;
      demoState.orders = demoState.orders.filter(function (o) { return o.id !== orderId; });
      if (demoState.orders.length === before) throw new OrderError("주문을 찾을 수 없습니다.", "order_not_found");
      persistDemo();
      emitOrders();
      return;
    }
    if (!firebaseReady()) throw new OrderError("앱이 아직 준비되지 않았어요.", "not_ready");
    await fb.fs.deleteDoc(fb.fs.doc(fb.db, "orders", orderId));
  } catch (err) {
    throw normalizeStoreError(err);
  }
}

/* ============================================================
   사장님: settings/shop 쓰기 (영업 상태 · 품절 · 가게 정보)
   문서 전체를 검증된 형태로 다시 씁니다 (firestore.rules 와 같은 필드 구성).
   ============================================================ */
function fullShopDoc(shop, updatedAt) {
  const clean = mapShopData(shop);
  return {
    shop_open: !!clean.shop_open,
    sold_out: clean.sold_out,
    bank_name: clean.bank_name,
    account_number: clean.account_number,
    account_holder: clean.account_holder,
    kakao_link: clean.kakao_link,
    notice: clean.notice,
    updated_at: updatedAt
  };
}

async function writeShop(patch) {
  try {
    if (mode === "demo") {
      loadDemoState();
      const merged = Object.assign(mapShopData(demoState.settings), patch);
      demoState.settings = mapShopData(merged);
      persistDemo();
      emitShop();
      return mapShopData(demoState.settings);
    }
    if (!firebaseReady()) throw new OrderError("앱이 아직 준비되지 않았어요.", "not_ready");
    const next = Object.assign(mapShopData(currentShop || DEFAULT_SETTINGS), patch);
    await fb.fs.setDoc(fb.fs.doc(fb.db, "settings", "shop"), fullShopDoc(next, fb.fs.serverTimestamp()));
    return mapShopData(next);
  } catch (err) {
    throw normalizeStoreError(err);
  }
}

export async function setShopOpen(open) {
  return writeShop({ shop_open: !!open });
}

export async function setSoldOut(itemId, soldOut) {
  if (!MENU_BY_ID[itemId]) throw new OrderError("알 수 없는 메뉴입니다.", "unknown_item");
  const base = mapShopData(currentShop || DEFAULT_SETTINGS);
  const set = new Set(base.sold_out);
  if (soldOut) set.add(itemId);
  else set.delete(itemId);
  return writeShop({ sold_out: Array.from(set) });
}

export async function saveSettings(partial) {
  try {
    const input = partial && typeof partial === "object" ? partial : {};
    const values = {};
    const labels = {
      bank_name: "입금 은행",
      account_number: "계좌번호",
      account_holder: "예금주",
      kakao_link: "카카오페이 송금 링크",
      notice: "가게 공지"
    };
    for (const key of Object.keys(SETTING_LIMITS)) {
      if (input[key] === undefined) continue;
      const value = cleanText(input[key], labels[key], SETTING_LIMITS[key], false);
      if (key === "kakao_link" && value && !/^https?:\/\/[^\s]+$/i.test(value)) {
        throw new OrderError("카카오페이 송금 링크는 http:// 또는 https:// 로 시작하는 주소만 입력할 수 있어요.", "invalid_url");
      }
      if (key === "account_number" && value && !/^[0-9A-Za-z가-힣\-\s]{2,40}$/.test(value)) {
        throw new OrderError("계좌번호는 숫자·하이픈으로 입력해 주세요.", "invalid_account");
      }
      values[key] = value;
    }
    if (Object.keys(values).length === 0) {
      throw new OrderError("저장할 설정 값이 없습니다.", "empty_settings");
    }
    return await writeShop(values);
  } catch (err) {
    throw normalizeStoreError(err);
  }
}

/* settings/shop 문서가 아직 없을 때 기본값으로 만들어 줍니다 (사장님 로그인 직후 1회). */
export async function ensureShopDoc() {
  try {
    if (mode === "demo") {
      loadDemoState();
      persistDemo();
      emitShop();
      return;
    }
    if (!firebaseReady()) return;
    await fb.fs.setDoc(
      fb.fs.doc(fb.db, "settings", "shop"),
      fullShopDoc(mapShopData(currentShop || DEFAULT_SETTINGS), fb.fs.serverTimestamp())
    );
  } catch (err) {
    throw normalizeStoreError(err);
  }
}

/* ============================================================
   사장님 인증 (Firebase Authentication 이메일/비밀번호)
   ============================================================ */
export function onAuthChange(cb) {
  if (firebaseReady()) {
    return fb.authFns.onAuthStateChanged(fb.auth, function (user) {
      cb(user ? { uid: user.uid, email: user.email || "", isDemo: false } : null);
    });
  }
  loadDemoState();
  const push = function () {
    const u = demoUser();
    cb(u ? Object.assign({}, u) : null);
  };
  demoAuthListeners.add(push);
  Promise.resolve().then(push);
  return function () { demoAuthListeners.delete(push); };
}

function authErrorMessage(err) {
  const code = String((err && err.code) || "");
  if (code.indexOf("invalid-email") >= 0) return "이메일 형식이 올바르지 않아요.";
  if (code.indexOf("user-not-found") >= 0 || code.indexOf("wrong-password") >= 0 || code.indexOf("invalid-credential") >= 0 || code.indexOf("invalid-login") >= 0) {
    return "이메일 또는 비밀번호가 올바르지 않아요.";
  }
  if (code.indexOf("too-many-requests") >= 0) return "로그인 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.";
  if (code.indexOf("network-request-failed") >= 0) return "네트워크 연결을 확인해 주세요.";
  if (code.indexOf("operation-not-allowed") >= 0) return "Firebase 콘솔에서 '이메일/비밀번호' 로그인을 사용 설정해 주세요.";
  if (code.indexOf("user-disabled") >= 0) return "사용 중지된 계정이에요.";
  if (code.indexOf("invalid-api-key") >= 0 || code.indexOf("api-key-not-valid") >= 0) return "Firebase 설정(apiKey)이 올바르지 않아요. js/firebase-config.js를 확인해 주세요.";
  return "로그인하지 못했어요. 잠시 후 다시 시도해 주세요.";
}

export async function signIn(email, password) {
  const mail = String(email == null ? "" : email).trim();
  const pass = String(password == null ? "" : password);
  if (!mail) throw new OrderError("이메일을 입력해 주세요.", "auth/missing-email");
  if (!pass) throw new OrderError("비밀번호를 입력해 주세요.", "auth/missing-password");

  if (mode === "demo") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      throw new OrderError("이메일 형식이 올바르지 않아요.", "auth/invalid-email");
    }
    if (pass.length < 4) {
      throw new OrderError("데모 모드에서는 비밀번호를 4자 이상 입력해 주세요.", "auth/weak-password");
    }
    const user = { uid: "demo-owner", email: mail, isDemo: true };
    try { localStorage.setItem(DEMO_AUTH_KEY, JSON.stringify(user)); } catch (err) { /* ignore */ }
    emitDemoAuth();
    return user;
  }

  if (!firebaseReady()) throw new OrderError("앱이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.", "not_ready");
  try {
    const cred = await fb.authFns.signInWithEmailAndPassword(fb.auth, mail, pass);
    return { uid: cred.user.uid, email: cred.user.email || mail, isDemo: false };
  } catch (err) {
    throw new OrderError(authErrorMessage(err), (err && err.code) || "auth/error");
  }
}

export async function signOutUser() {
  if (mode === "demo") {
    try { localStorage.removeItem(DEMO_AUTH_KEY); } catch (err) { /* ignore */ }
    emitDemoAuth();
    return;
  }
  if (!firebaseReady()) return;
  try {
    await fb.authFns.signOut(fb.auth);
  } catch (err) {
    throw new OrderError("로그아웃하지 못했어요. 다시 시도해 주세요.", "auth/sign-out-failed");
  }
}
