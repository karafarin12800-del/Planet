import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../services/image-generation-worker/index.js", import.meta.url), "utf8");
const moduleUrl = "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const { default: worker } = await import(moduleUrl);

const generatedPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lO8AAAAASUVORK5CYII=";
let modelCalls = 0;
let lastModel = "";
let lastForm = null;
const env = {
  PLANET_ACCESS_CODE: "test-access-code",
  IMAGE_MODEL: "@cf/black-forest-labs/flux-2-dev",
  IMAGE_STEPS: "25",
  IMAGE_WIDTH: "1024",
  IMAGE_HEIGHT: "1024",
  IMAGE_GUIDANCE: "4.5",
  AI: {
    async run(model, options) {
      modelCalls++;
      lastModel = model;
      assert.ok(options.multipart && options.multipart.body, "FLUX.2 Dev receives multipart input");
      lastForm = await new Response(options.multipart.body, { headers: { "content-type": options.multipart.contentType } }).formData();
      assert.equal(options.multipart.contentType.includes("multipart/form-data"), true);
      return { image: generatedPng };
    }
  }
};
const request = (path, init = {}) => new Request("https://worker.test" + path, {
  ...init,
  headers: { Origin: "https://karafarin12800-del.github.io", ...(init.headers || {}) }
});
const json = async response => response.json();
const authHeaders = { "Content-Type": "application/json", "X-Planet-Access-Code": "test-access-code" };
const payload = {
  prompt: "A unique photorealistic aquatic alien, complete full-body silhouette.",
  genome: "ACGTACGTACGT",
  cacheIdentity: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  planetId: "world-a",
  form: "aquatic",
  diet: "carnivorous",
  special: true,
  bodyLengthCm: 45
};

const health = await json(await worker.fetch(request("/health"), env));
assert.equal(health.configured, true);
assert.equal(health.aiBindingPresent, true);
assert.equal(health.accessCodePresent, true);
assert.equal(health.cloudImageStorage, false);
assert.equal(health.model, "@cf/black-forest-labs/flux-2-dev");
assert.equal(health.imageSize, "360x360", "the Worker health endpoint reports the enforced mobile output cap");
assert.equal(health.maxOutputTileCount, 1, "the image output is capped to one 512px pricing tile");

const deniedOrigin = await worker.fetch(new Request("https://worker.test/health", {
  headers: { Origin: "https://attacker.invalid" }
}), env);
assert.equal(deniedOrigin.status, 403, "unlisted origins are rejected");

const missingConfig = await worker.fetch(request("/generate", { method: "POST" }), {});
assert.equal(missingConfig.status, 503, "missing AI binding or access code fails closed");

const unauthorized = await worker.fetch(request("/generate", {
  method: "POST", headers: { "Content-Type": "application/json", "X-Planet-Access-Code": "wrong" },
  body: JSON.stringify(payload)
}), env);
assert.equal(unauthorized.status, 401, "incorrect access code is rejected");

const invalidGenome = await worker.fetch(request("/generate", {
  method: "POST", headers: authHeaders, body: JSON.stringify({ ...payload, genome: "NOT-DNA" })
}), env);
assert.equal(invalidGenome.status, 400, "invalid synthetic genomes are rejected");

const botanical = await worker.fetch(request("/generate", {
  method: "POST", headers: authHeaders,
  body: JSON.stringify({ ...payload, form: "plant", diet: "photosynthetic" })
}), env);
assert.equal(botanical.status, 422, "plants are excluded from image generation");

const notUnlocked = await worker.fetch(request("/generate", {
  method: "POST", headers: authHeaders,
  body: JSON.stringify({ ...payload, special: false })
}), env);
assert.equal(notUnlocked.status, 403, "locked species cannot consume image-generation usage");

const generated = await worker.fetch(request("/generate", {
  method: "POST", headers: authHeaders, body: JSON.stringify(payload)
}), env);
assert.equal(generated.status, 200);
const generatedData = await json(generated);
assert.equal(generatedData.imageBase64, generatedPng);
assert.equal(generatedData.mimeType, "image/png");
assert.equal(generatedData.model, "@cf/black-forest-labs/flux-2-dev");
assert.equal(generatedData.provenance, "cloudflare-workers-ai-generated; conditioned on the game's illustrative digital phenotype");
assert.equal(lastModel, "@cf/black-forest-labs/flux-2-dev");
assert.equal(lastForm.get("prompt"), payload.prompt);
assert.equal(lastForm.get("steps"), "25");
assert.equal(lastForm.get("width"), "360", "large environment settings are clamped to 360px");
assert.equal(lastForm.get("height"), "360", "large environment settings are clamped to 360px");
assert.ok(Number(lastForm.get("seed")) >= 0, "a stable seed is sent to make same-identity requests reproducible");
assert.equal(modelCalls, 1);

console.log("PLANET image Worker tests passed: health, origin allowlist, fail-closed config, access code, animal-only eligibility, multipart FLUX.2 Dev inference and image response.");
