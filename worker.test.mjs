import test from 'node:test';
import assert from 'node:assert/strict';
import { commentReply } from './answers.mjs';
import worker,{reply,BotSession} from './worker.mjs';
test('prices',()=>assert.match(reply('үнэ'),/39,900₮[\s\S]*79,900₮[\s\S]*149,900₮/));
test('greeting',()=>assert.match(reply('сайн байна уу'),/тавтай морилно/));
test('order',()=>assert.match(reply('ORDER'),/захиалгын алхмууд/));
test('demo',()=>assert.match(reply('DEMO'),/dursamj\.online/));
test('payment',()=>assert.match(reply('төлбөр'),/дахин төлөхөөсөө/));
test('verification',async()=>{let r=await worker.fetch(new Request('https://example.test/webhook?hub.mode=subscribe&hub.verify_token=ok&hub.challenge=abc'),{VERIFY_TOKEN:'ok'});assert.equal(await r.text(),'abc')});
test('reject unsigned',async()=>{let r=await worker.fetch(new Request('https://example.test/webhook',{method:'POST',body:'{}'}),{META_APP_SECRET:'secret'});assert.equal(r.status,403)});

test('current album and museum names',()=>{assert.match(reply('Бидний түүх'),/7,900₮/);assert.match(reply('Хайрын музей хэд вэ?'),/79,900₮/);assert.match(reply('багц'),/Бидний түүх/);});
test('does not expose data in comment replies',()=>{for(const t of ['үнэ 99999999','мөнгө хасагдсан','яаж захиалах вэ гэдгийг асууя','даваа@example.com','захиалга маань ирээгүй','сайн уу','гоё байна']) assert.equal(commentReply(t),null);assert.match(commentReply('үнэ хэд вэ?'),/7,900/);assert.match(commentReply('яаж захиалах вэ?'),/сайтаас/);});
test('session pausing, retry suppression and reopening',async()=>{
  const orig=globalThis.fetch;
  const calls=[];const mem=new Map();
  globalThis.fetch=async(url,o)=>{calls.push([String(url),JSON.parse(o.body)]);return Response.json({ok:true})};
  try{
    const s=new BotSession({storage:{get:k=>mem.get(k),put:(k,v)=>mem.set(k,structuredClone(v)),setAlarm:()=>{}}},{META_GRAPH_VERSION:'v26.0',META_PAGE_ID:'123',META_PAGE_ACCESS_TOKEN:'mock',TELEGRAM_TOKEN:'mock',TELEGRAM_CHAT_ID:'123',TELEGRAM_OPERATORS:'12',HANDOFF_ENABLED:'true'});
    const event=(key,input)=>s.run({action:'message',key,input,id:'99'});
    await event('1','үнэ');await event('1','үнэ');assert.equal(calls.length,1);
    await event('2','ажилтантай ярих');assert.equal(calls.length,3);
    assert.match(calls[2][1].message.text,/хүсэлт дамжлаа/);
    await event('3','туслаарай');assert.equal(calls.length,3);
    const ticket=mem.get('state').ticket;
    await s.run({action:'done',ticket:'wrong',callback:'x'});
    await event('4','үнэ');assert.equal(calls.length,4);
    await s.run({action:'done',ticket,callback:'x'});
    await event('5','үнэ');assert.equal(calls.length,6);
  }finally{globalThis.fetch=orig}
});
test('signed timestamp formats reach only the intended Page session',async()=>{
  const now=Date.now(), key='example-secret';
  const events=[
    {sender:{id:'987'},timestamp:now,message:{mid:'number',text:'Үнэ?'}},
    {sender:{id:'987'},timestamp:String(Math.floor(now/1000)),message:{mid:'seconds',text:'Демо'}},
    {sender:{id:'987'},timestamp:String(now),message:{mid:'string',text:'Хайрын музей'}},
    {sender:{id:'987'},timestamp:now-24*3600e3,message:{mid:'expired',text:'Үнэ?'}},
    {sender:{id:'987'},timestamp:now,message:{mid:'echo',text:'Үнэ?',is_echo:true}},
  ];
  const body=JSON.stringify({object:'page',entry:[{id:'111',messaging:events},{id:'222',messaging:events}]});
  const secret=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=Buffer.from(await crypto.subtle.sign('HMAC',secret,new TextEncoder().encode(body))).toString('hex');
  const captured=[];
  const env={META_PAGE_ID:'111',META_APP_SECRET:key,SESSIONS:{idFromName:n=>n,get:n=>({fetch:async(u,r)=>{captured.push([n,JSON.parse(r.body).key]);return new Response('ok')}})}};
  const res=await worker.fetch(new Request('https://example.test/webhook',{method:'POST',body,headers:{'X-Hub-Signature-256':'sha256='+signature}}),env);
  assert.equal(res.status,200);
  assert.deepEqual(captured,[['messenger:987','number'],['messenger:987','seconds'],['messenger:987','string']]);
});

