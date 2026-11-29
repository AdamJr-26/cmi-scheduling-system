/**
 * Offline build: a teacher's picture is kept inside the saved data itself
 * (as a small data: URL), so it is included in backup files. Nothing is
 * written to disk. Pictures are shrunk to at most 320px to keep backups small.
 */
const MAX = 320;

/** Shrink a data: URL image to at most `max` px (keeps PNG transparency for logos). */
export function shrink(dataUrl, max = MAX, type = 'image/jpeg') {
  if (typeof document === 'undefined') return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL(type, 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export default async function imageUploadLocal({ image }) {
  if (typeof image !== 'string' || !image.startsWith('data:image/')) {
    return { filePath: '' };
  }
  return { filePath: await shrink(image) };
}

export async function deleteImageLocal() {
  return { success: true };
}
