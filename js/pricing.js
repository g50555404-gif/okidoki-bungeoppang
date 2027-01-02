/* ============================================================
   오키도키 붕어빵 — 메뉴 · 가격 계산 규칙 (손님 / 테이블오더 / 사장님 공용)

   확정 메뉴 7종
   - 팥·슈크림 붕어빵(섞어 담기): 합쳐서 3개당 2,000원 (3의 배수만 주문 가능)
   - 피자 붕어빵: 1개 2,000원 / 3개 5,000원 자동 할인
   - 누텔라 초코 붕어빵: 1개 2,000원
   - 김치 붕어빵: 2개 1세트 3,000원 (수량 단위 = 세트)
   - 애플시나몬호떡: 1개 3,000원
   - 쫀득한 찹쌀꿀호떡: 1개 2,000원
   (오뎅·군고구마·군밤 없음 · 현금/계좌이체만 가능, 카드 결제 불가)
   ============================================================ */

export const MENU_ITEMS = [
  { id: "redbean", name: "팥 붕어빵", group: "mix", groupLabel: "팥·슈크림 섞어 담기", price: 2000, unitLabel: "3개 2,000원", pieces: 1 },
  { id: "cream", name: "슈크림 붕어빵", group: "mix", groupLabel: "팥·슈크림 섞어 담기", price: 2000, unitLabel: "3개 2,000원", pieces: 1 },
  { id: "pizza", name: "피자 붕어빵", group: "bung", groupLabel: "특별한 붕어빵", price: 2000, unitLabel: "1개", bundleQty: 3, bundlePrice: 5000, pieces: 1 },
  { id: "nutella", name: "누텔라 초코 붕어빵", group: "bung", groupLabel: "특별한 붕어빵", price: 2000, unitLabel: "1개", pieces: 1 },
  { id: "kimchi", name: "김치 붕어빵", group: "bung", groupLabel: "특별한 붕어빵", price: 3000, unitLabel: "2개 1세트", pieces: 2 },
  { id: "apple_hotteok", name: "애플시나몬호떡", group: "snack", groupLabel: "호떡", price: 3000, unitLabel: "1개", pieces: 1 },
  { id: "honey_hotteok", name: "쫀득한 찹쌀꿀호떡", group: "snack", groupLabel: "호떡", price: 2000, unitLabel: "1개", pieces: 1 }
];

export const MENU_BY_ID = {};
for (const item of MENU_ITEMS) MENU_BY_ID[item.id] = item;
export const MENU_IDS = MENU_ITEMS.map(function (m) { return m.id; });

export const MIX_IDS = ["redbean", "cream"];
export const MIX_UNIT_QTY = 3;
export const MIX_UNIT_PRICE = 2000;
export const MAX_QTY_PER_ITEM = 50;
export const MAX_ITEMS_PER_ORDER = 100;

/* 결제 방법 — 카드 결제는 지원하지 않습니다. */
export const PAYMENT_CASH_CUSTOMER = "현금 (현장 결제)";
export const PAYMENT_CASH_TABLEORDER = "현금";
export const PAYMENT_TRANSFER = "계좌이체";
export const ALLOWED_PAYMENTS = [PAYMENT_CASH_CUSTOMER, PAYMENT_CASH_TABLEORDER, PAYMENT_TRANSFER];

/* 가게 정보 기본값 (실운영 계좌 — 사장님 화면 '가게 정보 · 공지 설정'에서 언제든 수정 가능) */
export const DEFAULT_SETTINGS = {
  shop_open: true,
  sold_out: [],
  bank_name: "토스뱅크",
  account_number: "1000-3501-5328",
  account_holder: "채옥희",
  kakao_link: "https://qr.kakaopay.com/Ej7tGNJcx",
  notice: ""
};

export const SETTING_LIMITS = {
  bank_name: 30,
  account_number: 40,
  account_holder: 20,
  kakao_link: 300,
  notice: 200
};

