import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, EmptyState, styles as ui } from '@/components/ui';
import { getCustomerSale, listSaleLines, removeSaleLine, type CustomerSale, type SaleLine } from '@/db/sales';
import { useCurrentEvent } from '@/lib/currentEvent';
import { formatDateTime, formatPrice, formatQuantity, roundMoney } from '@/lib/format';

export default function SaleDetailScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { refreshCurrentEvent } = useCurrentEvent();
  const params = useLocalSearchParams<{ id?: string }>();
  const saleId = Number(params.id);

  const [sale, setSale] = useState<CustomerSale | null>(null);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [found, rows] = await Promise.all([getCustomerSale(db, saleId), listSaleLines(db, saleId)]);
    setSale(found);
    setLines(rows);
    setLoading(false);
  }, [db, saleId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function confirmDelete(line: SaleLine) {
    const last = lines.length === 1;
    Alert.alert(
      'Remove item from sale?',
      `${formatQuantity(line.Quantity)} × ${line.StockCode} (${formatPrice(roundMoney(line.PriceEach * line.Quantity))}). ` +
        (last
          ? 'This is the only item, so the whole sale will be deleted.'
          : 'The sale and event totals will be reduced.'),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeSaleLine(db, line.SaleId);
              await refreshCurrentEvent();
              if (last) router.back();
              else await load();
            } catch (e) {
              Alert.alert('Remove failed', (e as Error).message);
            }
          },
        },
      ],
    );
  }

  const title = Number.isFinite(saleId) ? `Sale #${saleId}` : 'Sale';

  if (loading) {
    return (
      <View style={ui.screen}>
        <Stack.Screen options={{ title }} />
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  if (!sale) {
    return (
      <View style={ui.screen}>
        <Stack.Screen options={{ title }} />
        <EmptyState text="This sale no longer exists." />
      </View>
    );
  }

  const itemCount = lines.reduce((sum, l) => sum + l.Quantity, 0);

  return (
    <SafeAreaView style={ui.screen} edges={['bottom']}>
      <Stack.Screen options={{ title }} />
      <View style={s.saleHeader}>
        <Text style={s.eventName} numberOfLines={2}>
          {sale.EventName}
        </Text>
        <Text style={s.headerLine}>{formatDateTime(sale.SaleDate)}</Text>
        <Text style={ui.subtitle}>
          Sale #{sale.ID} · {sale.PaymentType}
          {sale.Completed ? '' : ' · in progress'}
        </Text>
      </View>
      <View style={s.columns}>
        <Text style={[s.columnText, { flex: 1 }]}>Item</Text>
        <Text style={[s.columnText, s.amount]}>Total</Text>
      </View>
      <FlatList
        style={{ flex: 1 }}
        data={lines}
        keyExtractor={(l) => String(l.SaleId)}
        ItemSeparatorComponent={() => <View style={ui.separator} />}
        ListEmptyComponent={<EmptyState text="This sale has no items." />}
        ListFooterComponent={
          lines.length > 0 ? <Text style={s.hint}>Long-press an item to remove it from the sale.</Text> : undefined
        }
        renderItem={({ item }) => (
          <Pressable
            onLongPress={sale.Completed ? () => confirmDelete(item) : undefined}
            style={({ pressed }) => [ui.row, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.title} numberOfLines={2}>
                {item.StockDescription ?? '(unknown item)'}
              </Text>
              <Text style={ui.subtitle}>
                {item.StockCode} · {formatQuantity(item.Quantity)} × {formatPrice(item.PriceEach)}
              </Text>
            </View>
            <Text style={[s.lineTotal, s.amount]}>{formatPrice(roundMoney(item.PriceEach * item.Quantity))}</Text>
          </Pressable>
        )}
      />
      <View style={s.footer}>
        <View style={{ flex: 1 }}>
          <Text style={s.totalLabel}>Total</Text>
          <Text style={ui.subtitle}>
            {formatQuantity(roundMoney(itemCount))} item{itemCount === 1 ? '' : 's'}
          </Text>
        </View>
        <Text style={s.totalValue}>{formatPrice(sale.TotalValue)}</Text>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  saleHeader: {
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  eventName: { fontSize: 18, fontWeight: '700', color: colors.text },
  headerLine: { fontSize: 15, color: colors.text },
  columns: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 6, backgroundColor: '#E8EBF0' },
  columnText: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  amount: { minWidth: 80, textAlign: 'right' },
  lineTotal: { fontSize: 16, fontWeight: '600', color: colors.text },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 13, padding: 16 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  totalLabel: { fontSize: 18, fontWeight: '700', color: colors.text },
  totalValue: { fontSize: 22, fontWeight: '700', color: colors.text },
});
