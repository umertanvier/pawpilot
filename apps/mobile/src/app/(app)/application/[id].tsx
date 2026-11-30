import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABEL,
  APP_DOC_ROLES,
  APP_DOC_ROLE_LABEL,
  BILL_COPY,
  centsToInput,
  formatDateUS,
  parseMoneyToCents,
  type AppDocRole,
  type ApplicationDto,
  type ApplicationStatus,
  type DocumentListItemDto,
} from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Alert as RNAlert, View } from 'react-native';
import { MoneyField, OptionChips, Pill } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { shareExport } from '@/lib/health';
import { moneyApi } from '@/lib/money';

/** One application for help: checklist, documents, where it stands and the follow-up reminder. */
export default function ApplicationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [a, setA] = useState<ApplicationDto | null>(null);
  const [docs, setDocs] = useState<DocumentListItemDto[]>([]);
  const [chosen, setChosen] = useState<{ documentId: string; role: AppDocRole }[]>([]);
  const [f, setF] = useState({
    status: 'saved' as ApplicationStatus,
    appliedOn: null as string | null,
    followUpOn: null as string | null,
    decisionOn: null as string | null,
    requested: '',
    received: '',
    notes: '',
    remind: true,
  });
  const [step, setStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const load = useCallback(async () => {
    try {
      const x = await moneyApi.application(id);
      setA(x);
      setChosen(x.documents.map((d) => ({ documentId: d.documentId, role: d.role })));
      setF({
        status: x.status,
        appliedOn: x.appliedOn,
        followUpOn: x.followUpOn,
        decisionOn: x.decisionOn,
        requested: centsToInput(x.amountRequestedCents),
        received: centsToInput(x.amountReceivedCents),
        notes: x.notes ?? '',
        remind: x.remindFollowUp || !x.followUpOn,
      });
      const qs = new URLSearchParams({ pageSize: '50', sort: 'newest' });
      if (x.petId) qs.set('petId', x.petId);
      setDocs((await api<{ data: DocumentListItemDto[] }>(`/documents?${qs}`)).data);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!a)
    return (
      <Screen edges="none">
        <Text tone="muted">{error ?? 'Loading…'}</Text>
      </Screen>
    );

  async function patch(body: object, msg: string) {
    setBusy('save');
    setError(null);
    try {
      setA(await moneyApi.updateApplication(a!.id, body));
      setNotice(msg);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  const closed = ['approved', 'denied', 'withdrawn', 'closed'].includes(f.status);
  const link = a.program.applicationUrl ?? a.program.websiteUrl;
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: a.program.name }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      {notice ? <Alert tone="success" message={notice} /> : null}
      <Card>
        <Text variant="h2">{a.program.name}</Text>
        {a.program.organization ? <Text tone="muted">{a.program.organization}</Text> : null}
        <Pill
          label={
            a.program.fromDirectory
              ? `From the directory${a.program.lastVerifiedAt ? ` · checked ${formatDateUS(a.program.lastVerifiedAt.slice(0, 10))}` : ''}`
              : 'You added this program'
          }
        />
        {a.program.eligibility ? (
          <Text variant="bodySm">Who it’s for: {a.program.eligibility}</Text>
        ) : null}
        {a.program.applicationRequirements ? (
          <Text variant="bodySm">What they ask for: {a.program.applicationRequirements}</Text>
        ) : null}
        {link ? (
          <Button
            title={a.program.applicationUrl ? 'How to apply' : 'Website'}
            variant="secondary"
            onPress={() => void Linking.openURL(link)}
          />
        ) : null}
        {a.program.phone ? (
          <Button
            title={`Call ${a.program.phone}`}
            variant="ghost"
            onPress={() => void Linking.openURL(`tel:${a.program.phone!.replace(/[^\d+]/g, '')}`)}
          />
        ) : null}
        <Text variant="caption" tone="muted">
          {BILL_COPY.assistanceChanges} {BILL_COPY.neverSubmits}
        </Text>
      </Card>
      <Card>
        <Text variant="h3">
          Checklist · {a.checklist.filter((c) => c.done).length} of {a.checklist.length}
        </Text>
        {a.checklist.map((c) => (
          <Checkbox
            key={c.id}
            label={c.label}
            checked={c.done}
            onChange={(v) =>
              a.canEdit &&
              void patch(
                { checklist: a.checklist.map((x) => (x.id === c.id ? { ...x, done: v } : x)) },
                'Checklist updated.',
              )
            }
          />
        ))}
        {a.canEdit ? (
          <>
            <TextField label="Add a step" value={step} onChangeText={setStep} maxLength={200} />
            <Button
              title="Add step"
              variant="secondary"
              onPress={() => {
                if (!step.trim()) return;
                void patch(
                  {
                    checklist: [
                      ...a.checklist,
                      { id: `s${Date.now().toString(36)}`, label: step.trim(), done: false },
                    ],
                  },
                  'Step added.',
                );
                setStep('');
              }}
            />
          </>
        ) : null}
      </Card>
      <Card>
        <Text variant="h3">Documents to send</Text>
        {docs.length === 0 ? (
          <Text tone="muted">No documents yet. Upload them in the Care Inbox first.</Text>
        ) : null}
        {docs.map((d) => {
          const sel = chosen.find((x) => x.documentId === d.id);
          return (
            <View key={d.id} style={{ gap: 4 }}>
              <Checkbox
                label={`${d.title}${d.documentDate ? ` · ${formatDateUS(d.documentDate)}` : ''}`}
                checked={Boolean(sel)}
                onChange={(on) =>
                  setChosen(
                    on
                      ? [
                          ...chosen,
                          {
                            documentId: d.id,
                            role:
                              d.documentType === 'vet_invoice'
                                ? 'invoice'
                                : d.documentType === 'vet_estimate'
                                  ? 'estimate'
                                  : 'other',
                          },
                        ]
                      : chosen.filter((x) => x.documentId !== d.id),
                  )
                }
              />
              {sel ? (
                <OptionChips
                  label="What it is"
                  value={sel.role}
                  onChange={(r) =>
                    setChosen(chosen.map((x) => (x.documentId === d.id ? { ...x, role: r } : x)))
                  }
                  options={APP_DOC_ROLES.map((r) => ({ value: r, label: APP_DOC_ROLE_LABEL[r] }))}
                />
              ) : null}
            </View>
          );
        })}
        {a.canEdit ? (
          <Button
            title="Save documents"
            loading={busy === 'docs'}
            onPress={async () => {
              setBusy('docs');
              try {
                setA(await moneyApi.setApplicationDocuments(a.id, chosen));
                setNotice('Documents saved.');
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(null);
              }
            }}
          />
        ) : null}
        <Button
          title="Share application pack (PDF)"
          variant="secondary"
          onPress={async () => {
            try {
              await shareExport(
                `/assistance/applications/${a.id}/pack`,
                'application-pack.pdf',
                'Application pack',
              );
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        />
      </Card>
      {a.canEdit ? (
        <Card>
          <Text variant="h3">Where it stands</Text>
          <OptionChips
            label="Status"
            value={f.status}
            onChange={(v) => set('status', v)}
            options={APPLICATION_STATUSES.map((s) => ({
              value: s,
              label: APPLICATION_STATUS_LABEL[s],
            }))}
          />
          <DateField
            label="Date you applied"
            value={f.appliedOn}
            onChange={(v) => set('appliedOn', v)}
            optional
          />
          <DateField
            label="Follow up on"
            value={f.followUpOn}
            onChange={(v) => set('followUpOn', v)}
            optional
          />
          <Checkbox
            label="Remind me on the follow-up date"
            checked={f.remind && !closed}
            onChange={(v) => set('remind', v)}
          />
          <DateField
            label="Decision date"
            value={f.decisionOn}
            onChange={(v) => set('decisionOn', v)}
            optional
          />
          <MoneyField
            label="Amount you asked for"
            value={f.requested}
            onChange={(v) => set('requested', v)}
          />
          <MoneyField
            label="Amount you received"
            value={f.received}
            onChange={(v) => set('received', v)}
          />
          <TextField
            label="Notes"
            value={f.notes}
            onChangeText={(v) => set('notes', v)}
            multiline
            maxLength={4000}
          />
          <Button
            title="Save"
            loading={busy === 'save'}
            onPress={() => {
              const rq = f.requested.trim() ? parseMoneyToCents(f.requested) : null;
              const rc = f.received.trim() ? parseMoneyToCents(f.received) : null;
              if ((f.requested.trim() && rq === null) || (f.received.trim() && rc === null))
                return setError('Enter amounts like 500.');
              void patch(
                {
                  status: f.status,
                  appliedOn: f.appliedOn,
                  followUpOn: f.followUpOn,
                  decisionOn: f.decisionOn,
                  amountRequestedCents: rq,
                  amountReceivedCents: rc,
                  notes: f.notes || null,
                  remindFollowUp: f.remind,
                },
                'Saved.',
              );
            }}
          />
          <Button
            title="Stop tracking"
            variant="ghost"
            onPress={() =>
              RNAlert.alert(
                'Stop tracking this application?',
                'The checklist, notes and reminder are removed. Your documents stay in the Care Inbox.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await moneyApi.deleteApplication(a.id);
                        router.back();
                      } catch (e) {
                        setError(errorMessage(e));
                      }
                    },
                  },
                ],
              )
            }
          />
        </Card>
      ) : null}
    </Screen>
  );
}