export class OrderError extends Error {
  constructor(message, code, extra) {
    super(message);
    this.name = "OrderError";
    this.code = code || "invalid_order";
    if (extra && typeof extra === "object") Object.assign(this, extra);
  }
}

export function formatWon(n) {
  return Number(n || 0).toLocaleString("ko-KR") + "원";
}

/* ---------- 한국 시간(KST, UTC+9) 기준 날짜/시각 ---------- */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function kstDayString(date) {
  const base = date instanceof Date ? date : new Date();
  const d = new Date(base.getTime() + KST_OFFSET_MS);
  return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
}

export function kstTimeLabel(date) {
  const base = date instanceof Date ? date : new Date();
  const d = new Date(base.getTime() + KST_OFFSET_MS);
  return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0");
}

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];

/* '2027-01-02 (토)' 처럼 요일을 붙인 한국 날짜 라벨 (사장님 화면 상단 표시용) */
export function kstDayLabel(date) {
  const day = kstDayString(date);
  const parts = day.split("-");
  const weekday = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))).getUTCDay();
  return day + " (" + WEEKDAYS_KO[weekday] + ")";
}

/* ---------- 주문 날짜(KST) 판별 ----------
   주문 문서의 day(YYYY-MM-DD)를 우선 사용하고, day가 비어 있는 예전 문서는
   created_at(ISO 문자열/Date)을 KST 날짜로 바꿔서 판별합니다. */
export function orderDayKey(order) {
  if (!order || typeof order !== "object") return "";
  const day = typeof order.day === "string" ? order.day.trim() : "";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)) return day;
  if (order.created_at) {
    const dt = new Date(order.created_at);
    if (!isNaN(dt.getTime())) return kstDayString(dt);
  }
  return "";
}

export function isOrderOnDay(order, day) {
  return typeof day === "string" && day !== "" && orderDayKey(order) === day;
}

/* ---------- 팥·슈크림 섞어 담기 계산 ---------- */
export function calcMix(qtyMap) {
  const source = qtyMap || {};
  const redbean = Math.max(0, Number(source.redbean) || 0);
  const cream = Math.max(0, Number(source.cream) || 0);
  const total = redbean + cream;
  const rem = total % MIX_UNIT_QTY;
  const sets = Math.floor(total / MIX_UNIT_QTY);
  return {
    redbean: redbean,
    cream: cream,
    total: total,
    rem: rem,
    need: rem === 0 ? 0 : MIX_UNIT_QTY - rem,
    sets: sets,
    price: sets * MIX_UNIT_PRICE,
    valid: total === 0 || rem === 0
  };
}

/* ---------- 낱개 메뉴 1종 계산 (피자 3개 세트 자동 할인 포함) ---------- */
export function calcItemPrice(item, qty) {
  const q = Math.max(0, Number(qty) || 0);
  if (q === 0) return { raw: 0, final: 0, discount: 0 };
  const raw = q * item.price;
  if (item.bundleQty && item.bundlePrice) {
    const bundles = Math.floor(q / item.bundleQty);
    const rest = q % item.bundleQty;
    const final = bundles * item.bundlePrice + rest * item.price;
    return { raw: raw, final: final, discount: raw - final };
  }
  return { raw: raw, final: raw, discount: 0 };
}

function isStrictInt(value) {
  return typeof value === "number" && Number.isInteger(value);
}

/* ---------- 주문 항목 검증 + 가격 계산 ----------
   rawItems: [{ id, qty }, ...]  (사장님 화면·주문 문서에 저장되는 lines 와 같은 형식)
   반환: { lines, qtyMap, totalPrice, discountTotal } */
