import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Checkbox, colors, EmptyState, SearchBar, styles as ui } from '@/components/ui';
import { exportSalesCsv, removeSaleLine, searchSales, type SaleRow } from '@/db/sales';
import { useCurrentEvent } from '@/lib/currentEvent';
import { formatDateTime, formatPrice, formatQuantity, roundMoney } from '@/lib/format';
import { useFilteredQuery } from '@/lib/useFilteredQuery';

export default function SalesScreen() {
  const db = useSQLiteContext();
  const navigation = useNavigation();
  const { currentEvent } = useCurrentEvent();
  const [exporting, setExporting] = useState(false);
  // Show only the current event's sales unless unticked (or no event is selected).
  const [currentEventOnly, setCurrentEventOnly] = useState(true);
  const eventId = currentEventOnly && currentEvent ? currentEvent.ID : null;

  const query = useCallback((filter: string) => searchSales(db, filter, eventId), [db, eventId]);
  const { filter, setFilter, rows, loading, refresh } = useFilteredQuery<SaleRow>(query);

  const exportRows = useCallback(async () => {
    if (rows.length === 0) {
      Alert.alert('Nothing to export', 'There are no sales matching the current filters.');
      return;
    }
    setExporting(true);
    try {
      await exportSalesCsv(rows);
    } catch (e) {
      Alert.alert('Export failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  }, [rows]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        exporting ? (
          <ActivityIndicator style={{ marginRight: 16 }} />
        ) : (
          <Pressable accessibilityLabel="Export sales to CSV" onPress={exportRows} hitSlop={12} style={{ marginRight: 16 }}>
            <Ionicons name="share-outline" size={26} color={colors.primary} />
          </Pressable>
        ),
    });
  }, [navigation, exportRows, exporting]);

  function confirmDelete(sale: SaleRow) {
    Alert.alert(
      'Delete sale row?',
      `${formatQuantity(sale.Quantity)} × ${sale.StockCode} from sale #${sale.CustomerSaleId} (${sale.EventName}). The sale and event totals will be reduced.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await removeSaleLine(db, sale.SaleId);
            await refresh();
          },
        },
      ],
    );
  }

  const totalQty = rows.reduce((sum, r) => sum + r.Quantity, 0);
  const totalValue = rows.reduce((sum, r) => sum + r.PriceEach * r.Quantity, 0);

  return (
    <View style={ui.screen}>
      <SearchBar value={filter} onChangeText={setFilter} placeholder="Filter by product code or description" />
      <View style={s.eventFilter}>
        <Checkbox
          label="Current Event"
          checked={currentEventOnly && !!currentEvent}
          onChange={setCurrentEventOnly}
          disabled={!currentEvent}
        />
        <Text style={[ui.subtitle, { flex: 1 }]} numberOfLines={1}>
          {!currentEvent ? 'No event selected: showing all events' : eventId !== null ? currentEvent.EventName : 'Showing all events'}
        </Text>
      </View>
      {rows.length > 0 && (
        <Text style={s.summary}>
          {rows.length} row{rows.length === 1 ? '' : 's'} · {formatQuantity(roundMoney(totalQty))} items ·{' '}
          {formatPrice(totalValue)}
        </Text>
      )}
      <View style={s.header}>
        <Text style={[s.headerText, { flex: 1 }]}>Stock code / description</Text>
        <Text style={[s.headerText, s.qty]}>Qty</Text>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.SaleId)}
        ItemSeparatorComponent={() => <View style={ui.separator} />}
        refreshing={false}
        onRefresh={refresh}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? undefined : <EmptyState text={filter ? 'No sales match the filter.' : 'No sales recorded yet.'} />
        }
        renderItem={({ item }) => (
          <Pressable
            onLongPress={() => confirmDelete(item)}
            style={({ pressed }) => [ui.row, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.title}>{item.StockCode}</Text>
              <Text style={s.description} numberOfLines={2}>
                {item.StockDescription ?? '(unknown item)'}
              </Text>
              <Text style={ui.subtitle}>
                {formatDateTime(item.SaleDate)} · {formatPrice(item.PriceEach)} each
              </Text>
              <Text style={ui.subtitle} numberOfLines={1}>
                Sale #{item.CustomerSaleId} · {item.PaymentType} · {item.EventName}
              </Text>
            </View>
            <Text style={[s.qtyValue, s.qty]}>{formatQuantity(item.Quantity)}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  eventFilter: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 8 },
  summary: { marginHorizontal: 16, marginBottom: 8, color: colors.muted, fontSize: 13 },
  header: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: '#E8EBF0',
  },
  headerText: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  qty: { width: 64, textAlign: 'right' },
  qtyValue: { fontSize: 20, fontWeight: '700', color: colors.text },
  description: { fontSize: 15, color: colors.text },
});
