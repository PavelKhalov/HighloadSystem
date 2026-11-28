// Проверка rate limiter на ApiGateway (replenishRate=20, burstCapacity=40, ключ = пользователь).
// Один пользователь шлёт ~60 rps. Ожидаем: часть ответов 429, ни одного 5xx.
//   k6 run rate_limit.js
//   k6 run -e RPS=100 -e DURATION=30s rate_limit.js
import http from 'k6/http';
import { check } from 'k6';
import { Rate, Counter } from 'k6/metrics';
import { BASE, auth, register } from './lib.js';

const RPS = Number(__ENV.RPS || 60);
const DURATION = __ENV.DURATION || '20s';

const limited = new Rate('rate_limited');
const serverErrors = new Counter('server_errors_5xx');

export const options = {
  scenarios: {
    hammer: {
      executor: 'constant-arrival-rate',
      rate: RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 50,
      maxVUs: 200,
    },
  },
  thresholds: {
    rate_limited: ['rate>0'],         // лимитер вообще срабатывает
    server_errors_5xx: ['count==0'],  // и не роняет бэкенд
  },
};

export function setup() {
  const s = register('BUYER', 'rl');
  if (!s) throw new Error('не удалось зарегистрировать пользователя');
  return { token: s.token };
}

export default function (data) {
  const r = http.get(`${BASE}/api/cards/myCard`,
    auth(data.token, 'rl_probe', { responseCallback: http.expectedStatuses(200, 404, 429) }));
  limited.add(r.status === 429);
  if (r.status >= 500) serverErrors.add(1);
  check(r, { 'ответ 200/404/429': (x) => [200, 404, 429].includes(x.status) });
}
