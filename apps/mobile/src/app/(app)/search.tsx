import { PLANS, SEARCH_TYPE_LABEL, formatDateUS, type SearchResponseDto } from '@pawpilot/shared';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { LinkCard } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { appPathFor } from '@/lib/deep-links';
import { reportsApi } from '@/lib/reports';

/** Search everything you can see; on Plus and Family, in everyday words. */
export default function SearchScreen() {
  const { me } = useAuth();
  const household = me?.households[0];
  const allowed = household ? PLANS[household.plan].features.naturalLanguageSearch : false;
  const [q, setQ] = useState('');
  const [natural, setNatural] = useState(allowed);
  const [res, setRes] = useState<SearchResponseDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setRes(
        await reportsApi.search({
          q: q.trim(),
          ...(natural && allowed ? { natural: 'true' } : {}),
        }),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Search' }} />
      <TextField
        label="Search for"
        value={q}
        onChangeText={setQ}
        returnKeyType="search"
        onSubmitEditing={() => void run()}
        placeholder={
          natural && allowed
            ? 'The invoice from my last vet visit'
            : 'Rabies, invoice, clinic name…'
        }
        autoCapitalize="none"
      />
      {allowed ? (
        <Checkbox
          label="Understand everyday words (pet names, “last”, months)"
          checked={natural}
          onChange={setNatural}
        />
      ) : (
        <Text variant="bodySm" tone="muted">
          Searching in everyday words is part of the Plus and Family plans.
        </Text>
      )}
      <Button title="Search" loading={busy} onPress={() => void run()} />
      {error ? <Alert tone="danger" message={error} /> : null}
      {res?.interpreted ? (
        <Text variant="bodySm" tone="muted">
          Understood as: {res.interpreted.explanation.join(' · ')}
        </Text>
      ) : null}
      {res && res.results.length === 0 ? (
        <Text tone="muted">
          Nothing found. Try fewer words or another spelling. Results only include what you’re
          allowed to see.
        </Text>
      ) : null}
      {res?.results.map((r) => (
        <LinkCard
          key={`${r.type}:${r.id}:${r.title}`}
          title={r.title}
          sub={[
            SEARCH_TYPE_LABEL[r.type],
            r.petName,
            r.date ? formatDateUS(r.date) : null,
            r.snippet,
          ]
            .filter(Boolean)
            .join(' · ')}
          onPress={() => {
            const to = appPathFor(r.link);
            if (to) router.push(to as never);
          }}
        />
      ))}
    </Screen>
  );
}
