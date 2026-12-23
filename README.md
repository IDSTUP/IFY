# IFY

โปรแกรมเล่น Visual และ projection mapping (เวอร์ชันแรก)

## ใช้ได้แล้ว
- **Visual:** หลาย layer, วิดีโอ รูป และภาพสร้างสด, การผสมภาพ, effect ซ้อนหลายชั้น
- **Mapping:** ตัดแบ่ง slice, วาดรูปเอง, warp สี่มุม, มุมร่วม, snap, ขยับด้วยลูกศร, ย้อนกลับ
- **โปรเจกเตอร์:** ส่งออกหลายจอ, edge blending, gamma, ชดเชยระดับสีดำ, ภาพทดสอบ, ดับทั้งหมด
- โหมดโชว์ (ล็อกการแก้ไข), บันทึกอัตโนมัติ และเปิดงานล่าสุดเอง

## ยังไม่มี
LED, Lighting, Laser, Dome, Simulation, Show/timeline, sync จากภายนอก (LTC, Art-Net, MIDI, OSC), NDI/Syphon, เสียง, mesh warp

## ปุ่มลัด
เว้นวรรค เล่น/หยุด · ⌘⇧B ดับทั้งหมด · ⌘Z / ⌘⇧Z ย้อนกลับ/ทำซ้ำ · ⌘S บันทึก · Esc ในหน้าต่างเอาต์พุตเพื่อปิด

## ติดตั้งบน Mac
ดาวน์โหลดจากผลของ workflow `Mac app` (ต้องใช้ macOS 13 ขึ้นไป) ไฟล์ที่ลงท้าย `x64` สำหรับเครื่อง Intel และ `arm64` สำหรับ Apple Silicon

- `.pkg` ดับเบิลคลิกแล้วกดติดตั้งตามขั้นตอน
- `.dmg` เปิดแล้วลาก IFY ไปที่ Applications

โปรแกรมยังไม่ได้ผ่านการรับรองจาก Apple ถ้า Mac ไม่ยอมเปิด ให้ไปที่ System Settings > Privacy & Security แล้วกด Open Anyway

## พัฒนา
ต้องมี Node 22 ขึ้นไป

```sh
npm install
npm start          # เปิดโปรแกรม
npm test           # test ของระบบ slice ไฟล์งาน และนาฬิกา
npm run e2e        # กดใช้โปรแกรมจริงทีละขั้น
npm run dist:mac   # สร้างไฟล์ .dmg และ .pkg ลงใน release/ (ต้องรันบน Mac)
```

โครงสร้าง: `src/core` ตรรกะล้วน · `src/renderer` ภาพและหน้าจอ · `src/main` หน้าต่างและไฟล์
