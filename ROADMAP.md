# نقشهٔ راه میلی‌چت

پیام‌رسان خصوصی دونفره با رابط فارسی و نصب روی موبایل و دسکتاپ. هر مرحله پس از گذراندن آزمون‌های مرتبط و `vp check` و `vp test` و `vp run ready`، همراه با تیک‌های همین سند در یک کامیت ثبت می‌شود.

**پیشرفت** 10/11

## 0 — زیرساخت مونوریپو ✅ Completed

- [x] حذف website و جایگزینی نمونهٔ utils با shared
- [x] ساخت web و server و database با TypeScript سخت‌گیرانه و pnpm Catalog
- [x] راه‌اندازی Vite+ و FullstacksJS Oxlint و Oxfmt و Git Hooks
- [x] رفع خطای tsrs و اجرای تست و ساخت کل پروژه

`chore: initialize mili-chat monorepo and development tooling`

## 1 — Docker و دیتابیس ✅ Completed

- [x] ساخت چندمرحله‌ای و یک پورت محلی
- [x] PostgreSQL و RustFS خصوصی با دیسک پایدار
- [x] Drizzle و اجرای خودکار مهاجرت‌ها
- [x] اعتبارسنجی تنظیمات و بررسی سلامت سرویس‌ها

`feat(infra): configure docker compose, postgres and rustfs`

## 2 — احراز هویت ✅ Completed

- [x] ورود و خروج با ایمیل و رمز عبور و نشست Better Auth
- [x] ساخت لینک دعوت یک‌بارمصرف با CLI مخصوص یک ایمیل با اعتبار ۲۴ ساعت
- [x] جلوگیری از ثبت‌نام آزاد و استفادهٔ مجدد از دعوت
- [x] صفحات ورود و پذیرش دعوت و محدودیت درخواست‌ها

`feat(auth): implement invite-only authentication with better auth`

## 3 — رابط کاربری ✅ Completed

- [x] رابط فارسی و راست‌چین با فونت محلی وزیرمتن و جهت خودکار پیام
- [x] فهرست مکالمه‌ها و صفحهٔ چت واکنش‌گرا
- [x] کادر ارسال و وضعیت‌های خالی، بارگذاری، خطا و قطع اتصال

`feat(web): build responsive rtl chat interface`

## 4 — چت متنی ✅ Completed

- [x] جداول اعضا، گفت‌وگوها و پیام‌ها و چت خصوصی یکتا
- [x] احراز هویت Socket.IO و ارسال متنی
- [x] تاریخچهٔ صفحه‌بندی‌شده و ارسال خوش‌بینانه
- [x] جلوگیری از تکرار و همگام‌سازی پس از اتصال

`feat(chat): implement real-time private messaging`

## 5 — پاسخ و جست‌وجو ✅ Completed

- [x] پیش‌نمایش پاسخ، لغو و رفتن به پیام اصلی
- [x] جست‌وجوی کاربران و پیام‌های مجاز در همهٔ مکالمه‌ها و یک چت
- [x] یکسان‌سازی حروف فارسی و ایندکس pg_trgm

`feat(chat): add message replies and full-text search`

## 6 — ایموجی محلی ✅ Completed

- [x] داده‌ها و تصاویر محلی Twemoji با مجوز
- [x] دسته‌بندی، جست‌وجو و ایموجی‌های اخیر
- [x] درج در مکان نشانگر و ذخیرهٔ یونیکد
- [x] آزمون مرورگر با مسدود بودن دامنه‌های دیگر

`feat(emoji): add fully self-hosted emoji picker and assets`

## 7 — تصویر و ویدیو ✅ Completed

- [x] انتخاب و کشیدن فایل و پیش‌نمایش
- [x] محدودیت حجم ۱۰ و ۱۰۰ مگابایت و بررسی نوع واقعی
- [x] آپلود جریانی در RustFS، پیشرفت، لغو و تلاش مجدد
- [x] دسترسی خصوصی، پخش با Range و پاک‌سازی فایل رهاشده

`feat(media): implement private image and video sharing with rustfs`

## 8 — پیام صوتی ✅ Completed

- [x] ضبط و مدیریت مجوز میکروفون
- [x] زمان‌سنج و توقف و لغو و پیش‌نمایش
- [x] محدودیت پنج دقیقه‌ای در مرورگر و سرور
- [x] ذخیره در RustFS و پخش صوت

`feat(voice): add voice message recording and playback`

## 9 — نصب PWA ✅ Completed

- [x] مانیفست و آیکون‌های نصب
- [x] سرویس‌ورکر TypeScript و کش دارایی‌های محلی
- [x] وضعیت آفلاین، اتصال مجدد و به‌روزرسانی
- [x] ممانعت از ذخیرهٔ دائمی پاسخ‌های خصوصی

`feat(pwa): enable installable app and offline connection handling`

## 10 — آماده‌سازی انتشار ⬜ Pending

- [ ] بررسی نشست‌ها، دسترسی‌ها، فایل‌ها و درخواست‌های خارجی
- [ ] تست‌های واحد، یکپارچه و مرورگر
- [ ] بررسی مصرف منابع و بازیابی پشتیبان
- [ ] مستندات Nginx و aaPanel و اجرای تمیز Docker Compose

`chore(release): finalize security, testing and production deployment`

## نسخه‌ها

- [x] 0.1.0 — مرحله 0 و 1
- [x] 0.2.0 — مرحله 2 و 3
- [x] 0.3.0 — مرحله 4
- [x] 0.4.0 — مرحله 5 و 6
- [x] 0.5.0 — مرحله 7 و 8
- [x] 0.6.0 — مرحله 9
- [ ] 1.0.0 — مرحله 10

گروه، تماس، پوش، تاریخچهٔ آفلاین و رمزنگاری سرتاسری در نسخهٔ اول قرار ندارند. جست‌وجو سمت سرور انجام می‌شود.
