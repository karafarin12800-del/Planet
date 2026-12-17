(function(root,factory){
  const api=factory(root&&root.PlanetAutonomousEvolution,root&&root.PlanetEvolutionModel,root&&root.PlanetOrganismMorphology);
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(root)root.PlanetGenomeGame=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(Life,Genome,Morphology){
  "use strict";
  const VERSION=1,GENOME_LENGTH=168,MAX_CREATURES=24,MIN_SIZE_CM=2.2,MAX_SIZE_CM=600;
  function hash32(value){let h=2166136261;const s=String(value==null?"":value);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
  function validDNA(value){return Genome&&Genome.normalizeSyntheticGenome(String(value||""));}
  function randomFor(state){state.rng=(Math.imul(state.rng>>>0,1664525)+1013904223)>>>0;return state.rng/4294967296;}
  function cleanPool(values){return (Array.isArray(values)?values:[]).map(x=>typeof x==="string"?x:x&&x.dna).map(validDNA).filter(Boolean);}
  function isNonAnimal(specimen){
    const s=specimen||{},form=String(s.form||"").toLowerCase(),diet=String(s.diet||"").toLowerCase();
    if(diet==="photosynthetic"||/plant|tree|flora|photosynth|botanical|fung|mycel|hypha|filament|colony/.test(form))return true;
    const profile=Morphology&&typeof Morphology.classify==="function"?Morphology.classify(s,s.traits||s.phenotype):null;
    return !!(profile&&profile.nonAnimal);
  }
  function inferForm(habitat,traits,hint){
    const words=String(hint||"").toLowerCase();
    let formHint="";
    if(/اژدها|dragon|draconic/.test(words))formHint="dragon";
    else if(/عنکبوت|arachnid|spider/.test(words))formHint="arachnid";
    else if(/اختاپوس|ماهی مرکب|cephalopod|octopus|squid/.test(words))formHint="cephalopod";
    else if(/سفره.?ماهی|مانتا|stingray|manta ray|\bray\b/.test(words))formHint="manta-ray";
    else if(/مارماهی|eel|anguilliform/.test(words))formHint="eel";
    else if(/مار|snake|serpent|worm|ribbon/.test(words))formHint="serpentine";
    else if(/حشره|arthropod|insect|beetle|crustacean/.test(words))formHint="insectoid";
    const specimen={form:formHint,habitat:String(habitat||"unknown"),traits:traits||{}};
    const profile=Morphology&&typeof Morphology.classify==="function"?Morphology.classify(specimen,traits):null;
    if(profile&&profile.nonAnimal)return profile.family==="filamentous"?"digital-filament":"digital-photosynthetic-colony";
    if(profile&&profile.family)return profile.family==="aquatic"?"fish":profile.family==="draconic"?"dragon":profile.family==="serpentine"?"serpentine":profile.family==="insectoid"?"insectoid":"digital-"+profile.family;
    const a=traits&&traits.appearance||{},count=Math.round(Number(a.limbCount)||0),segments=Number(a.segmentCount)||4,wings=Number(a.wingSpan)||0,tail=Number(a.tailLength)||0;
    if(count===0)return tail>=1.2?"serpentine":"limbless";
    if(count>=6&&segments>=6)return "insectoid";
    if(/ocean|marine|aquatic|water/.test(String(habitat||"")))return "fish";
    if(wings>=1.15)return "winged";
    return count>=6?"digital-multi-limbed":count===2?"biped":"quadruped";
  }
  function createDailyPool(seed,day,earthGenomes){
    if(!Life)throw new Error("موتور تکامل ژنومی آماده نیست.");
    const dayKey=String(day||new Date().toISOString().slice(0,10)),base=cleanPool(earthGenomes);
    const candidates=base.length>=4?base:Life.createEarthGenomePool(hash32("earth-origin|"+dayKey+"|"+String(seed))).map(validDNA).filter(Boolean);
    let cursor=hash32(String(seed)+"|daily-genomes|"+dayKey)||0x504c414e;
    const next=()=>{cursor=(Math.imul(cursor,1664525)+1013904223)>>>0;return cursor/4294967296;};
    const chosen=[],used=new Set();
    while(chosen.length<4&&used.size<candidates.length){const index=Math.floor(next()*candidates.length);if(used.has(index))continue;used.add(index);chosen.push({id:"earth-"+dayKey+"-"+chosen.length,dna:candidates[index],source:"زمین مادر",day:dayKey});}
    return chosen;
  }
  function createWorld(seed,planet,sourceGenomes){
    if(!Life)throw new Error("موتور تکامل ژنومی آماده نیست.");
    const normalized=hash32(String(seed)+"|"+String(planet&&planet.id||"unknown")),source=cleanPool(sourceGenomes);
    const state=Life.createState(normalized,planet||{},source.length>=2?source:Life.createEarthGenomePool(normalized));
    state.genomeGameVersion=VERSION;state.worldSeedHash=hash32(String(seed)).toString(16);return state;
  }
  function advance(state,years){if(!Life||!state||!Number.isFinite(Number(years))||Number(years)<0)throw new Error("مقدار شبیه‌سازی معتبر نیست.");Life.advanceYears(state,Math.min(10000,Math.floor(Number(years))));return state;}
  function distance(a,b){let n=0;for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])n++;return n;}
  function sizeLabel(cm){if(cm<=8)return "موش‌مانند";if(cm<=30)return "گربه‌مانند";if(cm<=110)return "سگ‌مانند";if(cm<=230)return "اسب‌مانند";return "فیل‌مانند";}
  function breed(state,parentA,parentB){
    if(!Genome||!Life||!state)throw new Error("جهان ژنومی فعال نیست.");
    const a=validDNA(parentA&&parentA.dna),b=validDNA(parentB&&parentB.dna);
    if(!a||!b)throw new Error("ژنوم هر دو والد باید معتبر باشد.");
    if(isNonAnimal(parentA)||isNonAnimal(parentB))throw new Error("موجودات گیاهی و رشته‌ای برای جفت‌گیری در بازی موجودات قابل انتخاب نیستند.");
    if(parentA&&parentB&&parentA.id!=null&&parentB.id!=null&&String(parentA.id)===String(parentB.id))throw new Error("برای ساخت نسل تازه، دو موجود متفاوت را انتخاب کن.");
    let replacedSpecies=null;
    if(state.species.length>=MAX_CREATURES){
      // Keep the ecosystem capped at 24 while allowing players to continue selective breeding.
      const candidates=state.species.filter(x=>!x.extinct&&Number(x.id)!==Number(parentA.id)&&Number(x.id)!==Number(parentB.id));
      if(!candidates.length)throw new Error("برای ترکیب باید دو والد انتخاب کنی تا یک جایگاه آزاد بماند.");
      candidates.sort((x,y)=>(Number(x.fitness)||0)-(Number(y.fitness)||0)||(Number(x.population)||0)-(Number(y.population)||0)||Number(x.id)-Number(y.id));
      replacedSpecies=candidates[0];
      state.species.splice(state.species.indexOf(replacedSpecies),1);
    }
    const traitA=parentA.traits||{},traitB=parentB.traits||{};
    const fitnessA=Number(parentA.fitness)||.5,fitnessB=Number(parentB.fitness)||.5;
    let dna="";
    for(let gene=0;gene<8;gene++){
      const signalA=Number(traitA.signals&&traitA.signals[gene])||fitnessA;
      const signalB=Number(traitB.signals&&traitB.signals[gene])||fitnessB;
      const stronger=signalA>=signalB?a:b,other=stronger===a?b:a;
      dna+=(randomFor(state)<.76?stronger:other).slice(gene*21,gene*21+21);
    }
    dna=Genome.mutateSyntheticGenome(dna,.045,()=>randomFor(state));
    const traits=Genome.phenotypeFromDNA(dna,{ageMa:4300});
    const capabilityKeys=["motility","sensing","protection","replication","thermalTolerance","learning","cooperation","cognition","metabolicEfficiency","feedingEfficiency","growthRate"];
    capabilityKeys.forEach(key=>{
      const best=Math.max(Number(traitA[key])||0,Number(traitB[key])||0);
      if(best>0)traits[key]=Math.min(1.25,Math.max(Number(traits[key])||0,best+.025+randomFor(state)*.075));
    });
    const appA=traitA.appearance||{},appB=traitB.appearance||{},appearance=traits.appearance||{};
    const readShape=(source,key,fallback)=>Number.isFinite(Number(source&&source[key]))?Number(source[key]):fallback;
    const inherited=(key,fallback,min,max,variation=.12)=>{
      const va=readShape(appA,key,fallback),vb=readShape(appB,key,fallback);
      const mean=(va+vb)/2;
      return Math.max(min,Math.min(max,mean+(randomFor(state)-.5)*variation));
    };
    const inheritedDiscrete=(key,fallback,min,max)=>Math.round(Math.max(min,Math.min(max,inherited(key,fallback,min,max,.6))));
    appearance.limbCount=inheritedDiscrete("limbCount",4,0,8);
    appearance.segmentCount=inheritedDiscrete("segmentCount",4,1,16);
    appearance.limbLength=inherited("limbLength",.92,.05,2.4);
    appearance.limbThickness=inherited("limbThickness",.55,.08,1.8);
    appearance.wingSpan=inherited("wingSpan",0,0,3,.18);
    appearance.finSize=inherited("finSize",0,0,3,.18);
    appearance.tailLength=inherited("tailLength",.55,0,3,.18);
    appearance.neckLength=inherited("neckLength",.45,0,2.5,.18);
    appearance.headSize=inherited("headSize",.65,.08,2,.14);
    appearance.bodyLength=inherited("bodyLength",1,.25,2.2,.12);
    appearance.bodyWidth=inherited("bodyWidth",.75,.2,2,.12);
    appearance.bodyHeight=inherited("bodyHeight",.65,.2,2,.12);
    appearance.hornLength=inherited("hornLength",0,0,2,.18);
    appearance.armorCoverage=inherited("armorCoverage",.25,0,1,.1);
    appearance.symmetry=inherited("symmetry",.8,.1,1,.08);
    appearance.eyeSize=inherited("eyeSize",.45,.05,1.5,.12);
    appearance.hue=(readShape(appA,"hue",180)*.5+readShape(appB,"hue",180)*.5+Math.round((randomFor(state)-.5)*36)+360)%360;
    appearance.pattern=inheritedDiscrete("pattern",2,0,12);
    appearance.stripeCount=inheritedDiscrete("stripeCount",3,0,12);
    traits.appearance=appearance;
    const p1=Number(parentA.bodyLengthCm)||Number(traitA.estimatedBodyLengthCm)||20;
    const p2=Number(parentB.bodyLengthCm)||Number(traitB.estimatedBodyLengthCm)||20;
    const factors=[.55,.72,.88,1,1.18,1.42,1.75,2.1],factor=factors[Math.floor(randomFor(state)*factors.length)];
    const bodyLengthCm=Math.max(6,Math.min(MAX_SIZE_CM,(Number(traits.estimatedBodyLengthCm)||Math.sqrt(p1*p2))*factor));
    const generation=Math.max(Number(parentA.generation)||0,Number(parentB.generation)||0)+1;
    const divergence=Math.max(distance(dna,a),distance(dna,b)),special=true,id=++state.serial;
    const improvedFitness=Math.min(1,Math.max(fitnessA,fitnessB)+.02+randomFor(state)*.075);
    const child={id,parentId:parentA.id||null,secondParentId:parentB.id||null,name:"گونهٔ ترکیبی "+String(id).padStart(3,"0"),dna,lineageDNA:dna,
      habitat:parentA.habitat||parentB.habitat||"land",population:40+Math.floor(randomFor(state)*160),generation,age:0,fitness:improvedFitness,
      births:0,deaths:0,speciationCooldown:0,traits,form:inferForm(parentA.habitat||parentB.habitat||"land",traits,parentA.form||parentB.form||""),bodyLengthCm,special,rarityScore:Math.min(100,62+divergence+randomFor(state)*28),
      originWorldType:"alien",extinct:false,trophicRole:Life.roleForSpecies({id,traits}),marketEligible:false};
    child.marketEligible=Life.isMarketEligible(child);state.species.push(child);
    if(replacedSpecies)child.replacedSpeciesId=replacedSpecies.id;
    return Object.assign({},child,{sizeLabel:sizeLabel(bodyLengthCm),marketEligible:child.marketEligible,replacedSpeciesId:replacedSpecies&&replacedSpecies.id||null});
  }
  function createCustomCreature(state,options){
    if(!state||!Array.isArray(state.species))throw new Error("ابتدا یک جهان ژنومی بساز.");
    const o=options||{},brief=String(o.description||"").trim().slice(0,1200);
    if(!brief)throw new Error("توضیح موجود را بنویس.");
    const text=brief.toLowerCase(),diet=String(o.diet||"omnivore"),habitat=String(o.habitat||"land");
    if(diet==="photosynthetic"||/گیاه|درخت|علف|گل|قارچ|ریشه|کلونی گیاهی|\bplant\b|\btree\b|\bflora\b|\bflower\b|\bvegetation\b|\balgae\b|\bmoss\b|\bfern\b|\bcactus\b|photosynthetic|fungus|mycel/i.test(brief))throw new Error("موجودات گیاهی و قارچی در بخش بازی موجودات ساخته نمی‌شوند؛ آن‌ها در زیست‌کره و چرخهٔ حیات باقی می‌مانند.");
    const parent=state.species.find(x=>!x.extinct&&x.dna&&!isNonAnimal(x))||null;
    if(!parent)throw new Error("برای ساخت جانور تازه، ابتدا باید یک گونهٔ جانوری در این سیاره وجود داشته باشد؛ گیاهان پایهٔ ساخت موجودات بازی نیستند.");
    const id=++state.serial,seed=hash32(String(state.worldSeedHash)+"|custom|"+id+"|"+brief);
    const local={rng:seed||1};
    let dna=parent.dna;
    const mutationRate=Math.max(.04,Math.min(.48,Number(o.mutationRate)||.22));
    for(let pass=0;pass<3;pass++)dna=Genome.mutateSyntheticGenome(dna,mutationRate,()=>randomFor(local));
    const traits=Genome.phenotypeFromDNA(dna,{ageMa:4300}),appearance=traits.appearance||{};
    const has=(...words)=>words.some(w=>text.includes(w));
    const palette=has("آبی","blue","یخی")?205:has("قرمز","red","آتشفشان")?8:has("سبز","green","گیاه")?118:has("بنفش","purple","جادویی")?278:has("طلایی","gold")?43:seed%360;
    const huge=has("غول","giant","colossal","عظیم","تایتان")||o.scale==="colossal";
    const bodyLengthCm=Math.max(8,Math.min(500000,Number(o.sizeCm)||(huge?80000:Math.max(25,Number(parent.bodyLengthCm)||80)*2.4)));
    appearance.hue=palette;appearance.bodyLength=Math.max(.8,Math.min(2.2,Number(appearance.bodyLength)||1.25));
    appearance.bodyWidth=Math.max(.65,Math.min(1.6,Number(appearance.bodyWidth)||1.05));
    appearance.bodyHeight=Math.max(.55,Math.min(1.65,Number(appearance.bodyHeight)||1.05));
    appearance.headSize=has("سر بزرگ","big head")?1.35:.9;
    appearance.limbCount=has("هشت پا","۸ پا","عنکبوت","eight legs","spider")?8:has("شش پا","six legs")?6:has("دو پا","دو اندام","biped","two legs")?2:has("بدون پا","بی‌پا","serpent","مار","limbless")?0:has("چهار پا","چهار اندام","four legs")?4:Math.round(Number(appearance.limbCount)||4);
    appearance.wingSpan=has("بال","wing","پرواز","پرنده")?1.55:Math.max(0,Number(appearance.wingSpan)||0);
    appearance.tailLength=has("دم بلند","long tail","اژدها","dragon")?1.8:.8;
    appearance.neckLength=has("گردن بلند","long neck")?1.65:.7;
    appearance.armorCoverage=has("زره","armor","پوسته","سنگی")?.9:.35;
    appearance.surface=has("کریستال","crystal","شیشه")?6:has("فلس","scale","اژدها")?4:has("پشمالو","fur","مو")?2:3;
    appearance.pattern=seed%9;appearance.segmentCount=has("حشره","insect","بندبند")?8:4;
    traits.appearance=appearance;
    traits.growthRate=Math.min(1.25,Math.max(.8,Number(traits.growthRate)||.8)+.35);
    traits.feedingEfficiency=Math.min(1.25,Math.max(.7,Number(traits.feedingEfficiency)||.7)+.2);
    const child={id,parentId:parent.id,name:String(o.name||"موجود تازه").trim().slice(0,48)||("موجود "+id),dna,lineageDNA:dna,
      habitat,generation:(Number(parent.generation)||0)+1,age:0,population:1,fitness:1,births:0,deaths:0,
      speciationCooldown:0,traits,form:inferForm(habitat,traits,brief),
      bodyLengthCm,special:true,rarityScore:Math.min(100,75+seed%26),originWorldType:"alien",extinct:false,
      trophicRole:diet==="herbivore"?"grazer":diet==="carnivore"?"predator":diet==="photosynthetic"?"producer":"omnivore",
      marketEligible:true,creativeBrief:brief,diet,planetId:String(state.planetEnvironment&&state.planetEnvironment.id||"")};
    state.species.push(child);
    if(state.species.length>MAX_CREATURES)state.species.splice(0,state.species.length-MAX_CREATURES);
    return Object.assign({},child,{sizeLabel:sizeLabel(bodyLengthCm)});
  }
  function renameCreature(state,id,name){
    const s=state&&state.species&&state.species.find(x=>String(x.id)===String(id));
    const value=String(name||"").trim().slice(0,48);
    if(!s||!value)throw new Error("موجود یا نام معتبر نیست.");
    s.name=value;return s;
  }
  function boostCreature(state,id,options){
    const s=state&&state.species&&state.species.find(x=>String(x.id)===String(id));
    if(!s)throw new Error("موجود پیدا نشد.");
    const o=options||{},factor=Math.max(1.2,Math.min(100,Number(o.factor)||8));
    const seed=hash32(String(s.dna)+"|burst|"+(Number(s.generation)||0)+"|"+factor),local={rng:seed||1};
    s.dna=Genome.mutateSyntheticGenome(s.dna,Math.min(.42,.08+factor/300),()=>randomFor(local));
    s.lineageDNA=s.dna;
    const t=Genome.phenotypeFromDNA(s.dna,{ageMa:4300}),a=t.appearance||{},old=s.traits&&s.traits.appearance||{};
    Object.keys(old).forEach(k=>{if(typeof old[k]==="number")a[k]=old[k];});
    a.bodyLength=Math.min(2.2,Math.max(.8,(Number(a.bodyLength)||1)*Math.min(1.8,1+factor/100)));
    a.bodyWidth=Math.min(1.6,Math.max(.6,(Number(a.bodyWidth)||1)*Math.min(1.6,1+factor/140)));
    t.appearance=a;s.traits=t;
    s.bodyLengthCm=Math.min(500000,Math.max(8,(Number(s.bodyLengthCm)||20)*factor));
    s.generation=(Number(s.generation)||0)+Math.max(1,Math.floor(Math.log2(factor)));
    s.age=0;s.fitness=1;s.special=true;s.marketEligible=true;
    return s;
  }
  function save(state){if(!Life||!state)throw new Error("جهان ژنومی برای ذخیره آماده نیست.");return Life.serialize(state);}
  function restore(value){if(!Life)throw new Error("موتور تکامل ژنومی آماده نیست.");const state=Life.restore(value);state.genomeGameVersion=VERSION;return state;}
  return {VERSION,GENOME_LENGTH,MAX_CREATURES,MIN_SIZE_CM,MAX_SIZE_CM,hash32,validDNA,createDailyPool,createWorld,advance,breed,createCustomCreature,renameCreature,boostCreature,sizeLabel,save,restore};
});
