# میلی چت | Mili Chat

پیام‌رسان خصوصی دونفره با رابط فارسی، جست‌وجو، پاسخ به پیام، ایموجی‌های محلی، عکس، ویدیو و ویس. برنامه با یک دامنه و یک پورت بالا می‌آید. [نقشهٔ راه](./ROADMAP.md) وضعیت هر مرحله را نشان می‌دهد.

## اجرا با Docker Compose

روی سرور Linux به Docker با BuildKit و افزونهٔ Compose نیاز دارید. در اولین ساخت، دریافت بسته‌ها و تصاویر به اینترنت نیاز دارد. مرورگر برای نمایش برنامه، فونت‌ها و ایموجی‌ها فقط به دامنهٔ خودتان متصل می‌شود.

با Node.js 24 و pnpm از ریشهٔ مخزن دستور زیر را اجرا کنید.

```bash
pnpm run init-env
```

این دستور از روی `.env.example` فایل `.env` را با دسترسی `600` می‌سازد و برای Better Auth، PostgreSQL و RustFS کلیدهای تصادفی جداگانه تولید می‌کند. اجرای دوباره فایل موجود را تغییر نمی‌دهد.

<details>
<summary>ساخت فایل با Docker روی سرور بدون Node.js و pnpm</summary>

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/workspace" -w /workspace node:24-alpine node scripts/init-env.ts
```

</details>

در `.env` آدرس `APP_ORIGIN` را مطابق آدرس دقیق مرورگر و بدون اسلش انتهایی تعیین کنید. مقدار پیش‌فرض برای تست روی همان کامپیوتر `http://localhost:3000` است. برای دسترسی از گوشی و نصب روی دامنه از آدرسی مثل `https://chat.example.com` استفاده کنید.

```bash
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:3000/api/health
```

پاسخ سالم `{"ok":true}` است. Hono خروجی React و API را روی یک سرور Node.js با Socket.IO ارائه می‌کند. در اجرای عادی فقط پورت `127.0.0.1:3000` روی میزبان منتشر می‌شود. در صورت تغییر `APP_PORT`، آدرس محلی پروکسی و دستور بررسی سلامت را نیز تغییر دهید. سرویس‌ها به یک نمونهٔ برنامه، PostgreSQL و RustFS محدود هستند.

## پنل مدیریت

روی نصب موجود، ابتدا پشتیبان بگیرید و با `docker compose up -d --build --wait` برنامه را به‌روز کنید. با شروع سرور، جدول‌های مدیریت و تنظیمات ساخته می‌شوند. حساب‌های چت موجود همان دسترسی قبلی را دارند.

برای ساخت مدیر، روی میزبان برنامه این دستور را با ایمیل خودتان اجرا کنید.

```bash
pnpm run create-admin admin@example.com
```

