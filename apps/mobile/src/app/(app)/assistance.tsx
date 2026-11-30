import {
  BILL_COPY,
  PROGRAM_TYPES,
  PROGRAM_TYPE_LABEL,
  formatDateUS,
  type AssistanceSearchResultDto,
  type ProgramDto,
} from '@pawpilot/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { OptionChips } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { moneyApi } from '@/lib/money';

const ISSUES = [
  { value: 'outdated', label: 'Out of date' },
  { value: 'wrong_contact', label: 'Wrong contact details' },
  { value: 'closed', label: 'Closed or paused' },
  { value: 'eligibility_changed', label: 'Eligibility changed' },
  { value: 'other', label: 'Something else' },
];

/** Assistance Finder: verified programs near a ZIP code. Free on every plan. */
export default function AssistanceScreen() {
  const { me } = useAuth();
  const [zip, setZip] = useState(me?.zipCode?.slice(0, 5) ?? '');
  const [species, setSpecies] = useState('');
  const [radius, setRadius] = useState('150');
  const [res, setRes] = useState<AssistanceSearchResultDto | null>(null);
  const [zipError, setZipError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [issue, setIssue] = useState('outdated');

  async function search() {
    if (!/^\d{5}$/.test(zip.trim())) return setZipError('Enter a 5-digit US ZIP code.');
    setZipError(undefined);
    setBusy('search');
    setError(null);
    try {
      setRes(
        await moneyApi.search({
          zip: zip.trim(),
          species: species || undefined,
          radiusMiles: Number(radius),
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.fields.zip) setZipError(e.fields.zip);
      else setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  async function save(p: ProgramDto) {
    setBusy(p.id);
    try {
      const a = await moneyApi.createApplication({ programId: p.id });
      router.push({ pathname: '/application/[id]', params: { id: a.id } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  const groups = res
    ? PROGRAM_TYPES.map((t) => ({
        t,
        items: res.results.filter((r) => r.programType === t),
      })).filter((g) => g.items.length)
    : [];
  return (
    <Screen edges="none">
      <Text tone="muted">
        Programs here are checked by a person before they’re shown. Each program decides who it
        helps — PawPilot can’t tell you whether you’ll qualify.
      </Text>
      <TextField
        label="ZIP code"
        value={zip}
        onChangeText={(v) => setZip(v.replace(/\D/g, ''))}
        keyboardType="number-pad"
        maxLength={5}
        error={zipError}
      />
      <OptionChips
        label="For a"
        value={species}
        onChange={setSpecies}
        options={[
          { value: '', label: 'Dog or cat' },
          { value: 'dog', label: 'Dog' },
          { value: 'cat', label: 'Cat' },
        ]}
      />
      <OptionChips
        label="Within"
        value={radius}
        onChange={setRadius}
        options={['50', '150', '500'].map((r) => ({ value: r, label: `${r} miles` }))}
      />
      <Button title="Search" loading={busy === 'search'} onPress={search} />
      {error ? <Alert tone="danger" message={error} /> : null}
      {notice ? <Alert tone="success" message={notice} /> : null}
      {res ? (
        <>
          <Alert tone="warning" message={res.notice} />
          <Text tone="muted" accessibilityLiveRegion="polite">
            {res.results.length} programs for{' '}
            {res.place ? `${res.place.city}, ${res.place.state}` : res.zip}.
          </Text>
          {groups.length === 0 ? (
            <Card>
              <Text tone="muted">
                No verified programs match. Try a wider distance, or track a program you found
                yourself under Applications.
              </Text>
            </Card>
          ) : null}
          {groups.map((g) => (
            <View key={g.t} style={{ gap: 10 }}>
              <Text variant="h3">{PROGRAM_TYPE_LABEL[g.t]}</Text>
              {g.items.map((p) => (
                <Card key={p.id}>
                  <Text variant="h3">{p.name}</Text>
                  <Text variant="bodySm" tone="muted">
                    {p.organization} · {p.serviceArea}
                    {p.distanceMiles != null ? ` · about ${Math.round(p.distanceMiles)} miles` : ''}
                  </Text>
                  <Text>{p.description}</Text>
                  {p.eligibility ? (
                    <Text variant="bodySm">Who it’s for: {p.eligibility}</Text>
                  ) : null}
                  {p.applicationRequirements ? (
                    <Text variant="bodySm">What they ask for: {p.applicationRequirements}</Text>
                  ) : null}
                  <Text variant="caption" tone="muted">
                    Last checked by PawPilot {formatDateUS(p.lastVerifiedAt.slice(0, 10))}
                  </Text>
                  <Button
                    title={p.applicationUrl ? 'How to apply' : 'Website'}
                    variant="secondary"
                    onPress={() => void Linking.openURL(p.applicationUrl ?? p.websiteUrl)}
                  />
                  {p.phone ? (
                    <Button
                      title={`Call ${p.phone}`}
                      variant="ghost"
                      onPress={() => void Linking.openURL(`tel:${p.phone!.replace(/[^\d+]/g, '')}`)}
                    />
                  ) : null}
                  <Button title="Save and track" loading={busy === p.id} onPress={() => save(p)} />
                  {reporting === p.id ? (
                    <View style={{ gap: 8 }}>
                      <OptionChips
                        label="What’s wrong?"
                        value={issue}
                        onChange={setIssue}
                        options={ISSUES}
                      />
                      <Button
                        title="Send report"
                        variant="secondary"
                        onPress={async () => {
                          try {
                            await moneyApi.report(p.id, { kind: issue });
                            setReporting(null);
                            setNotice('Thanks — a person will check that listing.');
                          } catch (e) {
                            setError(errorMessage(e));
                          }
                        }}
                      />
                    </View>
                  ) : (
                    <Button
                      title="Report a problem"
                      variant="ghost"
                      onPress={() => setReporting(p.id)}
                    />
                  )}
                </Card>
              ))}
            </View>
          ))}
          <Text variant="caption" tone="muted">
            {BILL_COPY.neverSubmits} {res.attribution}
          </Text>
        </>
      ) : null}
    </Screen>
  );
}
