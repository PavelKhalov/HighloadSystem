#!/usr/bin/env bash
# Пополняет баланс карт напрямую в БД (в обход сломанного POST /api/cards).
# Запускать в соседнем терминале на время buyer_flow.js. Остановка: Ctrl+C.
CONTAINER="${CARD_DB_CONTAINER:-card_db}"
INTERVAL="${INTERVAL:-3}"
echo "Пополняю карты в контейнере $CONTAINER каждые ${INTERVAL}с…"
while true; do
  docker exec "$CONTAINER" psql -U card -d card -qc \
    "UPDATE cards SET balance = 9999999.99 WHERE balance < 1000000;" || echo "psql не отработал"
  sleep "$INTERVAL"
done
