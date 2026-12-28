// The math on the sales page, on its own, so the page never has to load anything from the product. test/seats.test.mjs checks it against the real thing.
export function cash(v) { const t = String(v ?? "").toLowerCase().replace(/[$,\s]/g, ""), m = t.match(/^(\d*\.?\d+)(k|m|mil|million|thousand)?$/); if (!t) return ""; if (!m) return null; const n = m[1] * (/^m/.test(m[2] || "") ? 1e6 : m[2] ? 1e3 : 1); return n < 1e10 ? Math.round(n * 100) / 100 : null; }
export const yourNumber = ({ books: { sales, over } }) => { if (!(+sales > 0) || over === "" || over === null || over === undefined) return null; const share = over / sales; return { share, floorPer: share < 1 ? 1 / (1 - share) : null }; };
export const leftOf = (price, cost, n) => price - cost - price * n.share;
export const floorOf = (cost, n) => (n?.floorPer ? cost * n.floorPer : null);
export const markupOf = (price, cost) => (cost > 0 ? (price / cost - 1) * 100 : null);
export const upTo = (n) => Math.ceil(n - 1e-6);
