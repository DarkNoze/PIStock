import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, colors, styles as ui } from '@/components/ui';
import { getDefaultPaymentType, setDefaultPaymentType } from '@/db/settings';
import { PAYMENT_TYPES, type PaymentType } from '@/lib/paymentTypes';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const [paymentType, setPaymentType] = useState<PaymentType | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getDefaultPaymentType(db).then(setPaymentType);
    }, [db]),
  );

  async function choose(type: PaymentType) {
    setPaymentType(type);
    await setDefaultPaymentType(db, type);
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <Card>
        <View>
          <Text style={ui.title}>Default payment type</Text>
          <Text style={ui.subtitle}>
            Each new sale starts with this payment type. You can change it during a sale; the next sale goes back to
            this default.
          </Text>
        </View>
        <View accessibilityRole="radiogroup">
          {PAYMENT_TYPES.map((type, index) => {
            const selected = type === paymentType;
            return (
              <View key={type}>
                {index > 0 && <View style={ui.separator} />}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => choose(type)}
                  style={({ pressed }) => [s.option, pressed && { opacity: 0.6 }]}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={24}
                    color={selected ? colors.primary : colors.muted}
                  />
                  <Text style={s.optionText}>{type}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </Card>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  optionText: { fontSize: 16, color: colors.text },
});
