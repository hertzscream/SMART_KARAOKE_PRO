# Windows deployment

เส้นทางพัฒนาและ runtime ที่ใช้ในงานนี้: `E:\WORK AI\SMART KARAOKE PRO` ไม่ย้ายไป C:\Apps หรือ ProgramData โดยอัตโนมัติ ฐานข้อมูลไม่อยู่ OneDrive ห้ามเปิด public port/แก้ router/DDNS โดยไม่มี review

## Local only

ติดตั้ง Node 24 LTS >=24.18 และ Git จากผู้ผลิตเมื่อจำเป็น (ไม่ได้ติดตั้ง global โดยแอป) ใช้ `setup.ps1` จาก README เพื่อ npm ci/check/จำกัด ACL เฉพาะ app dirs หรือ npm ci/check และ `npm start` foreground สำหรับพัฒนา สคริปต์ start ใช้ production static build ไม่ใช้ Vite server

ค่า default HOST=127.0.0.1 PORT=3000 PUBLIC_BASE_URL=http://127.0.0.1:3000 ไม่ต้องสิทธิ์ administrator การสร้างบัญชีครั้งแรกบน loopback ต้องทำก่อน LAN

`start.ps1` เปิด node แบบซ่อนหน้าต่าง เก็บ log เป็นไฟล์ตาม launch ตรวจ health และป้องกัน instance ซ้ำด้วย lock `stop.ps1` ตรวจ PID, full entry path และ process command line แล้วส่ง random token ผ่าน named pipe เพื่อปิด Socket.IO/DB อย่าง graceful ไม่ kill node.exe ทั้งหมด ถ้า CIM ownership check ใช้ไม่ได้สคริปต์หยุดแบบ fail closed; ใช้ Ctrl+C ใน terminal ที่รัน `npm start` ของแอปนี้แทน

Crash อาจทิ้ง lock: status ก่อน เมื่อ PID ใน lock ไม่มีแล้ว start จะล้างเฉพาะ lock/runtime ของแอป ถ้า PID ถูก reuse จะไม่ลบ/kill เอง ต้องตรวจด้วยเจ้าของก่อน อย่าแชร์ runtime.json เพราะมี shutdown token

## Private LAN / HTTPS (ต้องเจ้าของ review)

1. ยืนยัน IP/subnet และ Private network จริงพร้อมตรวจ existing proxy/services/ports read-only เครื่องนี้เห็น Wi-Fi IPv4 192.168.1.43 ตอนสำรวจ แต่ยังไม่ยืนยัน private profile ผ่าน CIM
2. เสนอ URL/DNS ภายในที่คุณดูแล และ cert ที่ trust บน Windows, vivo, Tab จริง ไม่กดข้าม warning ไม่ปิด TLS validation
3. ใช้ reverse proxy ที่ได้รับอนุมัติ terminate TLS และ proxy HTTP+WebSocket ไป `127.0.0.1:3000` ส่ง Host เดิมให้ตรง PUBLIC_BASE_URL และดูแล X-Forwarded-* จาก loopback เท่านั้น
4. ตั้ง `NODE_ENV=production`, `HOST=127.0.0.1`, `PUBLIC_BASE_URL=https://<ชื่อภายในจริง>`, `TRUST_PROXY=true` และ absolute DATA_DIR/BACKUP_DIR เฉพาะ local disk ตรวจ production cookie Secure, same-origin WS และ CSP ใน browser
5. ถ้าต้องเปิด firewall ให้เสนอเฉพาะ Private profile/subnet ที่ระบุ และเฉพาะ port ของ proxy ไม่ใช่ public port forwarding ยังไม่มีสคริปต์ที่เปิด firewall อัตโนมัติ
6. ทดสอบ Server → TV browser → Admin มือถือจริง → เชื่อมต่อ Player อัตโนมัติ → คิว/ack → network interruption → restart พร้อมหยุด go-live หากการเชื่อมต่อ/security/queue ผิด อุปกรณ์นอกเครื่อง Server ต้องเข้าสู่ระบบผู้ดูแลก่อนเปิด Player
7. เมื่อ URL HTTPS จริงพร้อม QR หน้า Settings จึงแสดงลิงก์จาก PUBLIC_BASE_URL (ไม่ใส่ PIN ใน QR) localhost จะไม่สร้าง QR ที่หลอกว่าใช้ข้ามเครื่องได้

## Backup / restore / update

ดู BACKUP_RESTORE.md เก็บสำรองในโฟลเดอร์ ACL จำกัดหรือดิสก์เข้ารหัสตามความต้องการของเจ้าของ ไม่ส่ง cloud เอง ตัว backup ล้าง metadata/sessions/devices/guest requests; restore ต้อง login/pair ใหม่

อัปเดตแบบ local staged checkout:

```powershell
pwsh -NoProfile -File .\scripts\windows\update.ps1 -ReleaseDirectory 'E:\ReviewedRelease' -ExpectedCommit '<full-40-char-reviewed-commit>'
# Review validation, then rerun the same command with -Apply.
```

ทั้งสอง checkout ต้อง clean, candidate มี .env ที่ชี้ absolute DATA_DIR เดียวกันและพอร์ตเดิม ไม่มี fetch/push ในสคริปต์ build/test ก่อนหยุดแอป สำรองก่อน update เวอร์ชันนี้รองรับ schema 1 เท่านั้น อัปเดตข้าม schema ต้อง review rollback เพิ่ม ห้ามคิดว่ารหัส commit ตัวอย่างคือ release จริง

## Autostart (ไม่เปิดไว้)

มี install/uninstall-autostart.ps1 ที่ต้องส่ง flag อนุมัติเฉพาะ สร้าง Task `SmartKaraokePro-Local` ของ current user เมื่อ logon, normal privilege, interactive token ไม่เก็บ password ไม่ใช่ Windows service/start-before-login Task ใช้ -WaitForExit เพื่อติดตาม exit code ของ node และ retry เมื่อ failure ยังไม่ได้ลงทะเบียนหรือทดสอบ reboot จริง

## Uninstall

หยุด own app, ลบ own scheduled task หลังยืนยัน (ถ้ามี), สำรองที่ตรวจแล้วและทบทวน retention ก่อนลบโฟลเดอร์ source/data ที่เจ้าของระบุ ไม่ลบ Node/Git/proxy/certificate หรือข้อมูลแอปอื่นโดยอัตโนมัติ

## Troubleshooting / reset password

- PLAYER_OFFLINE: เปิด Player กด Connect ตรวจ pairing และหน้า visible
- REVISION_CONFLICT: โหลด snapshot ใหม่แล้วจัดคิวอีกครั้ง
- TIMEOUT/NEEDS_USER_ACTION: ดูจอ Player กด Resume ตรวจ network/browser ห้ามแปล ACKED ว่าเล่นสำเร็จ
- Host/Origin rejected: ใช้ URL เดียวกับ config; อย่าสลับ localhost กับ IP; ตรวจ proxy preserve Host
- Port in use: status/ตรวจ PID ก่อน ไม่ฆ่า process ที่ไม่รู้จัก
- ลืมรหัส: ต้องมีสิทธิ์ local filesystem และหยุดแอปก่อน ใช้ `scripts/windows/reset-password.ps1` ซึ่ง prompt แบบ masked และ revoke ทุก admin session ไม่ต้องลบฐานข้อมูล
- structured log application.jsonl หมุนที่ 5 MiB เก็บย้อนหลัง 5 ไฟล์ ส่วน stdout/stderr ของ launcher เก็บ 14 คู่ ควรติดตามพื้นที่ดิสก์ตาม workload
