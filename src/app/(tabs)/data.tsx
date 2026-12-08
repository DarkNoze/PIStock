import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Card, colors, styles as ui } from '@/components/ui';
import { exportSalesCsv, searchSales } from '@/db/sales';
import { importStockRows } from '@/db/stock';
import { parseStockCsv } from '@/lib/csv';

const MAX_ERRORS_SHOWN = 25;

interface ImportSummary {
  fileName: string;
  inserted: number;
  updated: number;
  errors: { line: number; message: string }[];
}

export default function DataScreen() {
  const db = useSQLiteContext();
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  async function importCsv() {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;
    const asset = picked.assets[0];

    setImporting(true);
    setSummary(null);
    try {
      const text = await new File(asset.uri).text();
      const { rows, errors } = parseStockCsv(text);
      if (rows.length === 0) {
        setSummary({ fileName: asset.name, inserted: 0, updated: 0, errors });
        Alert.alert('Nothing imported', 'No valid stock rows were found in the file.');
        return;
      }
      const { inserted, updated } = await importStockRows(db, rows);
      setSummary({ fileName: asset.name, inserted, updated, errors });
    } catch (e) {
      Alert.alert('Import failed', (e as Error).message);
    } finally {
      setImporting(false);
    }
  }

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
      <Card>
        <Text style={ui.title}>Import stock from CSV</Text>
        <Text style={s.body}>
          Three columns: StockCode, StockDescription, Price. A header row is optional. Existing stock codes are
          updated; new codes are added.
        </Text>
        <Text style={s.code}>{'StockCode,StockDescription,Price\nABC123,"Widget, large",4.99'}</Text>
        <Button title="Choose CSV file" icon="document-text-outline" onPress={importCsv} busy={importing} />

        {summary && (
          <View style={s.summary}>
            <Text style={ui.title}>{summary.fileName}</Text>
            <Text style={[s.body, { color: colors.success }]}>
              {summary.inserted} added · {summary.updated} updated
            </Text>
            {summary.errors.length > 0 && (
              <>
                <Text style={[s.body, { color: colors.danger }]}>
                  {summary.errors.length} row{summary.errors.length === 1 ? '' : 's'} skipped:
                </Text>
                {summary.errors.slice(0, MAX_ERRORS_SHOWN).map((e) => (
                  <Text key={e.line} style={ui.error}>
                    Line {e.line}: {e.message}
                  </Text>
                ))}
                {summary.errors.length > MAX_ERRORS_SHOWN && (
                  <Text style={ui.subtitle}>…and {summary.errors.length - MAX_ERRORS_SHOWN} more</Text>
                )}
              </>
            )}
          </View>
        )}
      </Card>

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
  code: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: 13,
    backgroundColor: '#ECEEF1',
    padding: 10,
    borderRadius: 6,
    color: colors.text,
  },
  summary: { gap: 4, paddingTop: 4 },
});
