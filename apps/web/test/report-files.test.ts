import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { ReportContent } from '@pawpilot/shared';
import { cardPng, reportPdf } from '@/server/services/report-files';

const photo = async () =>
  `data:image/jpeg;base64,${(
    await sharp({ create: { width: 240, height: 240, channels: 3, background: '#c98' } })
      .jpeg()
      .toBuffer()
  ).toString('base64')}`;

const card = async (): Promise<ReportContent> => ({
  kind: 'emergency_card',
  title: 'Emergency card: Biscuit',
  subtitle: 'Dog · Beagle',
  generatedAt: '2026-11-30T15:00:00Z',
  lastUpdated: '2026-11-29T15:00:00Z',
  photo: await photo(),
  notice:
    'For information only. In an emergency, call a veterinarian or an emergency animal hospital right away.',
  sections: [
    {
      key: 'pet',
      label: 'Pet',
      text: null,
      items: ['Dog · Beagle', 'Male, Neutered', 'Microchip: 985112003456789'],
    },
    {
      key: 'allergies',
      label: 'Allergies and conditions',
      text: null,
      items: ['Allergy: Chicken', 'Condition: Epilepsy & seizures <managed>'],
    },
    {
      key: 'medications',
      label: 'Current medications',
      text: null,
      items: ['Phenobarbital — 30 mg, twice a day'],
    },
    {
      key: 'contacts',
      label: 'Who to call',
      text: null,
      items: ['Robin Park (owner) · 555-0100', 'Sam Lee (neighbor) · 555-0101'],
    },
  ],
  documents: [],
});

describe('report files', () => {
  it('draws the emergency card as a tall PNG with escaped text', async () => {
    const png = await cardPng(await card());
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBe(1080);
    expect(meta.height).toBeGreaterThan(900);
    if (process.env.PP_DUMP) await writeFile(`${process.env.PP_DUMP}/card.png`, png);
  });
  it('prints every report kind as a PDF', async () => {
    for (const kind of [
      'emergency_card',
      'lost_pet_pack',
      'health_passport',
      'vet_visit_prep',
    ] as const) {
      const pdf = await reportPdf({
        ...(await card()),
        kind,
        title: kind === 'lost_pet_pack' ? 'Lost dog: Biscuit' : 'Biscuit',
        documents: [
          { id: 'x', title: 'Rabies certificate', date: null, mimeType: 'application/pdf' },
        ],
      });
      expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-');
      if (process.env.PP_DUMP) await writeFile(`${process.env.PP_DUMP}/${kind}.pdf`, pdf);
    }
  });
});
