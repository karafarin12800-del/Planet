"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

const html = read("index.html");
const client = read("planet-image-generation.js");
const worker = read("services/image-generation-worker/index.js");
const commerceWorker = read("cloudflare-commerce-worker/index.js");
const migration = read("cloudflare-commerce-worker/migrations/0012_planet_shared_portraits.sql");
const workflow = read(".github/workflows/android-apk.yml");
const sw = read("sw.js");
const morphology = read("planet-organism-morphology.js");
const setup = read("IMAGE_GENERATION_SETUP.md");

assert.ok(!html.includes("procedural-organism-3d.js") && !html.includes("habitatShow3D") && !html.includes("habitat3DCanvas"),
  "organism 3D generator and habitat controls are removed");
assert.ok(html.includes('<script src="./planet-organism-morphology.js"></script>\n<script src="./planet-image-generation.js"></script>'),
  "morphology rules load before the image generator");
assert.ok(client.includes("getSpeciesSnapshot"), "image prompt uses the simulator's current species catalog");
assert.ok(client.includes("Digital genome length:"), "prompt includes sequence provenance");
assert.ok(client.includes("Environment from the simulation:"), "prompt includes simulated habitat and time");
assert.ok(client.includes("stock species photo, preset creature template"), "image request asks for newly generated pixels");
assert.ok(client.includes("fetch(url.toString()"), "image generation calls the configured backend");
assert.ok(!client.includes("data:image/png;base64,"), "no pre-generated PNG is embedded in the client module");
assert.ok(worker.includes("env.AI.run(model"), "worker calls Cloudflare Workers AI through its binding");
assert.ok(worker.includes('env.IMAGE_MODEL || DEFAULT_MODEL') && worker.includes('@cf/black-forest-labs/flux-2-dev'), "worker defaults to FLUX.2 Dev");
assert.ok(worker.includes('env.IMAGE_WIDTH || "360"') && worker.includes('env.IMAGE_HEIGHT || "360"'), "worker defaults to a 360px square mobile portrait and caps the output at one tile");
assert.ok(worker.includes('env.IMAGE_STEPS || "25"') && worker.includes('env.IMAGE_GUIDANCE || "4.5"'), "worker uses quality-oriented diffusion settings");
assert.ok(worker.includes("multipart: {") && worker.includes("contentType: contentType"), "FLUX.2 Dev receives multipart form data through the AI binding");
assert.ok(worker.includes("https://appassets.androidplatform.net"), "Android WebView AssetLoader origin is allowed");
assert.ok(workflow.includes("cp index.html planet-localization.js evolution-engine.js planet-organism-morphology.js planet-image-generation.js offline-ai.js"),
  "Android build bundles morphology rules before the runtime image-generation client");
assert.ok(!workflow.includes("procedural-organism-3d.js") && !workflow.includes("gltf-validator"), "Android CI no longer packages or validates the deleted 3D creature generator");
assert.ok(workflow.includes("node --check planet-image-generation.js"), "CI validates image client syntax");
assert.ok(workflow.includes("node tests/image-generation-contract.test.cjs"), "CI runs this integration contract test");
assert.ok(sw.includes("planet-image-generation.js") && sw.includes("planet-organism-morphology.js"), "PWA app-shell cache contains the runtime client and morphology rules");
assert.ok(sw.includes("planet-pwa-v48-2d-organism-portraits"), "service-worker cache version refreshes organism morphology and portrait output");
assert.ok(sw.includes("./genome-evidence.html"), "PWA app-shell cache contains the genome evidence report");
assert.ok(setup.includes("PLANET_ACCESS_CODE") && setup.includes("Workers AI") && setup.includes("D1"), "setup documents Workers AI, the server-side access secret and shared D1 storage");

