// Нагрузка продавца: чтение каталога (CatalogQueries) и аналитики (Analytics).
//   k6 run seller_flow.js
//   k6 run -e VUS=30 -e DURATION=3m seller_flow.js
// Запись в каталог включается флагом -e CATALOG_WRITE=1 (см. README: в архиве нет контроллера CatalogCommands).
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE, TOKEN_TTL_MS, auth, postJson, register, rnd } from './lib.js';

const VUS = Number(__ENV.VUS || 20);
const DURATION = __ENV.DURATION || '3m';
const WRITE = __ENV.CATALOG_WRITE === '1';

export const options = {
  scenarios: {
    sellers: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: VUS },
        { duration: DURATION, target: VUS },
        { duration: '20s', target: 0 },
      ],
      gracefulRampDown: '20s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    'http_req_duration{name:catalog_list}': ['p(95)<500'],
    'http_req_duration{name:catalog_get}': ['p(95)<300'],
    'http_req_duration{name:analytics_monthly}': ['p(95)<1500'], // отчёт грузит все строки за 30 дней в память
  },
};

let session = null;
const ok404 = http.expectedStatuses(200, 404); // пустой каталог -> 404, это штатно

export default function () {
  if (!session || Date.now() - session.at > TOKEN_TTL_MS) {
    session = register('SELLER', 'seller');
    if (!session) { sleep(1); return; }
  }
  const t = session.token;

  if (WRITE) {
    const r = postJson(`${BASE}/api/catalog`,
      { title: `item-${__VU}-${__ITER}`, priceOneProduct: rnd(100, 99999) / 100, quantity: rnd(1, 100) },
      auth(t, 'catalog_create'));
    check(r, { 'product created 201': (x) => x.status === 201 });
  }

  const list = http.get(`${BASE}/api/catalog`, auth(t, 'catalog_list', { responseCallback: ok404 }));
  check(list, { 'catalog list 200/404': (r) => r.status === 200 || r.status === 404 });

  const one = http.get(`${BASE}/api/catalog/${rnd(1, 50)}`, auth(t, 'catalog_get', { responseCallback: ok404 }));
  check(one, { 'catalog get 200/404': (r) => r.status === 200 || r.status === 404 });

  if (Math.random() < 0.3) {
    const an = http.get(`${BASE}/api/analytics/report/monthly`, auth(t, 'analytics_monthly'));
    check(an, { 'analytics 200': (r) => r.status === 200 });
  }
  sleep(0.5 + Math.random());
}
