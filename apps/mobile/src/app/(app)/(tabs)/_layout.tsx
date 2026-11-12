import { NativeTabs } from 'expo-router/native-tabs';
import { useColors } from '@/theme';

/** Tabs. Inbox and Calendar tabs are added as those features ship. */
export default function TabsLayout() {
  const c = useColors();
  return (
    <NativeTabs
      backgroundColor={c.bg}
      indicatorColor={c.tilePeach}
      labelStyle={{ selected: { color: c.primaryStrong } }}
      tintColor={c.primary}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="pets">
        <NativeTabs.Trigger.Label>My Pets</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'pawprint', selected: 'pawprint.fill' }}
          md="pets"
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'gearshape', selected: 'gearshape.fill' }}
          md="settings"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
