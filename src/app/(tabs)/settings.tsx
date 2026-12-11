import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CategoryPicker } from '@/components/CategoryPicker';
import { StockImportCard } from '@/components/StockImportCard';
import { Button, Card, colors, styles as ui } from '@/components/ui';
import {
  countSalesBefore,
  deleteSalesBefore,
  resetDatabase,
  SALES_AGE_LABELS,
  salesCutoff,
  type SalesAge,
} from '@/db/maintenance';
import {
  getDefaultPaymentType,
  getDefaultStockCategoryId,
  setDefaultPaymentType,
  setDefaultStockCategoryId,
} from '@/db/settings';
import { useCurrentEvent } from '@/lib/currentEvent';
import { PAYMENT_TYPES, type PaymentType } from '@/lib/paymentTypes';

/** The app version from app.json ("expo.version"). */
const APP_VERSION = Constants.expoConfig?.version ?? 'unknown';

const NOT_RECOVERABLE ='This cannot be undone: deleted records are not recoverable.';

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const { refreshCurrentEvent } = useCurrentEvent();
  const [paymentType, setPaymentType] = useState<PaymentType | null>(null);
  const [defaultCategoryId, setDefaultCategoryId] = useState<number | null>(null);
  const [busy, setBusy] = useState<SalesAge | 'reset' | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getDefaultPaymentType(db).then(setPaymentType);
      void getDefaultStockCategoryId(db).then(setDefaultCategoryId);
    }, [db]),
  );

  async function choose(type: PaymentType) {
    setPaymentType(type);
    await setDefaultPaymentType(db, type);
  }

  async function chooseCategory(categoryId: number) {
    setDefaultCategoryId(categoryId);
    await setDefaultStockCategoryId(db, categoryId);
  }

  async function confirmDeleteSales(age: SalesAge) {
    const cutoff = salesCutoff(age);
    const { sales, rows } = await countSalesBefore(db, cutoff);
    const which = age === 'all' ? 'completed sales' : `sales ${SALES_AGE_LABELS[age]}`;
    if (sales === 0) {
      Alert.alert('Nothing to delete', `There are no ${which}.`);
      return;
    }
    Alert.alert(
      'Permanently delete sales?',
      `This will delete ${plural(sales, 'sale')} (${plural(rows, 'item row')}): ${which}` +
        `${cutoff ? `, completed before ${cutoff.slice(0, 16)}` : ''}. ` +
        `Event totals will be reduced to match.\n\n${NOT_RECOVERABLE}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusy(age);
            try {
              await deleteSalesBefore(db, cutoff);
              await refreshCurrentEvent();
              Alert.alert('Sales deleted', `${plural(sales, 'sale')} deleted.`);
            } catch (e) {
              Alert.alert('Delete failed', (e as Error).message);
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  }

  function confirmReset() {
    const reset = async () => {
      setBusy('reset');
      try {
        await resetDatabase(db);
        await refreshCurrentEvent();
        setPaymentType(await getDefaultPaymentType(db));
        setDefaultCategoryId(await getDefaultStockCategoryId(db));
        Alert.alert('Database cleared', 'The app is back to its initial state.');
      } catch (e) {
        Alert.alert('Clear failed', (e as Error).message);
      } finally {
        setBusy(null);
      }
    };
    Alert.alert(
      'Clear the entire database?',
      'This deletes ALL stock items, events, sales and settings, including any sale in progress. ' +
        `Only the Ad-Hoc sale event and the Uncategorised stock category will remain, and the default payment type will be Cash.\n\n${NOT_RECOVERABLE}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Are you sure?', `Everything will be permanently deleted. ${NOT_RECOVERABLE}`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Clear everything', style: 'destructive', onPress: () => void reset() },
            ]),
        },
      ],
    );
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

      <Card>
        <View>
          <Text style={ui.title}>Stock categories</Text>
          <Text style={ui.subtitle}>
            New stock items are put in the default category, unless you choose another (or the import file gives one).
          </Text>
        </View>
        <CategoryPicker
          label="Default stock category"
          value={defaultCategoryId}
          onChange={(c) => void chooseCategory(c.ID)}
        />
        <Button
          title="Manage stock categories"
          variant="secondary"
          icon="pricetags-outline"
          onPress={() => router.push('/categories')}
        />
      </Card>

      <StockImportCard />

      <Card>
        <View>
          <Text style={ui.title}>Remove old sales</Text>
          <Text style={ui.subtitle}>
            Permanently deletes completed sales by the date they were completed, and reduces event totals to match. A
            sale in progress is never removed. You will be asked to confirm first.
          </Text>
        </View>
        <Button title="Sales over 1 week old" variant="secondary" icon="trash-outline" onPress={() => confirmDeleteSales('week')} busy={busy === 'week'} disabled={busy !== null} />
        <Button title="Sales over 1 month old" variant="secondary" icon="trash-outline" onPress={() => confirmDeleteSales('month')} busy={busy === 'month'} disabled={busy !== null} />
        <Button title="Sales over 1 year old" variant="secondary" icon="trash-outline" onPress={() => confirmDeleteSales('year')} busy={busy === 'year'} disabled={busy !== null} />
        <Button title="All sales" variant="danger" icon="trash-outline" onPress={() => confirmDeleteSales('all')} busy={busy === 'all'} disabled={busy !== null} />
      </Card>

      <Card>
        <View>
          <Text style={ui.title}>Clear database</Text>
          <Text style={ui.subtitle}>
            Returns the app to its initial state: deletes all stock items, events, sales and settings. Only the Ad-Hoc
            sale event and the Uncategorised stock category remain, and the default payment type is reset to Cash.
          </Text>
        </View>
        <Button title="Clear database" variant="danger" icon="nuclear-outline" onPress={confirmReset} busy={busy === 'reset'} disabled={busy !== null} />
      </Card>

      <Card>
        <Text style={ui.title}>About</Text>
        <Button title="Terms and Conditions" variant="secondary" icon="document-text-outline" onPress={() => router.push('/terms')} />
        <Text style={[ui.subtitle, s.version]}>Version {APP_VERSION}</Text>
      </Card>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  optionText: { fontSize: 16, color: colors.text },
  version: { textAlign: 'center' },
});
