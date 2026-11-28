// Нагрузка покупателя: заказ -> оплата (Order -> Payment -> Card) -> Kafka -> Redis -> чтение.
// Пока deposit в проекте не работает, баланс карт надо пополнять в обход API:
//   ./seed_balance.sh   (в соседнем терминале, на время теста)
//
//   k6 run buyer_flow.js
//   k6 run -e VUS=100 -e DURATION=5m -e LAG_SAMPLE=0.3 buyer_flow.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import { BASE, TOKEN_TTL_MS, auth, postJson, register, cardNumber, rnd } from './lib.js';

const VUS = Number(__ENV.VUS || 50);
const DURATION = __ENV.DURATION || '3m';
const LAG_SAMPLE = Number(__ENV.LAG_SAMPLE || 0.2); // доля заказов, для которых меряем лаг Kafka -> Redis
const FUND_WAIT = Number(__ENV.FUND_WAIT || 30);    // сколько секунд ждать пополнения карты

const orderLag = new Trend('order_cache_lag_ms', true);
const orderActive = new Rate('order_active');
const lagTimeouts = new Counter('order_cache_lag_timeouts');

export const options = {
  scenarios: {
    buyers: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: VUS },
        { duration: DURATION, target: VUS },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    'http_req_duration{name:orders_create}': ['p(95)<1000'],
    'http_req_duration{name:orders_get_poll}': ['p(95)<300'],
    order_active: ['rate>0.95'],               // упадёт, если карты не пополнены -> заказы CANCELED
    order_cache_lag_ms: ['p(95)<3000'],
    order_cache_lag_timeouts: ['count==0'],
  },
};

let session = null; // у каждого VU свой экземпляр модуля -> своя сессия

function ensureSession() {
  if (session && Date.now() - session.at < TOKEN_TTL_MS) return session;

  const s = register('BUYER', 'buyer');
  if (!s) return null;

  const card = postJson(`${BASE}/api/cards/create`, { cardNumber: cardNumber(), startedBalance: 1000 },
    auth(s.token, 'cards_create'));
  check(card, { 'card created 201': (r) => r.status === 201 });

  // Известный баг: DepositRequest с @NotBlank на BigDecimal -> 500. Пробуем, но не считаем сбоем теста.
  postJson(`${BASE}/api/cards`, { amount: 100000 },
    auth(s.token, 'cards_deposit', { responseCallback: http.expectedStatuses(202, 500) }));

  let funded = false;
  for (let i = 0; i < FUND_WAIT; i++) {
    const r = http.get(`${BASE}/api/cards/myCard`, auth(s.token, 'cards_my'));
    if (r.status === 200 && Number(r.json('balance')) >= 1000) { funded = true; break; }
    sleep(1);
  }
  if (!funded) console.warn(`VU ${__VU}: карта не пополнена за ${FUND_WAIT}с — запусти seed_balance.sh, иначе заказы будут CANCELED`);

  session = s;
  return s;
}

function pollOrder(token, orderId) {
  const start = Date.now();
  while (Date.now() - start < 10000) {
    const r = http.get(`${BASE}/api/orders/${orderId}`,
      auth(token, 'orders_get_poll', { responseCallback: http.expectedStatuses(200, 404) }));
    if (r.status === 200) { orderLag.add(Date.now() - start); return; }
    sleep(0.2);
  }
  lagTimeouts.add(1);
}

export default function () {
  const s = ensureSession();
  if (!s) { sleep(1); return; }

  const basket = Array.from({ length: rnd(1, 3) }, () => ({ productId: rnd(1, 20), quantity: rnd(1, 3) }));
  const price = rnd(1000, 10000) / 100;

  const res = postJson(`${BASE}/api/orders`, { basket, price }, auth(s.token, 'orders_create'));
  if (check(res, { 'order created 201': (r) => r.status === 201 })) {
    const o = res.json();
    const active = o.status === 'ACTIVE';
    orderActive.add(active);
    if (active && Math.random() < LAG_SAMPLE) pollOrder(s.token, o.orderId);
  }

  if (Math.random() < 0.3) {
    http.get(`${BASE}/api/orders`, auth(s.token, 'orders_list', { responseCallback: http.expectedStatuses(200, 204) }));
  }
  if (Math.random() < 0.2) {
    http.get(`${BASE}/api/cards/myCard`, auth(s.token, 'cards_my'));
  }
  sleep(0.5 + Math.random());
}
