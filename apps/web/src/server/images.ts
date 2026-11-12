import 'server-only';
import sharp from 'sharp';
import { AppError } from '@pawpilot/shared';

/**
 * Safe image handling (SECURITY_PLAN.md §6):
 *  • check the real file type from its first bytes (not the file name),
 *  • refuse giant images (decompression bombs),
 *  • RE-ENCODE to JPEG, which strips EXIF metadata such as GPS location and
 *    neutralizes "polyglot" files that pretend to be images.
 */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;

export function sniffImageType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return 'image/png';
  return null;
}

export interface ProcessedPhoto {
  large: Uint8Array; // max 1024px
  thumb: Uint8Array; // 256px square crop
}

export async function processPetPhoto(input: Uint8Array): Promise<ProcessedPhoto> {
  if (input.byteLength === 0) throw new AppError('VALIDATION_FAILED', 'That file is empty.');
  if (input.byteLength > MAX_IMAGE_BYTES)
    throw new AppError('PAYLOAD_TOO_LARGE', 'Photos must be 10 MB or smaller.');
  if (!sniffImageType(input))
    throw new AppError('UNSUPPORTED_MEDIA_TYPE', 'Please choose a JPG or PNG photo.');
  try {
    const base = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).rotate(); // apply EXIF orientation, then drop EXIF
    const meta = await base.metadata();
    if (!meta.width || !meta.height) throw new Error('no size');
    const large = await base
      .clone()
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    const thumb = await base
      .clone()
      .resize({ width: 256, height: 256, fit: 'cover', position: 'attention' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    return { large: new Uint8Array(large), thumb: new Uint8Array(thumb) };
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (e instanceof Error && /pixel limit/i.test(e.message))
      throw new AppError(
        'PAYLOAD_TOO_LARGE',
        'That photo has too many pixels. Please use a smaller photo.',
      );
    throw new AppError(
      'UNSUPPORTED_MEDIA_TYPE',
      'We couldn’t read that photo. Please try a different JPG or PNG.',
    );
  }
}
