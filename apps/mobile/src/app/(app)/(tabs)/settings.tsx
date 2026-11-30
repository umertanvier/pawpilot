import { router } from 'expo-router';
import {
  Bell,
  CreditCard,
  HandCoins,
  HelpCircle,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
  User,
  Users,
  Wallet,
} from 'lucide-react-native';
import { View } from 'react-native';
import { Card } from '@/components/ui/card';
import { ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/lib/auth';
import { useColors } from '@/theme';

export default function Settings() {
  const c = useColors();
  const { me, signOut } = useAuth();
  const ic = c.primaryStrong;
  return (
    <Screen>
      <Text variant="h1">Settings</Text>
      <Card style={{ gap: 0, paddingVertical: 6 }}>
        <ListRow
          icon={<User size={20} color={ic} />}
          tile={c.tilePeach}
          title="Profile"
          subtitle="Name, phone, time zone and units"
          onPress={() => router.push('/profile')}
        />
        <ListRow
          icon={<Users size={20} color={ic} />}
          tile={c.tileMint}
          title="Family & caregivers"
          subtitle="Who helps, care tasks, Sitter Mode, handover"
          onPress={() => router.push('/family')}
        />
        <ListRow
          icon={<Wallet size={20} color={ic} />}
          tile={c.tileSky}
          title="Pet Wallet"
          subtitle="Expenses, insurance, claims and forecast"
          onPress={() => router.push('/wallet')}
        />
        <ListRow
          icon={<HandCoins size={20} color={ic} />}
          tile={c.tileLavender}
          title="Vet Bill Rescue"
          subtitle="Understand bills, compare estimates, find financial help"
          onPress={() => router.push('/vet-bills')}
        />
        <ListRow
          icon={<Bell size={20} color={ic} />}
          tile={c.tilePeach}
          title="Notifications"
          subtitle="Phone and email reminders, quiet hours, calendar link"
          onPress={() => router.push('/notification-settings')}
        />
        <ListRow
          icon={<Lock size={20} color={ic} />}
          tile={c.tileSky}
          title="Sign-in and security"
          subtitle="Password and signed-in devices"
          onPress={() => router.push('/security')}
        />
        <ListRow
          icon={<ShieldCheck size={20} color={ic} />}
          tile={c.tileLavender}
          title="Privacy"
          subtitle="AI document reading and emails"
          onPress={() => router.push('/privacy')}
        />
        <ListRow
          icon={<CreditCard size={20} color={ic} />}
          tile={c.tileMint}
          title="Plan"
          subtitle="Your plan and what it includes"
          onPress={() => router.push('/plan')}
        />
        <ListRow
          icon={<HelpCircle size={20} color={ic} />}
          tile={c.tilePeach}
          title="Help and support"
          subtitle="Contact us or report a problem"
          onPress={() => router.push('/help')}
        />
        <ListRow
          icon={<Trash2 size={20} color={ic} />}
          tile={c.tileSky}
          title="Delete account"
          subtitle="Permanently remove your account"
          onPress={() => router.push('/delete-account')}
        />
      </Card>
      <Card style={{ gap: 0, paddingVertical: 6 }}>
        <ListRow
          icon={<LogOut size={20} color={ic} />}
          tile={c.surfaceMuted}
          title="Sign out"
          subtitle={me?.email}
          onPress={signOut}
        />
      </Card>
      <View style={{ height: 8 }} />
    </Screen>
  );
}
