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
