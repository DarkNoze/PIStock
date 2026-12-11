import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';

import { StockImportCard } from '@/components/StockImportCard';
import { Button, Card, colors, styles as ui } from '@/components/ui';
import { exportSalesCsv, searchSales } from '@/db/sales';

export default function DataScreen() {
  const db = useSQLiteContext();
  const [exporting, setExporting] = useState(false);

  async function exportAll() {
    setExporting(true);
    try {
      const rows = await searchSales(db, '');
      if (rows.length === 0) {
        Alert.alert('Nothing to export', 'No sales have been recorded yet.');
        return;
      }
      await exportSalesCsv(rows);
    } catch (e) {
      Alert.alert('Export failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <StockImportCard />

      <Card>
        <Text style={ui.title}>Export sales</Text>
        <Text style={s.body}>
          Exports every row of every completed sale as a CSV file (SaleId, CustomerSaleId, EventId, EventName,
          PaymentType, StockCode, StockDescription, SaleDate, PriceEach, Quantity, LineTotal) and opens the share sheet so you can save, email or upload it. To export a filtered list, use
          the share button on the Sales tab.
        </Text>
        <Button title="Export all sales" icon="share-outline" onPress={exportAll} busy={exporting} />
      </Card>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  body: { fontSize: 14, color: colors.text, lineHeight: 20 },
});
