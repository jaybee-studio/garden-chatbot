import { intent, SITE } from './answers.mjs';

const ASSET_HOST = 'https://garden-chatbot.jakj8334.workers.dev/cards/';
const packages = SITE + '#packages';
const help = SITE + '#buyer-help';
const link = (title, url) => ({ type:'web_url', title, url });
const card = (name, caption, image, buttons) => ({
  title:name, subtitle:caption, ...(image ? {image_url:ASSET_HOST+image+'.jpg'} : {}), buttons
});
export function messengerCard(input) {
  const browse = link('Багц, жишээ үзэх', packages);
  const garden = card('Нандин дурсамж · 39,900₮','Алхаж үзэх 3D цэцэрлэгийн танилцуулга зураг.', 'garden',[browse]);
  const museum = card('Хайрын музей · 79,900₮','Дурсамжийн 3D үзэсгэлэнгийн танилцуулга зураг.', 'museum',[browse]);
  let elements;
  switch (intent(input)) {
    case 'price':
      elements = [card('Багц, үнэ','Цахим цомог 7,900₮ · 3D бэлэг 39,900₮-өөс','price',[link('Бүх багцыг харьцуулах',packages)]), garden, museum,
      card('Мөнхийн цэцэрлэг · 149,900₮','Дэлгэрэнгүй нөхцөл, жишээг сайтаас үзээрэй.',null,[browse])]; break;
    case 'garden': elements = [garden]; break;
    case 'museum': elements = [museum]; break;
    case 'demo':
      elements = [card('3D жишээ үзэх','Энэ бол танилцуулга зураг. Ажилладаг жишээг сайтаас нээнэ.','demo',[browse])]; break;
    case 'order':
      elements = [card('Захиалах','Багцаа сонгоод сайт дээр захиалгаа үргэлжлүүлээрэй.','order',[link('Багцаа сонгох',packages)])]; break;
    case 'human':
      elements = [card('Тусламж авах','Саналаа энэ чатад бичээрэй. Картын дугаар, нууц код бүү илгээгээрэй.','support',[link('Тусламжийн заавар',help)])]; break;
    default: return null;
  }
  return {type:'template',payload:{template_type:'generic',image_aspect_ratio:'square',elements}};
}
