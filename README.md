# TML-Linux — Time Mini Launcher

ตัวเปิดและจัดการ instance Minecraft สำหรับ Linux

## ภาพรวม

TML-Linux มี backend Node.js และหน้าเว็บสำหรับติดตั้ง จัดการ และเปิด instance Minecraft Java หน้าต่างเดสก์ท็อปเปิดผ่าน shared TMA ที่ดึงจาก release ของ TMA-Linux

## ฟีเจอร์

- จัดการ instance Minecraft พร้อม instance ในตัวและ import/export
- ติดตั้ง Fabric, Fabric API และ mod จาก Modrinth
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
./install.sh          # ติดตั้งไปที่ ~/TMWorks/tml และแทนที่ของเดิมถ้ามีอยู่แล้ว
~/TMWorks/tml/run-tml.sh
```

ตัว launcher จะเริ่มเซิร์ฟเวอร์ Node รอ `/api/health` แล้วเปิดหน้าต่าง TMA ด้วย `--app-id TML --open-url`

## build บน GitHub

workflow ของ GitHub Actions จะติดตั้ง Node.js ดึง release asset ล่าสุดของ TMA-Linux โดยอัตโนมัติ แพ็ก TML รอบ runtime นั้น แล้ว สร้าง release ไม่มีการ build Chromium ใน repo นี้

- repository: `https://github.com/TM-Gamine/TML-Linux`
- workflow: `.github/workflows/build-release.yml`
- trigger: `workflow_dispatch` หรือ push tag `v*`
- asset ที่ได้: `tml-linux-<version>.tar.gz` พร้อม `.sha256`

ในเครื่องสามารถใช้ `./build.sh` ซึ่งจะดึง TMA จาก release ของ TMA-Linux เมื่อไม่มี staged TMA binary

## asset ของ release

`tml-linux-<version>.tar.gz` มี bundle `tml-<version>/` ที่รันได้ ประกอบด้วย TMA runtime, `src/`, `web/`, metadata, launcher, ไฟล์ desktop และ `install.sh` สำหรับติดตั้งไปที่ `~/TMWorks/tml`

## การตั้งค่า

| ตัวแปร | ค่าเริ่มต้น | คำอธิบาย |
|---|---|---|
| `TML_PORT` | `8653` | พอร์ต HTTP ของเซิร์ฟเวอร์ TML |
| `TML_LOG_LEVEL` | `warn` | ระดับ log |
| `TML_DATA_DIR` | `~/.tml-launcher` | ตำแหน่งเก็บข้อมูล TML |
| `TML_MSA_CLIENT_ID` | ไม่ได้ตั้ง | client ID ของ Microsoft Entra |
| `TMA_BIN` | release ที่ดึงมา | ระบุตำแหน่ง shared TMA binary เอง |
| `TMA_RELEASE_TAG` | `latest` | tag ของ TMA-Linux ที่จะดึง |

## repo ที่เกี่ยวข้อง

- [TMA-Linux](https://github.com/TM-Gamine/TMA-Linux)
- [TMA-Windows](https://github.com/TM-Gamine/TMA-Windows)
- [TMB-Linux](https://github.com/TM-Gamine/TMB-Linux)
- [TMG-Linux](https://github.com/TM-Gamine/TMG-Linux)
- [TMS-Linux](https://github.com/TM-Gamine/TMS-Linux)
- [TMSystem](https://github.com/TM-Gamine/TMSystem)

## สัญญาอนุญาต

GPL-3.0-or-later ดูรายละเอียดได้ที่ [LICENSE](LICENSE)
