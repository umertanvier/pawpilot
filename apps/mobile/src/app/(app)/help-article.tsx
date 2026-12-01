import { helpArticle } from '@pawpilot/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';

/** One help center article (the same text as the website's /help pages). */
export default function HelpArticleScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const a = helpArticle(slug ?? '');
  if (!a)
    return (
      <Screen edges="none">
        <Text tone="muted">That article isn’t available.</Text>
      </Screen>
    );
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: a.title }} />
      <Text tone="muted">{a.summary}</Text>
      {a.sections.map((s) => (
        <Card key={s.heading}>
          <Text variant="h3" accessibilityRole="header">
            {s.heading}
          </Text>
          <Text>{s.body}</Text>
        </Card>
      ))}
    </Screen>
  );
}