خروجی دستور رمز تصادفی مدیر است. آن را در جای امنی نگه دارید. با این ایمیل و رمز در مسیر `/admin` (در اجرای محلی [پنل مدیریت](http://localhost:3000/admin)) وارد شوید. از بخش «حساب مدیر» رمز را تغییر دهید. برای بازیابی دسترسی، `pnpm run reset-admin admin@example.com` یک رمز تصادفی تازه می‌سازد و نشست‌های آن مدیر را می‌بندد. روی سرور بدون pnpm از `docker compose exec -T app node dist/cli.js create-admin admin@example.com` یا همان دستور با `reset-admin` استفاده کنید.

- حساب مدیر جدول‌ها، کوکی و نشست‌های جدا دارد. نشست مدیریت پس از ۸ ساعت منقضی می‌شود. در پنل به متن گفت‌وگوها یا محتوای فایل‌ها دسترسی ندارید.
- برای چت شخصی، در «دعوت‌نامه‌ها» برای ایمیل خودتان لینک بسازید، آن را باز کنید و مثل سایر کاربران با نام کاربری دلخواه و رمزی جدا ثبت‌نام کنید. می‌توانید از همان ایمیل مدیریت استفاده کنید. آدرس ورود چت `/` است.
- در «کاربران» با نام کاربری یا ایمیل جست‌وجو کنید. «مدیریت» کنار هر کاربر امکان تغییر رمز، بستن همهٔ نشست‌ها و مسدود کردن یا رفع مسدودیت را می‌دهد. تغییر رمز و مسدودسازی، نشست‌های قبلی و اتصال زندهٔ کاربر را قطع می‌کنند. رفع مسدودیت به ورود دوباره نیاز دارد.
- در «دعوت‌نامه‌ها» لینک را کپی کنید، به اشتراک بگذارید یا از برنامهٔ ایمیل دستگاه بفرستید. لینک فقط هنگام ساخت نشان داده می‌شود. از فهرست دعوت‌های فعال می‌توانید دعوت را لغو کنید. صدور دوباره برای همان ایمیل، لینک قبلی را باطل می‌کند.

### ارسال مستقیم دعوت‌نامه با ایمیل

برای فعال کردن گزینهٔ «ارسال مستقیم به ایمیل گیرنده»، تنظیمات سرویس ایمیل را در `.env` وارد کنید و `docker compose up -d --wait app` را اجرا کنید. میزبان و نشانی فرستنده برای فعال شدن این گزینه لازم‌اند. برای اتصال TLS از پورت ۴۶۵ و برای STARTTLS معمولاً از ۵۸۷ استفاده کنید. در صورت نیاز سرویس‌دهنده به احراز هویت، نام کاربری و رمز مخصوص ارسال ایمیل را هم وارد کنید.

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_FROM=chat@example.com
SMTP_USER=chat@example.com
SMTP_PASSWORD=
```

در صورت خطای ارسال، لینک در پنل برای ارسال دستی در دسترس می‌ماند. تأیید ارسال یعنی سرور ایمیل پیام را پذیرفته است.

## ساخت دعوت‌نامه از خط فرمان

پس از بالا آمدن سرویس‌ها، مالک سرور به‌جای `user@example.com` ایمیل گیرنده را وارد می‌کند و لینک خروجی را خصوصی برای او می‌فرستد.

```bash
pnpm run create-invite user@example.com
```

روی سرور بدون pnpm می‌توانید همان دستور را مستقیماً با `docker compose exec -T app node dist/cli.js invite user@example.com` اجرا کنید.

- لینک ۲۴ ساعت معتبر است و با ثبت‌نام موفق یک‌بار مصرف می‌شود. دعوت مجدد برای همان ایمیل، لینک قبلی را باطل می‌کند.
- دستور خط فرمان فقط لینک را چاپ می‌کند. هر کس لینک و ایمیل مربوط به آن را داشته باشد می‌تواند حساب بسازد. از انتشار لینک در لاگ یا کانال عمومی خودداری کنید.
- نام کاربری ۳ تا ۳۲ کاراکتر است و حروف انگلیسی، عدد و زیرخط می‌پذیرد. رمز عبور باید بین ۸ تا ۱۲۸ کاراکتر باشد.
- ورود با ایمیل و رمز عبور انجام می‌شود. برای شروع مکالمه نام کاربری طرف مقابل را جست‌وجو کنید.

## اتصال به Nginx در aaPanel

دامنه و گواهی TLS را در aaPanel روی میزبان تنظیم کنید. اگر از قبل `location /` وجود دارد همان بلوک را ویرایش کنید. پیکربندی زیر در بلوک `server` مربوط به دامنه قرار می‌گیرد. پراکسی باید هدر IP دریافتی را با IP معتبر خودش جایگزین کند. اگر Nginx پشت پروکسی دیگری قرار دارد، ابتدا تنظیمات Real IP را به پروکسی‌های مورد اعتماد محدود کنید.

```nginx
client_max_body_size 105m;

location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_request_buffering off;
    proxy_read_timeout 120s;
    proxy_cache off;
}

location ^~ /socket.io/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 120s;
}

