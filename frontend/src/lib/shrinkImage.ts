/**
 * Downscale a photo on the phone before upload, so a 4–8 MB camera shot becomes ~200–400 KB of mobile data.
 * The server still validates, strips EXIF and re-encodes; this only saves bandwidth (and dodges the 5 MB cap).
 * Falls back to the original file if the browser can't decode it.
 */
export async function shrinkImage(file: File, maxPx: number): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_000_000) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    // JPEG encodes everywhere (Safari can't encode WebP); the server converts to WebP anyway.
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
