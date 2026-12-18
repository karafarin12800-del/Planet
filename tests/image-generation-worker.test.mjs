import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../services/image-generation-worker/index.js", import.meta.url), "utf8");
const moduleUrl = "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const { default: worker } = await import(moduleUrl);

const generatedPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lO8AAAAASUVORK5CYII=";

class MemoryD1 {
  constructor() { this.images = new Map(); this.slots = new Map(); }
  prepare(sql) { return new MemoryStatement(this, sql); }
  async batch(statements) {
    const results=[];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
}
class MemoryStatement {
  constructor(db, sql, values=[]) { this.db=db; this.sql=sql; this.values=values; }
  bind(...values) { return new MemoryStatement(this.db,this.sql,values); }
  async first() {
    const s=this.sql.toLowerCase();
    if (s.includes("from planet_portrait_slots s left join planet_portrait_images")) {
      const slot=this.db.slots.get(this.values[0]);
      if(!slot)return null;
      const image=this.db.images.get(slot.image_key)||{};
      return {...slot,slot_status:slot.status,image_status:image.status,image_base64:image.image_base64,
        mime_type:image.mime_type,model:image.model,width:image.width,height:image.height,steps:image.steps,
        generated_at:image.generated_at,lease_until:image.lease_until};
    }
    if (s.includes("from planet_portrait_images where image_key")) {
      return this.db.images.get(this.values[0])||null;
    }
    throw new Error("Unhandled D1 first query: "+this.sql);
  }
  async run() {
    const s=this.sql.toLowerCase(),v=this.values;
    if(s.includes("insert or ignore into planet_portrait_slots")) {
      if(!this.db.slots.has(v[0])) this.db.slots.set(v[0],{
        planet_key:v[0],image_key:v[1],selected_species_id:v[2],selected_species_name:v[3],
        selected_form:v[4],selected_body_length_cm:v[5],selected_generation:v[6],
        status:this.sql.includes("'ready'")?"ready":"generating",created_at:v[7],updated_at:v[8]
      });
      return {meta:{changes:this.db.slots.has(v[0])?1:0}};
    }
    if(s.includes("insert or ignore into planet_portrait_images")) {
      if(!this.db.images.has(v[0])) this.db.images.set(v[0],{
        image_key:v[0],status:"generating",image_base64:null,mime_type:null,
        model:v[1],width:v[2],height:v[3],steps:v[4],generated_at:null,
        lease_token:v[5],lease_until:v[6],created_at:v[7],updated_at:v[8]
      });
      return {meta:{changes:1}};
    }
    if(s.includes("update planet_portrait_images set status='generating'")) {
      const row=this.db.images.get(v[3]);
      if(row&&(row.status==="failed"||(row.status==="generating"&&row.lease_until<=v[4]))) {
        Object.assign(row,{status:"generating",lease_token:v[0],lease_until:v[1],updated_at:v[2],error_message:null});
      }
      return {meta:{changes:1}};
    }
    if(s.includes("update planet_portrait_images set status='ready'")) {
      const row=this.db.images.get(v[8]);
      if(row&&row.lease_token===v[9]) Object.assign(row,{
        status:"ready",image_base64:v[0],mime_type:v[1],model:v[2],width:v[3],height:v[4],
        steps:v[5],generated_at:v[6],lease_token:null,lease_until:0,error_message:null,updated_at:v[7]
      });
      return {meta:{changes:1}};
    }
    if(s.includes("update planet_portrait_images set status='failed'")) {
      const row=this.db.images.get(v[2]);
      if(row&&row.lease_token===v[3]) Object.assign(row,{status:"failed",lease_token:null,lease_until:0,error_message:v[0],updated_at:v[1]});
      return {meta:{changes:1}};
    }
    if(s.includes("update planet_portrait_slots set status='ready'")) {
      const row=this.db.slots.get(v[1]);
      if(row&&row.image_key===v[2]) Object.assign(row,{status:"ready",updated_at:v[0]});
      return {meta:{changes:1}};
    }
    if(s.includes("delete from planet_portrait_slots")) {
      const row=this.db.slots.get(v[0]);
      if(row&&row.image_key===v[1]&&(!s.includes("and status='generating'")||row.status==="generating"))this.db.slots.delete(v[0]);
      return {meta:{changes:1}};
    }
    throw new Error("Unhandled D1 run query: "+this.sql);
  }
}

let modelCalls=0,lastModel="",lastForm=null,generationGate=null,ipCounter=0;
const db=new MemoryD1();
const env={
  PLANET_ACCESS_CODE:"test-access-code",
  PLANET_IMAGE_SERVICE_KEY:"test-internal-key",
  DB:db,
  IMAGE_MODEL:"@cf/black-forest-labs/flux-2-dev",
  IMAGE_STEPS:"25",
  IMAGE_WIDTH:"1024",
  IMAGE_HEIGHT:"1024",
  IMAGE_GUIDANCE:"4.5",
  AI:{
    async run(model,options) {
      modelCalls++;lastModel=model;
      assert.ok(options.multipart&&options.multipart.body,"FLUX.2 Dev receives multipart input");
      lastForm=await new Response(options.multipart.body,{headers:{"content-type":options.multipart.contentType}}).formData();
      assert.equal(options.multipart.contentType.includes("multipart/form-data"),true);
      if(generationGate)await generationGate;
      return {image:generatedPng};
    }
  }
};
const json=async response=>response.json();
const request=(path,init={},ip)=>new Request("https://worker.test"+path,{
  ...init,
  headers:{Origin:"https://karafarin12800-del.github.io",...(ip?{"CF-Connecting-IP":ip}:{"CF-Connecting-IP":"test-ip-"+(++ipCounter)}),...(init.headers||{})}
});
const authHeaders={"Content-Type":"application/json","X-Planet-Access-Code":"test-access-code"};
const payload={
  prompt:"A unique photorealistic aquatic alien, complete full-body silhouette.",
  genome:"ACGTACGTACGT",
  cacheIdentity:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  planetKey:"1".repeat(64),
  speciesId:"species-a",
  speciesName:"Aqua Prime",
  planetId:"world-a",
  form:"aquatic",
  diet:"carnivorous",
  special:true,
  bodyLengthCm:45,
  generation:4
};

const health=await json(await worker.fetch(request("/health"),env));
assert.equal(health.configured,true);
assert.equal(health.aiBindingPresent,true);
assert.equal(health.accessCodePresent,true);
assert.equal(health.sharedImageStoragePresent,true);
assert.equal(health.sharedImageStorage,"D1");
assert.equal(health.onePortraitPerPlanet,true);
assert.equal(health.globalImageDeduplication,true);
assert.equal(health.model,"@cf/black-forest-labs/flux-2-dev");
assert.equal(health.imageSize,"360x360");
assert.equal(health.maxOutputTileCount,1);

const deniedOrigin=await worker.fetch(new Request("https://worker.test/health",{headers:{Origin:"https://attacker.invalid"}}),env);
assert.equal(deniedOrigin.status,403);
const missingConfig=await worker.fetch(request("/generate",{method:"POST"}),{AI:env.AI,PLANET_ACCESS_CODE:env.PLANET_ACCESS_CODE});
assert.equal(missingConfig.status,503);
const unauthorized=await worker.fetch(request("/generate",{method:"POST",headers:{"Content-Type":"application/json","X-Planet-Access-Code":"wrong"},body:JSON.stringify(payload)},undefined),env);
assert.equal(unauthorized.status,401);

const invalidGenome=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify({...payload,genome:"NOT-DNA"})}),env);
assert.equal(invalidGenome.status,400);
const missingPlanet=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify({...payload,planetKey:"planet"})}),env);
assert.equal(missingPlanet.status,400);
const botanical=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify({...payload,form:"plant",diet:"photosynthetic"})}),env);
assert.equal(botanical.status,422);
const notUnlocked=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify({...payload,special:false})}),env);
assert.equal(notUnlocked.status,403);

