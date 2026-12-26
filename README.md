# น้ำดื่มตราเพชรทับทิม — เว็บไซต์

เว็บ static รองรับ 4 ภาษา (ไทย `/` · English `/en/` · 中文 `/zh/` · 日本語 `/ja/`)
deploy บน Cloudflare Workers

## โครงสร้าง

```
src/index.html      โครงหน้าแรก (layout) — ไม่มีข้อความจริงอยู่ในนี้
src/page.html       โครงหน้าย่อยภาษาไทย: /oem/, /gallon/, /area/<slug>/
src/partials/       ชิ้นส่วนที่ใช้ร่วมกัน และเนื้อหาเฉพาะของหน้าย่อยแต่ละแบบ
content/*.json      ข้อความทุกภาษา + รายการโลโก้ลูกค้า / ขั้นตอนผลิต / ใบรับรอง / ขนาดบรรจุ
css/style.css       สไตล์ทั้งหมด
js/main.js          เมนู, ฟอร์ม, lightbox
js/counter.js       ตัวนับผู้เข้าชม (คู่กับ src/counter.php)
assets/             รูปภาพ
admin/              หน้า /admin สำหรับแก้เนื้อหา (Sveltia CMS)
build.mjs           ประกอบ src + content -> dist/
dist/               ผลลัพธ์ที่ deploy จริง (ไม่ commit)
```

`src/index.html` ไม่มีข้อความจริง มีแต่ token `{{t:home.02}}` ซึ่ง `build.mjs` แทนที่ด้วยข้อความ
ของภาษานั้นตอน build ได้หน้าแรก 4 ไฟล์ ภาษาละ URL ลิงก์หากันด้วย `hreflang` ให้ Google
แสดงหน้าภาษาที่ตรงกับผู้ค้น — คำอธิบาย token ทั้งหมดอยู่เหนือฟังก์ชัน `render` ใน `build.mjs`

## รันเครื่องตัวเอง

```bash
npm install
npm run build       # สร้าง dist/
npm run serve       # เปิด http://localhost:8420
```

แก้ `src/index.html`, `css/style.css` หรือ `content/*.json` แล้ว `npm run build` ใหม่

## แก้เนื้อหาโดยไม่ต้องแตะโค้ด

เปิด `/admin` บนเว็บที่ deploy แล้ว ดูวิธีตั้งค่าและใช้งานที่ [docs/CMS.md](docs/CMS.md)

## Deploy

Cloudflare Workers ผูกกับ GitHub อยู่แล้ว — push ขึ้น `master` แล้วมันจะ

1. `npm clean-install`
2. `npx wrangler versions upload` ซึ่งจะรัน `build.command` ใน `wrangler.jsonc`
   (คือ `npm run build`) ให้เองก่อน upload
3. เสิร์ฟโฟลเดอร์ `dist/` ตาม `assets.directory`

ไม่ต้องตั้ง build command ในหน้า Cloudflare dashboard — `wrangler.jsonc` จัดการให้แล้ว

### Plesk (Hostatom)

Plesk ดึงไฟล์จาก Git ได้อย่างเดียว รัน `npm run build` ไม่ได้ และ root ของ repo ไม่มี
`index.html` แล้ว (ย้ายไป `src/` ตั้งแต่ทำ CMS) — ดึง `master` ลง `httpdocs` ตรง ๆ เว็บจึงไม่เปลี่ยน

`.github/workflows/deploy-plesk.yml` จะ build ทุกครั้งที่ push ขึ้น `master` แล้วเอา `dist/`
(พร้อม `.htaccess` ที่ `build.mjs` สร้าง) ไปวางไว้ที่ branch `plesk` ให้ตั้ง Plesk → Git → Repository branch เป็น
`plesk`, deploy path เป็น `httpdocs` (ไม่ใช่ `httpdocs/dist`) และเปิด Automatic deployment

ถ้า `content/*.json` มีข้อความภาษาใดภาษาหนึ่งหาย build จะ **fail พร้อมบอกว่า key ไหน**
แทนที่จะ deploy หน้าที่พัง

## SEO / Google Ads

- `build.mjs` สร้าง `robots.txt` และ `sitemap.xml` ลง `dist/` ทุกครั้งที่ build
  โดเมนหลักตั้งไว้ที่ค่าคงที่ `SITE_URL` ใน `build.mjs` (ตอนนี้ `https://www.pettubtim.com`)
  ถ้าย้ายโดเมนให้แก้ตรงนั้น แล้วแก้ URL ใน JSON-LD และ `og:image` ของ `src/index.html` กับ `src/page.html`
- **Title / description ของหน้าแรก** อยู่ใน `content/seo.json` (แก้ได้ใน /admin) ชื่อเว็บที่ Google
  แสดงเหนือผลค้นหาเป็นคนละค่า คือ `WebSite.name` ใน JSON-LD ของ `src/index.html`
