const SITE = "https://jaybee-studio.github.io/JayBee-s-memory-garden/";
const PACKAGES = "🌷 Lite — 70,000₮\n🌸 Basic — 150,000₮\n🌹 Standard — 250,000₮\n💎 Pro — 400,000₮\n👑 3D Premium — 700,000–900,000₮";
const MENU = [{title:"Багц, үнэ",payload:"PRICE"},{title:"Демо үзэх",payload:"DEMO"},{title:"Захиалах",payload:"ORDER"},{title:"Тусламж",payload:"HELP"}];
export function reply(input) {
  const t = String(input || "").normalize("NFKC").toLowerCase().trim();
  if (/^(price)$|үнэ|багц|une|unee|price/.test(t)) return PACKAGES+"\n\nБүх загвартай танилцах: "+SITE;
  if (/premium|премиум/.test(t)) return "3D Premium — 700,000–900,000₮. Онцгой 3D орчин, автомат аялал, дурсамжийн олон хэсэгтэй. Дэлгэрэнгүй: "+SITE;
  if (/standard|стандарт/.test(t)) return "Standard — 250,000₮. Хамтдаа өнгөрүүлсэн хугацааны тоолуур, дурсамжийн цаг хугацааны шугам, хөгжим зэрэг боломжтой. Дэлгэрэнгүй: "+SITE;
  if (/basic|бэйсик/.test(t)) return "Basic — 150,000₮. Дурсамжийн цэцэрлэгийн нэмэлт боломжуудтай. Дэлгэрэнгүй: "+SITE;
  if (/\bpro\b|про багц/.test(t)) return "Pro — 400,000₮. Дурсамжийн илүү өргөн боломжтой загвар. Дэлгэрэнгүй: "+SITE;
  if (/lite|лайт/.test(t)) return "Lite — 70,000₮. Хамтдаа зочилж болох 3D дурсамжийн цэцэрлэг. Демо: "+SITE;
  if (/^demo$|демо|жишээ|үзэх|demo|uzeh/.test(t)) return "Манай дурсамжийн цэцэрлэгээр зочлоорой. ♡\n"+SITE;
  if (/^order$|захиал|zahial|order/.test(t)) return "Цэцэрлэгийн загвараа сонгоод «Захиалга илгээх» товчийг дараарай. Захиалгын мэдээллээ зөвхөн сайтаар дамжуулан илгээнэ үү.\n"+SITE;
  if (/төлбөр|данс|payment|tolbor/.test(t)) return "Төлбөрийн мэдээллийг захиалгаа илгээсний дараа ажилтнаас баталгаажуулж авна уу. Баталгаагүй данс руу мөнгө шилжүүлэхгүй байхыг хүсье.";
  if (/хугацаа|хэзээ|хэд хоног/.test(t)) return "Хүлээн авах хугацаа сонгосон багц, зураг болон нэмэлт хүсэлтээс шалтгаална. Захиалгын маягтад хүссэн огноогоо бичээрэй. "+SITE;
  if (/зураг|захидал|хөгжим|огноо/.test(t)) return "Хамтдаа авхуулсан зургууд, анх танилцсан огноо, хайрын захидал зэрэг мэдээллээр цэцэрлэгээ бүтээлгэх боломжтой. Зураг, нууц мэдээллээ энэ чатад илгээх шаардлагагүй.";
  if (/^help$|тусламж|ажилтан|хүнтэй/.test(t)) return "Асуух зүйлээ энэ чатад үлдээгээрэй. Ажилтан боломжтой үед хариулах болно. Захиалга: "+SITE;
  if (/баярлалаа|thanks/.test(t)) return "Танд баярлалаа. Нандин дурсамж бүхэн тань үргэлж дэлгэрч байг! ♡";
  if (/^get_started$|сайн|hello|hi$|sain/.test(t)) return "Сайн байна уу? 🌷 Дурсамжийн цэцэрлэгт хүрээлэнд тавтай морилно уу. Хайрын түүхээ амилуулж, нандин мөчүүдээ мөнхлөөрэй. Үйлчилгээний үнэ 70,000₮-өөс эхэлнэ.";
  return "Танд туслахдаа баяртай байна. ♡ Доорх сонголтуудаас багц, үнэ, демо эсвэл захиалгын мэдээллээ үзээрэй.";
}
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}})}
async function signed(body,signature,secret){
  if(!secret || !/^sha256=[a-f0-9]{64}$/.test(signature||"")) return false;
  const bytes=new Uint8Array(signature.slice(7).match(/../g).map(h=>parseInt(h,16)));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  return crypto.subtle.verify("HMAC",key,bytes,body);
}
async function send(env,id,text){
  const version=env.META_GRAPH_VERSION;
  if(!/^v[0-9]+\.[0-9]+$/.test(version||"") || !env.META_PAGE_ACCESS_TOKEN || !env.META_PAGE_ID) throw Error("Configuration missing");
  const response=await fetch("https://graph.facebook.com/"+version+"/"+encodeURIComponent(env.META_PAGE_ID)+"/messages",{
    method:"POST",headers:{"Authorization":"Bearer "+env.META_PAGE_ACCESS_TOKEN,"Content-Type":"application/json"},
    body:JSON.stringify({recipient:{id},messaging_type:"RESPONSE",message:{text,quick_replies:MENU.map(x=>({content_type:"text",...x}))}})});
  if(!response.ok) throw Error("Messenger HTTP "+response.status);
}
export default {async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname==="/health" || url.pathname==="/") return json({ok:true,service:"garden-chatbot"});
  if(url.pathname!=="/webhook") return json({ok:false},404);
  if(request.method==="GET"){
    const p=url.searchParams;
    if(env.VERIFY_TOKEN && p.get("hub.mode")==="subscribe" && p.get("hub.verify_token")===env.VERIFY_TOKEN) return new Response(p.get("hub.challenge")||"",{headers:{"Content-Type":"text/plain"}});
    return json({ok:false},403);
  }
  if(request.method!=="POST") return json({ok:false},405);
  const raw=await request.arrayBuffer();
  if(!(await signed(raw,request.headers.get("X-Hub-Signature-256"),env.META_APP_SECRET))) return json({ok:false},403);
  let event;try{event=JSON.parse(new TextDecoder().decode(raw))}catch{return json({ok:false},400)}
  if(event.object!=="page") return json({ok:true});
  const seen=new Set();
  for(const entry of event.entry||[]){
    if(String(entry.id)!==String(env.META_PAGE_ID)) continue;
    for(const m of entry.messaging||[]){
      if(m.message?.is_echo || !m.sender?.id || String(m.sender.id)===String(env.META_PAGE_ID)) continue;
      const input=m.postback?.payload||m.message?.quick_reply?.payload||m.message?.text;
      if(!input) continue;
      const mid=m.message?.mid||m.postback?.mid;
      if(mid&&seen.has(mid)) continue;
      if(mid)seen.add(mid);
      try{await send(env,m.sender.id,reply(input))}catch(e){console.error("Messenger delivery failed",e.message);return json({ok:false},502)}
    }
  }
  return new Response("EVENT_RECEIVED");
}};