const generated=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify(payload)}),env);
assert.equal(generated.status,200);
const generatedData=await json(generated);
assert.equal(generatedData.status,"ready");
assert.equal(generatedData.imageBase64,generatedPng);
assert.equal(generatedData.mimeType,"image/png");
assert.equal(generatedData.model,"@cf/black-forest-labs/flux-2-dev");
assert.equal(generatedData.cached,false);
assert.equal(generatedData.selectedSpecies.name,"Aqua Prime");
assert.equal(lastModel,"@cf/black-forest-labs/flux-2-dev");
assert.equal(lastForm.get("prompt"),payload.prompt);
assert.equal(lastForm.get("steps"),"25");
assert.equal(lastForm.get("width"),"360");
assert.equal(lastForm.get("height"),"360");
assert.ok(Number(lastForm.get("seed"))>=0);
assert.equal(modelCalls,1);

const shared=await json(await worker.fetch(request("/planet-portrait?planetKey="+payload.planetKey,{headers:{"X-Planet-Access-Code":"test-access-code"}}),env));
assert.equal(shared.status,"ready");
assert.equal(shared.cached,true);
assert.equal(shared.imageBase64,generatedPng);
const internalShared=await worker.fetch(request("/planet-portrait?planetKey="+payload.planetKey,{headers:{"X-Planet-Image-Service-Key":"test-internal-key"}}),env);
assert.equal(internalShared.status,200,"the authenticated commerce service can use its private binding without exposing a player-facing secret");
assert.equal((await json(internalShared)).imageBase64,generatedPng);
const secondPlayer=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify(payload)}),env);
assert.equal(secondPlayer.status,200);
assert.equal((await json(secondPlayer)).cached,true);
assert.equal(modelCalls,1,"the same planet request from another player reuses the saved portrait");

