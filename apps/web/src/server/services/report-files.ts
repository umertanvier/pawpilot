import 'server-only';
import path from 'node:path';
import { existsSync } from 'node:fs';
import sharp, { type OverlayOptions } from 'sharp';
import { REPORT_KIND_LABEL, type ReportContent } from '@pawpilot/shared';
import { TextPdf } from './text-pdf';

/**
 * Printable files for Phase 7 reports: a Letter-size PDF for every report kind (the Lost Pet pack
 * becomes a flyer) and a phone-sized PNG of the Emergency Pet Card.
 */

const when = (iso: string, tz = 'America/New_York') =>
  new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz });

const photoBytes = (c: ReportContent) =>
  c.photo?.startsWith('data:image/jpeg;base64,')
    ? Buffer.from(c.photo.split(',')[1]!, 'base64')
    : null;

export async function reportPdf(c: ReportContent): Promise<Uint8Array> {
  const t = await TextPdf.create(c.title);
  const lost = c.kind === 'lost_pet_pack';
  const jpg = photoBytes(c);
  if (lost) {
    t.text(c.title, { size: 30, bold: true, gap: 6 });
    if (c.subtitle) t.text(c.subtitle, { size: 16, gap: 8 });
    if (jpg) {
      const img = await t.doc.embedJpg(jpg);
      const size = 300;
      t.page.drawImage(img, { x: (612 - size) / 2, y: t.y - size, width: size, height: size });
      t.y -= size + 18;
    }
    for (const s of c.sections) {
      if (s.key === 'last_seen') continue;
      t.y -= 8;
      t.text(s.label, { size: 18, bold: true, gap: 4 });
      if (s.text) t.text(s.text, { size: 14, gap: 2 });
      for (const it of s.items) t.text(`- ${it}`, { size: 14, indent: 6 });
    }
  } else {
    const top = t.y;
    let indent = 0;
    if (jpg) {
      const img = await t.doc.embedJpg(jpg);
      t.page.drawImage(img, { x: 50, y: top - 92, width: 92, height: 92 });
      indent = 106;
    }
    t.text(c.title, { size: 20, bold: true, indent, gap: 2 });
    if (c.subtitle) t.text(c.subtitle, { size: 12, muted: true, indent });
    t.text(`${REPORT_KIND_LABEL[c.kind]} · prepared ${when(c.generatedAt, c.timezone)}`, {
      size: 9,
      muted: true,
      indent,
    });
    if (c.lastUpdated)
      t.text(`Information last updated ${when(c.lastUpdated, c.timezone)}`, {
        size: 9,
        muted: true,
        indent,
      });
    if (jpg) t.y = Math.min(t.y, top - 104);
    t.rule();
    for (const s of c.sections) {
      t.heading(s.label);
      if (s.text) t.text(s.text, { gap: 2 });
      if (!s.text && !s.items.length) t.text('Nothing recorded.', { muted: true });
      for (const it of s.items) t.text(`- ${it}`, { indent: 6 });
    }
  }
  if (c.notice) {
    t.y -= 10;
    t.rule();
    t.text(c.notice, { size: 9, muted: true });
  }
  t.footer(`PawPilot · ${REPORT_KIND_LABEL[c.kind]}`);
  return t.save();
}

// ── Emergency Pet Card image ───────────────────────────────────────────────────────────────────

const FONT_FILES = {
  regular: [
    path.join(process.cwd(), 'src/server/data/fonts/DejaVuSans.ttf'),
    path.join(process.cwd(), 'apps/web/src/server/data/fonts/DejaVuSans.ttf'),
  ],
  bold: [
    path.join(process.cwd(), 'src/server/data/fonts/DejaVuSans-Bold.ttf'),
    path.join(process.cwd(), 'apps/web/src/server/data/fonts/DejaVuSans-Bold.ttf'),
  ],
};
/** The bundled DejaVu Sans (free licence, see fonts/LICENSE-DejaVu.txt), so text renders the same on any server. */
const fontFile = (bold: boolean) =>
  FONT_FILES[bold ? 'bold' : 'regular'].find((f) => existsSync(f));

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function textBlock(
  text: string,
  opts: { size: number; bold?: boolean; color: string; width: number },
) {
  const img = sharp({
    text: {
      text: `<span foreground="${opts.color}">${esc(text)}</span>`,
      font: `DejaVu Sans${opts.bold ? ' Bold' : ''} ${opts.size}`,
      fontfile: fontFile(Boolean(opts.bold)),
      width: opts.width,
      rgba: true,
      dpi: 72,
      wrap: 'word',
    },
  });
  const buf = await img.png().toBuffer();
  const meta = await sharp(buf).metadata();
  return { buf, height: meta.height ?? opts.size };
}

