"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

const html = read("index.html");
const client = read("planet-image-generation.js");
const worker = read("services/image-generation-worker/index.js");
const workflow = read(".github/workflows/android-apk.yml");
const sw = read("sw.js");
const threeD = read("procedural-organism-3d.js");
const setup = read("IMAGE_GENERATION_SETUP.md");

assert.ok(html.includes('<script src="./procedural-organism-3d.js"></script>\n<script src="./planet-image-generation.js"></script>'),
  "the 3D generator loads before the optional image generator");
assert.ok(client.includes("getSpeciesSnapshot"), "image prompt uses the simulator's current species catalog");
assert.ok(client.includes("Digital genome length:"), "prompt includes sequence provenance");
assert.ok(client.includes("Environment from the simulation:"), "prompt includes simulated habitat and time");
assert.ok(client.includes("not a preloaded species picture"), "image request asks for newly generated pixels");
assert.ok(client.includes("fetch(url.toString()"), "image generation calls the configured backend");
assert.ok(!client.includes("data:image/png;base64,"), "no pre-generated PNG is embedded in the client module");
assert.ok(worker.includes("https://api.openai.com/v1/images/generations"), "worker calls the image-generation API");
assert.ok(worker.includes('env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare"'), "worker defaults to a documented image-generation model");
assert.ok(worker.includes('"Authorization": "Bearer " + env.OPENAI_API_KEY'), "provider key is read only from server environment");
assert.ok(worker.includes("https://appassets.androidplatform.net"), "Android WebView AssetLoader origin is allowed");
assert.ok(workflow.includes("cp index.html planet-localization.js evolution-engine.js procedural-organism-3d.js planet-image-generation.js offline-ai.js"),
  "Android build bundles the runtime image-generation client");
assert.ok(workflow.includes("node --check planet-image-generation.js"), "CI validates image client syntax");
assert.ok(workflow.includes("node tests/image-generation-contract.test.cjs"), "CI runs this integration contract test");
assert.ok(sw.includes("planet-image-generation.js"), "PWA app-shell cache contains the runtime client");
assert.ok(sw.includes("planet-pwa-v27-genome-image-cache"), "service-worker cache version is bumped for persistent genome image caching");
assert.ok(sw.includes("./genome-evidence.html"), "PWA app-shell cache contains the genome evidence report");
assert.ok(threeD.includes("implicit tissue field + marching tetrahedra; no taxon-specific mesh template selected"),
  "3D model generation uses runtime procedural geometry without taxon-specific templates");
assert.ok(setup.includes("OPENAI_API_KEY"), "setup explains server-only API credentials");

assert.ok(client.includes("function generateOfflineSVG"), "the app has a local genome-driven procedural image generator");
assert.ok(client.includes("function morphologyDescription(form,a)"), "AI prompt uses descriptive anatomy rather than only abstract indices");
for (const form of ["digital-multicellular","digital-filament","digital-photosynthetic-colony","digital-motile-form","aquatic","microbe"]) {
  assert.ok(client.includes(form + ":"), "AI prompt defines a distinct body plan for " + form);
}
assert.ok(client.includes("function createVariation()") && client.includes("generate(variationId)"), "the variation button requests a fresh model render");
assert.ok(client.includes("variationMode:isVariation?'variation':'canonical'"), "the client tells the Worker whether this is a variation");
assert.ok(client.includes("function generateOfflineSketch()"), "local procedural rendering remains an explicit separate action");
assert.ok(client.includes("no procedural image was substituted"), "AI provider failures are reported rather than silently replaced by SVG");
assert.ok(!client.includes("variationButton.hidden=true"), "the AI variation control is visible");
assert.ok(client.includes("IMAGE_DB"), "generated images are stored persistently in IndexedDB");
assert.ok(client.includes("fixed-genome-"), "one genome always uses the same image seed");
assert.ok(worker.includes("const genome = typeof body.genome"), "server cache key is derived from the submitted genome");
assert.ok(worker.includes('const isVariation = body.variationMode === "variation"'), "Worker distinguishes an explicit new variation from the canonical image");
assert.ok(worker.includes("const cachedImage = cacheKey ? await env.ORGANISM_IMAGES.get(cacheKey) : null"), "variations bypass the genome-only R2 cache");
assert.ok(worker.includes("if (cacheKey) {") && worker.includes("await env.ORGANISM_IMAGES.put(cacheKey"), "only the canonical image is persisted globally");
assert.ok(client.includes("An original image was generated locally"), "the UI honestly identifies offline procedural output");
assert.ok(client.includes("generateOffline(hash)"), "the online failure path falls back to a stable genome-keyed local image");
assert.ok(client.includes("generateOfflineSVG:id=>"), "the generated SVG path is exposed for direct testing");

console.log("PLANET image-generation contract passed: online API safety, offline genome-driven generation, Android packaging, PWA cache and syntax wiring.");
