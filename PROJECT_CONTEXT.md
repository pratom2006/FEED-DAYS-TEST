# FEED DAYS Foundation · แผนที่โครงการ

ใช้หน้านี้เริ่มงานกับเกมปัจจุบัน ดูวิธีเปิดเกมและทดสอบใน [คู่มือ Codex](docs/CODEX.md) และแนวทางแก้โค้ดใน [AGENTS.md](AGENTS.md)

## จุดเริ่มต้น

โครงการหลักคือ [pratom2006/FEED-DAYS-TEST](https://github.com/pratom2006/FEED-DAYS-TEST) สาขา `main` ตัวเกม Foundation เป็นเกม RPG 2 มิติแบบมองจากด้านบน เน้นจอสัมผัสและ iPad มีทั้งโหมดเล่นคนเดียวและโหมดออนไลน์ การสมัครบนเซิร์ฟเวอร์ทดสอบที่เผยแพร่ใช้รหัสเชิญ ส่วนเซิร์ฟเวอร์ชั่วคราวจาก `npm run dev` สมัครได้ในเครื่องโดยไม่ต้องใช้รหัสเชิญ

ตรวจเวอร์ชันใน [package.json](package.json) และ [ประวัติรุ่น](online/public/releases.json) ทุกครั้งที่เริ่มงาน รุ่น **5.4.1** รวมยาและตำราสกิลธรรมดาโดยคง ID แต่ละชิ้น (สูงสุด 99 ต่อช่อง); รุ่น **5.4.0** เพิ่ม[ตำราภายใน 10 ตัวและคำแนะนำลงแต้ม](online/README.md#first-54) ต่อจาก[ชุดทดสอบ 5.3](online/FIRST_SKILL_5.3.md) ตัวนับอยู่ในข้อมูลตัวละคร ใช้กติกาจาก `online/skills.mjs` และบันทึกพร้อมรางวัล สองโหมดใช้ชุดสกิลเริ่มต้นต่างกัน

ดู[การจัดการของซ้ำและชื่อซ้ำ](online/README.md#duplicates-52) และ[ขั้นตอนกู้เซฟ](online/RECOVERY_5.1.md) สำหรับงานคลังและตลาดกลาง ดู[บันทึกการพัฒนา](DEVELOPMENT_LOG.md) สำหรับผลตรวจและ[งานถัดไป](ROADMAP.md) สำหรับข้อเสนอ

| ส่วน | ไฟล์เริ่มอ่าน | ข้อมูลที่ใช้ |
| --- | --- | --- |
| หน้าเลือกเกมบน GitHub Pages | [index.html](index.html) | เปิดแต่ละโหมดจากเส้นทางของโครงการ |
| Foundation ออนไลน์ | [online/server.mjs](online/server.mjs) กับ [online/access.mjs](online/access.mjs) | เซิร์ฟเวอร์ Node.js ตรวจคำสั่งและเก็บบัญชี ตัวละคร และเศรษฐกิจใน SQLite |
| หน้าจอ Foundation | [online/public/index.html](online/public/index.html), [game.js](online/public/game.js), [style.css](online/public/style.css) | วาดเกม รับคำสั่งสัมผัส แสดง HUD และหน้าต่างต่าง ๆ |
| Foundation เล่นคนเดียว | [play/start.js](play/start.js), [play/solo.js](play/solo.js), [ตัวสร้างเอนจิน](online/build-solo.mjs) | ใช้หน้าจอร่วมกับออนไลน์ จำลองโลกในเบราว์เซอร์ เก็บเซฟแยกที่ `feed-days.foundation.solo.v1` |
| Fantasy Realm รุ่นเดิม | [classic.html](classic.html) | เซฟในเบราว์เซอร์ที่ `feed_days_realm_v01` มีประวัติและกติกาของตัวเอง |

## ไล่โค้ดตามงาน

- **โลกและการต่อสู้** เริ่มที่ `createWorld` ใน [server.mjs](online/server.mjs) แล้วตามไปที่ [meadow.mjs](online/meadow.mjs), [skills.mjs](online/skills.mjs), [support.mjs](online/support.mjs) และ [ailments.mjs](online/ailments.mjs) ปุ่มโจมตีปกติแยกจากสกิล 8 ช่อง บางสกิลต้องใช้อาวุธที่กำหนด
- **พื้นที่ล่า** ทุ่งแสงจันทร์และอ่าวแก้วครามแยกฝูงมอนสเตอร์ ตัวนับเวลา และรหัสเป้าหมายใน [meadow.mjs](online/meadow.mjs) ฝั่งเบราว์เซอร์ตรวจประเภทแผนที่ใน [stats.js](online/public/stats.js) ฉากอ่าวและมอนสเตอร์อยู่ใน [cove-landscape.js](online/public/cove-landscape.js) และ [cove-creatures.js](online/public/cove-creatures.js) ทดสอบการย้ายแผนที่พร้อมเซฟและปาร์ตี้ใน [cove.test.mjs](online/cove.test.mjs)
- **ปาร์ตี้และบอส** ดู [social.mjs](online/social.mjs), [hunt.mjs](online/hunt.mjs) และ [rewards.mjs](online/rewards.mjs) ปาร์ตี้รองรับ 5 คน ระวังการแสดงผลเมื่อยืนรวมกัน ระบบแนะนำการฮีลช่วยเลือกเป้าหมาย ผู้เล่นเป็นคนกดสกิล
- **สัตว์และอุปกรณ์** ดู [stable.mjs](online/stable.mjs), [companion.mjs](online/companion.mjs), [pets.mjs](online/pets.mjs), [gear.mjs](online/gear.mjs) และ [forge.mjs](online/forge.mjs) ตัวละครเลือกสัตว์ที่ใช้งานได้ทีละตัว รวมสัตว์ขี่
- **เซฟและการซื้อขาย** ตรวจ [stable.mjs](online/stable.mjs), [ledger.mjs](online/ledger.mjs), [trade.mjs](online/trade.mjs) และ [exchange.mjs](online/exchange.mjs) ทดสอบข้อมูลเก่าและคำสั่งซ้ำก่อนเปลี่ยนรูปแบบเซฟ ห้ามเชื่อถือของหรือยอดเงินจากเซฟเบราว์เซอร์ในการเล่นออนไลน์
- **การซิงก์** คำสั่งจาก [game.js](online/public/game.js) ไปยัง `/api/sync` เซิร์ฟเวอร์ส่งสถานะหรือส่วนที่เปลี่ยนผ่าน [stream.mjs](online/stream.mjs) ฝั่งผู้เล่นประกอบข้อมูลกลับใน [wire.js](online/public/wire.js) การเดินยังมี [walk.js](online/public/walk.js)
- **ประสิทธิภาพ** [performance-monitor.js](online/public/performance-monitor.js) วัดช่วงวาดภาพและประเมินอาการร่วมกับ [ping.js](online/public/ping.js) [performance-timeline.js](online/public/performance-timeline.js) เก็บกราฟ 30 วินาที ส่วน [adaptive-effects.js](online/public/adaptive-effects.js) ปรับรายละเอียดเอฟเฟกต์ วงเตือนบอสและแถบ HP ต้องยังอ่านได้

## ขอบเขตการเผยแพร่

GitHub Pages ให้บริการไฟล์คงที่ ส่วนเซิร์ฟเวอร์ทดสอบบน Railway มีฐานข้อมูลและขั้นตอนเผยแพร่แยกต่างหาก การอัปเดตโค้ดใน GitHub อย่างเดียวไม่ยืนยันว่าเซิร์ฟเวอร์อัปเดตแล้ว ตรวจ [สถานะเซิร์ฟเวอร์ทดสอบ](https://feed-days-game-production.up.railway.app/health) สำหรับเวอร์ชันที่กำลังให้บริการ

[บริบท Fantasy Realm 0.9.6](docs/history/PROJECT_CONTEXT-v0.9.6.md) เก็บไว้สำหรับย้อนดูเกมเดิม ข้อกำหนดเรื่องสกิล 6 ช่องและสัตว์หลายตัวในเอกสารนั้นเป็นของรุ่นเก่า
