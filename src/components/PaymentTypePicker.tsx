import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { colors } from '@/components/ui';
import { PAYMENT_TYPES, type PaymentType } from '@/lib/paymentTypes';

/** A row of selectable payment type chips. */
export function PaymentTypePicker({
  value,
  onChange,
  disabled,
}: {
  value: PaymentType;
  onChange: (value: PaymentType) => void;
  disabled?: boolean;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={s.row}
      accessibilityRole="radiogroup"
      accessibilityLabel="Payment type"
    >
      {PAYMENT_TYPES.map((type) => {
        const selected = type === value;
        return (
          <Pressable
            key={type}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            onPress={() => onChange(type)}
            disabled={disabled}
            style={[s.chip, selected && s.chipSelected]}
          >
            <Text style={[s.chipText, selected && s.chipTextSelected]}>{type}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  row: { gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.card,
  },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  chipTextSelected: { color: '#FFFFFF' },
});
