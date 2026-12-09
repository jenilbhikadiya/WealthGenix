// Demo data for "Riya Kapoor, 32, not an NJ client" — mirrors the X-Ray website's sample investor
// (website/js/config.js). Non-NJ fund names are fictional placeholders; figures are illustrative.
export const RIYA_FUNDS = [
  { name: 'Apex Bluechip Fund', app: 'Broker app', value: 432000, flag: 'overlap' as const },
  { name: 'Horizon Large Cap Fund', app: 'Broker app', value: 362000, flag: 'overlap' as const },
  { name: 'Summit Top 100 Fund', app: 'Direct-plan app', value: 296000, flag: 'cost' as const },
  { name: 'Pinnacle Small Cap Fund', app: 'Direct-plan app', value: 228000, flag: null },
  { name: 'Zenith Value Fund', app: 'Bank app', value: 211000, flag: 'lag' as const },
];

export const TOTAL_VALUE = RIYA_FUNDS.reduce((a, f) => a + f.value, 0);

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
