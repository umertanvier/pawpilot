import { X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { radius, useColors } from '@/theme';
import { Button } from './button';
import { Text } from './text';
import { TextField } from './text-field';

export function TagField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  const c = useColors();
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !value.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...value, v]);
    setDraft('');
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <TextField
            label={label}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={add}
            returnKeyType="done"
            placeholder={placeholder}
            blurOnSubmit={false}
          />
        </View>
        <Button title="Add" variant="secondary" onPress={add} />
      </View>
      {value.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {value.map((t) => (
            <Pressable
              key={t}
              onPress={() => onChange(value.filter((x) => x !== t))}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${t}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                minHeight: 36,
                paddingHorizontal: 12,
                borderRadius: radius.pill,
                backgroundColor: c.tilePeach,
              }}
            >
              <Text variant="bodySm" weight="medium">
                {t}
              </Text>
              <X size={14} color={c.text} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
