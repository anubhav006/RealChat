import { Router } from "express";
import { protect } from "../middleware/auth.js";

const router = Router();

// Public STUN only works when both people are on friendly networks.
// A TURN relay (Metered) makes calls work across mobile data, college Wi-Fi, strict NATs, etc.
const FALLBACK = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

const TTL = 10 * 60 * 1000; // cache the relay credentials for 10 minutes
let cache = { at: 0, servers: null };

router.get("/ice", protect, async (req, res) => {
  const domain = (process.env.METERED_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const apiKey = process.env.METERED_API_KEY;
  if (!domain || !apiKey) return res.json({ iceServers: FALLBACK, relay: false });

  if (cache.servers && Date.now() - cache.at < TTL) {
    return res.json({ iceServers: cache.servers, relay: true });
  }

  try {
    const r = await fetch(`https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`);
    if (!r.ok) throw new Error(`Metered responded with ${r.status}`);
    const servers = await r.json();
    if (!Array.isArray(servers) || servers.length === 0) throw new Error("Unexpected response");
    cache = { at: Date.now(), servers };
    res.json({ iceServers: servers, relay: true });
  } catch (err) {
    console.error("ICE config error:", err.message);
    res.json({ iceServers: FALLBACK, relay: false });
  }
});

export default router;