import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Checkbox, colors, EmptyState, SearchBar, styles as ui } from '@/components/ui';
import { exportSalesCsv, searchCustomerSales, searchSales, type CustomerSaleSummary } from '@/db/sales';
import { useCurrentEvent } from '@/lib/currentEvent';
import { formatDateTime, formatPrice, formatQuantity, roundMoney } from '@/lib/format';
import { useFilteredQuery } from '@/lib/useFilteredQuery';

export default function SalesScreen() {
  const db = useSQLiteContext();
  const navigation = useNavigation();
  const router = useRouter();
  const { currentEvent } = useCurrentEvent();
  const [exporting, setExporting] = useState(false);
  // Show only the current event's sales unless unticked (or no event is selected).
  const [currentEventOnly, setCurrentEventOnly] = useState(true);
  const eventId = currentEventOnly && currentEvent ? currentEvent.ID : null;

  const query = useCallback((filter: string) => searchCustomerSales(db, filter, eventId), [db, eventId]);
  const { filter, setFilter, rows, loading, refresh } = useFilteredQuery<CustomerSaleSummary>(query);

  const exportRows = useCallback(async () => {
    if (rows.length === 0) {
      Alert.alert('Nothing to export', 'There are no sales matching the current filters.');
      return;
    }
    setExporting(true);
    try {
      // Export every item row of the sales currently listed.
      const ids = new Set(rows.map((r) => r.ID));
      const lines = (await searchSales(db, '', eventId)).filter((l) => ids.has(l.CustomerSaleId));
      await exportSalesCsv(lines);
    } catch (e) {
      Alert.alert('Export failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  }, [db, eventId, rows]);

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

  const totalItems = rows.reduce((sum, r) => sum + r.ItemCount, 0);
  const totalValue = rows.reduce((sum, r) => sum + r.TotalValue, 0);

  return (
    <View style={ui.screen}>
      <SearchBar value={filter} onChangeText={setFilter} placeholder="Filter by sale #, product code or description" />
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
          {rows.length} sale{rows.length === 1 ? '' : 's'} · {formatQuantity(roundMoney(totalItems))} items ·{' '}
          {formatPrice(totalValue)}
        </Text>
      )}
      <View style={s.header}>
        <Text style={[s.headerText, { flex: 1 }]}>Sale</Text>
        <Text style={[s.headerText, s.total, s.chevronSpace]}>Total</Text>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.ID)}
        ItemSeparatorComponent={() => <View style={ui.separator} />}
        refreshing={false}
        onRefresh={refresh}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? undefined : <EmptyState text={filter ? 'No sales match the filter.' : 'No sales recorded yet.'} />
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Shows the items in this sale"
            onPress={() => router.push({ pathname: '/sale-detail', params: { id: String(item.ID) } })}
            style={({ pressed }) => [ui.row, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.title}>
                Sale #{item.ID} · {formatDateTime(item.SaleDate)}
              </Text>
              <Text style={s.description} numberOfLines={1}>
                {item.EventName}
              </Text>
              <Text style={ui.subtitle} numberOfLines={1}>
                {formatQuantity(item.ItemCount)} item{item.ItemCount === 1 ? '' : 's'} · {item.PaymentType}
              </Text>
            </View>
            <Text style={[s.totalValue, s.total]}>{formatPrice(item.TotalValue)}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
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
  total: { minWidth: 80, textAlign: 'right' },
  totalValue: { fontSize: 17, fontWeight: '700', color: colors.text },
  description: { fontSize: 15, color: colors.text },
  // Lines the header up with the totals, which sit left of each row's chevron.
  chevronSpace: { marginRight: 30 },
});
