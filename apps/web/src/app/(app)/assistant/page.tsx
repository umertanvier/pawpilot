import type { Metadata } from 'next';
import { AppError, type AssistantMessageDto, type ConversationDto } from '@pawpilot/shared';
import { AssistantChat } from '@/components/assistant/assistant-chat';
import { PageHeader } from '@/components/ui/card';
import { aiAvailable } from '@/server/ai/provider';
import { getAiUsage } from '@/server/services/ai-usage';
import { getConversation, listConversations } from '@/server/services/assistant';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Paperwork Assistant' };

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string }>;
}) {
  const { auth, me } = await requirePageUser();
  const { c } = await searchParams;
  const [conversations, pets, usage] = await Promise.all([
    listConversations(auth),
    listPets(auth),
    getAiUsage(auth),
  ]);
  let current: ConversationDto | null = null;
  let messages: AssistantMessageDto[] = [];
  if (c && /^[0-9a-f-]{36}$/i.test(c)) {
    try {
      const r = await getConversation(auth, c);
      current = r.conversation;
      messages = r.messages;
    } catch (e) {
      if (!(e instanceof AppError && e.code === 'NOT_FOUND')) throw e;
    }
  }
  return (
    <>
      <PageHeader
        title="Paperwork Assistant"
        description="Ask questions about your pet’s documents and records in plain English. It explains what your paperwork says — it doesn’t diagnose or replace your vet."
      />
      <AssistantChat
        key={current?.id ?? 'new'}
        conversations={conversations}
        current={current}
        initialMessages={messages}
        pets={pets.map((p) => ({ id: p.id, name: p.name }))}
        usage={usage.messages}
        ready={{ configured: aiAvailable(), consent: me.privacy.aiProcessingConsent }}
      />
    </>
  );
}
