import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  FIELD_LABEL,
  ITEM_FIELD_LABEL,
  LIST_ITEM_FIELDS,
  LIST_KINDS,
  LIST_LABEL,
  SAFETY_COPY,
  confidenceLabel,
  type DocumentType,
  type ExtractedField,
  type FieldKey,
  type ReviewAction,
} from '@pawpilot/shared';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { PageViewer } from '@/components/doc-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { docsApi } from '@/lib/documents';
import { petsApi, useLoad } from '@/lib/pets';
import { radius, useColors } from '@/theme';

type Decision = { action: ReviewAction; value?: string };
const GROUPS: { title: string; keys: FieldKey[] }[] = [
  {
    title: 'Clinic and dates',
    keys: [
      'clinic_name',
      'clinic_phone',
      'clinic_address',
      'provider_name',
      'document_date',
      'visit_date',
    ],
  },
  { title: 'Weight', keys: ['patient_weight'] },
  {
    title: 'Costs',
    keys: [
      'subtotal',
      'tax',
      'discount',
      'total',
      'amount_paid',
      'balance_due',
      'payment_terms',
      'exclusions',
    ],
  },
  {
    title: 'Insurance',
    keys: ['insurance_provider', 'insurance_policy_number', 'insurance_claim_number'],
  },
];

function FieldCard({
  label,
  field,
  decision,
  error,
  onDecide,
  onPage,
}: {
  label: string;
  field: ExtractedField;
  decision?: Decision;
  error?: string;
  onDecide: (d?: Decision) => void;
  onPage: (p: number) => void;
}) {
  const c = useColors();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(field.value ?? '');
  const state = decision?.action;
  const shown = state === 'corrected' ? decision!.value : field.value;
  const conf = confidenceLabel(field.confidence);
  return (
    <View
      style={{
        gap: 6,
        padding: 12,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: field.needsReview && !state ? c.warning : c.border,
        backgroundColor:
          state === 'rejected'
            ? c.surfaceMuted
            : field.needsReview && !state
              ? c.warningBg
              : c.surface,
      }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Text variant="bodySm" tone="muted" weight="semibold">
          {label}
        </Text>
        <Text
          variant="caption"
          weight="semibold"
          style={{ color: conf === 'High' ? c.success : conf === 'Medium' ? c.info : c.warning }}
        >
          {conf} confidence
        </Text>
        {field.page ? (
          <Text
            variant="caption"
            tone="primary"
            weight="semibold"
            onPress={() => onPage(field.page!)}
            accessibilityRole="button"
          >
            Show page {field.page}
          </Text>
        ) : null}
      </View>
      {editing ? (
        <>
          <TextField
            label={`Correct ${label.toLowerCase()}`}
            value={draft}
            onChangeText={setDraft}
            autoFocus
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title="Save"
              onPress={() => {
                if (draft.trim()) {
                  onDecide({
                    action: draft.trim() === field.value ? 'confirmed' : 'corrected',
                    value: draft.trim(),
                  });
                  setEditing(false);
                }
              }}
            />
            <Button title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
          </View>
        </>
      ) : (
        <Text
          weight="semibold"
          style={{ textDecorationLine: state === 'rejected' ? 'line-through' : 'none' }}
        >
          {shown}
        </Text>
      )}
      {field.quote && field.quote !== shown ? (
        <Text variant="bodySm" tone="muted">
          On the document: “{field.quote}”
        </Text>
      ) : null}
      {field.needsReview && field.reason && !state ? (
        <Text variant="bodySm" weight="semibold" style={{ color: c.warning }}>
          {field.reason}
        </Text>
      ) : null}
      {error ? (
        <Text variant="bodySm" tone="danger">
          {error}
        </Text>
      ) : null}
      {!editing ? (
        state ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text variant="bodySm" weight="semibold">
              {state === 'confirmed'
                ? 'Confirmed'
                : state === 'corrected'
                  ? 'Corrected'
                  : 'Won’t be saved'}
            </Text>
            <Button title="Undo" variant="ghost" onPress={() => onDecide(undefined)} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Button
              title="Correct"
              variant="secondary"
              onPress={() => onDecide({ action: 'confirmed' })}
            />
            <Button
              title="Fix"
              variant="ghost"
              onPress={() => {
                setDraft(field.value ?? '');
                setEditing(true);
              }}
            />
            <Button
              title="Remove"
              variant="ghost"
              onPress={() => onDecide({ action: 'rejected' })}
            />
          </View>
        )
      ) : null}
    </View>
  );
}