- **หน้าสินค้า** `/oem/` และ `/gallon/` — ข้อความอยู่ใน `content/pages.json` ราคาและขั้นตอน OEM
  ดึงจาก `content/oem.json` ชุดเดียวกับหน้าแรก (ยกเว้นยอดเงินในตารางตัวอย่าง อยู่ใน `src/partials/oem-bill.html`)
- **Redirect 301 จาก URL เว็บเก่า** (`/about-us`, `/contact-us`) อยู่ที่ `REDIRECTS` ใน `build.mjs`
  ซึ่งเขียนทั้ง `.htaccess` (Plesk) และ `_redirects` (Cloudflare) เจอ URL เก่าเพิ่มให้ใส่ตรงนั้น
- `wrangler.jsonc` ตั้ง `not_found_handling: "single-page-application"` — ทุก path
  ที่ไม่มีไฟล์จริงจะเสิร์ฟ `index.html` (HTTP 200) แทน 404 กันปัญหา Google Ads ตีกลับ
  ว่า "ปลายทางใช้งานไม่ได้ 404" เวลา Final URL มี tracking path หรือ path แปลกปลอมติดมา
- `src/index.html` มี `<link rel=canonical>`, Open Graph/Twitter และ JSON-LD
  (Organization + LocalBusiness) สำหรับ rich result และ local SEO — แก้ที่อยู่/เบอร์/เวลาทำการ
  ในบล็อก `application/ld+json` ให้ตรงกับ `content/contact.json` ถ้ามีการเปลี่ยน

- **หน้าพื้นที่ (local SEO)** — `content/areas.json` + `src/page.html` สร้างหน้า
  `/area/<slug>/` ภาษาไทยหนึ่งหน้าต่อหนึ่ง keyword (น้ำดื่มฉะเชิงเทรา/แปดริ้ว, ชลบุรี, อมตะ, เวลโกรว์,
  เกตเวย์, บางพลี, เอเชีย, ทีเอฟดี) พร้อม title/description/H1/FAQ ของตัวเอง, JSON-LD
  (Service + BreadcrumbList + FAQPage) และถูกใส่ใน `sitemap.xml` อัตโนมัติ หน้าแรกลิงก์ไปทุกหน้า
  ในส่วน "พื้นที่ให้บริการ" (`#areas`) และมีส่วนคำถามที่พบบ่อย (`#faq`, `content/faq.json`) พร้อม FAQPage JSON-LD เพิ่ม/แก้พื้นที่ได้ใน /admin — ขั้นตอนนอกเว็บดูที่
  [docs/SEO.md](docs/SEO.md)

## หมายเหตุ

- **กล่องสถิติผู้เข้าชมใน footer** (วันนี้ / สัปดาห์นี้ เริ่มวันจันทร์ / เดือนนี้ / ทั้งหมด ตามเวลาไทย) —
  `js/counter.js` เรียก `src/counter.php` นับเบราว์เซอร์ละ 1 ครั้งต่อวัน ยอดเก็บที่ `visitor-count.json`
  เหนือ `httpdocs` บน Plesk (deploy ใหม่ไม่ทำให้ยอดหาย) อยากตั้งยอดหรือวันที่เริ่มต้นให้แก้ `total` / `since`
  ในไฟล์นั้น ถ้าโฮสต์ไม่ให้เขียนตรงนั้นจะใช้ `httpdocs/.ht-visitor-count` แทน
  บน Cloudflare และ `npm run serve` ไม่มี PHP กล่องจะซ่อนเอง
- ฟอร์มขอใบเสนอราคาส่งไป Formspree (`https://formspree.io/f/xojgdqeq`) ซึ่ง forward ไป
  info@pettubtim.com — เว็บนี้ไม่มี backend ของตัวเอง
- ค่าสี ฟอนต์ และรูปทรงมุมตัดอยู่ใน `:root` ด้านบนของ `css/style.css` — สีแดงทับทิม (`--ruby`)
  ใช้เฉพาะปุ่มขอใบเสนอราคา ถ้าอยากเปลี่ยนสีปุ่มทั้งเว็บแก้ตัวแปรนี้ที่เดียว
- `assets/pack-<มล.>.webp` คือภาพถ้วย/ขวด/ถังในแถว "ขนาดบรรจุ" ทุกภาพใช้สเกลเดียวกัน ขนาดภาพระบุไว้ใน `build.mjs`
  เพิ่มขนาดใหม่ใน /admin แล้วภาพจะวาดตามสัดส่วนให้เอง
- ภาพ hero (`assets/hero-scene.webp`) ต่อฉากมาจาก `hero.png` + `product-gallon.png`
  เอฟเฟกต์คลื่นน้ำใน `js/main.js` อ้างอิงตำแหน่งเส้นน้ำ/ถังในภาพนี้ ถ้าเปลี่ยนภาพต้องแก้ค่า `HORIZON` และกรอบถังใน shader ด้วย
