import { MENU, reply, intent, commentReply } from "./answers.mjs";
import { messengerFlow, welcomeCover, welcomeButtons } from "./messenger-flow.mjs";
import { messengerCard } from "./messenger-cards.mjs";
export { reply };
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}})}
async function signed(body,signature,secret){
  if(!secret || !/^sha256=[a-f0-9]{64}$/.test(signature||"")) return false;
  const bytes=new Uint8Array(signature.slice(7).match(/../g).map(h=>parseInt(h,16)));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  return crypto.subtle.verify("HMAC",key,bytes,body);
}
async function graphSend(env,id,message){
  const version=env.META_GRAPH_VERSION;
  if(!/^v[0-9]+\.[0-9]+$/.test(version||"") || !env.META_PAGE_ACCESS_TOKEN || !env.META_PAGE_ID) {
    console.error(JSON.stringify({stage:"graph-configuration",version:typeof version==="string",token:Boolean(env.META_PAGE_ACCESS_TOKEN),page:Boolean(env.META_PAGE_ID)}));
    throw Error("Configuration missing");
  }
  const response=await fetch("https://graph.facebook.com/"+version+"/"+encodeURIComponent(env.META_PAGE_ID)+"/messages",{
    method:"POST",headers:{"Authorization":"Bearer "+env.META_PAGE_ACCESS_TOKEN,"Content-Type":"application/json"},
    signal:AbortSignal.timeout(5000),body:JSON.stringify({recipient:{id},messaging_type:"RESPONSE",message})});
  if(response.ok) {console.info("Messenger response accepted"); return true;}
  const detail=(await response.json().catch(()=>null))?.error;
  const code=Number.isInteger(detail?.code) ? detail.code : 0;
  const subcode=Number.isInteger(detail?.error_subcode) ? detail.error_subcode : 0;
  console.warn(JSON.stringify({stage:"graph-send",status:response.status,code,subcode}));
  if(message.attachment && response.status===400 && code===100 && !subcode) return false;
  throw Error("Messenger HTTP "+response.status);
}
async function sendCatalog(env,storage,state,event,cards,fallback){
  if(state.catalog?.key!==event.key) state.catalog={key:event.key,next:0};
  for(let i=state.catalog.next;i<cards.length;i++){
    let accepted=false;
    try{accepted=await graphSend(env,event.id,cards[i]);}
    catch(e){console.warn(JSON.stringify({stage:"catalog-card",exception:errorType(e)}));}
    if(!accepted){
      await graphSend(env,event.id,fallback);
      state.catalog.next=cards.length;
      await storage.put("state",state);
      return;
    }
    state.catalog.next=i+1;
    await storage.put("state",state);
  }
}
async function send(env,id,text,menu=true,input){
  const attachment=env.MESSENGER_CARDS_ENABLED==="true" && input ? messengerCard(input) : null;
  if(attachment && await graphSend(env,id,{attachment})) return;
  await graphSend(env,id,{text,...(menu ? {quick_replies:MENU.map(x=>({content_type:"text",...x}))} : {})});
}
export default {async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname==="/health" || url.pathname==="/") return json({ok:true,service:"garden-chatbot"});
  if(url.pathname==="/telegram") {
    if(request.method!=="POST" || !env.TELEGRAM_WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token")!==env.TELEGRAM_WEBHOOK_SECRET || !env.SESSIONS) return json({ok:false},403);
    let body;try{body=await request.json()}catch{return json({ok:false},400)}
    const q=body.callback_query, m=q?.data?.match?.(/^(take|done):([0-9]{1,25}):([a-f0-9]{10})$/);
    if(!m || String(q.message?.chat?.id)!==env.TELEGRAM_CHAT_ID || !(env.TELEGRAM_OPERATORS||"").split(",").map(s=>s.trim()).includes(String(q.from?.id))) return json({ok:true});
    await session(env,"messenger:"+m[2],{action:m[1],ticket:m[3],callback:q.id});
    return json({ok:true});
  }
  if(url.pathname!=="/webhook") return json({ok:false},404);
  if(request.method==="GET"){
    const p=url.searchParams;
    if(env.VERIFY_TOKEN && p.get("hub.mode")==="subscribe" && p.get("hub.verify_token")===env.VERIFY_TOKEN) return new Response(p.get("hub.challenge")||"",{headers:{"Content-Type":"text/plain"}});
    return json({ok:false},403);
  }
  if(request.method!=="POST") return json({ok:false},405);
  const raw=await request.arrayBuffer();
  if(!(await signed(raw,request.headers.get("X-Hub-Signature-256"),env.META_APP_SECRET))) {console.warn("webhook signature rejected"); return json({ok:false},403);}
  let event;try{event=JSON.parse(new TextDecoder().decode(raw))}catch{return json({ok:false},400)}
  if(event.object!=="page") return json({ok:true});
  const seen=new Set();
  if(!env.SESSIONS) return json({ok:false},503);
  for(const entry of event.entry||[]){
    if(String(entry.id)!==String(env.META_PAGE_ID)) {console.info("webhook passed signature; page not handled"); continue;}
    if(entry.messaging?.length) console.info("webhook passed signature; message event on configured page");
    if(env.COMMENTS_ENABLED==="true") for(const change of entry.changes||[]) {
      const v=change.value;
      if(change.field!=="feed" || v?.item!=="comment" || v.verb!=="add" || !v.from?.id || String(v.from.id)===String(env.META_PAGE_ID)) continue;
      if(!/^\d+(?:_\d+)?$/.test(v.comment_id||"") || v.parent_id!==v.post_id || !(env.COMMENT_POST_IDS||"").split(",").map(s=>s.trim()).includes(v.post_id)) continue;
      const answer=commentReply(v.message);
      if(answer) await session(env,"comment:"+v.comment_id,{action:"comment",id:v.comment_id,answer});
    }
    for(const m of entry.messaging||[]){
      if(m.message?.is_echo || !/^\d{1,25}$/.test(String(m.sender?.id||"")) || String(m.sender.id)===String(env.META_PAGE_ID)) continue;
      const input=m.postback?.payload||m.message?.quick_reply?.payload||m.message?.text;
      if(!input) continue;
      const ts=messageTime(m.timestamp);
      const mid=m.message?.mid||m.postback?.mid||(m.postback?.payload&&ts ? "postback:"+ts+":"+m.postback.payload : null);
      if(typeof input!=="string" || !mid || seen.has(mid) || !ts || Date.now()-ts>23*3600e3 || ts>Date.now()+300e3) continue;
      seen.add(mid);
      try{await session(env,"messenger:"+m.sender.id,{action:"message",id:String(m.sender.id),key:mid,input:input.slice(0,1000)})}
      catch(e){console.error(JSON.stringify({stage:"messenger-delivery",exception:errorType(e)}));return json({ok:false},502)}
    }
  }
  return new Response("EVENT_RECEIVED");
}};