location ^~ /invite/ {
    access_log off;
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

قوانین پیش‌فرض کش فایل‌های استاتیک در aaPanel نباید درخواست‌هایی مثل `/sw.js`، `/emoji/` و `/assets/` را از مسیر پروکسی خارج کنند. بعد از بررسی پیکربندی و بارگذاری مجدد Nginx، سلامت API، ارتقای WebSocket و ضبط ویس را روی دامنه آزمایش کنید. راهنمای [Socket.IO برای Nginx](https://socket.io/docs/v4/reverse-proxy/) جزئیات زمان انتظار را توضیح می‌دهد.

## فایل‌ها و حریم خصوصی

| تنظیم               | پیش‌فرض | رفتار                                       |
| ------------------- | ------ | ------------------------------------------- |
| `MAX_IMAGE_MB`      | ۱۰     | JPEG، PNG، GIF و WebP                       |
| `MAX_VIDEO_MB`      | ۱۰۰    | MP4 و WebM با کدک قابل پخش در مرورگر گیرنده |
| `MAX_VOICE_SECONDS` | ۳۰۰    | ضبط در مرورگر و تبدیل در سرور به AAC در M4A |

از بخش «فضای ذخیره‌سازی» پنل می‌توانید سقف هر تصویر، هر ویدیو و مدت ویس را تغییر دهید. سهمیهٔ فایل‌های هر کاربر و سقف کل فایل‌ها در ابتدا صفر و نامحدود هستند. هر دو بر اساس مجموع اندازهٔ فایل‌های ذخیره‌شده، شامل پیوست‌های منتظر ارسال یا پاک‌سازی، محاسبه می‌شوند. متن پیام‌ها و حجم پایگاه داده در این اعداد محاسبه نمی‌شوند. کاهش سقف‌ها فقط بارگذاری‌های جدید را محدود می‌کند.

تنظیمات پنل در PostgreSQL ذخیره و بدون راه‌اندازی دوباره اعمال می‌شوند. «بازگشت به تنظیمات سرور» مقادیر محیطی بالا را برمی‌گرداند و سهمیه‌ها را نامحدود می‌کند.

واحد حجم MiB است. در صورت افزایش سقف آپلود، `client_max_body_size` را نیز تنظیم کنید. برای هر آپلود فضای موقت روی دیسک کانتینر لازم است. سرور فرمت را بررسی می‌کند و فایل را در باکت خصوصی `mili-private` ذخیره می‌کند. فایل‌های متصل‌نشده به پیام پس از ۲۴ ساعت در پاک‌سازی ساعتی جمع می‌شوند.

تنها اعضای هر مکالمه از طریق برنامه به پیام‌ها و فایل‌های آن دسترسی دارند. داده‌ها برای جست‌وجو در PostgreSQL روی سرور قابل خواندن هستند. این نسخه رمزنگاری سرتاسری ندارد. برای نصب PWA و دسترسی میکروفون روی دامنه به HTTPS نیاز دارید. در حالت آفلاین پوستهٔ برنامه باز می‌شود و پس از اتصال، پیام‌های جدید دریافت می‌شوند. سرویس‌ورکر پاسخ API و فایل‌های خصوصی را کش نمی‌کند.

تصاویر [Twemoji](https://github.com/jdecked/twemoji) با مجوز [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) و فونت وزیرمتن از بسته‌های محلی عرضه می‌شوند. مشخصات آثار در [فایل انتساب](apps/web/public/attribution.txt) آمده است.

## پشتیبان‌گیری و بازیابی

در این نسخه، پایگاه داده و اشیای RustFS روی دو Volume مستقل قرار دارند. برای گرفتن نسخهٔ هماهنگ، برنامه و RustFS را متوقف کنید. این کار وقفهٔ کوتاهی ایجاد می‌کند. مسیر پشتیبان را خارج از مخزن انتخاب کنید.

```bash
umask 077
backup="$HOME/mili-backup-$(date +%Y%m%d-%H%M%S)"
mkdir "$backup"
cp .env "$backup/.env"
docker compose stop app rustfs
docker compose exec -T postgres pg_dump -Fc -U mili mili > "$backup/database.dump"
docker compose run --rm -T --no-deps --entrypoint tar rustfs -C /data -czf - . > "$backup/objects.tgz"
docker compose up -d --wait
```

از موفقیت هر دو دستور تهیهٔ پشتیبان مطمئن شوید. پشتیبان را به‌صورت محرمانه و رمزگذاری‌شده خارج از سرور نگه دارید. برای بازیابی، در یک پروژهٔ تازه با Volumeهای خالی و همان نسخهٔ RustFS، فایل `.env` پشتیبان را قرار دهید و مسیر `backup` را مشخص کنید. هنگام بازیابی آزمایشی روی همان میزبان، پورت آزاد دیگری انتخاب کنید.

```bash
docker compose up -d --wait postgres
docker compose exec -T postgres pg_restore -U mili --exit-on-error --no-owner -d mili < "$backup/database.dump"
docker compose run --rm -T --no-deps --entrypoint tar rustfs -C /data -xzf - < "$backup/objects.tgz"
docker compose up -d --build --wait
```

ورود، تاریخچه و پخش یک فایل را بررسی کنید. پیش از هر به‌روزرسانی پشتیبان بگیرید. پس از دریافت نسخهٔ جدید `docker compose up -d --build --wait` را اجرا کنید. سرور مهاجرت‌های ثبت‌نشده را قبل از شروع پاسخ‌گویی اعمال می‌کند. برای مشاهدهٔ خطاها از `docker compose logs --tail=100 app` استفاده کنید. اجرای `docker compose down -v` داده‌های ماندگار را حذف می‌کند.

## توسعه و تست

پروژه از TypeScript، Vite+ و pnpm استفاده می‌کند. نسخهٔ Node در `.node-version` مشخص است. برای توسعه با بارگذاری مجدد، یک کپی مجزای محیط توسعه با `.env` مستقل بسازید و مقادیر زیر را در آن تنظیم کنید. FFmpeg و FFprobe برای پردازش رسانه روی میزبان توسعه لازم‌اند. تصویر Docker آن‌ها را در خود دارد.

```dotenv
APP_ORIGIN=http://localhost:5173
PGHOST=127.0.0.1
PGPORT=15432
STORAGE_ENDPOINT=http://127.0.0.1:19000
```

```bash
vp install
docker compose -p mili_dev -f compose.yaml -f compose.dev.yaml up -d --wait postgres rustfs
vp run dev
```

پس از شروع سرور توسعه، برای دعوت محلی از `node --env-file=.env apps/server/src/cli.ts invite user@example.com` استفاده کنید.

```bash
vp check
vp test --run
vp run ready
pnpm exec playwright install chromium
node tests/e2e/run.ts
```

در صورت نصب Chromium محلی، به‌جای دریافت مرورگر می‌توانید `CHROMIUM_PATH=/usr/bin/chromium node tests/e2e/run.ts` را اجرا کنید. تست مرورگر یک پروژهٔ موقت Compose با پورت و کلیدهای مستقل می‌سازد و پس از اجرا داده‌های همان پروژه را پاک می‌کند.
