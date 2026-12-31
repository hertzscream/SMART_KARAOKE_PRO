# SMART KARAOKE PRO

ระบบคิวคาราโอเกะบน Windows Server เครื่องนี้: React Admin + Player แยกจอ, Fastify/Socket.IO และ SQLite เก็บข้อมูลจริง ภาษาไทยเป็นค่าเริ่มต้น

**สถานะ: Demo ออนไลน์ / release candidate 0.1** เปิด [Admin ออนไลน์](https://smart-karaoke-pro-production.up.railway.app/admin) และ [Player ออนไลน์](https://smart-karaoke-pro-production.up.railway.app/player/main) ได้ทันที ไม่ต้องใส่ username/password ตรวจ HTTPS, public session, Player และคำสั่ง APPLIED บนเว็บจริงแล้ว Demo ยังเงียบ ไม่มีเพลงหรือวิดีโอจริง ต้องตั้ง YouTube API key ก่อนใช้งานสื่อจริง

Deploy บน Railway สำเร็จด้วย Docker + volume 500 MB ในบัญชี Trial ไม่มีการอัปเกรดแพ็กเกจ ดู [DEPLOY_ONLINE_TH.md](docs/DEPLOY_ONLINE_TH.md) และ [ผลตรวจเว็บจริง](docs/ONLINE_VERIFICATION.json)

ตามคำขอล่าสุด โฮสต์ออนไลน์ตั้ง `ACCESS_MODE=public` เพื่อเปิด /admin และ Player ได้ทันทีโดยไม่มี username/password ผู้ที่เปิด URL ได้สามารถควบคุมห้องได้ ค่าเริ่มต้นใน .env.example ยังเป็น private สำหรับการติดตั้งใหม่

## เริ่มบนเครื่องนี้

ต้องใช้ Node.js 24 LTS >=24.18.0 และ PowerShell 7 เปิด Terminal:

```powershell
Set-Location -LiteralPath 'E:\WORK AI\SMART KARAOKE PRO'
npm ci
npm run check
pwsh -NoProfile -File .\scripts\windows\start.ps1
```

หรือใช้ `pwsh -NoProfile -File .\scripts\windows\setup.ps1` สำหรับติดตั้ง ตรวจ build/tests สร้าง .env และจำกัด ACL โฟลเดอร์ข้อมูลของแอป ตัว setup ไม่เปลี่ยน firewall/Task Scheduler

- Admin: <http://127.0.0.1:3000/admin>
- Player: <http://127.0.0.1:3000/player/main>
- Guest: <http://127.0.0.1:3000/request/main> (ปิดเริ่มต้น)
- Health: <http://127.0.0.1:3000/healthz>

URL เหล่านี้เป็น localhost ใช้บนเครื่อง Server นี้เท่านั้น พอร์ตตรวจว่าว่างก่อนเริ่มพัฒนา ไม่ใช่หลักฐานว่าเปิดใช้งาน LAN แล้ว ดูสถานะจริงด้วย `scripts/windows/status.ps1`

เปิด Admin ครั้งแรกแล้วตั้งชื่อผู้ใช้ ASCII 3–40 ตัวและรหัสผ่านอย่างน้อย 12 ตัว ไม่มีบัญชีหรือรหัสผ่านเริ่มต้น รหัสผ่านไม่แสดงขณะพิมพ์ การตั้งบัญชีครั้งแรกจำกัด loopback และ setup cookie อายุ 10 นาที

1. กด **เปิด Player** ใน Admin หรือเปิด URL Player โดยตรงบนเครื่อง Server
2. Player เชื่อมต่ออัตโนมัติ **ไม่ต้องกรอกรหัสจับคู่และไม่ต้องกด Connect** หากมีจอเดิมใช้งานอยู่ ให้กด **ใช้จอนี้แทน** บนจอใหม่ สำหรับอุปกรณ์อื่นให้เข้าสู่ระบบผู้ดูแลก่อนเปิด Player
3. ใน Demo ค้นหาข้อความใดก็ได้ จะได้รายการจำลอง 8 รายการ เพิ่มลงคิวและกด Play การควบคุมจะเปลี่ยนสถานะจริงของ demo adapter โดยไม่มีเสียง
4. ทดสอบ Pause, Stop, Seek, Next, volume และปุ่ม **จำลองจบเพลง** บน Player
5. ปุ่มเพิ่มซ้ำต้องยืนยัน, Play Now ข้ามเพลงปัจจุบันไปประวัติ, Previous เริ่มเพลงปัจจุบันใหม่เมื่อเกิน 3 วินาที ถ้าไม่เกินจะย้อนรายการล่าสุดในประวัติ
6. หน้า Player ที่ reconnect เชื่อมต่อเองและ cue ในสถานะพัก ต้องกดเล่นอีกครั้ง ไม่ replay คำสั่งเก่า Browser อาจต้องให้กด Resume บน Player เพื่ออนุญาตเสียง

## ข้อมูลและความปลอดภัย

เริ่มต้น bind `127.0.0.1:3000`, SQLite `data/karaoke.sqlite`, backup `backups/`, log `logs/` แยกจาก `dist/web` และถูก ignore จาก Git ฐานข้อมูลต้องอยู่ local disk ไม่ใช่ OneDrive/SMB ข้อมูล .env, session cookie และ runtime.json มีความลับ ห้ามส่งในแชต/commit

ตั้งค่า YouTube จริงใน `.env` บนเครื่องนี้เท่านั้นตาม [YOUTUBE_SETUP_TH.md](docs/YOUTUBE_SETUP_TH.md) ปรับ provider เป็น `youtube` แล้ว restart ผู้ใช้เลือกเนื้อหาที่มีสิทธิ์เอง ระบบใช้ official IFrame ที่มองเห็นได้ ไม่ดาวน์โหลด แยกเสียง หรือปรับ pitch/tempo ไม่มีตัวเล่นในหน้า Admin

ห้ามใช้ HTTP ธรรมดาส่งรหัสผ่านข้าม LAN งาน LAN ต้อง review HTTPS ที่อุปกรณ์ trust, proxy, IP/subnet และ firewall ก่อน ยังไม่มีการเปลี่ยนสิ่งเหล่านี้ในเครื่อง

## คำสั่งดูแล

```powershell
pwsh -NoProfile -File .\scripts\windows\status.ps1
pwsh -NoProfile -File .\scripts\windows\backup.ps1
pwsh -NoProfile -File .\scripts\windows\stop.ps1
```

Restore ต้องตรวจไฟล์พร้อม manifest แล้วอนุมัติเขียนทับชัดเจน:

```powershell
pwsh -NoProfile -File .\scripts\windows\restore.ps1 -BackupFile 'E:\path\reviewed-backup.sqlite' -ConfirmOverwrite
```

อ่าน [คู่มือ Windows](docs/DEPLOY_WINDOWS_TH.md), [backup/restore](docs/BACKUP_RESTORE.md), [ข้อจำกัด](docs/KNOWN_LIMITATIONS.md), [รายงานทดสอบ](docs/TEST_REPORT.md) ก่อนใช้งานจริง

## พัฒนา

`npm run check` = lint + strict typecheck + unit/integration tests + production build; `npm run test:e2e` ใช้ Edge ที่ติดตั้งไว้ สร้างข้อมูลทดสอบแยกใต้ data/e2e-* ไม่ต้องมี YouTube key ไม่มีเพลงจริงใน tests

`npm run dev` และ `npm run dev:web` สำหรับแก้ frontend ใช้ Vite proxy; หากทดสอบ auth ผ่านพอร์ต Vite ต้องตั้ง `PUBLIC_BASE_URL=http://127.0.0.1:5173` และให้ Host/Origin proxy ตรงกัน แนะนำ `npm run build` + production server สำหรับ acceptance tests ที่ตรวจ origin เข้มงวด

อัปโหลดโค้ดแล้วที่ [hertzscream/SMART_KARAOKE_PRO](https://github.com/hertzscream/SMART_KARAOKE_PRO) บน branch `main` โดยไม่รวม .env/ฐานข้อมูล/ไฟล์ลับ มี runtime ทั้ง localhost และ Railway HTTPS โฮสต์ปัจจุบัน pin commit ที่ทดสอบแล้ว การ push เอกสารใหม่ไม่ deploy อัตโนมัติ ดู [GitHub workflow](docs/GITHUB_WORKFLOW.md)
