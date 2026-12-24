// Your Debt is the one built-in object a visitor can change: a flat stack of US banknotes worth any amount.
export const DEBT_ID = 'your-debt', DEBT_START = 105_444, DEBT_MAX = 999_999_999;
const NOTE = 0.0043 * 0.0254, BILLS = [100, 50, 20, 10, 5, 1]; // metres thick; dollars
const SEAM = 0.00178113, SEAMS = 64; // spacing and number of the edge lines in the original drawing

export const dollars = n => '$' + n.toLocaleString('en-US');
/** "$12,500", "12500.75" or "12 500" as whole dollars, or null when it isn't an amount from $1 to the limit. */
export function readDollars(text) {
  const s = String(text).replace(/[$,\s]/g, ''), n = Math.round(Number(s));
  return /^\d+(\.\d*)?$/.test(s) && n >= 1 && n <= DEBT_MAX ? n : null;
}
/** The fewest notes that make the amount, as [[value, how many], ...]. */
export function notesFor(amount) {
  const out = [];
  for (const b of BILLS) { const n = Math.floor(amount / b); if (n) out.push([b, n]); amount -= n * b; }
  return out;
}
/** The stack for an amount. `base` is the object from objects/your-debt.json, cleaned by readObject. */
export function makeDebt(base, amount) {
  const name = `Your Debt: ${dollars(amount)}`;
  if (amount === DEBT_START) return { ...base, name };
  const notes = notesFor(amount), count = notes.reduce((a, [, n]) => a + n, 0), height = count * NOTE, { width } = base.size_m, x = -width / 2;
  const rect = (y, h, fill, more) => ({ type: 'rect', x, y, width, height: h, radius: 0, fill, ...more }), color = i => i % 5 ? '#bac8ae' : '#748d6b';
  const side = [rect(0, height, '#d9e2ca')];
  if (height > 2 * SEAM * SEAMS) for (let i = 1; i < SEAMS; i++) side.push(rect(height * i / SEAMS, height / SEAMS * .055, color(i))); // a tall stack: lines all the way up
  for (let i = 1; i <= SEAMS && i * SEAM < height; i++) side.push(rect(i * SEAM, NOTE * .9, color(i), { min_px_per_m: 700 })); // up close: the edges of the notes
  side.push({ ...rect(0, height, '#b5c5aa'), width: width * .015 }, { ...rect(0, height, '#8fa28a'), x: width * .485, width: width * .015 });
  const list = notes.map(([b, n]) => `${n.toLocaleString('en-US')} x $${b}`).join(', ');
  return { ...base, name, subtitle: `${dollars(amount)} in US banknotes`, size_m: { ...base.size_m, height }, side,
    sources: base.sources.filter(s => !s.title.startsWith('Experian')),
    accuracy_note: `An amount you typed in: ${dollars(amount)} as ${count.toLocaleString('en-US')} ${count === 1 ? 'note' : 'notes'} (${list}), stacked flat at the official note thickness of 0.0043 inches. No wrappers or air gaps, so a real stack of used notes would be taller. The note drawing is simplified.` };
}
