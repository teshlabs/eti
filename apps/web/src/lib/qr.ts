import qrcode from "qrcode-generator";

/**
 * A QR code as one SVG path, so it is drawn in the theme's own ink rather than a fixed black, and
 * needs no canvas. Medium error correction survives a scuffed screen or a glare spot.
 */
export function qrPath(text: string): { size: number; path: string } {
  // Type 0 lets the library pick the smallest version that fits the text.
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { size, path };
}
