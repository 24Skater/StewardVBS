/** The logo is part of every page, so it has to be small: about 60 KB, as a data URI. */
export const MAX_LOGO_LENGTH = 80_000;

/** Not SVG, which can carry a script. */
const PICTURE = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+=*)$/;

/** What a data URI holds, or null when it is not a picture we would serve. */
export function pictureIn(dataUri: string): { type: string; base64: string } | null {
  const [, type, base64] = PICTURE.exec(dataUri) ?? [];
  return type ? { type, base64 } : null;
}

/** Longest side in pixels, tried in turn. At the last, even an uncompressed picture is small enough. */
const SIZES = [320, 256, 192, 128, 96];

/** `width` by `height`, shrunk to fit a square of `size`. Never enlarged. */
export function fitWithin(width: number, height: number, size: number): { width: number; height: number } {
  const scale = Math.min(1, size / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const readAsDataUri = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Redraw a picture as a small PNG, in the browser. Rejects a file that is not a picture. */
export async function shrinkLogo(file: File): Promise<string> {
  const image = new Image();
  // Not a blob: address, which the site's security policy blocks.
  image.src = await readAsDataUri(file);
  await image.decode();
  // Some browsers give an SVG with no size of its own a width of 0.
  const width = image.naturalWidth || SIZES[0];
  const height = image.naturalHeight || SIZES[0];
  for (const size of SIZES) {
    const canvas = Object.assign(document.createElement("canvas"), fitWithin(width, height, size));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const logo = canvas.toDataURL("image/png");
    if (logo.length <= MAX_LOGO_LENGTH) return logo;
  }
  throw new Error("The picture is too detailed to shrink");
}
