import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/ui/chip';
import { AppText } from '@/components/ui/text';
import { SERVICE_CATEGORIES, type ServiceCategoryId } from '@/constants/services';
import { Palette } from '@/constants/theme';

type Props = {
  value: ServiceCategoryId[];
  onChange: (value: ServiceCategoryId[]) => void;
  error?: string | null;
};

export function TradePicker({ value, onChange, error }: Props) {
  const toggle = (id: ServiceCategoryId) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <View style={styles.wrap}>
      <View style={styles.chips} accessibilityRole="list">
        {SERVICE_CATEGORIES.map((c) => (
          <Chip key={c.id} label={c.trade} icon={c.icon} selected={value.includes(c.id)} onPress={() => toggle(c.id)} />
        ))}
      </View>
      {error ? (
        <AppText variant="caption" color={Palette.danger}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
