# Дурсамжийн цэцэрлэгт хүрээлэн — Messenger chatbot

Дүрэмд суурилсан Монгол хэлний борлуулалтын туслах. AI API болон өгөгдлийн сан шаардахгүй.

## Cloudflare Workers
1. Create Worker / Import Git repository, сонгох: garden-chatbot.
2. Deploy command: npx wrangler deploy.
3. Worker Settings → Variables and Secrets: META_APP_SECRET, META_PAGE_ACCESS_TOKEN, VERIFY_TOKEN (бүгд Secret), META_PAGE_ID=61597420502048, META_GRAPH_VERSION (Meta App Dashboard дахь дэмжигдсэн хувилбар).
4. Meta App Dashboard: Messenger бүтээгдэхүүн, тухайн пэйжийн access token; webhook URL = Worker URL + /webhook. Verify token нь Worker-тэй яг адил. messages, messaging_postbacks event-д subscribe.
5. App-ийн эрх, review/live mode болон пэйжийн холболтыг Meta дээр баталгаажуул. Development mode-д app role-той хэрэглэгчээр тест хийнэ.

Нууц түлхүүрүүдийг GitHub-д хэзээ ч commit хийхгүй. Бот зөвхөн хэрэглэгчийн ирүүлсэн зурваст хариулна. Захиалгын мэдээллийг одоо байгаа сайтаар илгээж, Telegram холболтыг дахин үүсгэхгүй. Нэг webhook batch дотор давхардлыг шүүнэ; өөр өөр webhook retry хооронд байнгын deduplication хийхгүй. Пэйжийн автомат instant reply давхар ажиллаж байвал нэгийг нь идэвхгүй болгоно.

## Test
`node --test worker.test.mjs`
