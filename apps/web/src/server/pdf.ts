import 'server-only';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { AppError } from '@pawpilot/shared';

/**
 * PDF helpers: count pages, read the text layer, draw a page as a picture, and build a PDF
 * from scanned photos. Uses Mozilla's pdf.js (the PDF reader built into Firefox) with
 * scripting disabled — PDFs are treated strictly as data.
 */

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjsPromise: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  pdfjsPromise ??= import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

let fontDir: string | null = null;
/** Folder with pdf.js's standard fonts (needed to draw PDFs that don't embed their fonts). */
function standardFontDataUrl(): string | undefined {
  if (fontDir) return fontDir;
  const candidates = [path.join(process.cwd(), 'node_modules', 'pdfjs-dist', 'standard_fonts')];
  try {
    const resolved = createRequire(import.meta.url).resolve('pdfjs-dist/package.json');
    if (typeof resolved === 'string')
      candidates.push(path.join(path.dirname(resolved), 'standard_fonts'));
  } catch {
    // Bundled environments may not support require.resolve; the first candidate covers them.
  }
  const found = candidates.find((d) => existsSync(d));
  fontDir = found ? found + path.sep : null;
  return fontDir ?? undefined;
}

export interface LoadedPdf {
  numPages: number;
  textByPage(maxPages: number): Promise<string[]>;
  renderPage(pageNumber: number, targetWidth: number): Promise<Uint8Array>;
  destroy(): Promise<void>;
}

export async function loadPdf(bytes: Uint8Array): Promise<LoadedPdf> {
  const lib = await pdfjs();
  let doc: Awaited<ReturnType<typeof lib.getDocument>['promise']>;
  const task = lib.getDocument({
    data: new Uint8Array(bytes), // pdf.js takes ownership of the buffer
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    stopAtErrors: false,
    standardFontDataUrl: standardFontDataUrl(),
    verbosity: 0,
  });
  try {
    doc = await task.promise;
  } catch (e) {
    await task.destroy().catch(() => {});
    const msg = e instanceof Error ? e.message : '';
    if (/password/i.test(msg))
      throw new AppError(
        'UNSUPPORTED_MEDIA_TYPE',
        'This PDF is password-protected. Please remove the password and upload it again.',
      );
    throw new AppError(
      'UNSUPPORTED_MEDIA_TYPE',
      'We couldn’t open this PDF. It may be damaged — try saving or exporting it again.',
    );
  }
  return {
    numPages: doc.numPages,
    async textByPage(maxPages) {
      const out: string[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
        const page = await doc.getPage(i);
        const tc = await page.getTextContent();
        let line = '';
        const parts: string[] = [];
        for (const item of tc.items) {
          if (!('str' in item)) continue;
          line += item.str;
          if (item.hasEOL) {
            parts.push(line);
            line = '';
          } else line += ' ';
        }
        if (line.trim()) parts.push(line);
        out.push(
          parts
            .map((p) => p.replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .join('\n'),
        );
        page.cleanup();
      }
      return out;
    },
    async renderPage(pageNumber, targetWidth) {
      if (pageNumber < 1 || pageNumber > doc.numPages) throw new AppError('NOT_FOUND');
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(4, Math.max(0.2, targetWidth / base.width));
      const vp = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({
        canvas: canvas as unknown as HTMLCanvasElement,
        canvasContext: ctx as unknown as CanvasRenderingContext2D,
        viewport: vp,
      }).promise;
      page.cleanup();
      const png = await canvas.encode('png');
      return new Uint8Array(await sharp(png).jpeg({ quality: 82, mozjpeg: true }).toBuffer());
    },
    async destroy() {
      await task.destroy();
    },
  };
}

/** Combine scanned page photos (already validated JPEG/PNG) into one PDF, one page per photo. */
export async function pdfFromImages(pages: Uint8Array[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setProducer('PawPilot');
  pdf.setCreator('PawPilot scan');
  for (const raw of pages) {
    // Re-encode each photo: fixes rotation, strips location data, caps size.
    const jpeg = await sharp(raw, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    const img = await pdf.embedJpg(jpeg);
    // US Letter width; height follows the photo's shape.
    const width = 612;
    const height = Math.round((img.height / img.width) * width);
    const page = pdf.addPage([width, height]);
    page.drawImage(img, { x: 0, y: 0, width, height });
  }
  return pdf.save();
}
