import { intent, normalize, reply, SITE } from './answers.mjs';

const assets='https://garden-chatbot.jakj8334.workers.dev/cards/';
export const welcomeCover={attachment:{type:'image',payload:{url:assets+'welcome-cover.jpg'}}};
const url=SITE+'#packages';
const quick=(title,payload)=>({content_type:'text',title,payload});
const post=(title,payload)=>({type:'postback',title,payload});
const web=(title,url)=>({type:'web_url',title,url});
const menu=[quick('Багц үзэх','PRICE'),quick('Жишээ үзэх','DEMO'),quick('Захиалга өгөх','ORDER')];
const gifts=[quick('Хайртай хүндээ','GIFT_LOVE'),quick('Төрсөн өдөрт','GIFT_BIRTHDAY'),quick('Ойн өдөрт','GIFT_ANNIVERSARY'),quick('Бусад','GIFT_OTHER')];
const giftText=['хайртай хүндээ','төрсөн өдөрт','ойн өдөрт','бусад'];
const plans=[
  {id:'ALBUM',label:'Бидний түүх',alias:'Цахим цомог',price:'7,900₮',sub:'Цахим цомог · 10 хүртэл зураг, захидал, ая.',image:'package-album.png',demo:SITE+'story.html?view=gift'},
  {id:'GARDEN',label:'Нандин дурсамж',alias:'3D цэцэрлэг',price:'39,900₮',sub:'3D цэцэрлэг · 20 хүртэл зураг, автомат аялал.',image:'package-garden.png',demo:SITE+'#gift-garden'},
  {id:'MUSEUM',label:'Хайрын музей',alias:'3D музей',price:'79,900₮',sub:'3D музей · 50 хүртэл зураг, хосын дүр, автомат аялал.',image:'package-museum.png',demo:SITE+'#gift-museum'},
  {id:'PREMIUM',label:'Мөнхийн цэцэрлэг',price:'149,900₮',sub:'Алтан 3D цэцэрлэг · 100 хүртэл зураг, автомат аялал.',image:'package-premium.png',demo:SITE+'#gift-premium'}
];
export const persistentMenu={persistent_menu:[{locale:'default',composer_input_disabled:false,call_to_actions:[
  post('Үнэ хэд вэ?','PRICE'),post('Хэр удаан бэлэн болох вэ?','TIMING'),post('Төлбөрөө яаж төлөх вэ?','PAYMENT'),post('Жишээ үзэх','DEMO')
]}]};
const text=(value,quick_replies)=>({text:value,...(quick_replies?{quick_replies}:{})});
const welcome=()=>text('Сайн байна уу? 🌸 Дурсамжийн цэцэрлэгт тавтай морил.\nХайртай хүндээ зураг, захидлаа цахим цомог эсвэл 3D цэцэрлэг болгож бэлэглээрэй.\nТа юу үзэх вэ?',menu);
export const welcomeButtons=()=>({attachment:{type:'template',payload:{
  template_type:'button',
  text:welcome().text,
  buttons:menu.map(({title,payload})=>post(title,payload))
}}});
const choose=()=>text('Ямар багц захиалах вэ?',plans.map(p=>quick(p.label,'BUY_'+p.id)));
const gift=()=>text('Хэнд зориулсан бэ?',gifts);
const carousel=(items,buttons)=>({attachment:{type:'template',payload:{template_type:'generic',image_aspect_ratio:'horizontal',elements:items.map(p=>({title:p.label+' · '+p.price,subtitle:p.sub,image_url:assets+p.image,buttons:buttons(p)}))}}});
export const packageCatalog=()=>carousel(plans,p=>[post('Энэ багцыг захиалах','BUY_'+p.id),post('Жишээ үзэх','DEMO_'+p.id)]);
const example=p=>carousel([p],p=>[web('Жишээг нээх',p.demo),post('Захиалах','BUY_'+p.id)]);
const checkout=p=>({attachment:{type:'template',payload:{template_type:'button',text:'Баярлалаа ❤️ '+p.label+' сонголоо. Сайт дээр зураг, захидлаа оруулаад үргэлжлүүлээрэй. Асуудал гарвал энд бичээрэй.',buttons:[web('Сайтаар захиалах',url)]}}});
const tid=(t,id)=>t===id.toLowerCase();
export function messengerFlow(input,previous,now=Date.now()){
  const t=normalize(input);
  const state=previous && previous.expires>now ? previous : null;
  const next=(stage,plan)=>({stage,plan,expires:now+30*60000});
  const out=(message,flow=state,fallback)=>({message,flow,fallback});
  const selected=plans.find(p=>tid(t,'BUY_'+p.id)||(state?.stage==='package'&&(t===normalize(p.label)||Boolean(p.alias&&t===normalize(p.alias)))));
  const demoPlan=plans.find(p=>tid(t,'DEMO_'+p.id));
  if(selected) return out(gift(),next('gift',selected.id));
  if(demoPlan) return out(example(demoPlan),state,text('Жишээ: '+demoPlan.demo,menu));
  if(gifts.some(g=>tid(t,g.payload)) || (state?.stage==='gift'&&giftText.includes(t))){
    const p=plans.find(x=>x.id===state?.plan);
    if(!p) return out(choose(),next('package'));
    return out(checkout(p),null,text('Баярлалаа ❤️ '+p.label+' сонголоо. Зураг, захидлаа оруулаад үргэлжлүүлээрэй: '+url,menu));
  }
  if(/төлбөр|qpay|шилжүүл|tolbor|payment/.test(t)&&intent(t)!=='human') return out(text(reply('төлбөр'),menu));
  if(/хэр удаан|хэзээ бэлэн|хэд хоног|^timing$/.test(t)) return out(text('Бэлэн болох хугацаа багцаас хамаарна. Тодорхой өдөр хэрэгтэй бол захиалахаасаа өмнө энэ чатад бичиж лавлаарай.',menu));
  if(intent(t)==='human') return null;
  if(/захиал|^order$|zahial/.test(t)) return out(choose(),next('package'));
  if(/үнэ|хэд вэ|хэдэн төгрөг|^багц$|^багц үзэх$|^price$/.test(t)||intent(t)==='price') return out(packageCatalog(),state,text(reply('үнэ'),menu));
  const direct=plans.find(p=>({album:'ALBUM',garden:'GARDEN',museum:'MUSEUM',premium:'PREMIUM'})[intent(t)]===p.id);
  if(direct&&/жишээ|демо|demo/.test(t)) return out(example(direct),state,text('Жишээ: '+direct.demo,menu));
  if(direct) return out(carousel([direct],p=>[post('Энэ багцыг захиалах','BUY_'+p.id),post('Жишээ үзэх','DEMO_'+p.id)]),state,text(reply(input),menu));
  if(/жишээ|үзэх|^demo$|uzeh/.test(t)) return out(text('Цахим цомог, 3D бэлгийн ажилладаг жишээг эндээс үзээрэй: '+url,menu));
  if(intent(t)==='hello') return out(welcome(),null);
  if(state?.stage==='package') return out(choose());
  if(state?.stage==='gift') return out(gift());
  if(intent(t)==='unknown') return out(welcome(),null);
  return out(text(reply(input),menu));
}