test('the two exact Android test messages choose the right answers',()=>{
  assert.match(reply('Багц хэд вэ'),/39,900₮/);
  assert.match(reply('Hi'),/тавтай морилно/);
  assert.match(reply('bagts hed we'),/39,900₮/);
  assert.match(reply('захиалга өгөх'),/захиалг/i);
  assert.match(reply('мөнгө хасагдсан, багц ирээгүй'),/ажилтантай/);
});

test('card assets are present and package tiles link only to Dursamj',async()=>{
  const {messengerCard}=await import('./messenger-cards.mjs');
  const {access}=await import('node:fs/promises');
  for(const input of ['Багц хэд вэ','Хайрын музей','демо','Тусламж авах','Захиалах']) {
    const rich=messengerCard(input);
    assert.equal(rich.payload.template_type,'generic');
    for(const item of rich.payload.elements){
      assert.ok(item.title.length<=80 && item.subtitle.length<=80);
      for(const button of item.buttons) {
        if(button.type==='web_url') assert.equal(new URL(button.url).origin,'https://dursamj.online');
        else assert.match(button.payload,/^(BUY|DEMO)_(ALBUM|GARDEN|MUSEUM|PREMIUM)$/);
      }
      if(item.image_url)await access(new URL('.'+new URL(item.image_url).pathname, new URL('./public/',import.meta.url)));
    }
  }
  assert.equal(messengerCard('Hi'),null);
});

test('custom Messenger route produces cards or falls back to text on rejected card',async()=>{
  const orig=globalThis.fetch;
  const sent=[];
  const mem=new Map();
  globalThis.fetch=async(url,o)=>{
    const msg=JSON.parse(o.body).message;
    sent.push(msg);
    return msg.attachment && sent.length===1
      ? Response.json({error:{code:100}},{status:400})
      : Response.json({message_id:'mock'});
  };
  try {
    const env={META_GRAPH_VERSION:'v26.0',META_PAGE_ACCESS_TOKEN:'mock',META_PAGE_ID:'123',MESSENGER_CARDS_ENABLED:'true'};
    const s=new BotSession({storage:{get:k=>mem.get(k),put:(k,v)=>mem.set(k,v),setAlarm:()=>{}}},env);
    await s.run({action:'message',id:'99',key:'1',input:'Багц хэд вэ'});
    assert.equal(sent[0].attachment.payload.elements.length,4);
    assert.match(sent[1].text,/39,900₮[\s\S]*149,900₮/);
    await s.run({action:'message',id:'99',key:'2',input:'Hi'});
    assert.equal(sent[2].attachment.type,'image');
    assert.match(sent[2].attachment.payload.url,/welcome-cover\.jpg$/);
    const greeting=sent[3].attachment.payload;
    assert.equal(greeting.template_type,'button');
    assert.match(greeting.text,/тавтай морил/);
    assert.deepEqual(greeting.buttons.map(x=>x.title),['Багц үзэх','Жишээ үзэх','Захиалга өгөх']);
    assert.deepEqual(greeting.buttons.map(x=>x.payload),['PRICE','DEMO','ORDER']);
    await s.run({action:'message',id:'99',key:'2',input:'Hi'});
    assert.equal(sent.length,4);
    await s.run({action:'message',id:'99',key:'price',input:'PRICE'});
    assert.deepEqual(sent[4].attachment.payload.elements.map(x=>x.title.split(' · ')[0]),['Бидний түүх','Нандин дурсамж','Хайрын музей','Мөнхийн цэцэрлэг']);
    assert.equal(sent.length,5);
    await s.run({action:'message',id:'99',key:'3',input:'санал хүсэлт'});
    assert.match(sent[5].attachment.payload.elements[0].title,/Тусламж/);
  } finally {globalThis.fetch=orig;}
});

