import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text } from 'react-native';

import { CategoryPicker } from '@/components/CategoryPicker';
import { Button, Card, Field, styles as ui } from '@/components/ui';
import { getDefaultStockCategoryId } from '@/db/settings';
import {
  countSalesForStock,
  deleteStockItem,
  getStockItem,
  insertStockItem,
  updateStockItem,
} from '@/db/stock';
import {
  CURRENCY_SYMBOL,
  MAX_DESCRIPTION_LENGTH,
  MAX_STOCK_CODE_LENGTH,
  parsePrice,
} from '@/lib/format';

export default function StockEditScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; mode?: 'new' | 'edit' }>();
  const isNew = params.mode !== 'edit';

  const [code, setCode] = useState(params.code ?? '');
  const [description, setDescription] = useState('');
  const [priceText, setPriceText] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);

  // New items start in the default category from Settings.
  useEffect(() => {
    if (!isNew) return;
    let cancelled = false;
    void getDefaultStockCategoryId(db).then((id) => !cancelled && setCategoryId((current) => current ?? id));
    return () => {
      cancelled = true;
    };
  }, [db, isNew]);

  useEffect(() => {
    if (isNew || !params.code) return;
    let cancelled = false;
    getStockItem(db, params.code).then((item) => {
      if (cancelled) return;
      if (item) {
        setDescription(item.StockDescription);
        setPriceText(item.Price.toFixed(2));
        setCategoryId(item.CategoryId);
      } else {
        setError('This stock item no longer exists.');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [db, isNew, params.code]);

  async function save() {
    const stockCode = code.trim();
    const stockDescription = description.trim();
    const price = parsePrice(priceText);

    if (!stockCode) return setError('Stock code is required.');
    if (stockCode.length > MAX_STOCK_CODE_LENGTH)
      return setError(`Stock code must be ${MAX_STOCK_CODE_LENGTH} characters or fewer.`);
    if (!stockDescription) return setError('Description is required.');
    if (stockDescription.length > MAX_DESCRIPTION_LENGTH)
      return setError(`Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`);
    if (price === null) return setError('Enter a valid price, e.g. 4.99');

    setSaving(true);
    setError(null);
    try {
      const item = { StockCode: stockCode, StockDescription: stockDescription, Price: price, CategoryId: categoryId };
      if (isNew) {
        if (await getStockItem(db, stockCode)) {
          setError(`Stock code "${stockCode}" already exists.`);
          return;
        }
        await insertStockItem(db, item);
      } else {
        await updateStockItem(db, item);
      }
      router.back();
    } catch (e) {
      setError(`Could not save: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    const stockCode = code.trim();
    const sales = await countSalesForStock(db, stockCode);
    if (sales > 0) {
      Alert.alert(
        'Cannot delete',
        `"${stockCode}" has ${sales} recorded sale${sales === 1 ? '' : 's'} and cannot be deleted.`,
      );
      return;
    }
    Alert.alert('Delete stock item?', `Delete "${stockCode}" permanently?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteStockItem(db, stockCode);
          router.back();
        },
      },
    ]);
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'Add stock item' : 'Edit stock item' }} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <Card>
          <Field
            label="Stock code"
            value={code}
            onChangeText={setCode}
            editable={isNew}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={MAX_STOCK_CODE_LENGTH}
            autoFocus={isNew && !params.code}
          />
          <Field
            label="Description"
            value={description}
            onChangeText={setDescription}
            maxLength={MAX_DESCRIPTION_LENGTH}
            autoFocus={isNew && !!params.code}
            multiline
          />
          <CategoryPicker label="Category" value={categoryId} onChange={(c) => setCategoryId(c.ID)} />
          <Field
            label={`Price (${CURRENCY_SYMBOL})`}
            value={priceText}
            onChangeText={setPriceText}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          {error && <Text style={ui.error}>{error}</Text>}
          <Button title={isNew ? 'Add item' : 'Save changes'} icon="save-outline" onPress={save} busy={saving} />
          {!isNew && <Button title="Delete item" variant="danger" icon="trash-outline" onPress={confirmDelete} />}
        </Card>
      )}
    </ScrollView>
  );
}
