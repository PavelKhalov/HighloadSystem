// Быстрая проверка всех маршрутов ПЕРЕД нагрузкой. Один прогон, одна итерация.
//   k6 run smoke.js
// Падающие проверки = известные проблемы проекта или неподнятые сервисы.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE, auth, postJson, register, cardNumber } from './lib.js';

export const options = { vus: 1, iterations: 1 };

const any = http.expectedStatuses({ min: 200, max: 599 }); // смотрим статусы сами через check

export default function () {
  const buyer = register('BUYER', 'smokeb');
  const seller = register('SELLER', 'smokes');
  if (!buyer || !seller) return;

  // --- Auth ---
  const login = postJson(`${BASE}/api/auth/login`, { username: buyer.username, password: buyer.password },
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'auth_login' }, responseCallback: any });
  check(login, { 'login после register = 200': (r) => r.status === 200 });

  // --- Buyer: карта ---
  const card = postJson(`${BASE}/api/cards/create`, { cardNumber: cardNumber(), startedBalance: 1000 },
    auth(buyer.token, 'cards_create', { responseCallback: any }));
  check(card, { 'POST /api/cards/create = 201': (r) => r.status === 201 });

  const my = http.get(`${BASE}/api/cards/myCard`, auth(buyer.token, 'cards_my', { responseCallback: any }));
  check(my, { 'GET /api/cards/myCard = 200': (r) => r.status === 200 });
  console.log(`баланс после создания карты: ${my.status === 200 ? my.json('balance') : 'n/a'} (startedBalance=1000 отправлялся)`);

  const dep = postJson(`${BASE}/api/cards`, { amount: 500 }, auth(buyer.token, 'cards_deposit', { responseCallback: any }));
  check(dep, { 'POST /api/cards (deposit) = 202': (r) => r.status === 202 });

  // --- Buyer: заказ ---
  const ord = postJson(`${BASE}/api/orders`, { basket: [{ productId: 1, quantity: 2 }], price: 50.0 },
    auth(buyer.token, 'orders_create', { responseCallback: any }));
  check(ord, { 'POST /api/orders = 201': (r) => r.status === 201 });
  if (ord.status === 201) {
    const status = ord.json('status');
    console.log(`статус заказа: ${status} (CANCELED = на карте не хватило денег)`);
    sleep(2); // даём Kafka доставить событие в Redis
    const get = http.get(`${BASE}/api/orders/${ord.json('orderId')}`, auth(buyer.token, 'orders_get', { responseCallback: any }));
    check(get, { 'GET /api/orders/{id} = 200 (нужен ACTIVE заказ)': (r) => r.status === 200 });
  }
  const list = http.get(`${BASE}/api/orders`, auth(buyer.token, 'orders_list', { responseCallback: any }));
  check(list, { 'GET /api/orders = 200/204': (r) => r.status === 200 || r.status === 204 });

  // --- Роли / безопасность ---
  const b1 = http.get(`${BASE}/api/catalog`, auth(buyer.token, 'sec_buyer_catalog', { responseCallback: any }));
  check(b1, { 'BUYER -> /api/catalog = 403': (r) => r.status === 403 });
  const b2 = http.get(`${BASE}/api/analytics/report/monthly`, auth(buyer.token, 'sec_buyer_analytics', { responseCallback: any }));
  check(b2, { 'BUYER -> /api/analytics = 403': (r) => r.status === 403 });
  const anon = http.get(`${BASE}/api/orders`, { tags: { name: 'sec_anon' }, responseCallback: any });
  check(anon, { 'без токена = 401': (r) => r.status === 401 });

  // --- Seller ---
  const cat = http.get(`${BASE}/api/catalog`, auth(seller.token, 'catalog_list', { responseCallback: any }));
  check(cat, { 'SELLER GET /api/catalog = 200/404(пусто)': (r) => r.status === 200 || r.status === 404 });
  const an = http.get(`${BASE}/api/analytics/report/monthly`, auth(seller.token, 'analytics', { responseCallback: any }));
  check(an, { 'SELLER GET /api/analytics/report/monthly = 200': (r) => r.status === 200 });
  const prod = postJson(`${BASE}/api/catalog`, { title: 'smoke', priceOneProduct: 10.5, quantity: 5 },
    auth(seller.token, 'catalog_create', { responseCallback: any }));
  check(prod, { 'SELLER POST /api/catalog = 201': (r) => r.status === 201 });
  if (prod.status === 201) {
    sleep(2); // Kafka -> CatalogQueries
    const after = http.get(`${BASE}/api/catalog`, auth(seller.token, 'catalog_list_after', { responseCallback: any }));
    check(after, { 'SELLER GET /api/catalog = 200 после создания товара': (r) => r.status === 200 });
  }
}
