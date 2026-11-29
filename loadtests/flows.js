// Итерации покупателя и продавца. Используются в buyer_flow.js, seller_flow.js и mixed_load.js.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import {
  BASE, TOKEN_TTL_MS, auth, postJson, register, registerPool, cardNumber, rnd, safeJson, collectIds,
} from './lib.js';

// ---------- параметры (через -e) ----------
const THINK = Number(__ENV.THINK || 1);               // множитель паузы между итерациями (0.1 = в 10 раз чаще)
const LAG_SAMPLE = Number(__ENV.LAG_SAMPLE || 0.2);   // доля операций, для которых меряем лаг Kafka -> чтение
const LAG_POLL = Number(__ENV.LAG_POLL || 0.05);      // шаг опроса при замере лага, сек
const LAG_MAX_MS = 10000;
const DEPOSIT = Number(__ENV.DEPOSIT || 100000);      // пополнение карты покупателя
const WRITE = (__ENV.CATALOG_WRITE === undefined ? '1' : __ENV.CATALOG_WRITE) === '1';
const WRITE_RATIO = Number(__ENV.WRITE_RATIO || 0.2); // доля итераций продавца с созданием товара
const SEED_PRODUCTS = Number(__ENV.SEED_PRODUCTS || 3);

// ---------- метрики ----------
const orderLag = new Trend('order_cache_lag_ms', true);
const orderActive = new Rate('order_active');
const orderLagTimeouts = new Counter('order_cache_lag_timeouts');
const catalogLag = new Trend('catalog_visible_lag_ms', true);
const catalogLagTimeouts = new Counter('catalog_visible_lag_timeouts');

// ---------- пороги ----------
export const buyerThresholds = {
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
  'http_req_duration{name:orders_create}': ['p(95)<1000'],
  order_active: ['rate>0.95'],
};
if (LAG_SAMPLE > 0) {
  buyerThresholds['http_req_duration{name:orders_get_poll}'] = ['p(95)<300'];
  buyerThresholds.order_cache_lag_ms = ['p(95)<3000'];
  buyerThresholds.order_cache_lag_timeouts = ['count==0'];
}

export const sellerThresholds = {
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
  'http_req_duration{name:catalog_list}': ['p(95)<800'],
  'http_req_duration{name:catalog_get}': ['p(95)<500'],
  'http_req_duration{name:analytics_monthly}': ['p(95)<1500'],
};
if (WRITE) {
  sellerThresholds['http_req_duration{name:catalog_create}'] = ['p(95)<1000'];
  if (LAG_SAMPLE > 0) {
    sellerThresholds.catalog_visible_lag_ms = ['p(95)<3000'];
    sellerThresholds.catalog_visible_lag_timeouts = ['count==0'];
  }
}

// ---------- общее: ждём, пока данные станут видны на read-стороне ----------
function waitVisible(url, token, name, trend, timeouts) {
  const start = Date.now();
  while (Date.now() - start < LAG_MAX_MS) {
    const r = http.get(url, auth(token, name, { responseCallback: http.expectedStatuses(200, 404) }));
    if (r.status === 200) { trend.add(Date.now() - start); return true; }
    sleep(LAG_POLL);
  }
  timeouts.add(1);
  return false;
}

// ================= ПОКУПАТЕЛЬ =================
let buyer = null; // у каждого VU свой экземпляр модуля -> своя сессия

function ensureBuyer() {
  if (buyer && Date.now() - buyer.at < TOKEN_TTL_MS) return buyer;
  const s = register('BUYER', 'buyer');
  if (!s) return null;

  const card = postJson(`${BASE}/api/cards/create`, { cardNumber: cardNumber(), startedBalance: 1000 },
    auth(s.token, 'cards_create'));
  check(card, { 'card created 201': (r) => r.status === 201 });

  const dep = postJson(`${BASE}/api/cards`, { amount: DEPOSIT }, auth(s.token, 'cards_deposit'));
  check(dep, { 'deposit 202': (r) => r.status === 202 });

  buyer = s;
  return s;
}

