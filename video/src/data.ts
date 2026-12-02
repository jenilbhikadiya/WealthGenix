// Demo data for "Riya, 32, not an NJ client". All figures are illustrative (hackathon demo).
export const RIYA_FUNDS = [
  { name: 'Bluechip Large Cap Fund', plan: 'Regular', app: 'Broker app', value: 210000, ter: 1.9, flag: 'cost' as const },
  { name: 'Top 100 Large Cap Fund', plan: 'Regular', app: 'Broker app', value: 165000, ter: 1.8, flag: 'overlap' as const },
  { name: 'Focused Large Cap Fund', plan: 'Direct', app: 'Direct-plan app', value: 140000, ter: 0.7, flag: 'overlap' as const },
  { name: 'Mid Cap Opportunities Fund', plan: 'Regular', app: 'Bank app', value: 152310, ter: 2.1, flag: 'lag' as const },
  { name: 'Short Term Debt Fund', plan: 'Direct', app: 'Direct-plan app', value: 75000, ter: 0.4, flag: null },
];

export const TOTAL_VALUE = RIYA_FUNDS.reduce((a, f) => a + f.value, 0);

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

export const BETTER_SCHEMES = [
  { cat: 'Large Cap Index', name: 'Scheme A', r3: 13.1, ter: 0.2, tag: 'Lower cost' },
  { cat: 'Flexi Cap', name: 'Scheme B', r3: 15.8, ter: 0.6, tag: 'Less overlap' },
  { cat: 'Mid Cap', name: 'Scheme C', r3: 18.4, ter: 0.7, tag: 'Beats benchmark' },
];
