// Resolve registered delivery zones without inventing neighborhoods or fees.
// Roman/Arabic equivalence applies only to place-name suffixes, not to casual chat.
const roman=Object.freeze({
 i:1,ii:2,iii:3,iv:4,v:5,vi:6,vii:7,viii:8,ix:9,x:10,
 xi:11,xii:12,xiii:13,xiv:14,xv:15,xvi:16,xvii:17,xviii:18,xix:19,xx:20
});
const ordinal=Object.freeze({
 primeiro:1,primeira:1,um:1,uma:1,
 segundo:2,segunda:2,dois:2,duas:2,
 terceiro:3,terceira:3,tres:3,
 quarto:4,quarta:4,quatro:4,
 quinto:5,quinta:5,cinco:5,
 sexto:6,sexta:6,seis:6,
 setimo:7,setima:7,sete:7,
 oitavo:8,oitava:8,oito:8,
 nono:9,nona:9,nove:9,
 decimo:10,decima:10,dez:10
});
const whole=(haystack,needle)=>Boolean(needle)&&(` ${haystack} `).includes(` ${needle} `);
const listZones=zones=>Array.isArray(zones)?zones.filter(z=>z&&typeof z.name==="string"&&z.name.trim()):[];
const unique=rows=>rows.length===1?rows[0]:null;

export function canonicalZoneName(value){
 const text=String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
 if(!text)return "";
 const words=text.split(" ");
 // Require a place-name prefix. Standalone "i" is not universally the number 1.
 // Convert every suffix-like token so ambiguous requests naming TWO zones
 // (e.g. "Canaã I ou Canaã II") cannot silently select the last one.
 return words.map((word,index)=>{
  if(index===0)return word;
  const converted=roman[word]||ordinal[word]||
    (/^0+\d{1,2}$/.test(word)?Number(word):null);
  return converted?String(converted):word;
 }).join(" ");
}

export function matchRegisteredDeliveryZone(value,zones=[]){
 const entries=listZones(zones);
 const input=canonicalZoneName(value);
 if(!input||!entries.length)return null;
 // Preserve the existing numbered-list selection ("1", "2", ...).
 if(/^\d{1,2}$/.test(input))return entries[Number(input)-1]||null;
 // A standalone Roman number is accepted only if exactly one registered
 // zone has that suffix (never guess which "II" in two different districts).
 if(roman[input]){
  return unique(entries.filter(z=>canonicalZoneName(z.name).endsWith(" "+roman[input])));
 }
 const candidates=entries.filter(z=>whole(input,canonicalZoneName(z.name)));
 if(candidates.length)return unique(candidates);
 // Keep the existing ability to say "Centro" when the zone has a longer name,
 // but only when the result is unique and token-aligned.
 if(input.length<4)return null;
 return unique(entries.filter(z=>whole(canonicalZoneName(z.name),input)));
}

export function resemblesRegisteredDeliveryZone(value,zones=[]){
 const input=canonicalZoneName(value);
 if(!input||input.length<3)return Boolean(matchRegisteredDeliveryZone(value,zones));
 if(matchRegisteredDeliveryZone(value,zones))return true;
 return listZones(zones).some(z=>{
  const name=canonicalZoneName(z.name);
  const prefix=name.replace(/\s+\d+$/,"");
  return whole(name,input)||(prefix.length>=3&&(
   input===prefix||input.startsWith(prefix+" ")||whole(input,prefix)
  ));
 });
}