test('three welcome choices, four package cards and two-step order',async()=>{
  const {messengerFlow,persistentMenu}=await import('./messenger-flow.mjs');
  assert.deepEqual(messengerFlow('Hi').message.quick_replies.map(x=>x.title),['Багц үзэх','Жишээ үзэх','Захиалга өгөх']);
  const catalog=messengerFlow('Багц хэд вэ').message.attachment.payload.elements;
  assert.equal(catalog.length,4);
  assert.match(catalog[2].title,/79,900/);
  assert.equal(catalog[2].buttons[0].payload,'BUY_MUSEUM');
  const step1=messengerFlow('Захиалах');
  assert.equal(step1.message.quick_replies.length,4);
  const step2=messengerFlow('BUY_MUSEUM',step1.flow);
  assert.equal(step2.message.quick_replies.length,4);
  assert.equal(step2.flow.plan,'MUSEUM');
  const end=messengerFlow('GIFT_BIRTHDAY',step2.flow);
  assert.equal(end.flow,null);
  assert.match(end.message.attachment.payload.text,/Хайрын музей сонголоо/);
  assert.equal(end.message.attachment.payload.buttons[0].title,'Сайтаар захиалах');
  assert.equal(end.message.attachment.payload.buttons[0].url,'https://dursamj.online/#packages');
  assert.ok(!JSON.stringify(end.flow).includes('BIRTHDAY'));
  assert.equal(messengerFlow('GIFT_LOVE',step2.flow,Date.now()+31*60000).flow.stage,'package');
  assert.equal(persistentMenu.persistent_menu[0].call_to_actions.length,4);
  assert.match(messengerFlow('шилжүүлж болох уу').message.text,/төлбөрийн заавр/);
});

test('welcome still sends greeting and choices when media uploads fail',async()=>{
  const orig=globalThis.fetch;
  const sent=[];
  globalThis.fetch=async(url,o)=>{
    const msg=JSON.parse(o.body).message;
    sent.push(msg);
    return msg.attachment
      ? Response.json({error:{code:100,error_subcode:42}},{status:400})
      : Response.json({message_id:'mock'});
  };
  try{
    const mem=new Map();
    const env={META_GRAPH_VERSION:'v26.0',META_PAGE_ACCESS_TOKEN:'mock',META_PAGE_ID:'123',MESSENGER_CARDS_ENABLED:'true'};
    const s=new BotSession({storage:{get:k=>mem.get(k),put:(k,v)=>mem.set(k,v),setAlarm:()=>{}}},env);
    await s.run({action:'message',id:'99',key:'welcome',input:'GET_STARTED'});
    assert.equal(sent[0].attachment.type,'image');
    assert.equal(sent[1].attachment.payload.template_type,'button');
    assert.match(sent[2].text,/тавтай морил/);
    assert.equal(sent[2].quick_replies.length,3);
  }finally{globalThis.fetch=orig;}
});


