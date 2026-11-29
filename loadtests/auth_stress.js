// Нагрузка на Auth: регистрация (BCrypt + лимитер по IP) или логин. Каждая скорость идёт отдельным этапом,
// и в сводке для каждого этапа выводятся свои цифры (теги stage:r5, stage:r10, ...).
//   k6 run auth_stress.js                                  # регистрация: 5, 10, 15, 20, 30 запросов/с по 30 с
//   k6 run -e MODE=login auth_stress.js                    # логин зарегистрированных пользователей
//   k6 run -e RATES=5,10,20,40 -e STAGE_SEC=20 auth_stress.js
// ВАЖНО: без токена шлюз лимитирует по IP (20 rps, burst 40). Выше ~20 rps ждите 429 — это лимитер, а не Auth.
import http from 'k6/http';
import { sleep } from 'k6';
import { Rate, Counter } from 'k6/metrics';
import { BASE, JSON_HEADERS, registerPool, rid, rnd } from './lib.js';

const MODE = __ENV.MODE || 'register';
const RATES = (__ENV.RATES || '5,10,15,20,30').split(',').map(Number);
const STAGE_SEC = Number(__ENV.STAGE_SEC || 30);
const USERS = Number(__ENV.USERS || 30);

const authOk = new Rate('auth_ok');
const authLimited = new Rate('auth_limited');
const authTimeouts = new Counter('auth_timeouts');
const auth5xx = new Counter('auth_5xx');

const scenarios = {};
const thresholds = { auth_5xx: ['count==0'] };
RATES.forEach((r, i) => {
  const name = `r${r}`;
  scenarios[name] = {
    executor: 'constant-arrival-rate',
    rate: r,
    timeUnit: '1s',
    duration: `${STAGE_SEC}s`,
    startTime: `${i * (STAGE_SEC + 5)}s`,
    preAllocatedVUs: 50,
    maxVUs: 400,
    tags: { stage: name },
  };
  // «пустые» пороги нужны, чтобы k6 показал отдельную строку по каждому этапу
  thresholds[`http_req_duration{stage:${name}}`] = ['max>=0'];
  thresholds[`auth_ok{stage:${name}}`] = ['rate>=0'];
  thresholds[`auth_limited{stage:${name}}`] = ['rate>=0'];
});

export const options = { setupTimeout: '300s', scenarios, thresholds };

export function setup() {
  if (MODE !== 'login') return {};
  return { users: registerPool(USERS, 'BUYER', 'login', 0.1) };
}

export default function (data) {
  let res;
  let okStatus;
  if (MODE === 'login') {
    const u = data.users[rnd(0, data.users.length - 1)];
    res = http.post(`${BASE}/api/auth/login`, JSON.stringify({ username: u.username, password: u.password }), {
      headers: JSON_HEADERS, timeout: '10s', tags: { name: 'auth_login' },
      responseCallback: http.expectedStatuses(200, 429),
    });
    okStatus = 200;
  } else {
    const id = rid();
    res = http.post(`${BASE}/api/auth/register`,
      JSON.stringify({ email: `st${id}@lt.test`, username: `st${id}`.slice(0, 50), password: 'Passw0rd!123', role: 'BUYER' }), {
        headers: JSON_HEADERS, timeout: '10s', tags: { name: 'auth_register' },
        responseCallback: http.expectedStatuses(201, 429),
      });
    okStatus = 201;
  }
  authOk.add(res.status === okStatus);
  authLimited.add(res.status === 429);
  if (res.status === 0) authTimeouts.add(1);
  if (res.status >= 500) auth5xx.add(1);
  sleep(0);
}
