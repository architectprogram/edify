// Runs one Second Chair AI request in the background (up to 15 minutes), started only by desk-api with a signed token.
import { verifyToken } from "./lib/portal-auth.mjs";
import { doRun } from "./lib/desk/jobs.mjs";

export const config = { path: "/api/desk-worker", background: true };

export default async (req) => {
  const t = verifyToken(req.headers.get("x-desk-token"), "desk-run");
  if (!t) return new Response("Not allowed", { status: 403 });
  const [clientId, runId] = t.email.split("/");
  await doRun(clientId, runId);
  return new Response("ok");
};
