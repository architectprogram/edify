// The room drawing: every part of the scope is a part of the room, so the list reads the way the walk did, ceiling to floor.
const on = (set, s) => (set.has(s) ? "lit" : "");
export function room(sections, { name = "", label = "" } = {}) {
  const s = new Set(sections), wet = ["Cabinetry & countertops", "Plumbing", "Tile"].some((x) => s.has(x)) || /kitchen|bath|laundry|pantry/i.test(name);
  const tiles = Array.from({ length: 21 }, (_, i) => `<rect x="${226 + (i % 7) * 13}" y="${104 + Math.floor(i / 7) * 11}" width="12" height="10"/>`).join("");
  return `<svg class="room" viewBox="0 0 400 270" role="img" aria-label="${label}">
  <g data-s="Ceiling" class="${on(s, "Ceiling")}"><path d="M8 8H392L340 52H60Z"/></g>
  <g data-s="Walls" class="${on(s, "Walls")}"><path d="M8 8L60 52V196L8 262Z"/><path d="M392 8L340 52V196L392 262Z"/><path d="M60 52H340V196H60Z"/></g>
  <g data-s="Floor" class="${on(s, "Floor")}"><path d="M60 196H340L392 262H8Z"/><path class="ln" d="M104 196L68 262M148 196L130 262M200 196V262M252 196L270 262M296 196L332 262"/></g>
  <g data-s="Millwork & trim" class="${on(s, "Millwork & trim")}"><path d="M60 186H${wet ? 218 : 340}V196H60Z"/><path d="M8 250L60 186V196L8 262Z"/><path fill-rule="evenodd" d="M86 76H162V150H86ZM93 83V143H155V83Z"/><path class="ln" d="M124 83V143M93 112H155"/></g>
  <g data-s="HVAC" class="${on(s, "HVAC")}"><path d="M176 20H232L226 36H180Z"/><path class="ln" d="M190 21L192 35M204 21V35M218 21L216 35"/></g>
  <g data-s="Electrical" class="${on(s, "Electrical")}"><path d="M187 44H189V78H187Z"/><path d="M172 92Q188 66 204 92Z"/><rect x="182" y="156" width="12" height="17" rx="2"/></g>
  ${wet ? `<g data-s="Tile" class="${on(s, "Tile")}">${tiles}</g>
  <g data-s="Cabinetry & countertops" class="${on(s, "Cabinetry & countertops")}"><path d="M226 60H316V102H226Z"/><path class="ln" d="M256 60V102M286 60V102"/><path d="M218 138H326V146H218Z"/><path d="M222 146H322V200H222Z"/><path class="ln" d="M255 146V200M289 146V200"/></g>
  <g data-s="Plumbing" class="${on(s, "Plumbing")}"><path d="M269 138V122Q269 114 277 114T285 122V126H281V122Q281 118 277 118T273 122V138Z"/></g>` : ""}
  <g data-s="Whole job" class="${on(s, "Whole job")}"><path d="M96 206H136V240H96Z"/><path class="ln" d="M96 218H136M116 206V218"/><path d="M128 222H158V248H128Z"/><path class="ln" d="M128 231H158M143 222V231"/></g></svg>`;
}
