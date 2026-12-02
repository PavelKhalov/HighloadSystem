// Функциональная проверка: отчёт аналитики считается по КОНКРЕТНОМУ продавцу.
//   k6 run analytics_check.js
// Сценарий: продавец A создаёт товар, покупатель заказывает 3 штуки, затем
//   отчёт A должен показать 1 заказ / 3 шт. / 3 * цена, а отчёт B (другой продавец) — нули.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE, auth, postJson, register, cardNumber, collectIds, safeJson } from './lib.js';

export const options = { vus: 1, iterations: 1 };

const any = http.expectedStatuses({ min: 200, max: 599 });
const PRICE = 10.5;
const QTY = 3;

function report(token, name) {
    const r = http.get(`${BASE}/api/analytics/report/monthly`, auth(token, name, { responseCallback: any }));
    return { status: r.status, body: safeJson(r) };
}

export default function () {
    const sellerA = register('SELLER', 'sa');
    const sellerB = register('SELLER', 'sb');
    const buyer = register('BUYER', 'by');
    if (!sellerA || !sellerB || !buyer) return;

    // отчёты до заказа: у новых продавцов всё по нулям
    const beforeA = report(sellerA.token, 'report_a_before');
    check(beforeA, { 'отчёт A до заказа = 200 и 0 заказов': (r) => r.status === 200 && r.body.orderCount === 0 });

    // товар продавца A
    const created = postJson(`${BASE}/api/catalog`, { title: 'analytics-check', priceOneProduct: PRICE, quantity: 100 },
        auth(sellerA.token, 'catalog_create', { responseCallback: any }));
    check(created, { 'товар создан 201': (r) => r.status === 201 });
    sleep(3); // Kafka -> CatalogQueries и Analytics

    const list = http.get(`${BASE}/api/catalog`, auth(sellerA.token, 'catalog_list', { responseCallback: any }));
    const ids = collectIds(safeJson(list));
    if (!check(ids, { 'товар виден в каталоге продавца A': (x) => x.length > 0 })) return;
    const productId = ids[0];

    // покупатель: карта, деньги, заказ на 3 штуки товара продавца A
    postJson(`${BASE}/api/cards/create`, { cardNumber: cardNumber(), startedBalance: 1000 }, auth(buyer.token, 'cards_create'));
    postJson(`${BASE}/api/cards`, { amount: 1000 }, auth(buyer.token, 'cards_deposit'));
    const order = postJson(`${BASE}/api/orders`,
        { basket: [{ productId, quantity: QTY }], price: PRICE * QTY },
        auth(buyer.token, 'orders_create', { responseCallback: any }));
    check(order, { 'заказ создан 201': (r) => r.status === 201 });
    sleep(3);

    const a = report(sellerA.token, 'report_a_after');
    const b = report(sellerB.token, 'report_b_after');
    console.log(`отчёт A: ${JSON.stringify(a.body)}`);
    console.log(`отчёт B: ${JSON.stringify(b.body)}`);

    check(a, {
        'отчёт A = 200': (r) => r.status === 200,
        'A: orderCount = 1': (r) => r.body && r.body.orderCount === 1,
        [`A: itemCount = ${QTY}`]: (r) => r.body && r.body.itemCount === QTY,
        [`A: выручка = ${PRICE * QTY}`]: (r) => r.body && Math.abs(Number(r.body.totalRevenue) - PRICE * QTY) < 0.001,
    });
    check(b, {
        'отчёт B = 200': (r) => r.status === 200,
        'B (другой продавец): 0 заказов, 0 шт., 0 выручки': (r) =>
            r.body && r.body.orderCount === 0 && r.body.itemCount === 0 && Number(r.body.totalRevenue) === 0,
    });
}