"use strict";
const assert = require("node:assert/strict");
require("../evolution-engine.js");
const life = require("../planet-autonomous-evolution.js");

// Keep the source genome and specimen seed fixed while changing only the planet.
const earthSeed = life.createState(20261111);
const genome = earthSeed.species[0].dna;
const worlds = [
  { id:"test-desert", seed:101, type:"desert", meanTemperatureC:82, waterCoverage:0.03, gravity:1.8, atmosphere:"thin-carbon-dioxide", priceTokens:900, specialSpeciesPotential:90, biomes:["dunes","canyons"] },
  { id:"test-ice-ocean", seed:202, type:"ice", meanTemperatureC:-88, waterCoverage:0.91, gravity:0.48, atmosphere:"nitrogen-rich", priceTokens:120, specialSpeciesPotential:25, biomes:["ice","subsurface-ocean"] },
  { id:"test-volcanic", seed:303, type:"volcanic", meanTemperatureC:310, waterCoverage:0.12, gravity:1.25, atmosphere:"dense-carbon-dioxide", priceTokens:520, specialSpeciesPotential:70, biomes:["lava-fields","sulfur-plains"] }
];

const results = worlds.map(world => {
  const state = life.createState(444, world, [genome, genome]);
  const species = state.species[0];
  assert.ok(species, "each planet must produce an organism");
  assert.equal(species.dna.length, genome.length, "offspring genome must preserve the synthetic genome length");
  assert.ok(species.dna.length > 0 && /^[ACGT]+$/.test(species.dna), "each world must produce a valid DNA sequence");
  assert.equal(species.traits.planetMorphology.fingerprint, state.planetEnvironment.geneticFingerprint,
    "species morphology must carry the planet environment fingerprint");
  assert.ok(species.traits.planetMorphology, "each organism retains its environment-derived morphology metadata");
  return {
    dna: species.dna,
    fingerprint: state.planetEnvironment.geneticFingerprint,
    morphology: species.traits.planetMorphology,
    form: species.form,
    habitat: species.habitat
  };
});

assert.equal(new Set(results.map(x => x.fingerprint)).size, 3, "three planets must have distinct environmental fingerprints");
assert.equal(new Set(results.map(x => x.dna)).size, 1, "the same seed and source genome pool must produce the same founder DNA across worlds");
assert.equal(new Set(results.map(x => JSON.stringify(x.morphology))).size, 3,
  "the same genome must retain three distinct planet-conditioned morphology profiles");

// Replaying one exact world/genome pair must reproduce the same environment and organism metadata.
const repeatState = life.createState(444, worlds[0], [genome, genome]);
const repeatSpecies = repeatState.species[0];
assert.equal(repeatSpecies.dna, results[0].dna, "same seed and planet must reproduce the same organism DNA");
assert.deepEqual(repeatSpecies.traits.planetMorphology, results[0].morphology,
  "same genome and same planet must reproduce the same morphology profile");

console.log("PLANET three-world organism ecology integration passed:", JSON.stringify(results.map((x,i)=>({
  world:worlds[i].id, fingerprint:x.fingerprint, form:x.form, habitat:x.habitat
}))));
