/**
 * Browser-side image shrinking for design photos. Phone photos are often 4-8 MB;
 * the factory floor is on mobile data, and a design is recognised by sight, so
 * the full photo is capped at 1600px and a 320px thumbnail is made for lists.
 * Both are JPEG. Runs in the browser only.
 */

export const PHOTO_MAX_EDGE = 1600;
export const THUMB_MAX_EDGE = 320;
/** The biggest picture accepted from the phone / computer; it is then shrunk before upload. */
export const MAX_PHOTO_MB = 5;
const MAX_INPUT_BYTES = MAX_PHOTO_MB * 1024 * 1024;

async function toJpeg(bitmap: ImageBitmap, maxEdge: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process the image');
  // JPEG has no transparency: paint white first so a PNG logo does not turn black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process the image'))), 'image/jpeg', quality),
  );
}

export async function prepareDesignPhoto(file: File): Promise<{ photo: Blob; thumb: Blob }> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file');
  if (file.size > MAX_INPUT_BYTES) throw new Error(`This image is too large (${MAX_PHOTO_MB} MB at most)`);
  // imageOrientation: from-image applies the phone's EXIF rotation, so photos are not sideways.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const [photo, thumb] = await Promise.all([
      toJpeg(bitmap, PHOTO_MAX_EDGE, 0.85),
      toJpeg(bitmap, THUMB_MAX_EDGE, 0.8),
    ]);
    return { photo, thumb };
  } finally {
    bitmap.close();
  }
}
