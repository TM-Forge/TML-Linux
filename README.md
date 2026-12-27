# TML-Linux — Time Mini Launcher

ตัวเปิดและจัดการ instance Minecraft สำหรับ Linux

## ภาพรวม

TML-Linux มี backend Node.js และหน้าเว็บสำหรับติดตั้ง จัดการ และเปิด instance Minecraft Java หน้าต่างเดสก์ท็อปเปิดผ่าน shared TMA ที่ดึงจาก release ของ TMA-Linux

## ฟีเจอร์

- จัดการ instance Minecraft พร้อม instance ในตัวและ import/export
- ติดตั้ง Fabric, Fabric API และ mod จาก Modrinth
- ค้นหา mod แบบโหลดทีละหน้า: แสดงผล 100 รายการแรกทันทีและโหลดหน้าถัดไปเมื่อกดเปลี่ยนหน้า
- กรอง mod ตาม tag/side: Client / Singleplayer, Singleplayer (client หรือ server), Server หรือ All sides
- ตรวจหา/จัดการ Java runtime และติดตั้ง Minecraft
- ระบบล็อกอิน Microsoft/Entra พร้อม token store
- จัดการเกมเซิร์ฟเวอร์
- ใช้ shared TMA UI shell
- ทำงานที่ localhost พอร์ต `8653` (`TML_PORT`)

## ความต้องการ

- Linux ที่มี Wayland session
- Node.js 18.17 ขึ้นไป
- Java runtime สำหรับ instance ของ Minecraft
- GitHub Actions runner สำหรับ build หรือ release asset ของ TMA-Linux สำหรับ `./build.sh` ในเครื่อง

## วิธีรัน

```bash
./install.sh          # ติดตั้งไปที่ ~/TM-Forge/tml และแทนที่ของเดิมถ้ามีอยู่แล้ว
~/TM-Forge/tml/run-tml.sh
```

`install.sh` ติดตั้ง desktop entry ไว้ที่ `~/.local/share/applications/tml.desktop` (พร้อมไอคอนใน `~/.local/share/icons/hicolor/scalable/apps/tml.svg`) โดยชี้ `Exec` มาที่ตำแหน่งที่ติดตั้งจริง ทำให้ค้นหาเจอในเมนูแอป (Super)

`install.sh` ยังติดตั้ง Node.js ล่าสุดผ่าน `dnf install -y nodejs` ให้ด้วย (ต้องยืนยันสิทธิ์ผู้ดูแลระบบ)

ตัว launcher จะเริ่มเซิร์ฟเวอร์ Node รอ `/api/health` แล้วเปิดหน้าต่าง TMA ด้วย `--app-id TML --size 1280x720 --open-url`

## build บน GitHub

workflow ของ GitHub Actions จะติดตั้ง Node.js ดึง release asset ล่าสุดของ TMA-Linux โดยอัตโนมัติ แพ็ก TML รอบ runtime นั้น แล้ว สร้าง release ไม่มีการ build Chromium ใน repo นี้

- repository: `https://github.com/TM-Forge/TML-Linux`
- workflow: `.github/workflows/build-release.yml`
- trigger: `workflow_dispatch` (สั่ง build เองผ่าน GitHub Actions)
- asset ที่ได้: `tml-linux-<version>.tar.gz` พร้อม `.sha256`

ในเครื่องสามารถใช้ `./build.sh` ซึ่งจะดึง TMA จาก release ของ TMA-Linux เมื่อไม่มี staged TMA binary

## asset ของ release

`tml-linux-<version>.tar.gz` มี bundle `tml-<version>/` ที่รันได้ ประกอบด้วย TMA runtime, `src/`, `web/`, metadata, launcher, ไฟล์ desktop และ `install.sh` สำหรับติดตั้งไปที่ `~/TM-Forge/tml`

## การตั้งค่า

| ตัวแปร | ค่าเริ่มต้น | คำอธิบาย |
|---|---|---|
| `TML_PORT` | `8653` | พอร์ต HTTP ของเซิร์ฟเวอร์ TML |
| `TML_LOG_LEVEL` | `warn` | ระดับ log |
| `TML_DATA_DIR` | `~/.tml-launcher` | ตำแหน่งเก็บข้อมูล TML |
| `TML_MSA_CLIENT_ID` | ไม่ได้ตั้ง | client ID ของ Microsoft Entra |

## repo ที่เกี่ยวข้อง

- [TMA-Linux](https://github.com/TM-Forge/TMA-Linux)
- [TMA-Windows](https://github.com/TM-Forge/TMA-Windows)
- [TMB-Linux](https://github.com/TM-Forge/TMB-Linux)
- [TMG-Linux](https://github.com/TM-Forge/TMG-Linux)
- [TMS-Linux](https://github.com/TM-Forge/TMS-Linux)
- [TMSystem](https://github.com/TM-Forge/TMSystem)

## สัญญาอนุญาต

GPL-3.0-or-later ดูรายละเอียดได้ที่ [LICENSE](LICENSE)
