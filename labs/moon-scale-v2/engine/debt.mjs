// Your Debt is the one built-in object a visitor can change: a flat stack of $100 bills worth any amount.
export const DEBT_ID = 'your-debt', DEBT_START = 105_444, DEBT_MAX = 999_999_999;
export const BILL = 0.0043 * 0.0254; // metres thick, from the 0.0043 inches of a US banknote

export const dollars = n => '$' + n.toLocaleString('en-US');
/** "$12,500", "12500.75" or "12 500" as whole dollars, or null when it isn't an amount from $1 to the limit. */
export function readDollars(text) {
  const s = String(text).replace(/[$,\s]/g, ''), n = Math.round(Number(s));
  return /^\d+(\.\d*)?$/.test(s) && n >= 1 && n <= DEBT_MAX ? n : null;
}
/** How many $100 bills it takes. Part of a bill counts as a whole one. */
export const billsFor = amount => Math.ceil(amount / 100);
/** The stack for an amount. `base` is the object from objects/your-debt.json, cleaned by readObject. */
export function makeDebt(base, amount) {
  const count = billsFor(amount), height = count * BILL, { width } = base.size_m, x = -width / 2, side = [];
  const rect = (y, h, fill, more) => side.push({ type: 'rect', x, y, width, height: h, radius: 0, fill, ...more });
  // A line every `step` bills, with a darker one at each round number. The first gives a line for every 20 bills, darker at every 100.
  const lines = (step, most, more) => { const dark = step === 20 ? 5 : 10; for (let i = 1; i <= most && i * step < count; i++) rect(i * step * BILL, step * BILL * .055, i % dark ? '#bac8ae' : '#748d6b', more); };
  rect(0, height, '#d9e2ca');
  const step = [20, 100, 1000, 10_000, 100_000].find(s => count / s <= 120);
  lines(step, 120);
  if (step > 20) lines(20, 60, { min_px_per_m: 700 }); // up close, the bottom of a tall stack
  rect(0, height, '#b5c5aa', { width: width * .015 }); rect(0, height, '#8fa28a', { x: width * .485, width: width * .015 });
  const bills = `${count.toLocaleString('en-US')} x $100 ${count === 1 ? 'bill' : 'bills'}`;
  return { ...base, name: `Your Debt: ${dollars(amount)}`, subtitle: bills, size_m: { ...base.size_m, height }, side,
    sources: base.sources.filter(s => amount === DEBT_START || !s.title.startsWith('Experian')),
    accuracy_note: `${amount === DEBT_START ? 'The 2025 average total US consumer debt, not any real person\'s.' : 'An amount you typed in.'} ${bills}, stacked flat at the official thickness of 0.0043 inches (0.109 mm) each. Part of a bill counts as a whole one. No bands or air gaps, so a real stack of used bills would be a little taller. The drawing of the bill is simplified.` };
}
