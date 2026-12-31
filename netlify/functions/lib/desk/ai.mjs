// The one place Second Chair talks to Claude. Netlify env: ANTHROPIC_API_KEY (required), DESK_MODEL (optional).
import Anthropic from "@anthropic-ai/sdk";
import { ask, finish, seal } from "./brain.mjs";

export const MODEL = () => process.env.DESK_MODEL || "claude-opus-5-6";
const EFFORT = { people: "medium", scope: "high", readback: "high", questions: "high", items: "medium", handoff: "medium", read: "high", send: "medium", reply: "medium", nudge: "low", learn: "medium", teach: "high" };
export const aiReady = () => !!(process.env.ANTHROPIC_API_KEY || override);

let override = null;                       // tests replace the network call
export const setClaude = (fn) => { override = fn; };

async function claude(step, { system, user, schema }) {
  if (override) return override(step, { system, user, schema });
  const client = new Anthropic({ timeout: 4 * 60 * 1000 });
  const msg = await client.beta.messages.stream({
    model: MODEL(), max_tokens: 32000, system, messages: [{ role: "user", content: user }],
    output_config: { effort: EFFORT[step], format: { type: "json_schema", schema } },
    // If a safety filter wrongly declines a job (fire and mold talk can look odd), another Claude model answers in the same call.
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
  }).finalMessage();
  if (msg.stop_reason !== "end_turn") throw new Error(`stopped: ${msg.stop_reason}`);
  return { value: JSON.parse(msg.content.filter((b) => b.type === "text").map((b) => b.text).join("")), usage: msg.usage };
}

// Runs one step. One retry when the answer has the wrong shape; the SDK already retries busy or dropped connections.
export async function run(step, job, shop) {
  const q = ask(step, job, shop); let last;
  for (let i = 0; i < 2; i++) {
    try { const { value, usage } = await claude(step, q); return { result: finish(step, seal(value, job, shop), job), usage: { in: usage?.input_tokens || 0, out: usage?.output_tokens || 0 } }; }
    catch (e) { last = e; if (e instanceof Anthropic.APIError) break; }
  }
  throw last;
}

export function plainError(e) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "Second Chair isn't connected yet. Your work is saved. Message EDIFY and we'll fix it.";
  if (e instanceof Anthropic.RateLimitError) return "Second Chair is busy. Your work is saved. Try again in a minute.";
  if (e instanceof Anthropic.APIConnectionError) return "The connection dropped. Your work is saved. Try again.";
  return "That didn't come back right. Your work is saved. Try again.";
}
