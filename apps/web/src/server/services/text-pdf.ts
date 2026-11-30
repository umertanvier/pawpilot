import 'server-only';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

/**
 * A small writer for PawPilot's own text pages (claim pack cover, wallet report, application
 * pack, bill summary). Letter size, Helvetica, wraps text and adds pages as needed.
 */
const W = 612;
const H = 792;
const M = 50;
const INK = rgb(0.12, 0.16, 0.14);
const MUTED = rgb(0.36, 0.42, 0.39);
const LINE = rgb(0.85, 0.87, 0.86);

// Helvetica (WinAnsi) can't draw every character; swap the common typographic ones.
export const pdfSafe = (s: string) =>
  s.replace(
    /[^\x20-\x7e\xa0-\xff]/g,
    (ch) =>
      ({
        '—': '-',
        '–': '-',
        '’': "'",
        '‘': "'",
        '“': '"',
        '”': '"',
        '·': '-',
        '½': '1/2',
        '→': '->',
        '…': '...',
        '✓': 'x',
        '•': '-',
      })[ch] ?? '?',
  );

export class TextPdf {
  doc!: PDFDocument;
  font!: PDFFont;
  bold!: PDFFont;
  page!: PDFPage;
  y = H - M;
  readonly width = W - 2 * M;

  static async create(title: string): Promise<TextPdf> {
    const t = new TextPdf();
    t.doc = await PDFDocument.create();
    t.doc.setTitle(pdfSafe(title));
    t.doc.setProducer('PawPilot');
    t.doc.setCreator('PawPilot');
    t.font = await t.doc.embedFont(StandardFonts.Helvetica);
    t.bold = await t.doc.embedFont(StandardFonts.HelveticaBold);
    t.newPage();
    return t;
  }

  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.y = H - M;
  }

  private ensure(h: number) {
    if (this.y - h < M) this.newPage();
  }

  wrap(text: string, size: number, f: PDFFont = this.font, width = this.width): string[] {
    const out: string[] = [];
    for (const para of pdfSafe(text).split(/\n/)) {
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
  }

  text(
    s: string,
    opts: { size?: number; bold?: boolean; muted?: boolean; indent?: number; gap?: number } = {},
  ) {
    const size = opts.size ?? 11;
    const f = opts.bold ? this.bold : this.font;
    for (const line of this.wrap(s, size, f, this.width - (opts.indent ?? 0))) {
      this.ensure(size + 6);
      this.page.drawText(line, {
        x: M + (opts.indent ?? 0),
        y: this.y,
        size,
        font: f,
        color: opts.muted ? MUTED : INK,
      });
      this.y -= size + 5;
    }
    this.y -= opts.gap ?? 0;
  }

  heading(s: string) {
    this.ensure(40);
    this.y -= 8;
    this.text(s, { size: 14, bold: true, gap: 2 });
  }

  rule() {
    this.ensure(10);
    this.page.drawLine({
      start: { x: M, y: this.y + 4 },
      end: { x: W - M, y: this.y + 4 },
      thickness: 0.6,
      color: LINE,
    });
    this.y -= 8;
  }

  /** Simple table: column widths as fractions; the last column is right-aligned when `alignRight`. */
  table(head: string[], rows: string[][], fractions: number[], alignRight = true) {
    const size = 9.5;
    const xs: number[] = [];
    let x = M;
    for (const f of fractions) {
      xs.push(x);
      x += f * this.width;
    }
    const draw = (cells: string[], f: PDFFont) => {
      const wrapped = cells.map((c, i) => this.wrap(c, size, f, fractions[i]! * this.width - 6));
      const h = Math.max(...wrapped.map((w) => w.length)) * (size + 3) + 4;
      this.ensure(h);
      wrapped.forEach((lines, i) =>
        lines.forEach((line, j) => {
          const right = alignRight && i === cells.length - 1;
          const tw = f.widthOfTextAtSize(line, size);
          const cx = right ? xs[i]! + fractions[i]! * this.width - tw - 2 : xs[i]!;
          this.page.drawText(line, {
            x: cx,
            y: this.y - j * (size + 3),
            size,
            font: f,
            color: INK,
          });
        }),
      );
      this.y -= h;
    };
    draw(head, this.bold);
    this.rule();
    for (const r of rows) draw(r, this.font);
  }

  footer(note: string) {
    const pages = this.doc.getPages();
    pages.forEach((p, i) => {
      p.drawText(pdfSafe(`${note} - page ${i + 1} of ${pages.length}`), {
        x: M,
        y: 28,
        size: 8,
        font: this.font,
        color: MUTED,
      });
    });
  }

  save() {
    return this.doc.save();
  }
}
