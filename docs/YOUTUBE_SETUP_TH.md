# ตั้งค่า YouTube จริง

ทดสอบ Demo ให้ผ่านก่อน อย่าส่ง API key ในแชตหรือ Git ใช้บัญชี Google Cloud ของเจ้าของระบบเอง

1. เปิด Google Cloud Console สร้าง/เลือก project และ Enable **YouTube Data API v3**
2. สร้าง API key ใน APIs & Services → Credentials จำกัด API เป็น YouTube Data API v3 เท่านั้น สำหรับ Server ที่มี egress IP คงที่พิจารณา server IP restriction ตามตัวเลือกที่ Google รองรับ อย่าใช้ browser-referrer restriction กับ key ฝั่ง backend
3. ตั้ง budget/alerts และตรวจ bucket/limit จริงใน Console ค่าเริ่มต้น app search budget 100 calls/provider day ปรับตาม project; ทุก pagination เพิ่ม call และ reset อิง America/Los_Angeles ไม่ใช่เที่ยงคืนไทย
4. แก้ `.env` บนเครื่อง Server (ห้ามใส่ในเว็บ bundle):

```dotenv
YOUTUBE_PROVIDER=youtube
YOUTUBE_API_KEY=YOUR_OWN_RESTRICTED_KEY
SEARCH_DAILY_BUDGET=100
```

5. Stop/start แอป เปิด Settings ต้องแสดง YouTube provider ลองค้นหาคำที่คุณกำหนดเอง เลือกวิดีโอที่ได้รับอนุญาต API ใช้ค้นหา/metadata เท่านั้น ส่วนสื่อเล่นจาก official visible IFrame บน Player
6. localhost testing ใช้ origin ที่ตรงจริง (`http://127.0.0.1:3000` ไม่สลับ localhost โดยไม่แก้ config) หาก LAN ใช้ trusted HTTPS และ referrer policy `strict-origin-when-cross-origin` ไม่ spoof origin/referrer
7. Browser/TV ต้องกด Connect/Resume ด้วยตนเองเมื่อ autoplay blocked ข้อผิดพลาด 153 ให้ตรวจ origin/referrer/deployment; 2/5/100/101/150 ให้หยุดและเลือกลองใหม่หรือข้ามอย่างชัดเจน ไม่ promise gapless/ไม่มีโฆษณา

ข้อมูล metadata แยก cache TTL 1 ชั่วโมง; unavailable/expired ต้อง revalidate ไม่ยืนยันว่าเล่นได้แน่นอน Region eligibility ตรวจ TH (ปรับ region UI ยังไม่รองรับ), embeddable/privacy/Made for Kids เมื่อ API ส่งมา ไม่มี personalized analytics ในแอป ระบบไม่ scrape, download, extract caption/lyrics, remove vocals หรือเปลี่ยน pitch/tempo

ค้นหาแต่ละ mode ส่งเพียง query ที่แสดงจริงและรักษาลำดับ YouTube ผลลัพธ์ ไม่จัดคะแนนจาก API data; app label ของ playlist แยกจากชื่อ/channel/thumbnail ต้นฉบับ ถ้าโควตาหมดให้รอ reset หรือใช้รายการที่ metadata ยังไม่หมดอายุ ไม่มี scraping fallback

การหมุน key: ออก key ใหม่ที่จำกัดสิทธิ์ → แก้ `.env` → restart/test → revoke key เก่าใน Console ไม่หมุน project เพื่อหลบโควตา

เอกสารทางการที่ตรวจระหว่างพัฒนา:

- [IFrame API](https://developers.google.com/youtube/iframe_api_reference)
- [Search API](https://developers.google.com/youtube/data/reference/rest/v3/search/list) และ [Videos API](https://developers.google.com/youtube/data/reference/rest/v3/videos/list)
- [Playlist items / explicit pagination](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list) — public/unlisted metadata only with this key-based adapter; private playlists need OAuth not implemented here
- [Quota และการ reset](https://developers.google.com/youtube/data/determine_quota_cost)
- [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [คู่มือ](https://developers.google.com/youtube/terms/developer-policies-guide), [Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality)
- [YouTube Terms](https://www.youtube.com/t/terms), [Google Privacy](https://policies.google.com/privacy)

ยังต้องทดสอบ key restriction, media ที่เจ้าของเลือก, branding/identity และอุปกรณ์จริงก่อนเรียก production-ready
