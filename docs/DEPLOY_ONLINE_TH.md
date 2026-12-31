# Deploy ออนไลน์ — Railway + persistent SQLite

**สถานะ: Deploy และตรวจ Demo ออนไลน์สำเร็จแล้ว** [Admin](https://smart-karaoke-pro-production.up.railway.app/admin) · [Player](https://smart-karaoke-pro-production.up.railway.app/player/main) เปิดแล้วใช้งานได้ทันที ไม่ต้องตั้ง username/password ในโหมดนี้

เจ้าของระบุให้เปิดลิงก์แล้วใช้งานทันที จึงตั้ง `ACCESS_MODE=public`: ผู้ที่เข้าถึง URL สามารถควบคุมคิวและตั้งค่าห้องได้ ไม่มีหน้าล็อกอินหรือรหัสจับคู่ API key ยังคงอยู่ฝั่ง Server ส่วน session/CSRF/Origin/active-device checks ยังใช้ป้องกัน cross-origin และจอซ้ำ โหมด guest ไม่ใช่ขอบเขตกั้นผู้ดูแลในห้องสาธารณะ ผู้ใช้สามารถเปิด /admin ได้เอง อย่าใช้โหมดนี้กับข้อมูลส่วนตัวที่ต้องจำกัดผู้เข้าถึง

Project: `a23dcf08-07ba-4be4-90fd-8de33036209a`, service: `898b022b-e993-43ff-b3bc-4f839bc420b5`, environment production: `64dc34bd-e796-49b8-9297-3317dfc4755d`. Deployment `d445b1e8-2132-4921-a9ed-95ab7357760e` SUCCESS, commit `4c27b25509eab19e5c2e74f0f7d427f5116306f7`, region iad, volume 500 MB ที่ /var/data ตรวจ URL จริง 2026-12-31T07:59:38Z: health/admin HTTP 200, public session/no login, Player connected และ PLAY ได้ APPLIED พร้อมล้างข้อมูลทดสอบแล้ว ดู ONLINE_VERIFICATION.json และภาพ online-* ใน docs/screenshots

Source: [hertzscream/SMART_KARAOKE_PRO](https://github.com/hertzscream/SMART_KARAOKE_PRO), branch `main`. ตรวจบัญชีจริงได้เป็น Trial, credit $5, ไม่มี paid plan/ยอดเรียกเก็บ ตอนสร้าง service จำกัด RAM 0.5 GB, CPU ไม่เกิน 1, เปิด sleep ตามแพ็กเกจและขอ volume 500 MB (ขีดจำกัดจริงของบัญชีนี้) ไม่มีการอัปเกรดแพ็กเกจ

## เหตุผลและข้อจำกัดแพ็กเกจ

ระบบต้องมี Node server ที่รองรับ WebSocket และ volume ถาวรสำหรับ SQLite ไม่ใช้ static hosting อย่างเดียว หน้า [Railway pricing](https://railway.com/pricing) ที่ตรวจวันที่ 2026-12-31 ระบุ Free มี RAM สูงสุด 0.5 GB และ volume 0.5 GB พร้อม monthly usage credits; ตรวจสิทธิ์บัญชีจริงและ usage budget ใน Dashboard ก่อน deploy อย่าอัปเกรดแพ็กเกจหรือเพิ่มค่าใช้จ่ายโดยไม่มีเจ้าของยืนยัน Free มีข้อจำกัดและอาจ sleep/หยุดเมื่อถึง limit ไม่รับประกัน uptime แบบ production

## ขั้นตอนที่ต้องให้เจ้าของดำเนินการ

1. เชื่อม Railway กับแชตนี้ ลงชื่อเข้าใช้หรือสมัครโดยตรงกับบริการ ไม่ส่ง password/token ในแชต
2. อนุญาต Railway GitHub integration ให้เข้าถึงเฉพาะ repository นี้
3. **โหมดสาธารณะปัจจุบันข้ามขั้นตอนตั้ง username/password ได้** หากภายหลังต้องการห้องส่วนตัว ให้เปลี่ยน ACCESS_MODE=private และตั้ง INITIAL_ADMIN_USERNAME / INITIAL_ADMIN_PASSWORD ใน private Variables ของโฮสต์ โหมดส่วนตัวจะไม่เริ่มครั้งแรกหากไม่มีบัญชี เจ้าของตั้งรหัสผ่านเองและไม่ส่งในแชต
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

แอป **โหมดส่วนตัว** จะไม่เริ่ม public production ครั้งแรกถ้ายังไม่มี initial admin โหมดสาธารณะสร้าง browser session ให้อัตโนมัติโดยไม่มีรหัสผ่าน และถ้าเป็น Railway service จะตรวจว่ามี volume พร้อม paths อยู่ใต้ volume จริง ไม่ปล่อยให้ใช้ฐานข้อมูล ephemeral โดยไม่แจ้ง

## หลัง deploy

1. ให้ Railway generate public HTTPS domain ที่พอร์ตของ service บันทึก URL จริงหลังตรวจ `/healthz` และ `/admin` เท่านั้น
2. เปิด `/admin` แล้วใช้งานได้ทันที และเปิด `/player/main` ซึ่งเชื่อมต่อเอง ไม่มี username/password หรือรหัสจับคู่ในโหมดสาธารณะ
3. Player มีได้หนึ่งจอ จอใหม่ต้องกด Use this screen เพื่อแทนจอเก่า
4. เริ่มที่ Demo เงียบ ทดสอบคิว/control/ack/reload และ volume persistence หลัง restart ก่อนเปิด YouTube
5. API จริง: ใส่ YOUTUBE_API_KEY ใน Variables ของโฮสต์ด้วยตัวเอง แล้วเปลี่ยน YOUTUBE_PROVIDER=youtube; ห้ามใส่ key ใน frontend/GitHub/แชต ผู้ใช้เลือกสื่อที่มีสิทธิ์เอง Browser อาจต้องกด Resume เพื่ออนุญาตเสียง
6. มือถือ/TV, HTTPS chain, live YouTube และข้อจำกัด browser ต้องทดสอบจริงก่อนรับรองใช้งานเต็มรูปแบบ

## ดูแลและย้อนกลับ

Backup ใน container ใช้ compiled operation ผ่าน entrypoint ของแอป: `node scripts/container-entrypoint.mjs backup` ทำ consistent online backup และ manifest ไม่มี API metadata/session/device token ตรวจไฟล์แล้วเก็บในพื้นที่ที่เจ้าของควบคุม อย่าดึง live DB หลักเดี่ยว ๆ โดยข้าม WAL

Restore ต้องหยุด service ก่อน ใช้ backup ที่ตรวจ manifest/integrity และ confirm overwrite; ห้าม restore ทับขณะมี instance ใช้งาน Volume ไม่ใช่ backup ในตัวเอง และยังไม่มี schedule backup ที่ติดตั้งให้อัตโนมัติ

การ deploy ใหม่ควรสำรองข้อมูลก่อน ตรวจ schema compatibility (ปัจจุบัน schema 1) และทดสอบ health/login/queue หลัง deploy Git rollback ไม่ได้ย้อนฐานข้อมูล ต้องใช้ backup ที่เข้ากันได้เมื่อจำเป็น

## ผลทดสอบและ blocker

ไม่มี Docker engine ใน workspace นี้ แต่ Railway build Docker image และ deploy Linux สำเร็จจริงแล้ว ตรวจ browser จากภายนอกผ่าน HTTPS และสอง context แยกกันได้ ส่วน Docker crash-restart smoke job ใน GitHub Actions ยังไม่ได้ตรวจผล ไม่รวมเป็นข้ออ้างว่าผ่าน การทดสอบ TV/มือถือจริงและ YouTube จริงยัง NOT RUN

บัญชีโฮสต์เชื่อมแล้ว เลือก public mode และตรวจ deployment/URL จริงครบสำหรับ Demo เงียบ ไม่ใช่เพียง push GitHub หรือจองโดเมน ปัจจุบัน source pin commit ที่ตรวจแล้ว จึงต้องเลือก commit ใหม่อย่างชัดเจนเมื่ออัปเดต app; การ push เอกสารอย่างเดียวไม่เปลี่ยน runtime

เอกสาร: [Volumes](https://docs.railway.com/volumes), [provided variables](https://docs.railway.com/variables/reference), [Infrastructure as Code](https://docs.railway.com/infrastructure-as-code), [pricing](https://railway.com/pricing).
