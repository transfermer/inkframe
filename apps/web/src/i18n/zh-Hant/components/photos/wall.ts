/** UI strings for src/components/photos/wall (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/photos/wall";

const zh: typeof en = {
  camera: "相機",
  lens: "鏡頭",
  focalLength: "焦距",
  equivMm: (a: unknown) => `（等效 ${a} mm）`,
  aperture: "光圈",
  shutter: "快門",
  taken: "拍攝時間",
  location: "位置",
  view: (a: unknown) => `檢視 ${a}`,
  photos: "相片",
  photoViewer: "相片檢視",
  noExifData: "沒有 Exif 資訊",
  previous: "上一張",
  next: "下一張",
  closeEsc: "關閉 Esc",
};

export default zh;
