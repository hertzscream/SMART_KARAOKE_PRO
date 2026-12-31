# Deploy ออนไลน์ — Railway + persistent SQLite

**สถานะ: เชื่อมบัญชี Railway แล้ว สร้าง project/service และขอโดเมนแล้ว แต่ยังไม่ตรวจยืนยันว่า deploy สำเร็จ** ต้องให้เจ้าของตั้ง private admin credentials และตรวจ build/health/login ก่อนระบุว่าใช้งานออนไลน์ได้

Project: `a23dcf08-07ba-4be4-90fd-8de33036209a`, service: `898b022b-e993-43ff-b3bc-4f839bc420b5`, environment production: `64dc34bd-e796-49b8-9297-3317dfc4755d`. โดเมนที่ Railway จัดสรร: `smart-karaoke-pro-production.up.railway.app` — การจัดสรรโดเมนไม่ใช่หลักฐานว่าเว็บพร้อมใช้งาน

Source: [hertzscream/SMART_KARAOKE_PRO](https://github.com/hertzscream/SMART_KARAOKE_PRO), branch `main`. ตรวจบัญชีจริงได้เป็น Trial, credit $5, ไม่มี paid plan/ยอดเรียกเก็บ ตอนสร้าง service จำกัด RAM 0.5 GB, CPU ไม่เกิน 1, เปิด sleep ตามแพ็กเกจและขอ volume 500 MB (ขีดจำกัดจริงของบัญชีนี้) ไม่มีการอัปเกรดแพ็กเกจ

## เหตุผลและข้อจำกัดแพ็กเกจ

ระบบต้องมี Node server ที่รองรับ WebSocket และ volume ถาวรสำหรับ SQLite ไม่ใช้ static hosting อย่างเดียว หน้า [Railway pricing](https://railway.com/pricing) ที่ตรวจวันที่ 2026-12-31 ระบุ Free มี RAM สูงสุด 0.5 GB และ volume 0.5 GB พร้อม monthly usage credits; ตรวจสิทธิ์บัญชีจริงและ usage budget ใน Dashboard ก่อน deploy อย่าอัปเกรดแพ็กเกจหรือเพิ่มค่าใช้จ่ายโดยไม่มีเจ้าของยืนยัน Free มีข้อจำกัดและอาจ sleep/หยุดเมื่อถึง limit ไม่รับประกัน uptime แบบ production

## ขั้นตอนที่ต้องให้เจ้าของดำเนินการ

1. เชื่อม Railway กับแชตนี้ ลงชื่อเข้าใช้หรือสมัครโดยตรงกับบริการ ไม่ส่ง password/token ในแชต
2. อนุญาต Railway GitHub integration ให้เข้าถึงเฉพาะ repository นี้
3. ใน Railway Variables ตั้ง `INITIAL_ADMIN_USERNAME` (ASCII 3–40 ตัว) และ `INITIAL_ADMIN_PASSWORD` (12–128 ตัว) ด้วยตัวเอง ช่องเหล่านี้เป็นข้อมูลลับ ไม่ใส่ใน source หรือข้อความแชต หลัง login ได้ครั้งแรกให้ลบ initial password ออกจาก Variables; บัญชีเก็บ hash ใน volume แล้วและไม่ถูกเขียนทับเมื่อ restart
4. หาก Dashboard ขอ upgrade/payment หรือ account verification ให้ review ก่อน ผมจะไม่เลือกแผนเสียเงินแทนโดยอัตโนมัติ

## Deployment ที่เตรียมไว้

- Dockerfile แบบ multi-stage, official Node 24.18.0 bookworm-slim pin digest จาก Docker Hub
- Build: `npm ci --include=dev`, compile server/ops + Vite, prune dev dependencies
- Runtime: entrypoint เตรียมเฉพาะ volume ของแอปแล้วลดสิทธิ์เป็น UID/GID 1000, forward SIGTERM/SIGINT ให้ server ปิด DB/socket อย่าง graceful
- 1 service, **1 replica เท่านั้น**, ไม่เปิด autoscaling/multi-region บน SQLite ไฟล์เดียว
- Attach volume **`/var/data`** ก่อนเริ่มใช้; DB `/var/data/db`, backups `/var/data/backups`, logs `/var/data/logs`
- Runtime lock/socket `/tmp/smart-karaoke` แยกจากฐานข้อมูล; ตรวจ stale lock หลัง crash/container PID reuse
- Health check `/healthz`, shutdown grace 30 seconds, deployment overlap 0
- ดูค่าที่ตรวจทานได้ใน `deploy/railway-plan.json` ไฟล์นี้เป็นแผนส่งเข้า Dashboard/MCP ไม่ใช่ `railway.json` แบบเก่า ซึ่งเอกสาร Railway ระบุว่า deprecated
- Railway กำหนด `PORT` ให้ server bind ตามจริง และแอปใช้ `https://${RAILWAY_PUBLIC_DOMAIN}` เป็น origin เมื่อไม่มี PUBLIC_BASE_URL
- Custom domain: ตั้ง PUBLIC_BASE_URL เป็น HTTPS URL ที่ใช้งานจริงและ restart; Host/Origin/WS ต้องตรงกัน

แอปจะ **ไม่เริ่ม public production ครั้งแรกถ้ายังไม่มี initial admin** และถ้าเป็น Railway service จะตรวจว่ามี volume พร้อม paths อยู่ใต้ volume จริง ไม่ปล่อยให้ใช้ฐานข้อมูล ephemeral โดยไม่แจ้ง

## หลัง deploy

1. ให้ Railway generate public HTTPS domain ที่พอร์ตของ service บันทึก URL จริงหลังตรวจ `/healthz` และ `/admin` เท่านั้น
2. เปิด `/login` ใช้บัญชีที่เจ้าของตั้งใน Variables แล้วเปิด `/player/main` Player จะเชื่อมต่อเองใน browser ที่ login แล้ว ไม่ต้องมีรหัสจับคู่
3. ถ้าทีวี/อุปกรณ์อื่นยังไม่ login ให้ login บนอุปกรณ์นั้นก่อน Player มีได้หนึ่งจอ จอใหม่ต้องกด Use this screen เพื่อแทนจอเก่า
4. เริ่มที่ Demo เงียบ ทดสอบคิว/control/ack/reload และ volume persistence หลัง restart ก่อนเปิด YouTube
5. API จริง: ใส่ YOUTUBE_API_KEY ใน Variables ของโฮสต์ด้วยตัวเอง แล้วเปลี่ยน YOUTUBE_PROVIDER=youtube; ห้ามใส่ key ใน frontend/GitHub/แชต ผู้ใช้เลือกสื่อที่มีสิทธิ์เอง Browser อาจต้องกด Resume เพื่ออนุญาตเสียง
6. มือถือ/TV, HTTPS chain, live YouTube และข้อจำกัด browser ต้องทดสอบจริงก่อนรับรองใช้งานเต็มรูปแบบ

## ดูแลและย้อนกลับ

Backup ใน container ใช้ compiled operation ผ่าน entrypoint ของแอป: `node scripts/container-entrypoint.mjs backup` ทำ consistent online backup และ manifest ไม่มี API metadata/session/device token ตรวจไฟล์แล้วเก็บในพื้นที่ที่เจ้าของควบคุม อย่าดึง live DB หลักเดี่ยว ๆ โดยข้าม WAL

Restore ต้องหยุด service ก่อน ใช้ backup ที่ตรวจ manifest/integrity และ confirm overwrite; ห้าม restore ทับขณะมี instance ใช้งาน Volume ไม่ใช่ backup ในตัวเอง และยังไม่มี schedule backup ที่ติดตั้งให้อัตโนมัติ

การ deploy ใหม่ควรสำรองข้อมูลก่อน ตรวจ schema compatibility (ปัจจุบัน schema 1) และทดสอบ health/login/queue หลัง deploy Git rollback ไม่ได้ย้อนฐานข้อมูล ต้องใช้ backup ที่เข้ากันได้เมื่อจำเป็น

## ผลทดสอบและ blocker

การทดสอบ Windows/local mock ไม่ใช่หลักฐานว่า Docker หรือ public Railway deploy ผ่าน ดู TEST_REPORT.md สำหรับผลที่รันจริง Docker/volume/crash smoke test เตรียมเป็น Linux GitHub Actions job; ถ้ายังไม่มีผล run จริง ต้องระบุ NOT RUN/ยังไม่ยืนยัน ไม่มี Docker engine ใน workspace นี้

บัญชีโฮสต์เชื่อมแล้ว ยังต้องให้เจ้าของตั้ง private admin credentials และตรวจ deployment/URL จริง ไม่อ้างว่าระบบออนไลน์แล้วจากการ push GitHub หรือสร้างโดเมนเพียงอย่างเดียว

เอกสาร: [Volumes](https://docs.railway.com/volumes), [provided variables](https://docs.railway.com/variables/reference), [Infrastructure as Code](https://docs.railway.com/infrastructure-as-code), [pricing](https://railway.com/pricing).