function messageTime(value) {
  const ts=typeof value==="string" && /^\d{10,13}$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(ts) ? (ts<1e12 ? ts*1000 : ts) : 0;
}
function errorType(e){
  return ["TypeError","RangeError","AbortError","TimeoutError","DataCloneError","Error","DOMException"].includes(e?.name) ? e.name : "unknown";
}
async function session(env,key,body){
  console.info("session dispatch");
  const r=await env.SESSIONS.get(env.SESSIONS.idFromName(key)).fetch("https://internal/action",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  if(!r.ok) {
    const signal=await r.json().catch(()=>null);
    const stage=["storage-read","alarm","delivery","storage-write","parse"].includes(signal?.stage) ? signal.stage : "unknown";
    console.error(JSON.stringify({stage:"session-response",status:r.status,failedAt:stage,exception:errorType({name:signal?.exception})}));
    throw Error("Bot action failed");
  }
}
async function telegram(env,method,data){
  const r=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_TOKEN+"/"+method,{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),
    signal:AbortSignal.timeout(4500)});
  return r.ok && (await r.json()).ok===true;
}
async function postComment(env,id,message){
  if(!/^v[0-9]+\.[0-9]+$/.test(env.META_GRAPH_VERSION||"") || !env.META_PAGE_ACCESS_TOKEN) throw Error("Configuration missing");
  const r=await fetch("https://graph.facebook.com/"+env.META_GRAPH_VERSION+"/"+encodeURIComponent(id)+"/comments",{
    method:"POST",headers:{"Authorization":"Bearer "+env.META_PAGE_ACCESS_TOKEN,"Content-Type":"application/json"},
    body:JSON.stringify({message}),signal:AbortSignal.timeout(5000)});
  if(!r.ok) throw Error("Comment send failed");
}
export class BotSession {
  constructor(state,env){this.storage=state.storage;this.env=env;this.queue=Promise.resolve()}
  async fetch(req){
    let data;try{data=await req.json()}catch(e){return json({ok:false,stage:"parse",exception:errorType(e)},400)}
    let stage="storage-read";
    const track=s=>{stage=s};
    const work=this.queue.then(()=>this.run(data,track));
    this.queue=work.catch(()=>{});
    try{await work;return json({ok:true})}catch(e){return json({ok:false,stage,exception:errorType(e)},502)}
  }
  async alarm(){await this.storage.deleteAll()}
  async run(d,track=()=>{}){
    const s=await this.storage.get("state")||{seen:[],ticket:null};
    track("alarm");
    await this.storage.setAlarm(Date.now()+30*86400e3);
    if(d.action==="take"||d.action==="done"){
      const matches=s.ticket===d.ticket;
      if(matches&&d.action==="done"){
        s.ticket=null;
        await this.storage.put("state",s);
      }
      if(this.env.TELEGRAM_TOKEN) await telegram(this.env,"answerCallbackQuery",{
        callback_query_id:d.callback,text:matches?(d.action==="done"?"Ботын автомат хариултыг сэргээв.":"Хүлээн авлаа. Бот түр зогссон."):"Энэ хүсэлт аль хэдийн хаагдсан."});
      return;
    }
    if(d.action==="comment"){
      if(s.posted) return;
      await postComment(this.env,d.id,d.answer);
      s.posted=true;
      await this.storage.put("state",s);
      return;
    }
    if(d.action!=="message"||s.seen.includes(d.key)) return;
    track("delivery");
    if(!s.ticket){
      if(intent(d.input)==="human"){
        if(!this.env.TELEGRAM_TOKEN || !this.env.TELEGRAM_CHAT_ID || !this.env.TELEGRAM_OPERATORS || this.env.HANDOFF_ENABLED!=="true") {
          await send(this.env,d.id,"Та асуултаа энэ хувийн чатад үлдээгээрэй. Төлбөрийн нууц код, картын мэдээлэл, хувийн зургаа бүү илгээгээрэй.",false,d.input);
        }else{
          const ticket=crypto.randomUUID().replace(/-/g,"").slice(0,10);
          const buttons=[[{text:"Хүлээн авах",callback_data:"take:"+d.id+":"+ticket},{text:"Дуусгах · бот асаах",callback_data:"done:"+d.id+":"+ticket}]];
          const ok=await telegram(this.env,"sendMessage",{
            chat_id:this.env.TELEGRAM_CHAT_ID,
            text:"Дурсамжийн цэцэрлэг · Messenger тусламж\nХүсэлт: "+ticket+"\nЯриаг пэйжийн Inbox-оос үргэлжлүүлнэ. Хувийн зурвасын агуулга энд дамжаагүй.",
            reply_markup:{inline_keyboard:buttons}
          }).catch(()=>false);
          if(ok){
            s.ticket=ticket;
            await this.storage.put("state",s);
            try{await send(this.env,d.id,"Тусламжийн хүсэлт дамжлаа. Дугаар: "+ticket+". Асуудлаа энэ хувийн чатад бичээрэй. Нууц код, картын мэдээлэл, хувийн зураг бүү илгээгээрэй.",false)}catch{}
          }else{
            await send(this.env,d.id,"Автомат мэдэгдэл хүрсэнгүй. Асуултаа энэ хувийн чатад үлдээж болно.",false);
          }
        }
      }else if(this.env.MESSENGER_CARDS_ENABLED==="true"){
        const result=messengerFlow(d.input,s.flow);
        if(result){
          if(intent(d.input)==="hello"){
            // Keep a retry from repeating already accepted pieces of the welcome.
            if(s.welcome?.key!==d.key) s.welcome={key:d.key};
            if(!s.welcome.cover){
              try{ await graphSend(this.env,d.id,welcomeCover); }
              catch(e){ console.warn(JSON.stringify({stage:"welcome-cover",exception:errorType(e)})); }
              s.welcome.cover=true;
              await this.storage.put("state",s);
            }
            let accepted=false;
            try{accepted=await graphSend(this.env,d.id,welcomeButtons());}
            catch(e){if(e?.message!=="Messenger HTTP 400") throw e;}
            if(!accepted) await graphSend(this.env,d.id,result.message);
          }else if(result.cards){
            await sendCatalog(this.env,this.storage,s,d,result.cards,result.fallback);
          }else if(!await graphSend(this.env,d.id,result.message)) await graphSend(this.env,d.id,result.fallback);
          s.flow=result.flow;
        }
      }else await send(this.env,d.id,reply(d.input),true,d.input);
    }
    track("storage-write");
    s.seen=[...s.seen,d.key].slice(-256);await this.storage.put("state",s);
  }
}
