// Общие хелперы для k6-сценариев highloadsystem.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

export const BASE = __ENV.BASE_URL || 'http://localhost:8080'; // ApiGateway
export const TOKEN_TTL_MS = 12 * 60 * 1000; // JWT живёт 15 мин, обновляем заранее
export const JSON_HEADERS = { 'Content-Type': 'application/json' };

// сколько раз регистрация упёрлась в rate limiter по IP (ответ 429)
export const register429 = new Counter('register_429');

export function rnd(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

export function rid() {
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

export function safeJson(res) {
  try { return res.json(); } catch (e) { return null; }
}

// Достаёт числовые id (поля "id" и "productId") из произвольного JSON-ответа.
export function collectIds(node, out = []) {
  if (node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) { node.forEach((n) => collectIds(n, out)); return out; }
  Object.keys(node).forEach((k) => {
    const v = node[k];
    if ((k === 'id' || k === 'productId') && typeof v === 'number') out.push(v);
    else collectIds(v, out);
  });
  return out;
}

// Регистрация -> { token, username, password, at }.
// /api/auth/** без токена лимитируется ПО IP (20 rps, burst 40 на все VU) -> при 429 ждём и повторяем.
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
    register429.add(1);
    sleep(0.3 + Math.random() * 0.7);
  }
  check(null, { 'register 201': () => false });
  return null;
}

// Пул пользователей для setup(): не больше ~1/gapSec регистраций в секунду.
export function registerPool(n, role, prefix, gapSec = 0.1) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = register(role, prefix);
    if (s) out.push(s);
    sleep(gapSec);
  }
  return out;
}
