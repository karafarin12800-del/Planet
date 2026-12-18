# راه‌اندازی تصویر مشترک موجودات PLANET

## رفتار نهایی

- هر سیاره فقط **یک پرترهٔ مشترک** دارد. بازیکن ابتدا فهرست موجودات جانوریِ واجد شرایط را می‌بیند و با مشخصات ژنومی، فرم بدن، زیستگاه، اندازه، نسل و توانایی‌ها یکی را انتخاب می‌کند.
- گزینه‌ها بر اساس شاخص توانمندیِ صفات شبیه‌سازی مرتب می‌شوند، اما انتخاب نهایی با خود بازیکن است.
- تنها وقتی بازیکن دکمهٔ تولید را می‌زند، انتخاب سیاره در D1 رزرو می‌شود. از آن لحظه، انتخاب برای همهٔ بازیکنان ثابت است؛ تصویر جایگزین یا تنوع دوم برای همان سیاره تولید نمی‌شود.
- اگر دو بازیکن هم‌زمان تولید همان سیاره را شروع کنند، قفل سراسری D1 اجازه نمی‌دهد دو درخواست هزینه‌دار به مدل بروند. بازیکن دوم وضعیت تولید را می‌بیند و پس از آماده‌شدن همان تصویر را دریافت می‌کند.
- تصویر تولیدشده در حافظهٔ مرکزی D1 ذخیره می‌شود. بازیکنان دیگر به‌جای اجرای دوبارهٔ FLUX همان فایل ذخیره‌شده را می‌گیرند.
- کلید جهانی تصویر بر اساس هویت پایدار تصویر/ژنوم، prompt، مدل و تنظیمات خروجی است؛ اگر تصویر با همان هویت از قبل موجود باشد، از حافظهٔ مشترک بازیابی می‌شود.
- IndexedDB روی دستگاه فقط حافظهٔ محلی کمکی است؛ مرجع نهایی، D1 سرور است.
- گیاهان، قارچ‌ها و فرم‌های گیاهی/رشته‌ای تصویر جانوری دریافت نمی‌کنند.

ژنوم بازی PLANET مصنوعی و آموزشی است. تصویر خروجی پیشنهاد هنری بر پایهٔ صفات دیجیتال و توصیف محیط است، نه پیش‌بینی زیستیِ اعتبارسنجی‌شده.

## معماری و منابع ابری

تولید تصویر با Cloudflare Workers AI و مدل FLUX.2 Dev انجام می‌شود. فایل تصویر و قفل انتخاب سیاره در پایگاه D1 موجود `planet-commerce` ذخیره می‌شوند؛ **برای این مسیر R2 لازم نیست**.

- Image Worker: `planet-image-generation-worker`
- Commerce API: `planet-commerce-api`
- D1 binding روی هر دو Worker: `DB`
- D1 database: `planet-commerce`
- Database ID: `47ad9ed1-e65f-4d1a-80da-782f7d383611`
- Service binding روی Commerce API: `IMAGE_GENERATOR → planet-image-generation-worker`
- Migration: `cloudflare-commerce-worker/migrations/0012_planet_shared_portraits.sql`
- مدل: `@cf/black-forest-labs/flux-2-dev`
- اندازه: `360×360` پیکسل؛ حداکثر یک tile
- steps: `25`
- سقف ذخیرهٔ تصویر Base64 در D1: `1,800,000` نویسه تا از محدودیت اندازهٔ ردیف فاصله بماند.

## احراز هویت بازیکن و امنیت

کلاینت از `PlanetCommerceClient` و نشست ورود بازیکن استفاده می‌کند؛ Secret سرویس تصویر در APK، جاوااسکریپت عمومی یا تنظیمات بازیکن قرار نمی‌گیرد. بنابراین بازیکن برای تولید یا دریافت پرتره باید با حساب تأییدشدهٔ PLANET وارد شده باشد.

دو مسیر عمومی Commerce API:
- `GET /portraits/planet?planetKey=<sha256>`
- `POST /portraits/generate`

Commerce API ابتدا JWT حساب را با `AUTH_SECRET` اعتبارسنجی می‌کند، سپس از طریق Service Binding داخلی به Image Worker درخواست می‌دهد. دسترسی مستقیم به Image Worker فقط با Secret داخلی سرور یا کد قدیمی مدیر ممکن است.

