// Where a job sits on the map. The address is looked up right here in the browser against street files that ship with the page (map/, made by scripts/city-map).
// Nothing about an address is ever sent anywhere: the only thing asked for is the file for the first two digits of a zip code.
const SHORT = { STREET: "ST", AVENUE: "AVE", AV: "AVE", BOULEVARD: "BLVD", ROAD: "RD", DRIVE: "DR", LANE: "LN", COURT: "CT", PLACE: "PL", CIRCLE: "CIR", PARKWAY: "PKWY", PKY: "PKWY", TERRACE: "TER", TERR: "TER", TRAIL: "TRL", HIGHWAY: "HWY", SQUARE: "SQ", POINT: "PT", CROSSING: "XING", HEIGHTS: "HTS", RIDGE: "RDG", NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W", NORTHEAST: "NE", NORTHWEST: "NW", SOUTHEAST: "SE", SOUTHWEST: "SW", SAINT: "ST", FIRST: "1ST", SECOND: "2ND", THIRD: "3RD", FOURTH: "4TH", FIFTH: "5TH", SIXTH: "6TH", SEVENTH: "7TH", EIGHTH: "8TH", NINTH: "9TH", TENTH: "10TH" };
const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
const WAYS = /^(N|S|E|W|NE|NW|SE|SW|ST|AVE|BLVD|RD|DR|LN|CT|PL|CIR|PKWY|TER|TRL|HWY|SQ|WAY|LOOP|ALY)$/;
export const plainStreet = (s) => String(s).toUpperCase().replace(/-/g, " ").replace(/[^A-Z0-9 ]/g, "").split(/\s+/).filter(Boolean).map((w) => SHORT[w] || w).join(" ");
const loose = (s) => { const w = s.split(" "), k = w.filter((x) => !WAYS.test(x)); return (k.length ? k : w).join(""); }; // LaSalle and La Salle are the same street

// Numbers packed as text, the way map polylines usually are.
export function unpack(s) { const out = []; let v = 0, bits = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i) - 63; v |= (c & 31) << bits; if (c & 32) bits += 5; else { out.push(v & 1 ? ~(v >> 1) : v >> 1); v = bits = 0; } } return out; }

export function parts(address) {
  const t = String(address || "").trim(), zip = (t.replace(/^\s*\d+/, "").match(/\b\d{5}\b(?!.*\b\d{5}\b)/) || [""])[0], num = +(t.match(/^\s*(\d{1,6})/) || [])[1] || 0;
  const [first = "", ...rest] = t.replace(/^\s*\d+\S*\s*/, "").replace(/\b\d{5}(-\d{4})?\s*$/, "").split(","), town = rest.map((x) => x.trim()).filter((x) => x && !/^(#|apt|unit|suite|ste|floor)\b/i.test(x))[0] || "";
  const state = (t.match(/[, ]([A-Z]{2})[ ,]*(\d{5}(-\d{4})?)?\s*$/) || [])[1] || "";
  return { zip, num, state, street: plainStreet(first.replace(/(\s#|\s(apt|unit|suite|ste)\b).*$/i, "")), town: town.toUpperCase().replace(/\s+[A-Z]{2}$/, "").replace(/^ST\.? /, "SAINT ").replace(/[^A-Z ]/g, "").trim() };
}

// The spot on a street for a house number, from the few blocks kept for it.
function along(z, code, num) {
  const n = unpack(code), P = []; let b = 0, x = Math.round(z[1] * 1e4), y = Math.round(z[0] * 1e4); for (let i = 0; i + 2 < n.length; i += 3) P.push([(b += n[i]), (x += n[i + 1]), (y += n[i + 2])]);
  if (!P.length) return null; const at = num / 100 - 0.5, i = P.findIndex((p) => p[0] >= at), hi = i < 0 ? P[P.length - 1] : P[i], lo = i > 0 ? P[i - 1] : hi, t = hi[0] === lo[0] ? 0 : (at - lo[0]) / (hi[0] - lo[0]);
  return { lon: (lo[1] + (hi[1] - lo[1]) * t) / 1e4, lat: (lo[2] + (hi[2] - lo[2]) * t) / 1e4, off: Math.max(0, P[0][0] - at - 0.5, at - P[P.length - 1][0] - 0.5) };
}
function onStreet(z, street, num) {
  const S = z[4], words = street.split(" ");
  for (let n = words.length; n > 0; n--) { const s = words.slice(0, n).join(" "); if (S[s]) return along(z, S[s], num); } // the town may be run together with the street
  const alike = (z.alike ||= Object.keys(S).reduce((m, k) => ((m[loose(k)] ||= []).push(k), m), {})); let best = null;
  for (let n = words.length; n > 0 && !best; n--) for (const k of alike[loose(words.slice(0, n).join(" "))] || []) { const p = along(z, S[k], num); if (p && (!best || p.off < best.off)) best = p; }
  return best;
}
export const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));

export function atlas(get) {
  const kept = {}, file = (zip) => (kept[zip.slice(0, 2)] ||= get(`addr/${zip.slice(0, 2)}.json`).catch(() => { delete kept[zip.slice(0, 2)]; return {}; }));
  const spot = (z, zip) => ({ zip, lat: z[0], lon: z[1], city: z[2], state: z[3] });
  return {
    async home(zip) { const z = (await file(zip))[zip]; return z ? spot(z, zip) : null; },
    // { lat, lon, exact }. Not exact means we know the zip or the town, not the street.
    async find(address, home) {
      const p = parts(address); if ((!p.street && !p.zip && !p.town) || (!p.zip && STATES.includes(p.state) && p.state !== home.state)) return null;
      const F = await file(p.zip || home.zip), near = p.zip && F[p.zip] ? [p.zip] : Object.keys(F).filter((k) => km(home, spot(F[k], k)) < 70), inTown = p.town ? near.filter((k) => F[k][2].toUpperCase().replace(/^ST\.? /, "SAINT ") === p.town) : [];
      let best = null; if (p.num && p.street) for (const k of inTown.length ? inTown : near) { const hit = onStreet(F[k], p.street, p.num); if (hit && hit.off < 6 && (!best || hit.off + km(home, hit) / 100 < best.off + km(home, best) / 100)) best = hit; }
      // Sure only when the zip or the town they typed agrees. A street name alone could be anywhere in the metro.
      if (best && (p.zip ? F[p.zip] : inTown.length)) return { lat: best.lat, lon: best.lon, exact: true };
      const k = p.zip && F[p.zip] ? p.zip : inTown[0]; return k ? { lat: F[k][0], lon: F[k][1], exact: false } : best ? { lat: best.lat, lon: best.lon, exact: false } : null;
    },
  };
}
