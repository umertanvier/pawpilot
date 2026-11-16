import 'server-only';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { HandoverContent } from './household-reports';

/** The handover report as a printable PDF (Letter size). */
export async function handoverPdf(c: HandoverContent): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(c.title);
  pdf.setProducer('PawPilot');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 612;
  const H = 792;
  const M = 50;
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const clean = (s: string) =>
    s.replace(
      /[^\x20-\x7e -ÿ]/g,
      (ch) =>
        ({ '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '·': '-', '½': '1/2' })[
          ch
        ] ?? '?',
    );
  const wrap = (text: string, size: number, f = font, width = W - 2 * M) => {
    const out: string[] = [];
    for (const para of clean(text).split(/\n+/)) {
      let line = '';
      for (const w of para.split(/\s+/)) {
        const next = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(next, size) > width && line) {
          out.push(line);
          line = w;
        } else line = next;
      }
      out.push(line);
    }
    return out;
  };
  const ensure = (h: number) => {
    if (y - h < M) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };
  const text = (s: string, size: number, f = font, color = rgb(0.12, 0.16, 0.14), indent = 0) => {
    for (const line of wrap(s, size, f, W - 2 * M - indent)) {
      ensure(size + 6);
      page.drawText(line, { x: M + indent, y, size, font: f, color });
      y -= size + 5;
    }
  };
  text(c.title, 20, bold);
  text(
    `${c.householdName}${c.validFrom || c.validUntil ? ` · ${c.validFrom ? `from ${c.validFrom}` : ''}${c.validUntil ? ` until ${c.validUntil}` : ''}` : ''}`,
    11,
    font,
    rgb(0.36, 0.42, 0.39),
  );
  text(`Prepared ${c.generatedAt} with PawPilot`, 9, font, rgb(0.36, 0.42, 0.39));
  y -= 10;
  for (const s of c.sections) {
    ensure(40);
    y -= 6;
    page.drawText(clean(s.label), { x: M, y, size: 14, font: bold, color: rgb(0.12, 0.36, 0.27) });
    y -= 20;
    if (s.text) {
      text(s.text, 11);
      y -= 4;
    }
    if (!s.items.length && !s.text) text('Nothing recorded.', 10, font, rgb(0.5, 0.5, 0.5));
    for (const it of s.items) {
      ensure(16);
      page.drawText('-', { x: M + 4, y, size: 11, font });
      text(it, 11, font, rgb(0.12, 0.16, 0.14), 16);
    }
  }
  return pdf.save();
}
