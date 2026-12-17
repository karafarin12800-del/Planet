/* PLANET image Worker: Cloudflare Workers AI only; no R2 or external provider key required.
 * Required secret: PLANET_ACCESS_CODE. Bind Workers AI as AI.
 * The app stores generated portraits in its per-device IndexedDB cache.
 */
const DEFAULT_ALLOWED_ORIGINS = [
  "https://karafarin12800-del.github.io",
  "https://appassets.androidplatform.net"
];
const WINDOW_MS = 5 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 3;
const requestWindows = new Map();
const DEFAULT_MODEL = "@cf/black-forest-labs/flux-2-dev";

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }, headers || {})
  });
}
function corsHeaders(origin, allowOrigin) {
  const headers = { "Vary": "Origin" };
  if (origin && allowOrigin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, X-Planet-Access-Code";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}
function getAllowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return { origin: null, allowed: true };
  if (origin === "null" && String(env.ALLOW_NULL_ORIGIN || "").toLowerCase() === "true") {
    return { origin, allowed: true };
  }
  const configured = String(env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
  return { origin, allowed: new Set(DEFAULT_ALLOWED_ORIGINS.concat(configured)).has(origin) };
}
function consumeRateLimit(ip) {
  const now = Date.now();
  const entry = requestWindows.get(ip);
  if (!entry || now - entry.startedAt >= WINDOW_MS) {
    requestWindows.set(ip, { startedAt: now, count: 1 });
    if (requestWindows.size > 4000) {
      for (const [key, value] of requestWindows) if (now - value.startedAt >= WINDOW_MS) requestWindows.delete(key);
    }
    return { allowed: true, retryAfter: 0 };
  }
  if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((WINDOW_MS - (now - entry.startedAt)) / 1000)) };
  }
  entry.count += 1;
  return { allowed: true, retryAfter: 0 };
}
function sameSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function isNonAnimal(form, diet) {
  const value = (String(form || "") + " " + String(diet || "")).toLowerCase();
  return String(diet || "").toLowerCase() === "photosynthetic" ||
    /(plant|tree|flora|photosynth|botanical|fung|mycel|hypha|filament|colony)/i.test(value);
}
function getMimeType(base64) {
  if (base64.startsWith("iVBOR")) return "image/png";
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("UklGR")) return "image/webp";
  return "image/png";
}
function hashSeed(hex) {
  return Number.parseInt(hex.slice(0, 8), 16) >>> 0;
}
function getOutputDimensions(env) {
  // 360 px is enough for the in-game mobile portrait and keeps FLUX.2 Dev
  // within one 512x512 output tile. Enforce the cap server-side.
  return {
    width: Math.max(256, Math.min(360, Number.parseInt(env.IMAGE_WIDTH || "360", 10) || 360)),
    height: Math.max(256, Math.min(360, Number.parseInt(env.IMAGE_HEIGHT || "360", 10) || 360))
  };
}