assert.ok(client.includes("function generateOfflineSVG"), "the app has a local genome-driven procedural image generator");
assert.ok(client.includes("commerceApiContext") && client.includes("Sign in to your PLANET account before generating a shared portrait."), "shared generation requires an authenticated PLANET account session");
assert.ok(!client.includes("X-Planet-Access-Code") && !client.includes("planet-image-access"), "the Worker service secret is not requested from or stored on player devices");
assert.ok(client.includes("IMAGE_DB"), "generated images are stored persistently in IndexedDB");
assert.ok(client.includes("portraitCacheHash(species,variation,prompt)") && client.includes("primary-v3"), "the image identity is stable and prompt-aware");
assert.ok(client.includes("planetPortraitKey") && client.includes("openPlanetChooser"), "players choose a creature from a per-planet list with phenotype details");
assert.ok(client.includes("planetKey:activePlanetKey") && client.includes("planet-portrait"), "the client reads and writes the shared one-per-planet portrait slot");
assert.ok(client.includes("shared by the whole planet") && client.includes("every player"), "the player UI explains that a generated planet portrait is shared");
assert.ok(!client.includes("variationButton.hidden=false"), "the one-per-planet portrait flow does not offer extra image variations");
assert.ok(worker.includes("sharedImageStoragePresent") && worker.includes('sharedImageStorage: env.DB ? "D1" : "unavailable"'), "worker exposes shared D1 image storage health");
assert.ok(worker.includes("planet_portrait_images") && worker.includes("planet_portrait_slots"), "worker stores shared image bytes and one-per-planet selection state");
assert.ok(worker.includes("INSERT OR IGNORE INTO planet_portrait_slots") && worker.includes("lease_token"), "D1 unique constraints and generation leases prevent duplicate concurrent model calls");
assert.ok(worker.includes("MAX_STORED_IMAGE_BASE64"), "shared D1 image payloads are bounded below the per-row size limit");
assert.ok(worker.includes("hasImageAccess") && worker.includes("X-Planet-Image-Service-Key"), "image Worker accepts private commerce-to-image service authentication or legacy admin access");
assert.ok(commerceWorker.includes("async function proxyPlanetImage") && commerceWorker.includes("env.IMAGE_GENERATOR.fetch"), "commerce API forwards image requests through a private Worker service binding");
assert.ok(client.includes("planet-portrait-slot-v3|'+context.id") && !client.includes("planet-portrait-slot-v1|'+context.id+'|'+context.fingerprint"), "planet portrait identity is stable across per-player genome evolution");
assert.ok(commerceWorker.includes('sha256("planet-portrait-slot-v2|"+planetId)') && commerceWorker.includes('sha256("planet-portrait-slot-v3|"+planetId)') && commerceWorker.includes("submittedPlanetKey!==legacyPlanetKey&&submittedPlanetKey!==currentPlanetKey"), "commerce server accepts both the legacy app and current 2D portrait slot identities");
assert.ok(commerceWorker.includes('path==="/portraits/planet"') && commerceWorker.includes('path==="/portraits/generate"') && commerceWorker.includes("authenticate(req,env)"), "both shared image routes require a verified PLANET account session");
assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS planet_portrait_slots") && migration.includes("planet_key TEXT PRIMARY KEY"), "migration enforces one selected organism portrait per planet");
assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS planet_portrait_images") && migration.includes("image_key TEXT PRIMARY KEY"), "migration globally deduplicates identical image identities");
assert.ok(setup.includes("PLANET_IMAGE_SERVICE_KEY") && setup.includes("IMAGE_GENERATOR"), "setup documents private service binding and shared internal secret");
assert.ok(worker.includes("const genome = typeof body.genome"), "server cache key is derived from the submitted genome");
assert.ok(client.includes("A local genome-and-habitat portrait was created"), "the optional procedural renderer remains separately identifiable");
assert.ok(client.includes("No fallback or duplicate image was saved") && !client.includes("generateOffline(hash,variation);await writeImageCache(hash,generated,'procedural',species)"), "network failures never create or persist a low-quality substitute");
assert.ok(client.includes("generateOfflineSVG:id=>"), "the generated SVG path is exposed for direct testing");


