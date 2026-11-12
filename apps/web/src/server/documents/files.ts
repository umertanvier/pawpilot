import 'server-only';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { AppError, type AcceptedDocumentType } from '@pawpilot/shared';
import { sniffImageType } from '../images';
import { loadPdf } from '../pdf';

/** Real file type from the first bytes — never the file name or what the browser claimed. */
export function sniffDocumentType(bytes: Uint8Array): AcceptedDocumentType | null {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  )
    return 'application/pdf';
  return sniffImageType(bytes);
}

export const EXTENSION: Record<AcceptedDocumentType, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Perceptual "difference hash": a 64-bit fingerprint that stays the same when a photo is
 * re-saved or slightly resized, so near-identical uploads can be spotted.
 */
export async function differenceHash(image: Uint8Array): Promise<string> {
  const { data } = await sharp(image, { limitInputPixels: 40_000_000 })
    .rotate()
    .greyscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let hex = '';
  for (let nibble = 0; nibble < 16; nibble++) {
    let v = 0;
    for (let b = 0; b < 4; b++) {
      const i = nibble * 4 + b;
      const y = Math.floor(i / 8);
      const x = i % 8;
      v = (v << 1) | (data[y * 9 + x]! > data[y * 9 + x + 1]! ? 1 : 0);
    }
    hex += v.toString(16);
  }
  return hex;
}

const POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
export function hammingSimilarity(a: string, b: string): number {
  if (a.length !== 16 || b.length !== 16) return 0;
  let d = 0;
  for (let i = 0; i < 16; i++) d += POPCOUNT[parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16)]!;
  return 1 - d / 64;
}

/** Normalized text fingerprint: identical wording → identical hash, whatever the layout. */
export function textFingerprint(text: string): string | null {
  const norm = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (norm.length < 80) return null; // too little text to compare meaningfully
  return createHash('sha256').update(norm).digest('hex');
}

const MAX_PIXELS = 60_000_000;

/** Photos of paperwork: fix rotation and remove hidden location/camera details. */
export async function sanitizeDocumentImage(bytes: Uint8Array): Promise<{
  bytes: Uint8Array;
  mime: 'image/jpeg' | 'image/png';
}> {
  try {
    const type = sniffImageType(bytes);
    const img = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: 4000, height: 4000, fit: 'inside', withoutEnlargement: true });
    if (type === 'image/png')
      return { bytes: new Uint8Array(await img.png().toBuffer()), mime: 'image/png' };
    return {
      bytes: new Uint8Array(await img.jpeg({ quality: 90, mozjpeg: true }).toBuffer()),
      mime: 'image/jpeg',
    };
  } catch (e) {
    if (e instanceof Error && /pixel limit/i.test(e.message))
      throw new AppError(
        'PAYLOAD_TOO_LARGE',
        'That image has too many pixels. Please use a smaller photo.',
      );
    throw new AppError(
      'UNSUPPORTED_MEDIA_TYPE',
      'We couldn’t open that image. Please try another JPG or PNG.',
    );
  }
}

export interface Inspected {
  mime: AcceptedDocumentType;
  bytes: Uint8Array; // what we store (images are cleaned)
  pageCount: number;
  thumbnail: Uint8Array;
  perceptualHash: string;
  text: string[]; // text layer per page (PDF only)
}

/** Validate and inspect an assembled upload. Throws plain-English AppErrors. */
export async function inspectDocument(
  raw: Uint8Array,
  limits: { maxBytes: number; maxPages: number },
): Promise<Inspected> {
  if (raw.byteLength === 0) throw new AppError('VALIDATION_FAILED', 'That file is empty.');
  if (raw.byteLength > limits.maxBytes)
    throw new AppError(
      'PAYLOAD_TOO_LARGE',
      `Files must be ${Math.round(limits.maxBytes / (1024 * 1024))} MB or smaller on your plan.`,
    );
  const mime = sniffDocumentType(raw);
  if (!mime)
    throw new AppError(
      'UNSUPPORTED_MEDIA_TYPE',
      'That isn’t a PDF, JPG or PNG file. If it’s a photo from an iPhone (HEIC), use the PawPilot app or export it as JPG.',
    );
  if (mime === 'application/pdf') {
    const pdf = await loadPdf(raw);
    try {
      if (pdf.numPages > limits.maxPages)
        throw new AppError(
          'PAYLOAD_TOO_LARGE',
          `This PDF has ${pdf.numPages} pages. Your plan allows up to ${limits.maxPages} pages per document — please split it into smaller files.`,
        );
      const first = await pdf.renderPage(1, 600);
      const [thumbnail, perceptualHash, text] = await Promise.all([
        makeThumbnail(first),
        differenceHash(first),
        pdf.textByPage(limits.maxPages),
      ]);
      return { mime, bytes: raw, pageCount: pdf.numPages, thumbnail, perceptualHash, text };
    } finally {
      await pdf.destroy();
    }
  }
  const clean = await sanitizeDocumentImage(raw);
  const [thumbnail, perceptualHash] = await Promise.all([
    makeThumbnail(clean.bytes),
    differenceHash(clean.bytes),
  ]);
  return {
    mime: clean.mime,
    bytes: clean.bytes,
    pageCount: 1,
    thumbnail,
    perceptualHash,
    text: [],
  };
}

export async function makeThumbnail(image: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp(image, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width: 320, height: 420, fit: 'cover', position: 'top' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer(),
  );
}

/** A page picture for the viewer / the AI (JPEG, given width). */
export async function renderDocumentPage(
  stored: Uint8Array,
  mime: AcceptedDocumentType,
  page: number,
  width: number,
): Promise<Uint8Array> {
  if (mime === 'application/pdf') {
    const pdf = await loadPdf(stored);
    try {
      return await pdf.renderPage(page, width);
    } finally {
      await pdf.destroy();
    }
  }
  if (page !== 1) throw new AppError('NOT_FOUND');
  return new Uint8Array(
    await sharp(stored, { limitInputPixels: MAX_PIXELS })
      .resize({ width, height: width * 2, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer(),
  );
}
