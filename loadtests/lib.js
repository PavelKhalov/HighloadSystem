// Общие хелперы для всех k6-сценариев highloadsystem.
import http from 'k6/http';
import { check, sleep } from 'k6';

export const BASE = __ENV.BASE_URL || 'http://localhost:8080'; // ApiGateway
export const TOKEN_TTL_MS = 12 * 60 * 1000; // JWT живёт 15 мин (app.jwt.expiration-minutes), обновляем заранее
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export function rnd(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

function rid() {
  return `${Date.now().toString(36)}${__VU}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

// 16 цифр, уникально (поле number в cards unique)
export function cardNumber() {
  return `${String(__VU % 1000).padStart(3, '0')}${Date.now()}`;
}

// Параметры запроса с JWT. name — тег для метрик по эндпоинтам.
export function auth(token, name, extra = {}) {
  return { headers: { ...JSON_HEADERS, Authorization: `Bearer ${token}` }, tags: { name }, ...extra };
}

export function postJson(url, obj, params) {
  return http.post(url, JSON.stringify(obj), params);
}

// Регистрация нового пользователя -> { token, username, password, at }.
// /api/auth/** не требует токена, поэтому rate limiter считает его ПО IP
// (20 rps, burst 40 на всех VU сразу) -> при 429 ждём и повторяем.
export function register(role, prefix) {
  const id = rid();
  const creds = { username: `${prefix}${id}`.slice(0, 50), password: 'Passw0rd!123' };
  const body = { email: `${prefix}${id}@lt.test`, ...creds, role };

  for (let attempt = 0; attempt < 15; attempt++) {
    const res = postJson(`${BASE}/api/auth/register`, body, {
      headers: JSON_HEADERS,
      tags: { name: 'auth_register' },
      responseCallback: http.expectedStatuses(201, 429),
    });
    if (res.status === 201) return { ...creds, token: res.json('accessToken'), at: Date.now() };
    if (res.status !== 429) { check(res, { 'register 201': () => false }); return null; }
    sleep(0.3 + Math.random() * 0.7);
  }
  check(null, { 'register 201': () => false });
  return null;
}
