import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { getCategory, getSubtype, type ServiceCategoryId } from '@/constants/services';

type Props = {
  category: ServiceCategoryId;
  subtype?: string | null;
  size?: number;
};

/** Bloque de color del rubro con su ícono, como una chapa de señalización. */
export function ServiceIcon({ category, subtype, size = 44 }: Props) {
  const c = getCategory(category);
  const icon = getSubtype(category, subtype)?.icon ?? c.icon;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: c.color }]}>
      <MaterialCommunityIcons name={icon} size={size * 0.55} color="#FFFFFF" />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
});
