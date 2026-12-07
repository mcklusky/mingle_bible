/** Reads QR codes from a <video>. Uses the built-in BarcodeDetector (Chrome on Android) and falls back to jsQR. */

type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };

export async function makeQrReader(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const BD = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (BD && (await BD.getSupportedFormats()).includes("qr_code")) {
    const detector = new BD({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  }
  const jsQR = (await import("jsqr")).default; // only downloaded on browsers without BarcodeDetector (iPhone, Firefox)
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    if (!video.videoWidth) return null;
    const scale = Math.min(1, 640 / video.videoWidth); // smaller frames keep old phones responsive
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}