export function priceOrderItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new OrderError("주문할 메뉴가 없습니다.", "empty_items");
  }
  if (rawItems.length > MENU_ITEMS.length * 2) {
    throw new OrderError("주문 항목이 너무 많습니다.", "too_many_items");
  }

  const qtyMap = {};
  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") {
      throw new OrderError("주문 항목 형식이 올바르지 않습니다.", "invalid_items");
    }
    const id = entry.id;
    const qty = entry.qty;
    if (typeof id !== "string" || !MENU_BY_ID[id]) {
      throw new OrderError("알 수 없는 메뉴가 포함되어 있습니다.", "unknown_item");
    }
    const meta = MENU_BY_ID[id];
    if (!isStrictInt(qty) || qty < 0 || qty > MAX_QTY_PER_ITEM) {
      throw new OrderError("'" + meta.name + "' 수량이 올바르지 않습니다. (0~" + MAX_QTY_PER_ITEM + ")", "invalid_qty");
    }
    if (Object.prototype.hasOwnProperty.call(qtyMap, id)) {
      throw new OrderError("'" + meta.name + "' 메뉴가 중복되었습니다.", "duplicate_item");
    }
    qtyMap[id] = qty;
  }

  for (const key of Object.keys(qtyMap)) {
    if (qtyMap[key] <= 0) delete qtyMap[key];
  }
  const totalQty = Object.values(qtyMap).reduce(function (sum, n) { return sum + n; }, 0);
  if (totalQty === 0) {
    throw new OrderError("주문할 메뉴가 없습니다.", "empty_items");
  }
  if (totalQty > MAX_ITEMS_PER_ORDER) {
    throw new OrderError("한 번에 " + MAX_ITEMS_PER_ORDER + "개까지만 주문할 수 있습니다.", "too_many_items");
  }

  const lines = [];
  let totalPrice = 0;
  let discountTotal = 0;

  // 1) 팥·슈크림 섞어 담기 — 합쳐서 3의 배수, 3개당 2,000원
  const mix = calcMix(qtyMap);
  if (mix.total > 0) {
    if (!mix.valid) {
      throw new OrderError(
        "팥·슈크림 붕어빵은 합쳐서 3개 단위로 주문해 주세요. 지금 " + mix.total + "개라 " + mix.need + "개 더 필요해요.",
        "mix_not_multiple_of_3",
        { needed: mix.need, mixTotal: mix.total }
      );
    }
    const parts = [];
    if (mix.redbean > 0) parts.push("팥 " + mix.redbean);
    if (mix.cream > 0) parts.push("슈크림 " + mix.cream);
    const detail = parts.join(" + ");
    lines.push({
      key: "mix",
      label: "팥·슈크림 붕어빵 (" + detail + ")",
      name: "팥·슈크림 붕어빵",
      detail: detail,
      qty: mix.total,
      qty_text: mix.total + "개 (" + mix.sets + "세트)",
      raw: mix.price,
      final: mix.price,
      discount: 0
    });
    totalPrice += mix.price;
  }

  // 2) 낱개 메뉴 (피자 3개 세트 자동 할인 포함)
  for (const item of MENU_ITEMS) {
    if (item.group === "mix") continue;
    const qty = qtyMap[item.id] || 0;
    if (qty <= 0) continue;
    const price = calcItemPrice(item, qty);
    const qtyText = item.id === "kimchi"
      ? qty + "세트 (" + (qty * item.pieces) + "개)"
      : qty + "개";
    lines.push({
      key: item.id,
      label: item.name,
      name: item.name,
      detail: "",
      qty: qty,
      qty_text: qtyText,
      raw: price.raw,
      final: price.final,
      discount: price.discount
    });
    totalPrice += price.final;
    discountTotal += price.discount;
  }

  return { lines: lines, qtyMap: qtyMap, totalPrice: totalPrice, discountTotal: discountTotal };
}

/* 주문에 저장할 items 배열을 [{id, qty}] 형태로 만들 때 사용 */
export function qtyMapToItems(qtyMap) {
  const items = [];
  for (const id of MENU_IDS) {
    const qty = qtyMap && qtyMap[id];
    if (Number(qty) > 0) items.push({ id: id, qty: Number(qty) });
  }
  return items;
}
