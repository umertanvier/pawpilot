import {
  HANDOVER_SECTIONS,
  HANDOVER_SECTION_LABEL,
  handoverSchema,
  type HandoverReportDto,
  type PetDto,
  type SitterAccessDto,
} from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { petsApi } from '@/lib/pets';
import { useForm } from '@/lib/use-form';

type Sections = Record<string, { included: boolean; text: string }>;

export default function HandoverFormScreen() {
  const { me } = useAuth();
  const h = me!.households[0]!;
  const params = useLocalSearchParams<{ id?: string }>();
  const [pets, setPets] = useState<PetDto[]>([]);
  const [sitters, setSitters] = useState<SitterAccessDto[]>([]);
  const [report, setReport] = useState<HandoverReportDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const f = useForm({
    title: '',
    petIds: [] as string[],
    sitterAccessId: '' as string,
    validFrom: null as string | null,
    validUntil: null as string | null,
    sections: Object.fromEntries(
      HANDOVER_SECTIONS.map((k) => [k, { included: true, text: '' }]),
    ) as Sections,
  });
  const { set } = f;
  useEffect(() => {
    void Promise.all([
      petsApi.list(),
      householdApi.sitterAccess(h.id).catch(() => []),
      params.id ? householdApi.report(params.id) : Promise.resolve(null),
    ]).then(([p, s, r]) => {
      setPets(p);
      setSitters(s.filter((a) => a.state === 'active' || a.state === 'upcoming'));
      setReport(r);
      set('petIds', r?.petIds ?? p.map((x) => x.id));
      if (r) {
        set('title', r.title);
        set('sitterAccessId', r.sitterAccessId ?? '');
        set('validFrom', r.validFrom);
        set('validUntil', r.validUntil);
        set(
          'sections',
          Object.fromEntries(
            HANDOVER_SECTIONS.map((k) => [
              k,
              { included: r.sections[k]?.included ?? true, text: r.sections[k]?.text ?? '' },
            ]),
          ),
        );
      }
      setLoaded(true);
    });
  }, [h.id, params.id, set]);
  if (!loaded) return null;
  const v = f.values;
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: report ? 'Edit report' : 'New handover report' }} />
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      <TextField
        label="Title"
        value={v.title}
        onChangeText={(t) => set('title', t)}
        placeholder="e.g. Thanksgiving week with Biscuit"
        error={f.errors.title}
      />
      <DateField
        label="Covers from (optional)"
        value={v.validFrom}
        onChange={(d) => set('validFrom', d)}
        optional
        error={f.errors.validFrom}
      />
      <DateField
        label="Until (optional)"
        value={v.validUntil}
        onChange={(d) => set('validUntil', d)}
        optional
        error={f.errors.validUntil}
      />
      {sitters.length ? (
        <ChoiceChips
          label="Include a sitter’s instructions"
          options={[
            { value: '', label: 'None' },
            ...sitters.map((s) => ({
              value: s.id,
              label: `${s.memberName}${s.label ? ` · ${s.label}` : ''}`,
            })),
          ]}
          value={v.sitterAccessId}
          onChange={(s) => set('sitterAccessId', s)}
        />
      ) : null}
      <View style={{ gap: 2 }}>
        <Text variant="bodySm" weight="semibold">
          Pets
        </Text>
        {pets.map((p) => (
          <Checkbox
            key={p.id}
            label={p.name}
            checked={v.petIds.includes(p.id)}
            onChange={(on) =>
              set('petIds', on ? [...v.petIds, p.id] : v.petIds.filter((x) => x !== p.id))
            }
          />
        ))}
        {f.errors.petIds ? (
          <Text variant="bodySm" tone="danger">
            {f.errors.petIds}
          </Text>
        ) : null}
      </View>
      <View style={{ gap: 10 }}>
        <Text variant="bodySm" weight="semibold">
          Sections
        </Text>
        <Text variant="bodySm" tone="muted">
          Each section is filled in from your records. Add your own words underneath.
        </Text>
        {HANDOVER_SECTIONS.map((k) => (
          <View key={k} style={{ gap: 6 }}>
            <Checkbox
              label={HANDOVER_SECTION_LABEL[k]}
              checked={v.sections[k]!.included}
              onChange={(on) =>
                set('sections', { ...v.sections, [k]: { ...v.sections[k]!, included: on } })
              }
            />
            {v.sections[k]!.included ? (
              <TextField
                label={`Your notes for ${HANDOVER_SECTION_LABEL[k].toLowerCase()}`}
                value={v.sections[k]!.text}
                onChangeText={(t) =>
                  set('sections', { ...v.sections, [k]: { ...v.sections[k]!, text: t } })
                }
                multiline
                style={{ minHeight: 60 }}
              />
            ) : null}
          </View>
        ))}
      </View>
      <Button
        title={report ? 'Save changes' : 'Create report'}
        loading={f.pending}
        onPress={async () => {
          const body = {
            title: v.title,
            petIds: v.petIds,
            sitterAccessId: v.sitterAccessId || null,
            validFrom: v.validFrom,
            validUntil: v.validUntil,
            sections: Object.fromEntries(
              Object.entries(v.sections).map(([k, s]) => [
                k,
                { included: s.included, text: s.text.trim() || null },
              ]),
            ),
          };
          const r = await f.submit(null, () => {
            const input = handoverSchema.parse(body);
            return report
              ? householdApi.updateReport(report.id, input)
              : householdApi.createReport({ ...input, householdId: h.id });
          });
          if (r) {
            if (report) router.back();
            else router.replace({ pathname: '/handover/[id]', params: { id: r.id } });
          }
        }}
      />
    </Screen>
  );
}
