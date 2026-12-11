"""Generate a JPEG with camera Exif + GPS for the photo-wall smoke test."""
import sys
from PIL import Image, ImageDraw
from PIL.TiffImagePlugin import IFDRational

out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/exif-test.jpg"
img = Image.new("RGB", (2400, 1600), (228, 226, 218))
d = ImageDraw.Draw(img)
for i in range(0, 2400, 120):
    d.rectangle([i, 0, i + 60, 1600], fill=(17, 17, 17) if (i // 120) % 2 else (242, 241, 236))
d.rectangle([800, 500, 1600, 1100], fill=(228, 0, 43))
ex = Image.Exif()
ex[0x010F] = "FUJIFILM"
ex[0x0110] = "X-T5"
ifd = ex.get_ifd(0x8769)
ifd[0x829A] = IFDRational(1, 250)   # ExposureTime 1/250
ifd[0x829D] = IFDRational(28, 10)   # FNumber 2.8
ifd[0x8827] = 400             # ISO
ifd[0x920A] = IFDRational(35, 1)    # FocalLength 35mm
ifd[0x9003] = "2026:11:03 16:42:10"
ifd[0xA434] = "XF35mmF1.4 R"
gps = ex.get_ifd(0x8825)
gps[1] = "N"; gps[2] = (IFDRational(25, 1), IFDRational(2, 1), IFDRational(0, 1))
gps[3] = "E"; gps[4] = (IFDRational(121, 1), IFDRational(33, 1), IFDRational(0, 1))
img.save(out, "JPEG", quality=85, exif=ex)
print(out)