export function buyerIteration() {
  const s = ensureBuyer();
  if (!s) { sleep(1); return; }

  const basket = Array.from({ length: rnd(1, 3) }, () => ({ productId: rnd(1, 20), quantity: rnd(1, 3) }));
  const price = rnd(1000, 10000) / 100;

  const res = postJson(`${BASE}/api/orders`, { basket, price }, auth(s.token, 'orders_create'));
  if (check(res, { 'order created 201': (r) => r.status === 201 })) {
    const o = res.json();
    const active = o.status === 'ACTIVE';
    orderActive.add(active);
    if (active && Math.random() < LAG_SAMPLE) {
      waitVisible(`${BASE}/api/orders/${o.orderId}`, s.token, 'orders_get_poll', orderLag, orderLagTimeouts);
    }
  }

  if (Math.random() < 0.3) {
    const l = http.get(`${BASE}/api/orders`, auth(s.token, 'orders_list', { responseCallback: http.expectedStatuses(200, 204) }));
    check(l, { 'orders list 200/204': (r) => r.status === 200 || r.status === 204 });
  }
  if (Math.random() < 0.2) {
    const c = http.get(`${BASE}/api/cards/myCard`, auth(s.token, 'cards_my'));
    check(c, { 'myCard 200': (r) => r.status === 200 });
  }
  sleep((0.5 + Math.random()) * THINK);
}

// ================= ПРОДАВЕЦ =================
// setup(): пул продавцов, чтобы регистрация (BCrypt + лимитер по IP) не попадала в замеры.
// Один токен делят несколько VU, поэтому по умолчанию пул = VUS/4 (иначе упрёмся в лимит 20 rps на пользователя).
export function sellerSetup(vus) {
  const poolSize = Number(__ENV.POOL || Math.min(Math.ceil(vus / 4), 250));
  const sellers = registerPool(poolSize, 'SELLER', 'seller', 0.1);
  if (sellers.length === 0) throw new Error('не удалось создать ни одного продавца');

  if (WRITE) {
    sellers.forEach((s) => {
      for (let i = 0; i < SEED_PRODUCTS; i++) {
        postJson(`${BASE}/api/catalog`,
          { title: `seed-${i}`, priceOneProduct: rnd(100, 99999) / 100, quantity: rnd(1, 100) },
          auth(s.token, 'catalog_seed'));
      }
    });
  }
  return { tokens: sellers.map((s) => s.token), at: Date.now() };
}

let ownSeller = null;
let knownIds = [];
const ok404 = http.expectedStatuses(200, 404);

function sellerToken(data) {
  if (Date.now() - data.at < TOKEN_TTL_MS) return data.tokens[(__VU - 1) % data.tokens.length];
  // токены из setup протухли (тест длиннее ~12 мин) -> своя регистрация
  if (!ownSeller || Date.now() - ownSeller.at > TOKEN_TTL_MS) ownSeller = register('SELLER', 'seller');
  return ownSeller ? ownSeller.token : null;
}

export function sellerIteration(data) {
  const t = sellerToken(data);
  if (!t) { sleep(1); return; }

  if (WRITE && Math.random() < WRITE_RATIO) {
    const r = postJson(`${BASE}/api/catalog`,
      { title: `item-${__VU}-${__ITER}`, priceOneProduct: rnd(100, 99999) / 100, quantity: rnd(1, 100) },
      auth(t, 'catalog_create'));
    if (check(r, { 'product created 201': (x) => x.status === 201 }) && Math.random() < LAG_SAMPLE) {
      const ids = collectIds(safeJson(r));
      if (ids.length) {
        waitVisible(`${BASE}/api/catalog/${ids[0]}`, t, 'catalog_get_poll', catalogLag, catalogLagTimeouts);
      }
    }
  }

  const list = http.get(`${BASE}/api/catalog`, auth(t, 'catalog_list', { responseCallback: ok404 }));
  check(list, { 'catalog list 200/404': (r) => r.status === 200 || r.status === 404 });
  // ответ списка растёт (пагинации нет) -> разбираем JSON редко, чтобы не грузить сам k6
  if (list.status === 200 && (knownIds.length === 0 || Math.random() < 0.02)) {
    knownIds = collectIds(safeJson(list)).slice(0, 50);
  }

  const id = knownIds.length ? knownIds[rnd(0, knownIds.length - 1)] : rnd(1, 50);
  const one = http.get(`${BASE}/api/catalog/${id}`, auth(t, 'catalog_get', { responseCallback: ok404 }));
  check(one, { 'catalog get 200/404': (r) => r.status === 200 || r.status === 404 });

  if (Math.random() < 0.3) {
    const an = http.get(`${BASE}/api/analytics/report/monthly`, auth(t, 'analytics_monthly'));
    check(an, { 'analytics 200': (r) => r.status === 200 });
  }
  sleep((0.5 + Math.random()) * THINK);
}
