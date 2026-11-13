import {
  ASSISTANT_SUGGESTIONS,
  SAFETY_COPY,
  type AssistantMessageDto,
  type CitationDto,
  type ConversationDto,
} from '@pawpilot/shared';
import { router, useFocusEffect } from 'expo-router';
import { FileText, History, Plus, Send, Square, Trash2 } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '@/components/ui/alert';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { askAssistant, docsApi } from '@/lib/documents';
import { useLoad } from '@/lib/pets';
import { fonts, radius, useColors } from '@/theme';

/** Replace [D1 p2] markers with readable document names. */
function readable(text: string, cites: CitationDto[]) {
  const map = new Map(cites.map((c) => [c.ref, c]));
  return text
    .replace(/\[(D\d{1,3}(?:\s*p\d{1,3})?)\]/g, (m, ref: string) => {
      const c = map.get(ref.replace(/\s+/, ' '));
      return c ? `(${c.title}${c.page ? `, p${c.page}` : ''})` : '';
    })
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1');
}

export default function Assistant() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me } = useAuth();
  const list = useLoad(() => docsApi.conversations());
  const usage = useLoad(() => docsApi.usage());
  const [conv, setConv] = useState<ConversationDto | null>(null);
  const [messages, setMessages] = useState<AssistantMessageDto[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const reloadList = list.reload;
  const reloadUsage = usage.reload;
  useFocusEffect(
    useCallback(() => {
      void reloadList();
      void reloadUsage();
    }, [reloadList, reloadUsage]),
  );
  const consent = me?.privacy.aiProcessingConsent ?? false;
  const left = usage.data ? usage.data.messages.limit - usage.data.messages.used : 0;
  const canAsk = consent && left > 0;

  async function open(cv: ConversationDto) {
    setShowHistory(false);
    setError(null);
    try {
      const r = await docsApi.conversation(cv.id);
      setConv(r.conversation);
      setMessages(r.messages);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function ask(q: string) {
    const question = q.trim();
    if (!question || streaming !== null) return;
    setError(null);
    setDraft('');
    let cv = conv;
    try {
      if (!cv) {
        cv = await docsApi.newConversation(null);
        setConv(cv);
      }
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    const ctl = new AbortController();
    abort.current = ctl;
    setStreaming('');
    let text = '';
    try {
      await askAssistant(
        cv.id,
        question,
        (evt) => {
          if (evt.type === 'meta') setMessages((m) => [...m, evt.userMessage]);
          else if (evt.type === 'delta') {
            text += evt.text;
            setStreaming(text);
          } else if (evt.type === 'done') {
            setMessages((m) => [...m, evt.message]);
            setStreaming(null);
          } else setError(evt.message);
        },
        ctl.signal,
      );
    } catch (e) {
      if (!ctl.signal.aborted) setError(errorMessage(e));
    } finally {
      setStreaming(null);
      abort.current = null;
      void reloadUsage();
      void reloadList();
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 16, gap: 14 }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text tone="muted" style={{ flex: 1 }}>
            Ask about your pets’ confirmed records.
          </Text>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New conversation"
              hitSlop={8}
              style={{ padding: 8 }}
              onPress={() => {
                setConv(null);
                setMessages([]);
                setShowHistory(false);
              }}
            >
              <Plus size={22} color={c.primaryStrong} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Past conversations"
              hitSlop={8}
              style={{ padding: 8 }}
              onPress={() => setShowHistory((s) => !s)}
            >
              <History size={22} color={c.primaryStrong} />
            </Pressable>
          </View>
        </View>
        {showHistory ? (
          <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 8, gap: 2 }}>
            {(list.data ?? []).length === 0 ? (
              <Text tone="muted" style={{ padding: 8 }}>
                No conversations yet.
              </Text>
            ) : null}
            {(list.data ?? []).map((cv) => (
              <View key={cv.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Pressable
                  onPress={() => open(cv)}
                  style={{ flex: 1, padding: 10 }}
                  accessibilityRole="button"
                >
                  <Text numberOfLines={1} weight={conv?.id === cv.id ? 'bold' : 'regular'}>
                    {cv.title}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${cv.title}`}
                  hitSlop={8}
                  style={{ padding: 10 }}
                  onPress={async () => {
                    await docsApi.deleteConversation(cv.id).catch(() => {});
                    if (conv?.id === cv.id) {
                      setConv(null);
                      setMessages([]);
                    }
                    void reloadList();
                  }}
                >
                  <Trash2 size={18} color={c.textMuted} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {!consent ? (
          <Alert
            tone="info"
            title="Turn on AI first"
            message="The assistant reads your documents with AI. Turn on “Let AI read documents” in Settings → Privacy."
          />
        ) : null}
        {messages.length === 0 && streaming === null ? (
          <View style={{ gap: 10 }}>
            <Text tone="muted">
              Ask about your pet’s paperwork in plain English. Answers link back to your documents.
            </Text>
            {ASSISTANT_SUGGESTIONS.slice(0, 6).map((s) => (
              <Pressable
                key={s}
                disabled={!canAsk}
                onPress={() => ask(s)}
                accessibilityRole="button"
                style={{
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: radius.pill,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  opacity: canAsk ? 1 : 0.5,
                }}
              >
                <Text variant="bodySm" weight="medium">
                  {s}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {messages.map((m) =>
          m.role === 'user' ? (
            <View
              key={m.id}
              style={{
                alignSelf: 'flex-end',
                maxWidth: '85%',
                backgroundColor: c.text,
                borderRadius: 18,
                borderBottomRightRadius: 6,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: c.bg }}>{m.content}</Text>
            </View>
          ) : (
            <View
              key={m.id}
              style={{
                backgroundColor: c.surface,
                borderRadius: 18,
                borderBottomLeftRadius: 6,
                padding: 14,
                gap: 10,
              }}
            >
              <Text>{readable(m.content, m.citations)}</Text>
              {m.citations.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {m.citations.map((ci) => (
                    <Pressable
                      key={ci.ref}
                      accessibilityRole="link"
                      onPress={() =>
                        router.push({ pathname: '/document/[id]', params: { id: ci.documentId } })
                      }
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        backgroundColor: c.tilePeach,
                        borderRadius: radius.pill,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                      }}
                    >
                      <FileText size={14} color={c.primaryStrong} />
                      <Text variant="caption" tone="primary" weight="semibold">
                        {ci.title}
                        {ci.page ? `, p${ci.page}` : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ),
        )}
        {streaming !== null ? (
          <View style={{ backgroundColor: c.surface, borderRadius: 18, padding: 14 }}>
            <Text tone={streaming ? 'default' : 'muted'}>
              {streaming ? readable(streaming, []) : 'Looking through your documents…'}
            </Text>
          </View>
        ) : null}
        {error ? <Alert tone="danger" message={error} /> : null}
      </ScrollView>
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 12,
          gap: 6,
          borderTopWidth: 1,
          borderTopColor: c.border,
          backgroundColor: c.bg,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            editable={canAsk}
            multiline
            maxLength={2000}
            accessibilityLabel="Your question"
            placeholder={
              canAsk
                ? 'Ask about invoices, vaccines, visits…'
                : 'The assistant isn’t available right now.'
            }
            placeholderTextColor={c.textMuted}
            style={{
              flex: 1,
              minHeight: 46,
              maxHeight: 120,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: radius.lg,
              paddingHorizontal: 14,
              paddingVertical: 10,
              color: c.text,
              backgroundColor: c.surface,
              fontFamily: fonts.regular,
              fontSize: 16,
            }}
          />
          {streaming !== null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Stop"
              onPress={() => abort.current?.abort()}
              style={{
                width: 46,
                height: 46,
                borderRadius: 23,
                backgroundColor: c.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Square size={18} color={c.text} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ask"
              disabled={!canAsk || !draft.trim()}
              onPress={() => ask(draft)}
              style={{
                width: 46,
                height: 46,
                borderRadius: 23,
                backgroundColor: c.primary,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: !canAsk || !draft.trim() ? 0.5 : 1,
              }}
            >
              <Send size={18} color={c.onPrimary} />
            </Pressable>
          )}
        </View>
        <Text variant="caption" tone="muted">
          {usage.data
            ? `${usage.data.messages.used} of ${usage.data.messages.limit} questions this month. `
            : ''}
          {SAFETY_COPY.notVetAdvice}
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}
