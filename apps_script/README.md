# Apps Script - Inventory System (Single source of truth on Google Sheet)

ไฟล์นี้คือ Web App ที่ทำหน้าที่เป็น API เดียวสำหรับทั้งระบบ inventory_system
ฐานข้อมูลหลักคือ Google Sheet ของคุณ ไม่ใช้ MySQL อีกต่อไป

## วิธี Deploy

1. เปิด https://script.google.com แล้วสร้าง project ใหม่ หรือเปิดอันเดิมที่ผูกกับชีต [1Evj_MV67H_75nuXlXZfwKggtpuAMfr1vqmk3eMjWx_4](https://docs.google.com/spreadsheets/d/1Evj_MV67H_75nuXlXZfwKggtpuAMfr1vqmk3eMjWx_4/edit)
2. ลบไฟล์ `Code.gs` เดิมทิ้งให้หมด
3. สร้างไฟล์ `Code.gs` ใหม่ แล้ว paste เนื้อหาทั้งหมดจาก `Code.gs` ในโฟลเดอร์นี้
4. กด Save
5. ไปที่ **Deploy -> New deployment**
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone with the link** (หรือ Anyone)
6. กด Deploy แล้ว copy URL ที่ได้ (จะลงท้ายด้วย `/exec`)
7. ตรวจสอบว่า token ในไฟล์ `Code.gs` ตรงกับ token ที่ใช้ในฝั่ง PHP

> ถ้า URL ใหม่ที่ได้ต่างจาก `AKfycbzvGNFy_ZWFAS6iecF4btEOG9wY2jm5trTcoIJe9GfmRMObnIPxIgVCWulnVJ2tBr2k`
> ให้แก้ค่า `ACCESS_TOKEN` ใน `Code.gs` และค่า `SHEET_API_URL` / `SHEET_API_TOKEN` ใน
> [includes/sheet_db.php](../includes/sheet_db.php) ให้ตรงกัน

## โครงสร้างชีตที่ Apps Script จะสร้างให้อัตโนมัติ

| Sheet name        | Headers (บรรทัดแรก)                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `Products`        | ITEM, SHEET, Zone, HP/CP, Material ID, Part No., Part Name, Customer, Full Box, Box Size, Stock, Updated At       |
| `Employees`       | Employee ID, Name, Process, Phone, Shift, W, Zone, Status, Password, Role, Photo, Created At, Updated At         |
| `Users`           | Username, Employee ID, Role, Password Hash, Active, Created At, Updated At                                       |
| `MasterOptions`   | Type, Value, Stock Effect, Active, Updated At                                                                    |
| `Settings`        | Key, Value, Updated At                                                                                           |
| `StockRequests`   | Request ID, Item Code, Part No., Counted Qty, Current Stock, Adjustment, Status, Box Type, Transaction ID, ...   |
| `Chat`            | ID, Author, Role, Message, Created At                                                                            |
| `AuditLog`        | Time, Actor, Role, Action, Detail                                                                                |
| `TX_YYYY-MM`      | ชีต transaction แยกตามเดือน เช่น `TX_2026-06`, `TX_2026-07` สร้างอัตโนมัติเมื่อมี transaction แรกของเดือน           |

ทุกครั้งที่มีการเรียก API ครั้งแรกของ sheet นั้น Apps Script จะสร้าง sheet และใส่ header ให้อัตโนมัติ

## API ที่รองรับ

### Authentication
- `login` (GET/POST) — ส่ง `username` + `password` (admin หรือ employee_id + PIN 6 หลัก)
- `change_admin_password` (POST) — เปลี่ยนรหัสผ่าน admin (เก็บใน Settings sheet)
- `set_employee_pin` (POST) — admin ตั้ง PIN ให้พนักงาน (เก็บใน Employees.Password)

### Products
- `list_products` (GET) — รับ `q` สำหรับ filter, `limit` จำกัดจำนวน
- `get_product` (GET) — รับ `id` = ITEM
- `upsert_product` (POST) — ส่ง `item` object
- `delete_product` (POST) — ส่ง `ITEM`

### Employees / Users
- `list_employees`, `get_employee`, `upsert_employee`, `delete_employee`
- `list_users`, `upsert_user`, `delete_user`

### Transactions (แยกตามเดือน)
- `list_transactions` (GET) — รับ `month` (YYYY-MM), `filter`, `limit`
- `add_transaction` (POST) — ส่ง `transaction` object
- `bulk_transactions` (POST) — ส่ง `transactions` array
- `delete_transaction` (POST) — ส่ง `tx_id` + `month`

### Stock Requests / Chat / Options / Settings / Summary
- `list_stock_requests`, `add_stock_request`, `update_stock_request`
- `list_chat`, `add_chat`, `delete_chat`
- `list_options`, `upsert_option`
- `list_summary`, `get_settings`, `set_setting`
- `list_months` — list ชื่อชีต transaction ทั้งหมด
- `export_inventory`, `sync_inventory`, `import_inventory`

ทุก action ต้องส่ง `token` ตรงกับ `ACCESS_TOKEN` ใน `Code.gs`
