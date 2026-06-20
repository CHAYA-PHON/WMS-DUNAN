# WMS DUNAN

ระบบจัดการคลังสินค้า (Web) ที่ใช้ **Google Sheet เป็นฐานข้อมูลหลัก** ผ่าน **Google Apps Script Web App**
ฝั่ง Frontend เป็น HTML + Bootstrap 5 + Vanilla JS ที่โฮสต์บน **GitHub Pages**

## โครงสร้าง
```
frontend/
  index.html        หน้าจอหลัก (Login + Tabs)
  app.js            Logic ทั้งหมด (call API, render tables, fuzzy search)
  config.js         URL + Token ของ Apps Script (แก้ได้ที่นี่)
  style.css         ธีม
  manifest.json     PWA manifest
  assets/icon.png   ไอคอนโปรแกรม
```

## Deploy

### 1. Apps Script (Backend)
1. เปิด https://script.google.com สร้าง project ใหม่
2. ผูกกับ Google Sheet หลัก
3. คัดลอกไฟล์ `apps_script/Code.gs` ไปวาง → Save
4. **Deploy → New deployment**
   - Type: Web app
   - Execute as: Me
   - Who has access: Anyone with the link
5. Copy URL ใหม่ (ลงท้าย `/exec`) มาแก้ใน `frontend/config.js`

### 2. GitHub Pages (Frontend)
1. Push โฟลเดอร์ `frontend/` ขึ้น repo [CHAYA-PHON/WMS-DUNAN](https://github.com/CHAYA-PHON/WMS-DUNAN)
2. ไปที่ **Settings → Pages**
3. เลือก Source: `main` branch, Folder: `/` (root) หรือ `/frontend`
4. รอ ~1 นาที จะได้ URL: `https://chaya-phon.github.io/WMS-DUNAN/frontend/`

### 3. ใช้งาน
- เปิด URL ของ GitHub Pages
- Login ครั้งแรกด้วย **admin / 123456**
- ไปที่ Tab "Admin" → เพิ่มลูกค้า, location, พนักงาน, ตั้ง PIN

## Schema ที่ Apps Script จะสร้างให้อัตโนมัติ

| Sheet name              | ความหมาย                                              |
| ----------------------- | ----------------------------------------------------- |
| `Products`              | สินค้า (KEY = Custumer-Part No)                       |
| `Customers`             | รายชื่อลูกค้า (พิมพ์ค้นหา + เพิ่มใหม่ได้)             |
| `Employees`             | พนักงาน + PIN                                          |
| `Work_schedule`         | ตารางกะ + Shift overlap guard                          |
| `LOCATION_ID`           | รหัส + ชื่อ Location                                    |
| `Location`              | ตำแหน่งวางสินค้าตามลูกค้า                                |
| `discrepancy_requests`  | คำขอปรับยอด (อนุมัติ → ปรับ Products.UP_DATE)         |
| `edit_logs`             | snapshot ก่อนแก้ IN/OUT                                |
| `TX_IN_YYYY-MM`         | Transaction รับเข้า แยกเดือน                            |
| `TX_OUT_YYYY-MM`        | Transaction โอนออก แยกเดือน                             |
| `Settings`              | เก็บ admin_password และ config อื่น ๆ                   |

## Logic สำคัญ

- **Login**: admin / 123456 (เปลี่ยนได้) หรือ employee_id 8 หลัก + PIN 4–6 หลัก
- **BOI label FIFO**: IN ของ BOI ต้องมี LABAL_KEY (สร้างอัตโนมัติถ้าว่าง) ห้ามซ้ำ, OUT ต้องเลือก LABAL_KEY ที่ยังไม่ถูก OUT
- **Fuzzy search**: แบบ prefix/substring + Levenshtein distance (Apps Script)
- **Monthly close**: ย้าย Balance → Old Stock ทุกสินค้า, ทำด้วยปุ่มในหน้า Admin
- **Schedule overlap guard**: Shift_A/B/C ห้ามเวลาทับซ้อน (Shift_D ทับ DAY ได้)
- **Business month**: วันที่ 1 ก่อน 08:30 → นับเป็น Nigth เดือนก่อน (กันข้ามไฟล์)
- **edit_logs**: snapshot ข้อมูลเก่าอัตโนมัติก่อนแก้ทุก transaction

## ทดสอบบน local
- เปิด `frontend/index.html` ด้วย browser ได้เลย (ใช้ file:// หรือ http://localhost)
- แต่ถ้าจะให้เรียก Apps Script ได้ ต้องรันบน https (GitHub Pages) หรือ local server (Live Server, XAMPP, etc.) เพราะ Apps Script ปฏิเสธ CORS บน file://
