import 'server-only';
import { zipSync, strToU8 } from 'fflate';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser } from '../db';
import { fileStore } from '../storage';
import { requireRecentReauth } from './account';
import { audit } from './audit';

/**
 * "Download my data" (M26-25): a ZIP of everything the person can see in PawPilot — one JSON and
 * one CSV file per kind of record, their documents and pet photos, and a README that explains it.
 * Rows are read with the person's own permissions (row-level security), so a family member's
 * export holds only what they could open in the app. Secrets (link tokens, passcode hashes, push
 * tokens) and search indexes are never included.
 */

/** Tables that are not personal data, with the reason (also listed in the README). */
export const EXPORT_EXCLUDED_TABLES: Record<string, string> = {
  app_admins: 'PawPilot staff roles, not your data',
  plan_definitions: 'PawPilot’s plan catalogue, the same for everyone',
  financial_assistance_programs:
    'the public directory of assistance programs, the same for everyone',
};

/** Columns never exported: secrets, internal file paths and search indexes. */
const EXCLUDED_COLUMNS: Record<string, string[]> = {
  '*': ['search_tsv', 'embedding'],
  calendar_feeds: ['token_hash'],
  household_invitations: ['token_hash'],
  share_links: ['token_hash', 'passcode_hash'],
  push_tokens: ['expo_push_token'],
  pet_documents: ['storage_path', 'thumbnail_path'],
  profiles: ['last_reauth_at', 'avatar_path'],
  pets: ['photo_path'],
  task_completions: ['photo_path'],
  support_requests: ['attachment_path'],
};

/** Pet columns shown in the app only with a permission — exported under the same rule. */
const PET_HEALTH = ['allergies', 'sensitivities', 'medical_conditions', 'special_care_notes'];
const PET_INSURANCE = ['insurance_provider', 'insurance_policy_summary'];

const MAX_FILE_BYTES = 300 * 1024 * 1024;