export default function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const doc = useLoad(() => docsApi.get(id), [id]);
  const contacts = useLoad(() => petsApi.contacts());
  const [page, setPage] = useState(1);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [type, setType] = useState<DocumentType | null>(null);
  const [clinic, setClinic] = useState<'create' | 'skip' | string>('skip');
  const [addWeight, setAddWeight] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const ext = doc.data?.extraction ?? null;
  const all = useMemo(() => {
    const out: { path: string; field: ExtractedField }[] = [];
    if (!ext) return out;
    for (const [k, f] of Object.entries(ext.fields))
      if (f) out.push({ path: `fields.${k}`, field: f });
    for (const kind of LIST_KINDS)
      (ext.lists[kind] ?? []).forEach((item, i) =>
        Object.entries(item).forEach(([k, f]) => out.push({ path: `${kind}.${i}.${k}`, field: f })),
      );
    return out;
  }, [ext]);

  if (doc.error)
    return (
      <Screen edges="none">
        <Alert tone="danger" message={doc.error} />
      </Screen>
    );
  if (!doc.data)
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}
      >
        <ActivityIndicator color={c.primary} />
      </View>
    );
  const d = doc.data;
  if (!ext || d.status !== 'review_required')
    return (
      <Screen edges="none">
        <Alert tone="info" message="This document isn’t waiting for review." />
        <Button title="Back" onPress={() => router.back()} />
      </Screen>
    );
  const decide = (path: string, dec?: Decision) =>
    setDecisions((s) => {
      const n = { ...s };
      if (dec) n[path] = dec;
      else delete n[path];
      return n;
    });
  const pending = all.filter((x) => !decisions[x.path]);
  const easy = pending.filter((x) => !x.field.needsReview);
  const clinicOk = ['confirmed', 'corrected'].includes(
    decisions['fields.clinic_name']?.action ?? '',
  );
  const weightOk = ['confirmed', 'corrected'].includes(
    decisions['fields.patient_weight']?.action ?? '',
  );
  const vets = (contacts.data ?? []).filter(
    (x) => x.kind === 'vet_clinic' || x.kind === 'emergency_vet',
  );

  async function save() {
    setSaving(true);
    setError(null);
    setFieldErrors({});
    const list: { path: string; action: ReviewAction; value?: string }[] = Object.entries(
      decisions,
    ).map(([path, x]) => ({ path, action: x.action, value: x.value }));
    if (type)
      list.push(
        type === ext!.classifiedType
          ? { path: 'type', action: 'confirmed' }
          : { path: 'type', action: 'corrected', value: type },
      );
    try {
      await docsApi.review(d.id, {
        extractionId: ext!.id,
        decisions: list,
        clinic:
          clinic === 'create'
            ? { action: clinicOk ? 'create' : 'skip' }
            : clinic === 'skip'
              ? { action: 'skip' }
              : { action: 'link', contactId: clinic },
        addWeight,
      });
      router.back();
    } catch (e) {
      if (e instanceof ApiError) setFieldErrors(e.fields);
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Review' }} />
      <Alert
        tone="info"
        message={`${SAFETY_COPY.aiUnconfirmed} Only what you mark as correct or fix is saved.`}
      />
      {ext.validationIssues.length ? (
        <Alert
          tone="warning"
          title="Please check carefully"
          message={ext.validationIssues.map((i) => `• ${i.message}`).join('\n')}
        />
      ) : null}
      <PageViewer
        docId={d.id}
        title={d.title}
        pageCount={d.pageCount ?? 1}
        page={page}
        onPageChange={setPage}
      />
      <Card>
        <Text variant="h3">What kind of document is this?</Text>
        <ChoiceChips
          value={type ?? ext.classifiedType ?? 'other'}
          onChange={(t) => setType(t)}
          options={DOCUMENT_TYPES.map((t) => ({ value: t, label: DOCUMENT_TYPE_LABEL[t] }))}
        />
        {!type ? (
          <Button
            title="That’s correct"
            variant="secondary"
            onPress={() => setType(ext.classifiedType ?? 'other')}
          />
        ) : (
          <Text variant="bodySm" tone="success" weight="semibold">
            Decided
          </Text>
        )}
      </Card>
      {easy.length ? (
        <Button
          title={`Mark the ${easy.length} high-confidence details as correct`}
          variant="secondary"
          onPress={() =>
            setDecisions((s) => ({
              ...s,
              ...Object.fromEntries(easy.map((x) => [x.path, { action: 'confirmed' as const }])),
            }))
          }
        />
      ) : null}
      {GROUPS.map((g) => {
        const keys = g.keys.filter((k) => ext.fields[k]);
        if (!keys.length) return null;
        return (
          <View key={g.title} style={{ gap: 8 }}>
            <Text variant="h3">{g.title}</Text>
            {keys.map((k) => (
              <FieldCard
                key={k}
                label={FIELD_LABEL[k]}
                field={ext.fields[k]!}
                decision={decisions[`fields.${k}`]}
                error={fieldErrors[`fields.${k}`]}
                onDecide={(x) => decide(`fields.${k}`, x)}
                onPage={setPage}
              />
            ))}
            {g.title === 'Clinic and dates' && ext.fields.clinic_name ? (
              <ChoiceChips
                label="Save the clinic?"
                value={clinic}
                onChange={setClinic}
                options={[
                  ...(clinicOk ? [{ value: 'create', label: 'Add to Vets and contacts' }] : []),
                  ...vets.map((v) => ({ value: v.id, label: `It’s ${v.name}` })),
                  { value: 'skip', label: 'Don’t save' },
                ]}
              />
            ) : null}
            {g.title === 'Weight' && weightOk ? (
              <Checkbox checked={addWeight} onChange={setAddWeight} label="Add to weight history" />
            ) : null}
          </View>
        );
      })}
      {LIST_KINDS.map((kind) => {
        const items = ext.lists[kind];
        if (!items?.length) return null;
        return (
          <View key={kind} style={{ gap: 8 }}>
            <Text variant="h3">{LIST_LABEL[kind]}</Text>
            {kind === 'medications' ? (
              <Text variant="bodySm" tone="muted">
                Shown exactly as written. Always follow your vet’s instructions.
              </Text>
            ) : null}
            {items.map((item, i) => (
              <Card key={i}>
                {LIST_ITEM_FIELDS[kind]
                  .filter((k) => item[k])
                  .map((k) => (
                    <FieldCard
                      key={k}
                      label={ITEM_FIELD_LABEL[k] ?? k}
                      field={item[k]!}
                      decision={decisions[`${kind}.${i}.${k}`]}
                      error={fieldErrors[`${kind}.${i}.${k}`]}
                      onDecide={(x) => decide(`${kind}.${i}.${k}`, x)}
                      onPage={setPage}
                    />
                  ))}
              </Card>
            ))}
          </View>
        );
      })}
      {error ? <Alert tone="danger" message={error} /> : null}
      <Text variant="bodySm">
        {Object.values(decisions).filter((x) => x.action !== 'rejected').length} saved ·{' '}
        {Object.values(decisions).filter((x) => x.action === 'rejected').length} removed ·{' '}
        {pending.length} not decided (won’t be saved)
      </Text>
      <Button title="Save my review" loading={saving} onPress={save} />
    </Screen>
  );
}