test('all four exact assets, example buttons and two-step paths are wired',async()=>{
  const {messengerFlow}=await import('./messenger-flow.mjs');
  const {readFile}=await import('node:fs/promises');
  const {createHash}=await import('node:crypto');
  const catalog=messengerFlow('PRICE').message.attachment.payload;
  assert.equal(catalog.image_aspect_ratio,'horizontal');
  const files=Object.entries(PACKAGE_IMAGE_SHA256);
  const order=messengerFlow('ORDER');
  assert.deepEqual(order.message.quick_replies.map(x=>x.payload), files.map(([id])=>'BUY_'+id.toUpperCase()));
  for (const [i,[id,sha]] of files.entries()){
    const card=catalog.elements[i], suffix=id.toUpperCase();
    assert.match(card.image_url,new RegExp('/cards/package-'+id+'[.]png$'));
    assert.equal(new URL(card.image_url).origin,'https://garden-chatbot.jakj8334.workers.dev');
    const bytes=await readFile(new URL('./public'+new URL(card.image_url).pathname,import.meta.url));
    assert.equal(bytes.readUInt32BE(16),1200);
    assert.equal(bytes.readUInt32BE(20),628);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
    assert.deepEqual(card.buttons.map(x=>x.payload),['BUY_'+suffix,'DEMO_'+suffix]);
    const gift=messengerFlow(card.buttons[0].payload,order.flow);
    assert.equal(gift.flow.plan,suffix);
    assert.ok(messengerFlow('GIFT_OTHER',gift.flow).message.attachment.payload.text.includes(card.title.split(' · ')[0]));
    const example=messengerFlow(card.buttons[1].payload).message.attachment.payload.elements[0];
    assert.equal(example.image_url,card.image_url);
    assert.equal(new URL(example.buttons[0].url).origin,'https://dursamj.online');
    assert.equal(example.buttons[1].payload,'BUY_'+suffix);
  }
  assert.equal(messengerFlow('Мөнхийн цэцэрлэг').message.attachment.payload.elements[0].title,'Мөнхийн цэцэрлэг · 149,900₮');
  assert.equal(messengerFlow('3D музей',order.flow).flow.plan,'MUSEUM');
});

const PACKAGE_IMAGE_SHA256 = {
  "album": "221fc3f13d7264da27da7f16608514f5f03e87637ef3db0ba21fe46e539a8268",
  "garden": "c8fd4afe7eff44f5767414021e1e93b9fbcc262c589331aaec9abcbe45d0fd3a",
  "museum": "98964143a406c1f1b334df020b69be3b086086695629f285dbe6e287af769009",
  "premium": "ffe6aa9310e0f095fe2094c8472cc616c1c30d2ce0889858ab31b9affbea4c5e"
};


test('promo and greeting keywords all send cover followed by the same three vertical choices',async()=>{
  const orig=globalThis.fetch, sent=[], mem=new Map();
  globalThis.fetch=async(_url,o)=>{
    sent.push(JSON.parse(o.body).message);
    return Response.json({message_id:'mock'});
  };
  try {
    const env={META_GRAPH_VERSION:'v26.0',META_PAGE_ACCESS_TOKEN:'mock',META_PAGE_ID:'123',MESSENGER_CARDS_ENABLED:'true'};
    const s=new BotSession({storage:{get:k=>mem.get(k),put:(k,v)=>mem.set(k,structuredClone(v)),setAlarm:()=>{}}},env);
    const greet=['Дурсамж','«ДУРСАМЖ»!','dursamj','Hi','Сайн уу','Сайн байна уу','сну','SNU','GET_STARTED'];
    for (const [i,input] of greet.entries()){
      const from=sent.length;
      const event={action:'message',id:'99',key:'greeting-'+i,input};
      await s.run(event);
      assert.equal(sent.length,from+2,input);
      assert.equal(sent[from].attachment.type,'image',input);
      assert.match(sent[from].attachment.payload.url,/welcome-cover[.]jpg$/,input);
      const menu=sent[from+1].attachment.payload;
      assert.equal(menu.template_type,'button',input);
      assert.match(menu.text,/тавтай морил/,input);
      assert.deepEqual(menu.buttons.map(x=>[x.title,x.payload]),[
        ['Багц үзэх','PRICE'],['Жишээ үзэх','DEMO'],['Захиалга өгөх','ORDER']
      ],input);
      await s.run(event);
      assert.equal(sent.length,from+2,input+' duplicate');
    }
    await s.run({action:'message',id:'99',key:'catalog-after-keyword',input:'PRICE'});
    assert.equal(sent.at(-1).attachment.payload.elements.length,4);
  } finally {globalThis.fetch=orig;}
});
