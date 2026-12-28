// GET /api/spots -> { total, left }: how many of the ten $2,500 spots are open. Shown on the home and signing pages.
import { SPOTS, spotsLeft } from "./lib/clients.mjs";

export default async () => {
  try {
    return Response.json({ total: SPOTS, left: await spotsLeft() }, { headers: { "cache-control": "public, max-age=60" } });
  } catch (e) {
    console.error("Spots count failed", e); // the pages then show the offer without a number
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
};

export const config = { path: "/api/spots" };