Secret با نام `PLANET_IMAGE_SERVICE_KEY` باید روی هر دو Worker وجود داشته باشد و مقدارش دقیقاً یکسان باشد. این Secret فقط در Cloudflare Secrets نگهداری می‌شود. مقدار آن را در GitHub، سورس برنامه، APK یا پیام عمومی قرار نده. اگر قبلاً در چت یا جای عمومی فاش شده، آن مقدار را rotate کن؛ کلید داخلی جدید برای مسیر Service Binding جداگانه تنظیم شده است.

## استقرار در Cloudflare

### 1. اعمال migration روی D1

Migration زیر روی دیتابیس `planet-commerce` اعمال شده است:

`cloudflare-commerce-worker/migrations/0012_planet_shared_portraits.sql`

این migration دو جدول جدید می‌سازد:
- `planet_portrait_slots`: قفل یکتای یک موجود منتخب برای هر سیاره.
- `planet_portrait_images`: حافظهٔ تصویر سراسری و قفل lease برای جلوگیری از تولید هم‌زمان.

این migration فقط جدول‌های جدید می‌سازد و جدول‌های فعلی کاربران، خریدها، کیف پول یا گونه‌ها را حذف یا بازنویسی نمی‌کند.

### 2. اتصال D1 و Service Binding

Image Worker:
- Variable name: `DB`
- Database: `planet-commerce`
- Workers AI binding: `AI`

Commerce API:
- D1 binding: `DB`
- Service binding: `IMAGE_GENERATOR`
- Service: `planet-image-generation-worker`

### 3. متغیرها و Secret

Image Worker:
- Secret: `PLANET_IMAGE_SERVICE_KEY`
- Secret قدیمی مدیر: `PLANET_ACCESS_CODE` (برای مسیر قدیمی؛ در کلاینت عمومی استفاده نمی‌شود)
- `IMAGE_MODEL = @cf/black-forest-labs/flux-2-dev`
- `IMAGE_STEPS = 25`
- `IMAGE_WIDTH = 360`
- `IMAGE_HEIGHT = 360`
- `IMAGE_GUIDANCE = 4.5`
- `ALLOWED_ORIGINS = https://karafarin12800-del.github.io`

Commerce API:
- Secret: `PLANET_IMAGE_SERVICE_KEY` (همان مقدار Image Worker)
- Secret موجود حساب‌ها: `AUTH_SECRET` (برای اعتبارسنجی نشست بازیکن)

### 4. بررسی سلامت

در تنظیمات هر Worker باید bindingهای `AI`، `DB`، `IMAGE_GENERATOR` و Secretهای مربوطه حاضر باشند. Image Worker در `GET /health` این موارد را گزارش می‌دهد:
- `configured`
- `aiBindingPresent`
- `sharedImageStoragePresent`
- `sharedImageStorage = D1`
- `onePortraitPerPlanet = true`
- `globalImageDeduplication = true`
- `imageSize = 360x360`

## منطق ذخیره و بازیابی

- `GET /planet-portrait` در Image Worker فقط از Commerce API و Service Binding فراخوانی می‌شود.
- `POST /generate` در Image Worker انتخاب را رزرو می‌کند، تصویر تکراری را از D1 برمی‌گرداند یا یک بار Workers AI را اجرا می‌کند.
- قید Primary Key روی شناسهٔ سیاره فقط یک انتخاب را می‌پذیرد.
- قید Primary Key روی کلید تصویر، تصویرهای یکسان را بین سیاره‌ها و بازیکنان به اشتراک می‌گذارد.
- lease چهار دقیقه‌ای جلوی تولید موازی یک تصویر را می‌گیرد.
- خروجی بزرگ‌تر از سقف ذخیره‌سازی مشترک ثبت نمی‌شود و تصویر کم‌کیفیت جایگزین نخواهد شد.

## کنترل‌های هزینه

- هر تصویر سیاره فقط یک بار هزینهٔ تولید دارد؛ بازدیدها و دریافت‌های بعدی از D1 خوانده می‌شوند.
- Worker همچنان سقف ۳ درخواست در هر پنجرهٔ ۵ دقیقه‌ای برای هر IP را اعمال می‌کند؛ این محدودکنندهٔ حافظه‌ای به‌تنهایی Rate Limit سراسری و تضمین سخت هزینه نیست.
- اگر سهمیهٔ Workers AI تمام شود، تصویر جدید تولید نمی‌شود؛ تصویرهای ذخیره‌شده همچنان قابل دریافت‌اند.
