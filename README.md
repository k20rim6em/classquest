# ClassQuest

AI agent بيسمع المحاضرة (عربي / English / ميكس) ويحوّلها لجولات لعب بين فرق الطلبة على موبايلاتهم. المحاضر مش بيحضّر أي حاجة.

*An AI agent listens to a live lecture and turns it into team challenges on students' phones, in Arabic and English.*

**Stack:** Node.js + Express + Socket.IO + HTML/CSS/JS. الـ AI: Google Gemini أو Groq (الاتنين ليهم free tier)، و Claude اختياري. مفيش database ولا حسابات.

## التشغيل
1. نزّلوا Node.js (نسخة LTS) من nodejs.org
2. افتحوا Terminal جوه الفولدر واكتبوا:
   ```
   npm install
   npm start
   ```
3. افتحوا http://localhost:3000 على اللابتوب واختاروا **Open a class**. دي شاشة المحاضر / الـ projector.
4. الطلبة يعملوا Scan للـ QR. لازم الموبايل واللابتوب على نفس الـ WiFi.

## وضع الفيديو (Demo mode)
- **+ Demo players**: بيضيف 12 لاعب وهمي، ومعاهم موبايل أو اتنين حقيقيين.
- **Simulate lecture**: محاضرة Deep Learning جاهزة بتشتغل لوحدها (حوالي دقيقتين ونص)، من غير مايك ولا AI key.
- الجولة الثالثة متظبطة إن أغلب الطلبة يغلطوا، فبيظهر اقتراح الـ AI والـ rematch.
- خطوات التسجيل وتبديل الشعارات في [DEMO_GUIDE.md](DEMO_GUIDE.md).

## الـ AI الحقيقي
1. هاتوا key مجاني من https://aistudio.google.com/apikey
2. انسخوا `.env.example` باسم `.env` وحطوا الـ key قدام `GEMINI_API_KEY=` وبعدين شغّلوا `npm start` تاني. لازم تشوفوا **AI: live** فوق.
3. اختاروا لغة المايك، اضغطوا **Start mic** (Chrome أو Edge) واتكلموا. الـ agent بيستنى الفكرة تخلص وبعدين يعمل جولة.
4. **Start round now** بيعمل جولة فوراً من آخر 3 دقايق.

من غير key، المايك بيشتغل بأسئلة جاهزة عن الـ learning rate والـ gradient descent والـ loss والـ SGD بس. ملف `.env` ممنوع يترفع على GitHub.

## لينك أونلاين (Render)
1. ارفعوا الكود على GitHub.
2. من render.com اختاروا **New > Blueprint** واختاروا الـ repo. ملف `render.yaml` فيه كل الإعدادات.
3. حطوا `GEMINI_API_KEY` لما يطلبه.

الخطة المجانية بتنام لما محدش يستخدمها، فافتحوا اللينك قبل العرض بدقيقتين. الجلسات في الـ memory، يعني أي restart بيبدأ بكود جديد. Vercel مش مناسب هنا لأن اللعبة محتاجة server شغال طول الوقت.

## لو الموبايلات مش بتفتح اللينك
- اسمحوا لـ Node.js في الـ Windows Firewall على الشبكة اللي إنتم عليها.
- WiFi الجامعة ممكن يمنع الأجهزة تشوف بعض. استخدموا hotspot من موبايل أو لينك Render.
- أو شغّلوا `ngrok http 3000` وحطوا اللينك في `PUBLIC_URL` جوه `.env`.

## الملفات
- `server.js`: الصفحات، أكواد الجلسات، والـ QR
- `lib/session.js`: محاضرة واحدة (الفرق، الجولات، النقاط، الخريطة، الـ Golem، التقرير)
- `lib/rounds.js`: توليد الجولات والتصحيح والأسئلة الجاهزة
- `lib/llm.js`: الملف الوحيد اللي بيكلم الـ AI
- `lib/demo.js`: المحاضرة الجاهزة
- `public/`: الشاشات (`index`, `lecturer`, `student`) والستايل والصور

## الاختبارات
```
npm test            # قواعد اللعبة، الصلاحيات، وردود الـ AI (حوالي دقيقة)
npm run test:demo   # الديمو كامل (حوالي 3 دقايق)
```

## شغال فعلاً مقابل sample data
- **شغال:** الـ QR، الـ transcript، توليد الجولات، الـ timer والـ combo والـ shields، النقاط، الـ dashboard، "I'm lost"، الـ rematch، الـ World map، الـ Golem، التقرير، والـ XP والـ levels (محفوظين على موبايل الطالب).
- **Sample data:** نقاط الـ League القديمة والفرق المنافسة.
- **لسه:** الدفاع اليومي عن الخريطة، وحفظ التقدم على السيرفر بين المحاضرات.
