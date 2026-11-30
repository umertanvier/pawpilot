import {
  APPLICATION_STATUS_LABEL,
  BILL_COPY,
  DOC_KIND_LABEL,
  formatDateUS,
  formatMoney,
  type BillRescueOverviewDto,
} from '@pawpilot/shared';
import { router } from 'expo-router';
import { Siren } from 'lucide-react-native';
import { View } from 'react-native';
import { LinkCard, Pill, PlanGate } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { moneyApi } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';
import { radius, useColors } from '@/theme';

/** Vet Bill Rescue home. The urgent-care notice always comes first. */
export default function VetBillsScreen() {
  const c = useColors();
  const s = useMoneyScreen<BillRescueOverviewDto>(() => moneyApi.overview());
  const o = s.data;
  const vbr = o?.planAllows.vetBillRescue ?? false;
  return (
    <Screen edges="none">
      <View
        accessibilityRole="alert"
        style={{
          flexDirection: 'row',
          gap: 10,
          backgroundColor: c.dangerBg,
          borderRadius: radius.lg,
          padding: 14,
        }}
      >
        <Siren size={20} color={c.danger} />
        <Text weight="semibold" style={{ color: c.danger, flex: 1 }}>
          {BILL_COPY.urgent}
        </Text>
      </View>
      <Text variant="bodySm" tone="muted">
        {BILL_COPY.disclaimer}
      </Text>
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      {o && o.ready > 0 && vbr ? (
        <Alert
          tone="info"
          title={`${o.ready} confirmed vet document${o.ready === 1 ? '' : 's'} ready`}
          message="Open one to see each charge explained."
        />
      ) : null}
      <View style={{ gap: 10 }}>
        {vbr ? (
          <>
            <LinkCard
              title="Understand an estimate or bill"
              sub="Each charge in plain English, a totals check and questions to ask"
              onPress={() => router.push('/estimate/new')}
            />
            <LinkCard
              title="Compare estimates"
              sub="Two to four quotes side by side"
              onPress={() => router.push('/compare')}
            />
          </>
        ) : null}
        <LinkCard
          title="Find financial help"
          sub="Nonprofits, teaching hospitals and payment options near you. Free on every plan."
          onPress={() => router.push('/assistance')}
        />
        <LinkCard
          title="Track applications"
          sub="Checklists, documents and follow-up reminders"
          onPress={() => router.push('/applications')}
        />
        {vbr ? (
          <LinkCard
            title="Work out what you’ll pay"
            sub="The bill, minus insurance and assistance"
            onPress={() => router.push('/costs')}
          />
        ) : null}
      </View>
      {o && !vbr ? (
        <PlanGate
          title="Estimates, comparisons and cost planning are part of Plus and Family"
          body="On the Free plan you can still use the Assistance Finder and track applications for help."
        />
      ) : null}
      {o && o.estimates.length > 0 ? (
        <Card>
          <Text variant="h3">Estimates and bills</Text>
          {o.estimates.map((e) => (
            <LinkCard
              key={e.id}
              title={e.label}
              sub={`${e.petName} · ${DOC_KIND_LABEL[e.docKind]}${e.documentDate ? ` · ${formatDateUS(e.documentDate)}` : ''}`}
              onPress={() => router.push({ pathname: '/estimate/[id]', params: { id: e.id } })}
              right={
                <Text weight="semibold">
                  {e.totalCents != null
                    ? formatMoney(e.totalCents)
                    : e.totalHighCents != null
                      ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}`
                      : ''}
                </Text>
              }
            />
          ))}
        </Card>
      ) : null}
      {o && o.comparisons.length > 0 ? (
        <Card>
          <Text variant="h3">Comparisons</Text>
          {o.comparisons.map((x) => (
            <LinkCard
              key={x.id}
              title={x.title}
              sub={`${x.petName} · ${x.count} estimates`}
              onPress={() => router.push({ pathname: '/comparison/[id]', params: { id: x.id } })}
            />
          ))}
        </Card>
      ) : null}
      {o && o.applications.length > 0 ? (
        <Card>
          <Text variant="h3">Applications for help</Text>
          {o.applications.map((x) => (
            <LinkCard
              key={x.id}
              title={x.program.name}
              sub={x.followUpOn ? `Follow up ${formatDateUS(x.followUpOn)}` : undefined}
              right={<Pill label={APPLICATION_STATUS_LABEL[x.status]} />}
              onPress={() => router.push({ pathname: '/application/[id]', params: { id: x.id } })}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
