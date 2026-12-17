# راه‌اندازی تولید تصویر هوش مصنوعی در PLANET

## معماری فعلی

تولید تصویر واقعی از طریق **Cloudflare Workers AI** انجام می‌شود. برای این مسیر:
- نیازی به R2، حساب OpenAI یا کلید API خارجی نیست.
- Worker مستقل PLANET به binding مدل Workers AI با نام AI و یک Secret به نام PLANET_ACCESS_CODE نیاز دارد.
- تصویر تولیدشده به برنامه بازگردانده و در IndexedDB همان دستگاه ذخیره می‌شود. بنابراین بازکردن دوبارهٔ همان گونه روی همان دستگاه دوباره مدل را اجرا نمی‌کند.
- تصاویر بین دستگاه‌های مختلف مشترک نمی‌شوند؛ ذخیره‌سازی مشترک ابری می‌تواند بعداً جداگانه اضافه شود.
- گیاهان و فرم‌های گیاهی/رشته‌ای در سمت برنامه و Worker از تولید پرترهٔ جانوری کنار گذاشته می‌شوند.

ژنوم ۱۶۸ بازی PLANET مصنوعی و آموزشی است. تصویر خروجی یک پیشنهاد هنری بر پایهٔ صفات دیجیتال و توصیف محیط است، نه پیش‌بینی زیستیِ اعتبارسنجی‌شده.

## مدل و هزینه

مدل پیش‌فرض FLUX.2 Dev است؛ Cloudflare آن را مدل تولید تصویر با خروجی واقع‌گرایانه و جزئیات بالا معرفی می‌کند. اندازهٔ خروجی روی 360×360 پیکسل قفل شده و تعداد گام‌ها 25 است. Worker ابعاد بزرگ‌تر از 360 را به‌صورت سمت‌سرور رد/محدود می‌کند؛ بنابراین تنظیم محیط نمی‌تواند مصرف خروجی را ناخواسته افزایش دهد. تنظیمات در پوشهٔ services/image-generation-worker قرار دارند.

بر اساس نرخ اعلام‌شده در صفحهٔ مدل Cloudflare، خروجی FLUX.2 Dev برای 1024×1024 با 25 گام تقریباً:
1 tile × 25 step × $0.00041 = **حدود $0.01025 برای هر تصویر 360×360**.
برای مقایسه، 1024×1024 چهار کاشی خروجی می‌خواهد و حدود $0.041 می‌شود؛ پس اندازهٔ 360، هزینهٔ خروجی هر تصویر را تقریباً 75٪ پایین می‌آورد، درحالی‌که تعداد گام‌های 25 برای جزئیات حفظ می‌شود.
Workers AI در سهمیهٔ رایگان فعلی 10,000 Neurons در روز دارد. FLUX.2 Dev برای هر کاشی خروجی و هر گام 37.50 Neurons مصرف می‌کند؛ بنابراین 360×360 با 25 گام حدود 937.5 Neurons است، یعنی حداکثر حدود 10 تصویر در روز از این سهمیه، اگر هیچ مدل Workers AI دیگری در حساب مصرف نکند. سقف مصرف روزانه در سطح سرویس اعمال می‌شود؛ پس از عبور، درخواست‌های بعدی تا ریست سهمیه رد می‌شوند، نه اینکه کل حساب Cloudflare مسدود شود. مصرف را در داشبورد AI کنترل کن.

## استقرار در Cloudflare

### روش داشبورد

1. در Cloudflare Dashboard وارد Workers & Pages شو.
2. یک Worker مستقل با نام planet-image-generation-worker ایجاد کن.
3. کد فایل services/image-generation-worker/index.js را در آن قرار بده.
4. در Settings → Bindings → Workers AI یک binding اضافه کن:
   - Variable name: AI
   - Binding type: Workers AI
5. در Settings → Variables and Secrets یک Secret اضافه کن:
   - Name: PLANET_ACCESS_CODE
   - Value: یک رمز تصادفی بلند که خودت نگه می‌داری.
6. این Variables را تعریف کن:
   - IMAGE_MODEL = @cf/black-forest-labs/flux-2-dev
   - IMAGE_STEPS = 25
   - IMAGE_WIDTH = 360
   - IMAGE_HEIGHT = 360
   - IMAGE_GUIDANCE = 4.5
   - ALLOWED_ORIGINS = https://karafarin12800-del.github.io
7. Worker را Deploy کن و آدرس Health آن را باز کن. مقدارهای configured، aiBindingPresent و accessCodePresent باید true باشند.
8. در PLANET، در پنجرهٔ تولید تصویر، URL سرویس را تا انتهای /generate و کد PLANET_ACCESS_CODE را وارد و ذخیره کن.

### روش خط فرمان (اختیاری)

در پوشهٔ services/image-generation-worker:

    npx wrangler login
    npx wrangler secret put PLANET_ACCESS_CODE
    npx wrangler deploy

فایل wrangler.toml binding مدل را از طریق بخش ai تنظیم می‌کند. هیچ کلید API در برنامه یا مخزن GitHub قرار نده.

## کنترل‌های امنیتی

- Worker فقط Originهای مشخص‌شده را می‌پذیرد و کد دسترسی را پیش از اجرای مدل بررسی می‌کند.
- هر IP در هر پنجرهٔ 5 دقیقه‌ای حداکثر 3 درخواست می‌تواند بفرستد. این محدودکننده در حافظهٔ isolate است و به‌تنهایی سهمیه‌بندی سراسری یا تضمین سخت هزینه نیست؛ قبل از انتشار عمومی، Rate Limiting سراسری را هم در Cloudflare فعال کن.
- هر درخواست فقط یک تصویر تولید می‌کند. گونه باید ویژه، جانوری و بزرگ‌تر از 10 سانتی‌متر باشد.
- کد دسترسی فقط در Secret سمت Worker نگهداری شود؛ در GitHub، کد برنامه یا فایل APK قرار نگیرد.
- تصاویر روی دستگاه در IndexedDB ذخیره می‌شوند. داده‌های قدیمی حذف نمی‌شوند؛ کلکسیون فقط تصاویر AI یکتا و واجد شرایط را نشان می‌دهد.

## API

- GET /health: وضعیت اتصال binding، Secret و مدل را بدون نمایش مقدار Secret برمی‌گرداند.
- POST /generate: بدنهٔ JSON شامل prompt، genome، cacheIdentity، form، diet، special و bodyLengthCm؛ هدر X-Planet-Access-Code الزامی است.
- پاسخ شامل imageBase64، mimeType، model، ابعاد، تعداد گام‌ها و منشأ تولید است.
