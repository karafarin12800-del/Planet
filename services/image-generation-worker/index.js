/* PLANET image Worker: one shared AI portrait per planet, with global image deduplication.
 * Required bindings: Workers AI (AI) and D1 (DB). Required secret: PLANET_ACCESS_CODE.
 */
const DEFAULT_ALLOWED_ORIGINS = [
  "https://karafarin12800-del.github.io",
  "https://appassets.androidplatform.net"
];
const WINDOW_MS = 5 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 3;
const MAX_STORED_IMAGE_BASE64 = 1800000;
const IMAGE_LEASE_MS = 4 * 60 * 1000;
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
function hasImageAccess(request, env) {
  const internalKey = request.headers.get("X-Planet-Image-Service-Key") || "";
  const accessCode = request.headers.get("X-Planet-Access-Code") || "";
  const internalAllowed = Boolean(env.PLANET_IMAGE_SERVICE_KEY) && sameSecret(internalKey, String(env.PLANET_IMAGE_SERVICE_KEY));
  const legacyAllowed = Boolean(env.PLANET_ACCESS_CODE) && sameSecret(accessCode, String(env.PLANET_ACCESS_CODE));
  return internalAllowed || legacyAllowed;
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
  return {
    width: Math.max(256, Math.min(360, Number.parseInt(env.IMAGE_WIDTH || "360", 10) || 360)),
    height: Math.max(256, Math.min(360, Number.parseInt(env.IMAGE_HEIGHT || "360", 10) || 360))
  };
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function getPlanetSlot(env, planetKey) {
  return env.DB.prepare(
    "SELECT s.planet_key,s.image_key,s.selected_species_id,s.selected_species_name,s.selected_form,s.selected_body_length_cm,s.selected_generation,s.status AS slot_status," +
    " i.status AS image_status,i.image_base64,i.mime_type,i.model,i.width,i.height,i.steps,i.generated_at,i.lease_until " +
    "FROM planet_portrait_slots s LEFT JOIN planet_portrait_images i ON i.image_key=s.image_key WHERE s.planet_key=?"
  ).bind(planetKey).first();
}
async function getImage(env, imageKey) {
  return env.DB.prepare("SELECT image_key,status,image_base64,mime_type,model,width,height,steps,generated_at,lease_token,lease_until FROM planet_portrait_images WHERE image_key=?")
    .bind(imageKey).first();
}
function imageResponse(row, cached, headers) {
  return json({
    status: "ready",
    imageBase64: row.image_base64,
    mimeType: row.mime_type || "image/png",
    model: row.model || DEFAULT_MODEL,
    width: Number(row.width) || 360,
    height: Number(row.height) || 360,
    steps: Number(row.steps) || 25,
    generatedAt: row.generated_at || null,
    cached: cached === true,
    selectedSpecies: {
      id: row.selected_species_id || null,
      name: row.selected_species_name || "",
      form: row.selected_form || "",
      bodyLengthCm: Number(row.selected_body_length_cm) || 0,
      generation: Number(row.selected_generation) || 0
    },
    provenance: "cloudflare-workers-ai-generated; shared PLANET planet portrait; conditioned on the game's illustrative digital phenotype"
  }, 200, headers);
}
function pendingResponse(headers, retryAfter) {
  const wait = Math.max(2, Math.min(15, Number(retryAfter) || 4));
  return json({ status: "generating", retryAfterSeconds: wait, message: "The shared portrait for this planet is already being generated. Other players will receive the same image." }, 202,
    Object.assign({}, headers, { "Retry-After": String(wait) }));
}
function conflictResponse(slot, headers) {
  return json({
    status: slot.image_status === "ready" ? "ready" : "reserved",
    error: "This planet has already selected its one creature portrait. The same shared portrait is used for every player.",
    selectedSpecies: {
      id: slot.selected_species_id || null,
      name: slot.selected_species_name || "",
      form: slot.selected_form || "",
      bodyLengthCm: Number(slot.selected_body_length_cm) || 0,
      generation: Number(slot.selected_generation) || 0
    }
  }, 409, headers);
}
async function getSharedPortrait(request, env, headers) {
  if (!env.DB) return json({ error: "Shared portrait storage is not configured. Bind the PLANET D1 database as DB." }, 503, headers);
  const planetKey = new URL(request.url).searchParams.get("planetKey") || "";
  if (!/^[a-f0-9]{64}$/i.test(planetKey)) return json({ error: "A 64-character planet identity is required." }, 400, headers);
  const slot = await getPlanetSlot(env, planetKey.toLowerCase());
  if (!slot) return json({ status: "available", cached: false }, 200, headers);
  if (slot.image_status === "ready" && slot.image_base64) return imageResponse(slot, true, headers);
  const remaining = Math.ceil((Number(slot.lease_until) - Date.now()) / 1000);
  return pendingResponse(headers, remaining > 0 ? Math.min(15, remaining) : 4);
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
        configured: Boolean(env.AI && env.DB && (env.PLANET_ACCESS_CODE || env.PLANET_IMAGE_SERVICE_KEY)),
        aiBindingPresent: Boolean(env.AI),
        accessCodePresent: Boolean(env.PLANET_ACCESS_CODE),
        internalServiceKeyPresent: Boolean(env.PLANET_IMAGE_SERVICE_KEY),
        sharedImageStoragePresent: Boolean(env.DB),
        sharedImageStorage: env.DB ? "D1" : "unavailable",
        onePortraitPerPlanet: true,
        globalImageDeduplication: true,
        model: String(env.IMAGE_MODEL || DEFAULT_MODEL),
        imageSize: dimensions.width + "x" + dimensions.height,
        imageSteps: Number(env.IMAGE_STEPS || 25),
        maxOutputTileCount: 1,
        maxStoredImageBase64Bytes: MAX_STORED_IMAGE_BASE64
      }, 200, headers);
    }
    if (request.method === "GET" && url.pathname === "/planet-portrait") {
      if (!env.PLANET_ACCESS_CODE && !env.PLANET_IMAGE_SERVICE_KEY) return json({ error: "The Worker needs its internal image service secret." }, 503, headers);
      if (!hasImageAccess(request, env)) return json({ error: "Access denied." }, 401, headers);
      try { return await getSharedPortrait(request, env, headers); }
      catch (_) { return json({ error: "Shared portrait storage could not be read. Check the D1 binding and schema migration." }, 503, headers); }
    }
    if (request.method !== "POST" || (url.pathname !== "/" && url.pathname !== "/generate")) {
      return json({ error: "Use POST /generate, GET /planet-portrait, or GET /health." }, 405, headers);
    }
    if (!env.AI || typeof env.AI.run !== "function" || (!env.PLANET_ACCESS_CODE && !env.PLANET_IMAGE_SERVICE_KEY) || !env.DB) {
      return json({ error: "The Worker needs Workers AI (AI), PLANET_ACCESS_CODE and the shared D1 database binding (DB)." }, 503, headers);
    }
    if (!hasImageAccess(request, env)) return json({ error: "Access denied. Sign in through the PLANET account service." }, 401, headers);
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 24000) return json({ error: "The prompt request is too large. Shorten the image description." }, 413, headers);

    let body;
    try { body = await request.json(); } catch (_) { return json({ error: "Invalid JSON request." }, 400, headers); }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) return json({ error: "An image prompt is required." }, 400, headers);
    if (prompt.length > 12000) return json({ error: "The prompt is longer than the supported limit." }, 413, headers);
    const genome = typeof body.genome === "string" ? body.genome.toUpperCase() : "";
    if (!/^[ACGT]{1,100000}$/.test(genome)) return json({ error: "A valid digital genome is required." }, 400, headers);
    if (body.special !== true || Number(body.bodyLengthCm) <= 10) return json({ error: "Only unlocked special animal portraits larger than 10 cm can be generated." }, 403, headers);
    if (isNonAnimal(body.form, body.diet)) return json({ error: "Botanical and filamentous organisms remain in the biosphere and do not receive animal portraits." }, 422, headers);

    const planetKey = typeof body.planetKey === "string" ? body.planetKey.toLowerCase() : "";
    if (!/^[a-f0-9]{64}$/.test(planetKey)) return json({ error: "A stable 64-character planet identity is required." }, 400, headers);
    const model = String(env.IMAGE_MODEL || DEFAULT_MODEL).trim();
    if (model !== DEFAULT_MODEL && model !== "@cf/black-forest-labs/flux-2-klein-9b") return json({ error: "The configured image model is not on the PLANET allowlist." }, 500, headers);

    const steps = Math.max(20, Math.min(35, Number.parseInt(env.IMAGE_STEPS || "25", 10) || 25));
    const { width, height } = getOutputDimensions(env);
    const guidance = Math.max(1, Math.min(8, Number.parseFloat(env.IMAGE_GUIDANCE || "4.5") || 4.5));
    const cacheIdentity = typeof body.cacheIdentity === "string" && /^[a-f0-9]{8,128}$/i.test(body.cacheIdentity) ? body.cacheIdentity.toLowerCase() : genome;
    const imageKey = await sha256(cacheIdentity + "|" + prompt + "|" + model + "|" + width + "x" + height + "|" + steps + "|" + guidance);
    const selectedSpecies = {
      id: String(body.speciesId || "").slice(0, 80),
      name: String(body.speciesName || "Digital organism").slice(0, 120),
      form: String(body.form || "").slice(0, 80),
      bodyLengthCm: Number(body.bodyLengthCm) || 0,
      generation: Number(body.generation) || 0
    };

    let slot;
    try { slot = await getPlanetSlot(env, planetKey); }
    catch (_) { return json({ error: "Shared portrait storage is unavailable. Check the D1 schema migration." }, 503, headers); }
    if (slot) {
      if (slot.image_key !== imageKey) return conflictResponse(slot, headers);
      if (slot.image_status === "ready" && slot.image_base64) return imageResponse(slot, true, headers);
    }

    let imageRow;
    try { imageRow = await getImage(env, imageKey); }
    catch (_) { return json({ error: "Shared image cache could not be read." }, 503, headers); }
    if (imageRow && imageRow.status === "ready" && imageRow.image_base64) {
      if (!slot) {
        try {
          const now = new Date().toISOString();
          await env.DB.prepare("INSERT OR IGNORE INTO planet_portrait_slots (planet_key,image_key,selected_species_id,selected_species_name,selected_form,selected_body_length_cm,selected_generation,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'ready',?,?)")
            .bind(planetKey,imageKey,selectedSpecies.id,selectedSpecies.name,selectedSpecies.form,selectedSpecies.bodyLengthCm,selectedSpecies.generation,now,now).run();
          slot = await getPlanetSlot(env, planetKey);
        } catch (_) { return json({ error: "Could not link the shared image to this planet." }, 503, headers); }
        if (slot && slot.image_key !== imageKey) return conflictResponse(slot, headers);
      } else {
        await env.DB.prepare("UPDATE planet_portrait_slots SET status='ready',updated_at=? WHERE planet_key=? AND image_key=?")
          .bind(new Date().toISOString(),planetKey,imageKey).run();
        slot = await getPlanetSlot(env, planetKey);
      }
      return imageResponse(Object.assign({}, imageRow, {
        selected_species_id: slot && slot.selected_species_id || selectedSpecies.id,
        selected_species_name: slot && slot.selected_species_name || selectedSpecies.name,
        selected_form: slot && slot.selected_form || selectedSpecies.form,
        selected_body_length_cm: slot && slot.selected_body_length_cm || selectedSpecies.bodyLengthCm,
        selected_generation: slot && slot.selected_generation || selectedSpecies.generation
      }), true, headers);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const rate = consumeRateLimit(ip);
    if (!rate.allowed) return json({ error: "Image generation rate limit reached. Try again after " + rate.retryAfter + " seconds." }, 429,
      Object.assign({}, headers, { "Retry-After": String(rate.retryAfter) }));

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    if (!slot) {
      try {
        await env.DB.prepare("INSERT OR IGNORE INTO planet_portrait_slots (planet_key,image_key,selected_species_id,selected_species_name,selected_form,selected_body_length_cm,selected_generation,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'generating',?,?)")
          .bind(planetKey,imageKey,selectedSpecies.id,selectedSpecies.name,selectedSpecies.form,selectedSpecies.bodyLengthCm,selectedSpecies.generation,nowIso,nowIso).run();
        slot = await getPlanetSlot(env, planetKey);
      } catch (_) { return json({ error: "Could not reserve the one portrait slot for this planet." }, 503, headers); }
      if (!slot || slot.image_key !== imageKey) return slot ? conflictResponse(slot, headers) : json({ error: "Could not reserve the planet portrait." }, 503, headers);
    }

    const leaseToken = crypto.randomUUID();
    try {
      if (!imageRow) {
        await env.DB.prepare("INSERT OR IGNORE INTO planet_portrait_images (image_key,status,image_base64,mime_type,model,width,height,steps,generated_at,lease_token,lease_until,created_at,updated_at) VALUES (?,'generating',NULL,NULL,?,?,?, ?,NULL,?,?,?,?)")
          .bind(imageKey,model,width,height,steps,leaseToken,now+IMAGE_LEASE_MS,nowIso,nowIso).run();
      } else {
        await env.DB.prepare("UPDATE planet_portrait_images SET status='generating',lease_token=?,lease_until=?,updated_at=?,error_message=NULL WHERE image_key=? AND (status='failed' OR (status='generating' AND lease_until<=?))")
          .bind(leaseToken,now+IMAGE_LEASE_MS,nowIso,imageKey,now).run();
      }
      imageRow = await getImage(env, imageKey);
    } catch (_) {
      await env.DB.prepare("DELETE FROM planet_portrait_slots WHERE planet_key=? AND image_key=?").bind(planetKey,imageKey).run().catch(()=>{});
      return json({ error: "Could not reserve the shared image generation lock." }, 503, headers);
    }
    if (imageRow && imageRow.status === "ready" && imageRow.image_base64) {
      await env.DB.prepare("UPDATE planet_portrait_slots SET status='ready',updated_at=? WHERE planet_key=? AND image_key=?")
        .bind(nowIso,planetKey,imageKey).run();
      slot = await getPlanetSlot(env, planetKey);
      return imageResponse(Object.assign({}, imageRow, {
        selected_species_id: slot && slot.selected_species_id,
        selected_species_name: slot && slot.selected_species_name,
        selected_form: slot && slot.selected_form,
        selected_body_length_cm: slot && slot.selected_body_length_cm,
        selected_generation: slot && slot.selected_generation
      }), true, headers);
    }
    if (!imageRow || imageRow.lease_token !== leaseToken) {
      const retry = imageRow ? Math.ceil((Number(imageRow.lease_until)-Date.now())/1000) : 4;
      return pendingResponse(headers, retry);
    }

    const seed = hashSeed(imageKey);
    const form = new FormData();
    form.set("prompt", prompt);
    form.set("steps", String(steps));
    form.set("width", String(width));
    form.set("height", String(height));
    form.set("guidance", String(guidance));
    form.set("seed", String(seed));
    const multipartRequest = new Request("https://planet-image-worker.invalid/", { method: "POST", body: form });
    const contentType = multipartRequest.headers.get("content-type") || "multipart/form-data";

    try {
      const result = await env.AI.run(model, { multipart: { body: multipartRequest.body, contentType: contentType } });
      const imageBase64 = result && typeof result.image === "string" ? result.image : "";
      if (!imageBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) throw new Error("Workers AI returned no valid encoded image.");
      if (imageBase64.length > MAX_STORED_IMAGE_BASE64) throw new Error("The generated image is too large for shared D1 storage; no image was saved.");
      const generatedAt = new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare("UPDATE planet_portrait_images SET status='ready',image_base64=?,mime_type=?,model=?,width=?,height=?,steps=?,generated_at=?,lease_token=NULL,lease_until=0,error_message=NULL,updated_at=? WHERE image_key=? AND lease_token=?")
          .bind(imageBase64,getMimeType(imageBase64),model,width,height,steps,generatedAt,generatedAt,imageKey,leaseToken),
        env.DB.prepare("UPDATE planet_portrait_slots SET status='ready',updated_at=? WHERE planet_key=? AND image_key=?")
          .bind(generatedAt,planetKey,imageKey)
      ]);
      const saved = await getImage(env,imageKey);
      if (!saved || saved.status !== "ready" || !saved.image_base64) throw new Error("The shared image could not be confirmed after storage.");
      slot = await getPlanetSlot(env,planetKey);
      return imageResponse(Object.assign({},saved,{
        selected_species_id:slot && slot.selected_species_id,
        selected_species_name:slot && slot.selected_species_name,
        selected_form:slot && slot.selected_form,
        selected_body_length_cm:slot && slot.selected_body_length_cm,
        selected_generation:slot && slot.selected_generation
      }),false,headers);
    } catch (error) {
      await env.DB.prepare("UPDATE planet_portrait_images SET status='failed',lease_token=NULL,lease_until=0,error_message=?,updated_at=? WHERE image_key=? AND lease_token=?")
        .bind(String(error && error.message || error).slice(0,300),new Date().toISOString(),imageKey,leaseToken).run().catch(()=>{});
      await env.DB.prepare("DELETE FROM planet_portrait_slots WHERE planet_key=? AND image_key=? AND status='generating'")
        .bind(planetKey,imageKey).run().catch(()=>{});
      return json({ error: "Image generation or shared storage failed: " + String(error && error.message || error).slice(0,240) }, 502, headers);
    }
  }
};
