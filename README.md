# ClassQuest (Demo)

AI agent بيسمع المحاضرة (عربي / English / ميكس) ويحوّلها لجولات لعب بين فرق الطلبة على موبايلاتهم.

**Stack:** Node.js (JavaScript) + Express + Socket.IO + HTML/CSS/JS. الـ AI عن طريق Claude API (اختياري).

## التشغيل في VS Code
1. نزّلي Node.js (النسخة LTS، 18 أو أحدث) من nodejs.org
2. افتحي الفولدر في VS Code: File > Open Folder
3. افتحي Terminal (Ctrl + `) واكتبي:
   ```
   npm install
   copy .env.example .env      (على Mac/Linux: cp .env.example .env)
   npm start
   ```
4. افتحي http://localhost:3000 على اللابتوب (شاشة المحاضر / الـ projector)
5. الطلبة يعملوا Scan للـ QR من موبايلاتهم. لازم الموبايل والابتوب على نفس الـ WiFi.

## وضع الفيديو (Demo mode)
- اضغطي **+ Demo players** علشان 12 لاعب وهمي يلعبوا، وشغلي موبايل أو اتنين حقيقيين.
- اضغطي **Simulate lecture** والمحاضرة الجاهزة (Deep Learning بالمصري + English) هتشتغل لوحدها.
  الجولات بتطلع نفسها في كل تسجيل، حتى لو المايك باظ.
- الجولة الثالثة متظبطة إن أغلب الفريق يغلط، فبيظهر اقتراح الـ AI وزرار **Run rematch round**.

## وضع الـ AI الحقيقي
1. هاتي API key من console.anthropic.com وحطيه في `.env` قدّام `ANTHROPIC_API_KEY=`
2. اضغطي **Start mic** (بيشتغل على Chrome / Edge) واتكلمي. الـ agent بيستنى الفكرة تخلص وبعدين يعمل جولة.
3. اختاري لغة المايك من القايمة (Arabic Egypt للميكس المصري).

## لو الموبايلات مش بتفتح اللينك
- اتأكدي إن الـ Firewall سامح للـ Node.js على الشبكات الخاصة.
- بديل: شغلي `ngrok http 3000` (أو cloudflared) وحطي اللينك في `PUBLIC_URL` جوه `.env` وأعيدي التشغيل.

## الشعارات
شعار ClassQuest وشعارات الفرق ورسومات الخريطة والدوري والـ Golem موجودة في `public/img/`. لتبديل شعار أو صورة فريق، شوفي [دليل الديمو](DEMO_GUIDE.md#classquest-branding).

## الملفات
- `server.js` : المحرك (الجلسة، الجولات، النقاط، الـ combo، الـ AI، الـ demo)
- `public/lecturer.html` : شاشة المحاضر (QR، transcript، الـ agent، dashboard، World map، League، Boss)
- `public/student.html` : شاشة الطالب على الموبايل
- `public/style.css` : الستايل

## شغال فعلاً مقابل sample data
شغال: QR، الـ transcript، توليد الجولات بالعربي والإنجليزي، شاشة الطالب (timer, combo, shields)، الـ scores، الـ dashboard، "I'm lost"، الـ rematch.
Sample data: الـ World map والـ League والـ Boss (زي ما في البريف).