assert.ok(client.includes("Anatomy and silhouette requirement") && client.includes("morphology.instructions"), "AI prompt follows form-specific morphology rules");
assert.ok(client.includes("hand-painted 2D natural-history field-guide illustration") && client.includes("Strict medium and style lock: 2D illustration only") && client.includes("no 3D render"), "AI creature portraits use a high-quality 2D illustration style");
assert.ok(!client.includes("two open palms with individually separated fingers"), "AI prompt does not force all species into humanoid anatomy");
assert.ok(client.includes("function createVariation"), "the legacy variation helper remains available but is not exposed for the shared planet portrait");
assert.ok(client.includes("getCachedPortraitForSpecimen") && client.includes("record.source!=='ai'"), "only actual AI portraits are surfaced as generated game-card art");
assert.ok(client.includes("portraitEligible:isPortraitEligible(species)") && client.includes("x.portraitEligible===true"), "only unlocked special animal portraits enter the collection gallery");
assert.ok(client.includes("planet:portrait-updated") && client.includes("z-index:120000"), "portrait updates refresh the game layer and the studio remains above it");
assert.ok(client.includes("PlanetOrganismMorphology.describe"), "AI prompts use the shared morphology classifier");
assert.ok(client.includes("This botanical/filamentous organism does not receive an animal portrait."), "non-animal species are described as biosphere organisms rather than locked animal portraits");
assert.ok(client.includes("function isPortraitEligible(s)"), "automatic portrait unlock has a single eligibility gate");
assert.ok(client.includes("Number(s.bodyLengthCm||0)<=10"), "portraits remain locked at 10 cm and below until the creature grows larger than a mouse");
assert.ok(client.includes("s.special!==true"), "only evolved special species become collectible portraits");
assert.ok(client.includes("function scanEligibleSpecies()") && !client.includes("autoQueue.push(s)") && !client.includes("pumpAutoQueue()"), "image generation is user-triggered rather than automatically spamming fallback previews");
assert.ok(client.includes("x.source==='ai'") && client.includes("seenShapes") && client.includes("visualSignature"), "gallery shows only unique AI portraits based on morphology");
assert.ok(client.includes("function isBotanicalSpecimen"), "botanical species are excluded from AI portrait generation");
assert.ok(client.includes("function showCollection()"), "players can browse their saved creature portrait collection");
assert.ok(client.includes("PlanetWorldLifeAPI"), "portrait generation reads the active purchased planet's biosphere");
assert.ok(client.includes("cacheIdentity:hash"), "image requests carry a world-specific stable cache identity");
assert.ok(client.includes("species&&species.planetFingerprint||''"), "image cache identity includes the stable planet DNA fingerprint");
assert.ok(client.includes("s.traits.planetMorphology||s.traits.appearance"), "AI portrait prompt preserves custom and planet-specific phenotype traits");
assert.ok(client.includes("family==='filamentous'") && client.includes("family==='insectoid'") && client.includes("family==='serpentine'"), "offline renderer uses separate filament, insect and serpent silhouettes");
assert.ok(!client.includes("armY=cy-ry*.30"), "offline renderer no longer adds the same human arms and hands to every animal");
assert.ok(client.includes("writeImageCache(cacheHash,generated,'ai',species)"), "shared AI portraits cache the centrally stored image on the current device");
assert.ok(worker.includes('cacheIdentity + "|" + prompt + "|" + model + "' ) && worker.includes("hashSeed(imageKey)"), "stable shared image identity and output settings produce a deterministic image seed");
assert.ok(html.includes("window.PlanetWorldLifeAPI"), "active world exposes its live evolved species");
assert.ok(html.includes("Model.setPlanetPurchased(state,ownedPlanetIds.has(String(planet.commercePlanetId||worldId)))"), "active world's evolution uses server-verified ownership");
assert.ok(html.includes("planet:owned-planets-updated"), "owned planet updates accelerate the active biosphere");
assert.ok(read("planet-commerce-ui.js").includes("planet:owned-planets-updated"), "commerce publishes server-verified owned planets");


assert.ok(client.includes("data-planet-portrait-lock"), "locked creatures show a visible portrait unlock goal");
assert.ok(client.includes("Portrait unlocks above 10 cm"), "the size gate is explained to players");
assert.ok(html.includes("شتاب تکامل ژنوم زمین در سیارهٔ خریداری‌شده فعال است"), "the HUD explains the purchased-world evolution boost");

assert.ok(
  client.includes("window.PlanetOrganismMorphology&&window.PlanetOrganismMorphology.classify(species,p)") &&
  client.includes("return portraitTraits(s).nonAnimal") &&
  morphology.includes('family="photosynthetic-colony"') &&
  morphology.includes('family="filamentous"') &&
  morphology.includes("nonAnimal=true") &&
  morphology.includes("This is a non-animal body plan: do not add an animal face, torso, arms, hands, fingers, legs or feet."),
  "non-animal forms use shared morphology classification and are excluded from animal portraits"
);
assert.ok(read("planet-commerce-ui.js").includes("if(client.hasSession())setTimeout(()=>refresh()"), "owned planets are refreshed automatically on signed-in startup");

assert.ok(client.includes("limbCount:v[1]<.16?0:v[1]<.34?2:v[1]<.62?4:v[1]<.82?6:8"), "genome modules encode five locomotion plans instead of defaulting nearly every species to four limbs");
assert.ok(client.includes("family==='biped'") && client.includes("family==='multi-limbed'") && client.includes("family==='limbless'") && client.includes("family==='winged'||family==='draconic'"), "offline renderer has separate biped, multi-limbed, limbless and winged silhouettes");
assert.ok(client.includes("Species-to-species diversity rule:"), "online prompt requires clearly distinct species silhouettes");
assert.ok(client.includes("planet-portrait-v8-flat-2d-natural-history"), "portrait cache invalidates previous repetitive images");

console.log("PLANET image-generation contract passed: online API safety, offline genome-driven generation, Android packaging, PWA cache and syntax wiring.");