const W = 1080;
const PAD = 56;
const RED = '#B42318';
const INK = '#1F2A24';
const MUTED = '#5C6B63';

/** The card as a tall PNG, sized for a phone screen or lock-screen photo. */
export async function cardPng(c: ReportContent): Promise<Uint8Array> {
  const layers: OverlayOptions[] = [];
  let y = 0;
  // Header band.
  const head = await textBlock('Emergency pet card', {
    size: 40,
    bold: true,
    color: '#FFFFFF',
    width: W - 2 * PAD,
  });
  const headH = head.height + 56;
  layers.push({
    input: Buffer.from(
      `<svg width="${W}" height="${headH}"><rect width="${W}" height="${headH}" fill="${RED}"/></svg>`,
    ),
    top: 0,
    left: 0,
  });
  layers.push({ input: head.buf, top: 28, left: PAD });
  y = headH + 36;
  // Photo and name.
  const jpg = photoBytes(c);
  const photo = 220;
  const textLeft = jpg ? PAD + photo + 32 : PAD;
  if (jpg) {
    const mask = Buffer.from(
      `<svg width="${photo}" height="${photo}"><rect width="${photo}" height="${photo}" rx="28" fill="#fff"/></svg>`,
    );
    const rounded = await sharp(jpg)
      .resize(photo, photo)
      .composite([{ input: mask, blend: 'dest-in' }])
      .png()
      .toBuffer();
    layers.push({ input: rounded, top: y, left: PAD });
  }
  const name = await textBlock(c.title.replace(/^Emergency card: /, ''), {
    size: 54,
    bold: true,
    color: INK,
    width: W - textLeft - PAD,
  });
  layers.push({ input: name.buf, top: y + 10, left: textLeft });
  let ty = y + 10 + name.height + 10;
  if (c.subtitle) {
    const sub = await textBlock(c.subtitle, { size: 28, color: MUTED, width: W - textLeft - PAD });
    layers.push({ input: sub.buf, top: ty, left: textLeft });
    ty += sub.height;
  }
  y = Math.max(ty, jpg ? y + photo : ty) + 36;
  // Sections (the "Pet" profile is already in the header).
  for (const s of c.sections) {
    if (s.key === 'pet') {
      const lines = s.items.filter((i) => !i.startsWith(c.subtitle ?? '\u0000'));
      if (!lines.length) continue;
      const b = await textBlock(lines.join('\n'), { size: 26, color: INK, width: W - 2 * PAD });
      layers.push({ input: b.buf, top: y, left: PAD });
      y += b.height + 30;
      continue;
    }
    const label = await textBlock(s.label, {
      size: 30,
      bold: true,
      color: RED,
      width: W - 2 * PAD,
    });
    layers.push({ input: label.buf, top: y, left: PAD });
    y += label.height + 10;
    const body = [s.text, ...s.items.map((i) => `• ${i}`)].filter(Boolean).join('\n');
    if (body) {
      const b = await textBlock(body, { size: 26, color: INK, width: W - 2 * PAD });
      layers.push({ input: b.buf, top: y, left: PAD });
      y += b.height;
    }
    y += 30;
  }
  const foot = await textBlock(
    [c.lastUpdated ? `Last updated ${when(c.lastUpdated, c.timezone)}` : null, c.notice]
      .filter(Boolean)
      .join('\n'),
    { size: 20, color: MUTED, width: W - 2 * PAD },
  );
  layers.push({ input: foot.buf, top: y + 6, left: PAD });
  const H = y + foot.height + PAD;
  const png = await sharp({ create: { width: W, height: H, channels: 4, background: '#FFFFFF' } })
    .composite(layers)
    .png({ compressionLevel: 9 })
    .toBuffer();
  return new Uint8Array(png);
}
