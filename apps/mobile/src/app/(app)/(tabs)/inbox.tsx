import type { DocumentListItemDto } from '@pawpilot/shared';
import { router, useFocusEffect } from 'expo-router';
import { History } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DocRow } from '@/components/doc-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { docsApi } from '@/lib/documents';
import { useLoad } from '@/lib/pets';
import { radius, useColors } from '@/theme';

type View_ = 'inbox' | 'review' | 'archived';

/** Care Inbox (Module 4): every document, searchable, newest first. */
export default function Inbox() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<View_>('inbox');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [extra, setExtra] = useState<DocumentListItemDto[]>([]);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const params = {
    q: query || undefined,
    status: filter === 'review' ? ('review_required' as const) : undefined,
    archived: filter === 'archived' ? ('true' as const) : undefined,
    pageSize: 20,
  };
  const list = useLoad(() => docsApi.list({ ...params, page: 1 }), [filter, query]);
  const usage = useLoad(() => docsApi.usage());
  const reload = list.reload;
  const reloadUsage = usage.reload;
  useFocusEffect(
    useCallback(() => {
      setExtra([]);
      setPage(1);
      void reload();
      void reloadUsage();
    }, [reload, reloadUsage]),
  );
  const items = [...(list.data?.data ?? []), ...extra];
  const total = list.data?.total ?? 0;

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        padding: 16,
        paddingTop: insets.top + 16,
        gap: 14,
        paddingBottom: 40,
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={list.loading && list.data !== null} onRefresh={reload} />
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="h1">Care Inbox</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Upload history"
          onPress={() => router.push('/document-history')}
          hitSlop={8}
          style={{ padding: 6 }}
        >
          <History size={22} color={c.primaryStrong} />
        </Pressable>
      </View>
      <Text tone="muted">
        Vet paperwork in one place. PawPilot can read it for you — you check everything before it’s
        saved.
      </Text>
      <Button title="Add a document" onPress={() => router.push('/add-document')} />
      {usage.data ? (
        <Text variant="bodySm" tone="muted">
          AI reads this month: {usage.data.extractions.used} of {usage.data.extractions.limit} ·
          Storage {Math.round(usage.data.storage.usedBytes / 1048576)} of{' '}
          {Math.round(usage.data.storage.limitBytes / 1048576)} MB
        </Text>
      ) : null}
      <TextField
        label="Search"
        value={q}
        onChangeText={setQ}
        returnKeyType="search"
        placeholder="Clinic, medication, “rabies”…"
        onSubmitEditing={() => {
          setExtra([]);
          setPage(1);
          setQuery(q.trim());
        }}
      />
      <ChoiceChips
        value={filter}
        onChange={(v) => {
          setExtra([]);
          setPage(1);
          setFilter(v);
        }}
        options={[
          { value: 'inbox', label: 'Inbox' },
          { value: 'review', label: 'To review' },
          { value: 'archived', label: 'Archived' },
        ]}
      />
      {list.error ? (
        <Alert tone="danger" title="Couldn’t load documents" message={list.error} />
      ) : null}
      {!list.data && !list.error ? <ActivityIndicator color={c.primary} /> : null}
      {list.data && items.length === 0 ? (
        <View
          style={{
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: c.border,
            borderRadius: radius.xl,
            padding: 20,
            gap: 8,
          }}
        >
          <Text variant="h3">
            {query
              ? 'No documents match'
              : filter === 'archived'
                ? 'No archived documents'
                : filter === 'review'
                  ? 'Nothing to review'
                  : 'Your inbox is empty'}
          </Text>
          <Text tone="muted">
            {query
              ? 'Try different words.'
              : filter === 'inbox'
                ? 'Scan a vet invoice, vaccine certificate or prescription with your camera, or add a PDF.'
                : 'Documents will appear here.'}
          </Text>
          {filter === 'inbox' && !query ? (
            <Button
              title="Add a document"
              variant="secondary"
              onPress={() => router.push('/add-document')}
            />
          ) : null}
        </View>
      ) : null}
      {list.data && items.length > 0 ? (
        <Text variant="bodySm" tone="muted">
          {total} document{total === 1 ? '' : 's'}
        </Text>
      ) : null}
      {items.map((d) => (
        <DocRow
          key={d.id}
          doc={d}
          onPress={() => router.push({ pathname: '/document/[id]', params: { id: d.id } })}
        />
      ))}
      {moreError ? <Alert tone="danger" message={moreError} /> : null}
      {items.length < total ? (
        <Button
          title="Show more"
          variant="secondary"
          loading={loadingMore}
          onPress={async () => {
            setLoadingMore(true);
            setMoreError(null);
            try {
              const next = await docsApi.list({ ...params, page: page + 1 });
              setExtra((e) => [...e, ...next.data]);
              setPage(page + 1);
            } catch (e) {
              setMoreError(errorMessage(e));
            } finally {
              setLoadingMore(false);
            }
          }}
        />
      ) : null}
    </ScrollView>
  );
}