export default {
  async fetch(request, env) {
    const gate = getAllowedOrigin(request, env);
    const headers = corsHeaders(gate.origin, gate.allowed);
    if (!gate.allowed) return json({ error: "Origin not allowed. Add the exact app origin to ALLOWED_ORIGINS." }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname.endsWith("/health")) {
      const dimensions = getOutputDimensions(env);
      return json({
        service: "PLANET AI image generation",
        configured: Boolean(env.AI && env.PLANET_ACCESS_CODE),
        aiBindingPresent: Boolean(env.AI),
        accessCodePresent: Boolean(env.PLANET_ACCESS_CODE),
        model: String(env.IMAGE_MODEL || DEFAULT_MODEL),
        imageSize: dimensions.width + "x" + dimensions.height,
        imageSteps: Number(env.IMAGE_STEPS || 25),
        maxOutputTileCount: 1,
        cloudImageStorage: false,
        deviceCache: "IndexedDB"
      }, 200, headers);
    }
    if (request.method !== "POST" || (url.pathname !== "/" && url.pathname !== "/generate")) {
      return json({ error: "Use POST /generate to create one portrait, or GET /health to inspect configuration." }, 405, headers);
    }
    if (!env.AI || typeof env.AI.run !== "function" || !env.PLANET_ACCESS_CODE) {
      return json({ error: "The Worker needs its Workers AI binding (AI) and PLANET_ACCESS_CODE secret." }, 503, headers);
    }
    const accessCode = request.headers.get("X-Planet-Access-Code") || "";
    if (!sameSecret(accessCode, String(env.PLANET_ACCESS_CODE))) {
      return json({ error: "Access denied. Check the Worker access code in PLANET settings." }, 401, headers);
    }
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 24000) return json({ error: "The prompt request is too large. Shorten the image description." }, 413, headers);

    let body;
    try { body = await request.json(); } catch (_) { return json({ error: "Invalid JSON request." }, 400, headers); }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) return json({ error: "An image prompt is required." }, 400, headers);
    if (prompt.length > 12000) return json({ error: "The prompt is longer than the supported limit." }, 413, headers);
    const genome = typeof body.genome === "string" ? body.genome.toUpperCase() : "";
    if (!/^[ACGT]{1,100000}$/.test(genome)) return json({ error: "A valid digital genome is required." }, 400, headers);
    if (body.special !== true || Number(body.bodyLengthCm) <= 10) {
      return json({ error: "Only unlocked special animal portraits larger than 10 cm can be generated." }, 403, headers);
    }
    if (isNonAnimal(body.form, body.diet)) {
      return json({ error: "Botanical and filamentous organisms remain in the biosphere and do not receive animal portraits." }, 422, headers);
    }

    const model = String(env.IMAGE_MODEL || DEFAULT_MODEL).trim();
    if (model !== DEFAULT_MODEL && model !== "@cf/black-forest-labs/flux-2-klein-9b") {
      return json({ error: "The configured image model is not on the PLANET allowlist." }, 500, headers);
    }
    const steps = Math.max(20, Math.min(35, Number.parseInt(env.IMAGE_STEPS || "25", 10) || 25));
    const { width, height } = getOutputDimensions(env);
    const guidance = Math.max(1, Math.min(8, Number.parseFloat(env.IMAGE_GUIDANCE || "4.5") || 4.5));
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const rate = consumeRateLimit(ip);
    if (!rate.allowed) {
      return json({ error: "Image generation rate limit reached. Try again after " + rate.retryAfter + " seconds." }, 429,
        Object.assign({}, headers, { "Retry-After": String(rate.retryAfter) }));
    }

    const cacheIdentity = typeof body.cacheIdentity === "string" && /^[a-f0-9]{8,128}$/i.test(body.cacheIdentity)
      ? body.cacheIdentity.toLowerCase() : genome;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cacheIdentity + "|" + prompt + "|" + model));
    const genomeHash = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
    const seed = hashSeed(genomeHash);

    const form = new FormData();
    form.set("prompt", prompt);
    form.set("steps", String(steps));
    form.set("width", String(width));
    form.set("height", String(height));
    form.set("guidance", String(guidance));
    form.set("seed", String(seed));
    const multipartRequest = new Request("https://planet-image-worker.invalid/", { method: "POST", body: form });
    const contentType = multipartRequest.headers.get("content-type") || "multipart/form-data";

    let result;
    try {
      result = await env.AI.run(model, {
        multipart: {
          body: multipartRequest.body,
          contentType: contentType
        }
      });
    } catch (_) {
      return json({ error: "Cloudflare Workers AI could not generate this portrait. Check Workers AI availability and account usage, then try again." }, 502, headers);
    }
    const imageBase64 = result && typeof result.image === "string" ? result.image : "";
    if (!imageBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
      return json({ error: "Workers AI returned no valid encoded image." }, 502, headers);
    }
    return json({
      imageBase64: imageBase64,
      mimeType: getMimeType(imageBase64),
      model: model,
      quality: "high-fidelity",
      width: width,
      height: height,
      steps: steps,
      generatedAt: new Date().toISOString(),
      genomeHash: genomeHash,
      cached: false,
      provenance: "cloudflare-workers-ai-generated; conditioned on the game's illustrative digital phenotype"
    }, 200, headers);
  }
};
