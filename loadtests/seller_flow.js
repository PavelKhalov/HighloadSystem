// Продавец: запись и чтение каталога (CatalogCommands -> Kafka -> CatalogQueries) + аналитика.
// Продавцы создаются один раз в setup(), поэтому регистрация не искажает замеры.
//   k6 run -e VUS=50 -e DURATION=2m seller_flow.js
//   k6 run -e VUS=400 -e DURATION=2m seller_flow.js
//   k6 run -e CATALOG_WRITE=0 seller_flow.js        # только чтение
import { sellerSetup, sellerIteration, sellerThresholds } from './flows.js';

const VUS = Number(__ENV.VUS || 20);
const DURATION = __ENV.DURATION || '3m';
const RAMP = __ENV.RAMP || '30s';

export const options = {
  setupTimeout: '300s',
  scenarios: {
    sellers: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: RAMP, target: VUS },
        { duration: DURATION, target: VUS },
        { duration: '20s', target: 0 },
      ],
      gracefulRampDown: '20s',
    },
  },
  thresholds: sellerThresholds,
};

export function setup() { return sellerSetup(VUS); }
export default function (data) { sellerIteration(data); }
