// The room as a drawing sheet. The parts being worked on are hatched in blue, and each carries the numbers of its lines in the list beside it.
const AT = { Ceiling: [112, 31], HVAC: [252, 30], Electrical: [222, 84], Walls: [32, 128], Tile: [240, 121], Plumbing: [306, 121], "Cabinetry & countertops": [272, 174], "Millwork & trim": [124, 178], Floor: [250, 236], "Whole job": [128, 231], Misc: [350, 238] };
let made = 0;
// lines: [{ section, n }] or plain section names. size: "14 x 12" draws the dimensions.
export function room(lines, { name = "", label = "", size = "" } = {}) {
  const id = "hx" + ++made, by = {}, fresh = lines.find((l) => l.fresh)?.section, now = (s) => (s === fresh ? " fresh" : ""); for (const l of lines) (by[l.section || l] ||= []).push(l.n);
  const g = (s, inner) => `<g data-s="${s}" ${by[s] ? `class="lit${now(s)}" style="fill:url(#${id})"` : ""}>${inner.replace(/<(path|rect) /g, '<$1 pathLength="1" ')}</g>`;
  const wet = ["Cabinetry & countertops", "Plumbing", "Tile"].some((x) => by[x]) || /kitchen|bath|laundry|pantry/i.test(name);
  const grid = (x, y, w, h, c, r) => `M${x} ${y}h${w}v${h}h-${w}z` + Array.from({ length: c - 1 }, (_, i) => `M${x + ((i + 1) * w) / c} ${y}v${h}`).join("") + Array.from({ length: r - 1 }, (_, i) => `M${x} ${y + ((i + 1) * h) / r}h${w}`).join("");
  const d = size.match(/(\d+(?:\.\d+)?)\s*(?:x|by|×)\s*(\d+(?:\.\d+)?)/i);
  const tag = (s) => { const n = by[s].filter(Boolean); if (!n.length) return ""; const t = n.length > 1 ? `${n[0]}-${n.at(-1)}` : `${n[0]}`, w = 12 + t.length * 8.5, [x, y] = AT[s] || AT.Misc; return `<g class="mk${now(s)}" data-s="${s}"><rect x="${x - w / 2}" y="${y - 10}" width="${w}" height="20" rx="2"/><text x="${x}" y="${y + 4.6}">${t}</text></g>`; };
  return `<svg class="room" viewBox="0 0 ${d ? 446 : 400} ${d ? 300 : 270}" role="img" aria-label="${label}"><defs><pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="hb" width="7" height="7"/><path class="hl" d="M0 0V7"/></pattern></defs>
  ${g("Ceiling", '<path d="M8 8H392L340 52H60Z"/>')}
  ${g("Walls", '<path d="M8 8L60 52V196L8 262Z"/><path d="M392 8L340 52V196L392 262Z"/><path d="M60 52H340V196H60Z"/>')}
  ${g("Floor", '<path d="M60 196H340L392 262H8Z"/><path class="ln" d="M104 196L68 262M148 196L130 262M200 196V262M252 196L270 262M296 196L332 262"/>')}
  ${g("Millwork & trim", `<path d="M60 186H${wet ? 222 : 340}V196H60Z"/><path d="M8 250L60 186V196L8 262Z"/><path fill-rule="evenodd" d="M86 76H162V150H86ZM93 83V143H155V83Z"/><path class="ln" d="M124 83V143M93 112H155"/>`)}
  ${g("HVAC", '<path d="M176 20H232L226 36H180Z"/><path class="ln" d="M190 21L192 35M204 21V35M218 21L216 35"/>')}
  ${g("Electrical", '<path d="M187 40H189V78H187Z"/><path d="M172 92Q188 66 204 92Z"/><rect x="182" y="156" width="12" height="17"/>')}
  ${wet ? g("Tile", `<path d="${grid(226, 102, 90, 36, 6, 3)}"/>`) + g("Cabinetry & countertops", '<path d="M226 60H316V102H226Z"/><path class="ln" d="M256 60V102M286 60V102M251 94V98M261 94V98M291 94V98"/><path d="M218 138H326V146H218Z"/><path d="M222 146H322V200H222Z"/><path class="ln" d="M255 146V200M289 146V200M250 152V158M284 152V158M294 152V158"/>') + g("Plumbing", '<path d="M269 138V122Q269 114 277 114T285 122V126H281V122Q281 118 277 118T273 122V138Z"/>') : ""}
  ${g("Whole job", '<path d="M96 206H136V240H96Z"/><path class="ln" d="M96 218H136M116 206V218"/><path d="M128 222H158V248H128Z"/><path class="ln" d="M128 231H158M143 222V231"/>')}
  ${d ? `<g class="dim"><path d="M8 268V290M392 268V290M4 284H396M4 288L12 280M388 288L396 280M348 192L362 184M400 258L414 250M352 182L412 258M351 189L361 181M403 257L413 249"/><rect x="172" y="274" width="56" height="20"/><text x="200" y="289">${d[1]} ft</text><text x="420" y="214">${d[2]} ft</text></g>` : ""}
  ${Object.keys(by).map(tag).join("")}</svg>`;
}