const duplicateOnOtherPlanet=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify({...payload,planetKey:"2".repeat(64)})}),env);
assert.equal(duplicateOnOtherPlanet.status,200);
assert.equal((await json(duplicateOnOtherPlanet)).cached,true);
assert.equal(modelCalls,1,"identical image identities across planets use the one global image cache");

const differentCreature=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify({
  ...payload,genome:"TTTTACGTACGT",cacheIdentity:"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  prompt:"A different six-limbed desert creature.",speciesId:"species-b",speciesName:"Desert Runner",form:"insectoid"
})}),env);
assert.equal(differentCreature.status,409,"a planet cannot replace its first selected creature portrait");
assert.equal(modelCalls,1);

let releaseGeneration;
generationGate=new Promise(resolve=>{releaseGeneration=resolve;});
const racingPayload={...payload,planetKey:"3".repeat(64),cacheIdentity:"cccccccccccccccccccccccccccccccc",speciesId:"species-race",speciesName:"Race Creature"};
const firstRacePromise=worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify(racingPayload)}),env);
const raceDeadline=Date.now()+1500;
while(modelCalls<2&&Date.now()<raceDeadline)await new Promise(resolve=>setTimeout(resolve,5));
assert.equal(modelCalls,2,"one request owns the global generation lease before the competing request starts");
const racingSecond=await worker.fetch(request("/generate",{method:"POST",headers:authHeaders,body:JSON.stringify(racingPayload)}),env);
assert.equal(racingSecond.status,202,"a concurrent player waits for the shared image instead of triggering a second model call");
releaseGeneration();
const firstRace=await firstRacePromise;
assert.equal(firstRace.status,200);
generationGate=null;
assert.equal(modelCalls,2);

const failedNoDb=await worker.fetch(request("/planet-portrait?planetKey="+payload.planetKey,{headers:{"X-Planet-Access-Code":"test-access-code"}}),{PLANET_ACCESS_CODE:env.PLANET_ACCESS_CODE});
assert.equal(failedNoDb.status,503);

console.log("PLANET image Worker tests passed: shared D1 cache, one portrait per planet, cross-player reuse, concurrent generation lock, global image deduplication and 360px FLUX.2 Dev inference.");
