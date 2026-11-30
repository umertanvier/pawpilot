import {
  CLAIM_DOC_ROLES,
  CLAIM_DOC_ROLE_LABEL,
  CLAIM_PACK_NOTICE,
  CLAIM_STATUSES,
  CLAIM_STATUS_LABEL,
  centsToInput,
  claimChecklist,
  formatDateUS,
  parseMoneyToCents,
  type ClaimDocRole,
  type ClaimDto,
  type ClaimStatus,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { MoneyField, OptionChips } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { shareExport } from '@/lib/health';
import { moneyApi, type ClaimCandidate } from '@/lib/money';

/** One claim: where it stands, its documents, and the Claim Pack PDF to share. */
export default function ClaimScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [claim, setClaim] = useState<ClaimDto | null>(null);
  const [cands, setCands] = useState<ClaimCandidate[]>([]);
  const [chosen, setChosen] = useState<{ documentId: string; role: ClaimDocRole }[]>([]);
  const [status, setStatus] = useState<ClaimStatus>('draft');
  const [claimed, setClaimed] = useState('');
  const [received, setReceived] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, list] = await Promise.all([moneyApi.claim(id), moneyApi.claimCandidates(id)]);
      setClaim(c);
      setCands(list);
      setChosen(c.documents.map((d) => ({ documentId: d.documentId, role: d.role })));
      setStatus(c.status);
      setClaimed(centsToInput(c.claimedAmountCents));
      setReceived(centsToInput(c.reimbursedAmountCents));
      setReference(c.claimReference ?? '');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!claim)
    return (
      <Screen edges="none">
        <Text tone="muted">{error ?? 'Loading…'}</Text>
      </Screen>
    );
  const dirty =
    JSON.stringify(chosen) !==
    JSON.stringify(claim.documents.map((d) => ({ documentId: d.documentId, role: d.role })));

  async function run(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      setNotice(msg);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: claim.title }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      {notice ? <Alert tone="success" message={notice} /> : null}
      <Text tone="muted">
        {claim.petName}
        {claim.insurerName ? ` · ${claim.insurerName}` : ''}
        {claim.incidentDate ? ` · ${formatDateUS(claim.incidentDate)}` : ''}
      </Text>
      <Card>
        <Text variant="h3">Checklist</Text>
        {claimChecklist(chosen).map((i) => (
          <Text
            key={i.key}
            accessibilityLabel={`${i.label}: ${i.done ? 'included' : 'not included yet'}`}
          >
            {i.done ? '✓' : '○'} {i.label}
          </Text>
        ))}
      </Card>
      <Card>
        <Text variant="h3">Documents for {claim.petName}</Text>
        {cands.length === 0 ? (
          <Text tone="muted">
            No documents yet. Upload the invoice and records in the Care Inbox first.
          </Text>
        ) : null}
        {cands.map((d) => {
          const sel = chosen.find((x) => x.documentId === d.documentId);
          return (
            <View key={d.documentId} style={{ gap: 6 }}>
              <Checkbox
                label={`${d.title}${d.documentDate ? ` · ${formatDateUS(d.documentDate)}` : ''}`}
                checked={Boolean(sel)}
                onChange={(on) =>
                  setChosen(
                    on
                      ? [...chosen, { documentId: d.documentId, role: d.suggestedRole }]
                      : chosen.filter((x) => x.documentId !== d.documentId),
                  )
                }
              />
              {sel ? (
                <OptionChips
                  label="What it is"
                  value={sel.role}
                  onChange={(r) =>
                    setChosen(
                      chosen.map((x) => (x.documentId === d.documentId ? { ...x, role: r } : x)),
                    )
                  }
                  options={CLAIM_DOC_ROLES.map((r) => ({
                    value: r,
                    label: CLAIM_DOC_ROLE_LABEL[r],
                  }))}
                />
              ) : null}
            </View>
          );
        })}
        {claim.canEdit ? (
          <Button
            title="Save documents"
            disabled={!dirty}
            loading={busy === 'docs'}
            onPress={() =>
              run(
                'docs',
                () =>
                  moneyApi.setClaimDocuments(claim.id, {
                    documents: chosen.map((x) => ({ ...x, checklistDone: false })),
                    order: 'chronological',
                  }),
                'Documents saved.',
              )
            }
          />
        ) : null}
        {claim.documents.length > 0 && !dirty ? (
          <Button
            title="Share claim pack (PDF)"
            variant="secondary"
            loading={busy === 'pack'}
            onPress={async () => {
              setBusy('pack');
              try {
                await shareExport(
                  `/insurance/claims/${claim.id}/pack`,
                  'claim-pack.pdf',
                  'Claim pack',
                );
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(null);
              }
            }}
          />
        ) : null}
        <Text variant="bodySm" tone="muted">
          {CLAIM_PACK_NOTICE} Documents are ordered by date, after a cover page with the claim
          details, checklist and page numbers.
        </Text>
      </Card>
      {claim.canEdit ? (
        <Card>
          <Text variant="h3">Where it stands</Text>
          <OptionChips
            label="Status"
            value={status}
            onChange={setStatus}
            options={CLAIM_STATUSES.map((s) => ({ value: s, label: CLAIM_STATUS_LABEL[s] }))}
          />
          <TextField
            label="Insurer’s claim number (optional)"
            value={reference}
            onChangeText={setReference}
            maxLength={80}
          />
          <MoneyField label="Amount claimed" value={claimed} onChange={setClaimed} />
          <MoneyField label="Amount received" value={received} onChange={setReceived} />
          <Button
            title="Save"
            loading={busy === 'save'}
            onPress={() => {
              const a = claimed.trim() ? parseMoneyToCents(claimed) : null;
              const b = received.trim() ? parseMoneyToCents(received) : null;
              if ((claimed.trim() && a === null) || (received.trim() && b === null))
                return setError('Enter amounts like 184.50.');
              void run(
                'save',
                () =>
                  moneyApi.saveClaim(
                    {
                      status,
                      claimReference: reference || null,
                      claimedAmountCents: a,
                      reimbursedAmountCents: b,
                    },
                    claim.id,
                  ),
                'Saved.',
              );
            }}
          />
          <Button
            title="Delete claim"
            variant="ghost"
            onPress={() =>
              RNAlert.alert('Delete this claim?', 'Your documents stay in the Care Inbox.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await moneyApi.deleteClaim(claim.id);
                      router.back();
                    } catch (e) {
                      setError(errorMessage(e));
                    }
                  },
                },
              ])
            }
          />
        </Card>
      ) : null}
    </Screen>
  );
}
