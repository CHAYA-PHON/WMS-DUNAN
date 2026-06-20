# WMS DUNAN

ระบบจัดการคลังสินค้าที่ใช้ Google Sheet เป็นแหล่งข้อมูลเดียว (single source of truth)
ผ่าน Google Apps Script Web App และ Frontend static บน GitHub Pages

## โครงสร้างโปรเจกต์
```
inventory_system/
  apps_script/        ไฟล์ Google Apps Script (paste ใน script.google.com)
    Code.gs           ตัวเดียวที่จะ deploy
    src/              โมดูลย่อยสำหรับ maintain
    README.md         คำแนะนำ deploy
  frontend/           ไฟล์ static (push ขึ้น GitHub Pages)
    index.html
    app.js
    config.js
    style.css
    manifest.json
    assets/icon.png
    README.md
  legacy/             (จะย้ายไป) ไฟล์ PHP/MySQL เก่า
```

## วิธี Deploy (สรุป)
1. **Apps Script**: เปิด script.google.com → ผูก Sheet → paste Code.gs → Deploy เป็น Web App
2. **Frontend**: push frontend/ ขึ้น GitHub Pages
3. **Config**: แก้ frontend/config.js ให้ชี้ไปที่ URL ใหม่ของ Apps Script

อ่านรายละเอียดใน
- [apps_script/README.md](apps_script/README.md)
- [frontend/README.md](frontend/README.md)
