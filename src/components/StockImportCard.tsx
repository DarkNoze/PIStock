import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';

import { Button, Card, colors, styles as ui } from '@/components/ui';
import { importStockRows } from '@/db/stock';
import { parseStockCsv, STOCK_CSV_COLUMNS } from '@/lib/csv';

const MAX_ERRORS_SHOWN = 25;
const MAX_CATEGORIES_SHOWN = 10;

interface ImportSummary {
  fileName: string;
  inserted: number;
  updated: number;
  createdCategories: string[];
  errors: { line: number; message: string }[];
}

/** Lets the user pick a stock CSV file on the device and imports it into StockItems. */
export function StockImportCard({ onImported }: { onImported?: () => void }) {
  const db = useSQLiteContext();
  const [importing, setImporting] = useState(false);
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
        setSummary({ fileName: asset.name, inserted: 0, updated: 0, createdCategories: [], errors });
        Alert.alert('Nothing imported', 'No valid stock rows were found in the file.');
        return;
      }
      const { inserted, updated, createdCategories } = await importStockRows(db, rows);
      setSummary({ fileName: asset.name, inserted, updated, createdCategories, errors });
      onImported?.();
    } catch (e) {
      Alert.alert('Import failed', (e as Error).message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card>
      <Text style={ui.title}>Import stock from CSV</Text>
      <Text style={s.body}>
        Four columns: {STOCK_CSV_COLUMNS.join(', ')}. A header row is optional. Existing stock codes are updated; new
        codes are added. Categories that don&apos;t exist yet are created. If the category is blank, new items get the
        default category and existing items keep theirs.
      </Text>
      <Text style={s.code}>
        {`${STOCK_CSV_COLUMNS.join(',')}\nABC123,Mugs,"Mug, large",4.99`}
      </Text>
      <Button title="Choose CSV file" icon="document-text-outline" onPress={importCsv} busy={importing} />

      {summary && (
        <View style={s.summary}>
          <Text style={ui.title}>{summary.fileName}</Text>
          <Text style={[s.body, { color: colors.success }]}>
            {summary.inserted} added · {summary.updated} updated
          </Text>
          {summary.createdCategories.length > 0 && (
            <Text style={s.body}>
              {summary.createdCategories.length} new categor{summary.createdCategories.length === 1 ? 'y' : 'ies'}:{' '}
              {summary.createdCategories.slice(0, MAX_CATEGORIES_SHOWN).join(', ')}
              {summary.createdCategories.length > MAX_CATEGORIES_SHOWN ? '…' : ''}
            </Text>
          )}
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