function csvCell(v: unknown): string {
  if (v == null) return '';
  const s =
    v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // never let a spreadsheet run a formula
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  return (
    [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join(
      '\r\n',
    ) + '\r\n'
  );
}
const safeName = (s: string) =>
  s
    .replace(/[^\w .()-]+/g, '')
    .trim()
    .slice(0, 80) || 'file';

export interface ExportResult {
  zip: Uint8Array;
  filename: string;
  manifest: {
    tables: Record<string, number>;
    documents: number;
    skippedDocuments: number;
    photos: number;
  };
}

export async function exportMyData(
  ctx: AuthContext,
  opts: { includeDocuments: boolean },
): Promise<ExportResult> {
  await requireRecentReauth(ctx);
  const stamp = now().toISOString().slice(0, 10);
  const files: Record<string, Uint8Array> = {};
  const manifest: ExportResult['manifest'] = {
    tables: {},
    documents: 0,
    skippedDocuments: 0,
    photos: 0,
  };
  const skipped: string[] = [];

  const { docs, photos } = await withUser(ctx, async (tx) => {
    const tables = await tx<{ table: string; columns: string[] }[]>`
      select c.relname as table, array_agg(a.attname::text order by a.attnum) as columns
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
       where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'SELECT')
       group by c.relname order by c.relname`;
    for (const t of tables) {
      if (EXPORT_EXCLUDED_TABLES[t.table]) continue;
      const drop = new Set([...EXCLUDED_COLUMNS['*']!, ...(EXCLUDED_COLUMNS[t.table] ?? [])]);
      const cols = t.columns.filter((c) => !drop.has(c));
      const select = cols.map((c) => {
        if (t.table === 'pets' && PET_HEALTH.includes(c))
          return `case when public.pp_has_pet_perm(id, 'view_health') then "${c}" end as "${c}"`;
        if (t.table === 'pets' && PET_INSURANCE.includes(c))
          return `case when public.pp_has_pet_perm(id, 'view_insurance') then "${c}" end as "${c}"`;
        return `"${c}"`;
      });
      const rows = (await tx.unsafe(
        `select ${select.join(', ')} from public."${t.table}"`,
      )) as Record<string, unknown>[];
      manifest.tables[t.table] = rows.length;
      files[`data/${t.table}.json`] = strToU8(JSON.stringify(rows, null, 2));
      files[`data/${t.table}.csv`] = strToU8(toCsv(cols, rows));
    }
    const docs = opts.includeDocuments
      ? await tx<
          {
            id: string;
            title: string;
            storage_path: string;
            document_date: string | null;
            created_at: Date;
            pet_name: string;
          }[]
        >`
          select d.id, d.title, d.storage_path, d.document_date::text, d.created_at, p.name as pet_name
            from public.pet_documents d join public.pets p on p.id = d.pet_id order by p.name, d.created_at`
      : [];
    const photos = await tx<{ name: string; photo_path: string }[]>`
      select name, photo_path from public.pets where photo_path is not null order by name`;
    await audit(tx, null, 'account.data_exported', 'profile', ctx.userId, null, {
      documents_requested: opts.includeDocuments,
    });
    return { docs, photos };
  });

  let total = 0;
  const used = new Set<string>();
  const unique = (p: string) => {
    let name = p;
    for (let i = 2; used.has(name); i++) name = p.replace(/(\.[^.]+)?$/, ` (${i})$1`);
    used.add(name);
    return name;
  };
  for (const d of docs) {
    const bytes = await fileStore().get('pet-documents', d.storage_path);
    const ext = d.storage_path.split('.').pop();
    const date = d.document_date ?? new Date(d.created_at).toISOString().slice(0, 10);
    const name = `${safeName(d.title)} (${date}).${ext}`;
    if (!bytes || total + bytes.length > MAX_FILE_BYTES) {
      manifest.skippedDocuments++;
      skipped.push(
        `${d.pet_name}: ${d.title}${bytes ? ' (the download was getting too large)' : ' (file missing)'}`,
      );
      continue;
    }
    total += bytes.length;
    files[unique(`documents/${safeName(d.pet_name)}/${name}`)] = bytes;
    manifest.documents++;
  }
  for (const p of photos) {
    const bytes = await fileStore().get('pet-photos', `${p.photo_path}-1024.jpg`);
    if (!bytes) continue;
    files[unique(`photos/${safeName(p.name)}.jpg`)] = bytes;
    manifest.photos++;
  }

  const readme = [
    'Your PawPilot data',
    `Downloaded ${now().toISOString()}`,
    '',
    'What’s inside',
    '- data/: one .json and one .csv file for each kind of record (pets, health records, medications,',
    '  vaccinations, appointments, reminders, documents, expenses, insurance, checklists, reports, and more).',
    '  The .csv files open in Excel, Numbers or Google Sheets. The .json files keep every detail.',
    '- documents/: the files you uploaded, in a folder per pet.',
    '- photos/: your pets’ photos.',
    '',
    'It includes everything you can see in PawPilot, with the same permissions as in the app. If you’re',
    'part of someone else’s household, only what they let you see is included.',
    '',
    'Left out on purpose',
    '- Security secrets: share-link tokens and passcodes, calendar-feed tokens, invitation tokens and',
    '  phone notification tokens.',
    '- Internal search indexes and storage paths.',
    ...Object.entries(EXPORT_EXCLUDED_TABLES).map(([t, why]) => `- ${t}: ${why}.`),
    ...(opts.includeDocuments ? [] : ['- Documents: you chose to download records only.']),
    ...(skipped.length
      ? [
          '',
          'Documents not included (download them one by one from the Care Inbox):',
          ...skipped.map((s) => `- ${s}`),
        ]
      : []),
    '',
    'Counts',
    ...Object.entries(manifest.tables).map(([t, n]) => `- ${t}: ${n}`),
    `- documents: ${manifest.documents}`,
    `- photos: ${manifest.photos}`,
    '',
  ].join('\r\n');
  files['README.txt'] = strToU8(readme);
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));

  const zip = zipSync(files, { level: 6 });
  return { zip, filename: `pawpilot-data-${stamp}.zip`, manifest };
}
