// Покупатель: заказ -> оплата (Order -> Payment -> Card) -> Kafka -> Redis -> чтение.
//   k6 run buyer_flow.js
//   k6 run -e VUS=100 -e DURATION=3m -e THINK=0.3 buyer_flow.js     # в ~3 раза чаще
//   k6 run -e VUS=100 -e THINK=0.1 -e RAMP=30s buyer_flow.js        # ищем потолок
import { buyerIteration, buyerThresholds } from './flows.js';

const VUS = Number(__ENV.VUS || 50);
const DURATION = __ENV.DURATION || '3m';
const RAMP = __ENV.RAMP || '1m';

export const options = {
  scenarios: {
    buyers: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: RAMP, target: VUS },
        { duration: DURATION, target: VUS },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: buyerThresholds,
};

export default function () { buyerIteration(); }
