// Реалистичная смесь: покупатели и продавцы одновременно.
//   k6 run mixed_load.js
//   k6 run -e BUYERS=160 -e SELLERS=40 -e DURATION=5m mixed_load.js
import { buyerIteration, sellerIteration, sellerSetup, buyerThresholds, sellerThresholds } from './flows.js';

const BUYERS = Number(__ENV.BUYERS || 80);
const SELLERS = Number(__ENV.SELLERS || 20);
const DURATION = __ENV.DURATION || '3m';

function ramp(target, rampUp) {
  return [
    { duration: rampUp, target },
    { duration: DURATION, target },
    { duration: '30s', target: 0 },
  ];
}

export const options = {
  setupTimeout: '300s',
  scenarios: {
    buyers: { executor: 'ramping-vus', exec: 'buyers', stages: ramp(BUYERS, '1m'), gracefulRampDown: '30s' },
    sellers: { executor: 'ramping-vus', exec: 'sellers', stages: ramp(SELLERS, '30s'), gracefulRampDown: '30s' },
  },
  thresholds: { ...buyerThresholds, ...sellerThresholds },
};

export function setup() { return sellerSetup(SELLERS); }
export function buyers() { buyerIteration(); }
export function sellers(data) { sellerIteration(data); }
