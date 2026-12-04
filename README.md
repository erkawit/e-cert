# e-Certificate (e-Cert) System

ระบบจัดทำ พิมพ์ และตรวจสอบหนังสือรับรองการอบรมอิเล็กทรอนิกส์ (Next.js + Neon Lakebase Postgres + Neon Object Storage + Vercel)

## ฟีเจอร์หลัก
- **ฐานข้อมูล Neon (Lakebase Postgres)** โปรเจกต์ `e-cert` (`aws-ap-southeast-1`)
- **Neon Object Storage** สำหรับจัดเก็บไฟล์เทมเพลต (`cert`) และรูปลายเซ็น (`sign`) ใช้งานได้ทั้ง Local และ Vercel
- **ระบบยืนยันความถูกต้องของใบประกาศ (`/verify`)** พร้อม QR Code, Code128 Barcode และรหัสตัวเลข 16 หลัก ที่หน้าด้านหลังมุมซ้ายล่างของใบประกาศทุกฉบับ
- **จัดสัดส่วนลายเซ็นอัตโนมัติ** รักษาอัตราส่วน (Aspect Ratio) ต้นฉบับไม่ให้ภาพลายเซ็นยืดหรือเพี้ยน

## Environment Variables (สำหรับ Local และ Vercel)

```env
DATABASE_URL=postgresql://user:password@ep-xxxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full
DIRECT_DATABASE_URL=postgresql://user:password@ep-xxxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full

AWS_ENDPOINT_URL_S3=https://br-xxxxx.storage.c-5.ap-southeast-1.aws.neon.tech
AWS_REGION=ap-southeast-1
AWS_ACCESS_KEY_ID=nak_live_xxxxx
AWS_SECRET_ACCESS_KEY=nsk_live_xxxxx
```

## การรันในเครื่อง (Local Development)

```bash
npm install
npm run dev
```

## การ Deploy บน Vercel

1. Push โค้ดขึ้น GitHub (`https://github.com/erkawit/e-cert.git`)
2. Import Repository ใน Vercel
3. เพิ่ม Environment Variables (`DATABASE_URL`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`)
4. กด **Deploy**
