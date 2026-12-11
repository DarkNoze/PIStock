import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PaymentTypePicker } from '@/components/PaymentTypePicker';
import { Button, Card, colors, Field, styles as ui } from '@/components/ui';
import { AD_HOC_EVENT_ID } from '@/db/events';
import {
  addSaleLine,
  cancelCustomerSale,
  completeCustomerSale,
  getOpenCustomerSale,
  setCustomerSalePaymentType,
  listSaleLines,
  removeSaleLine,
  startCustomerSale,
  type CustomerSale,
  type SaleLine,
} from '@/db/sales';
import { getStockItem, type StockItem } from '@/db/stock';
import { getDefaultPaymentType } from '@/db/settings';
import { useCurrentEvent } from '@/lib/currentEvent';
import type { PaymentType } from '@/lib/paymentTypes';
import {
  CURRENCY_SYMBOL,
  formatPrice,
  formatQuantity,
  MAX_STOCK_CODE_LENGTH,
  parsePrice,
  parseQuantity,
  roundMoney,
} from '@/lib/format';

const BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'code93',
  'itf14',
  'codabar',
  'qr',
  'datamatrix',
];

type Message = { kind: 'success' | 'error'; text: string } | null;

function lineTotal(line: { PriceEach: number; Quantity: number }) {
  return roundMoney(line.PriceEach * line.Quantity);
}

export default function SellScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { currentEvent, refreshCurrentEvent } = useCurrentEvent();
  const [permission, requestPermission] = useCameraPermissions();

  // The customer sale being entered and its rows.
  const [sale, setSale] = useState<CustomerSale | null>(null);
  const [lines, setLines] = useState<SaleLine[]>([]);

  // The item currently being added.
  const [codeText, setCodeText] = useState('');
  const [item, setItem] = useState<StockItem | null>(null);
  const [qtyText, setQtyText] = useState('1');
  const [priceText, setPriceText] = useState('');

  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);

  // Prevents the camera firing the handler repeatedly for the same barcode.
  const scanLock = useRef(false);
  // Code the user chose to add to stock; re-checked when this screen regains focus.
  const pendingAddCode = useRef<string | null>(null);
  // Re-open the camera after adding an item if the last item was scanned.
  const usedCamera = useRef(false);

  const loadLines = useCallback(
    async (customerSaleId: number) => setLines(await listSaleLines(db, customerSaleId)),
    [db],
  );

  const lookup = useCallback(
    async (rawCode: string, promptIfMissing = true) => {
      const code = rawCode.trim();
      if (!code) return;
      setCodeText(code);
      setMessage(null);

      const found = await getStockItem(db, code);
      if (found) {
        setItem(found);
        setPriceText(found.Price.toFixed(2));
        setQtyText('1');
        return;
      }

      setItem(null);
      if (!promptIfMissing) return;
      Alert.alert('Unknown stock code', `"${code}" is not in the stock list. Would you like to add it?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Add item',
          onPress: () => {
            pendingAddCode.current = code;
            router.push({ pathname: '/stock-edit', params: { code, mode: 'new' } });
          },
        },
      ]);
    },
    [db, router],
  );

  useFocusEffect(
    useCallback(() => {
      // Resume a sale left open (e.g. the app was closed mid-sale).
      void getOpenCustomerSale(db).then((open) => {
        setSale(open);
        if (open) void loadLines(open.ID);
        else setLines([]);
      });

      const code = pendingAddCode.current;
      if (code) {
        pendingAddCode.current = null;
        void lookup(code, false);
      }
      // Turn the camera off when leaving the tab.
      return () => setScanning(false);
    }, [db, loadLines, lookup]),
  );

  function resetItem() {
    setItem(null);
    setCodeText('');
    setQtyText('1');
    setPriceText('');
  }

  async function beginSale(eventId: number) {
    setBusy(true);
    try {
      // Every new sale starts with the default payment type from Settings.
      const started = await startCustomerSale(db, eventId, await getDefaultPaymentType(db));
      setSale(started);
      setLines([]);
      resetItem();
      setMessage(null);
    } catch (e) {
      setMessage({ kind: 'error', text: `Could not start sale: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  function handleNewSale() {
    if (currentEvent) {
      void beginSale(currentEvent.ID);
      return;
    }
    Alert.alert('No current event', 'No event is selected. Which event is this sale for?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Choose event', onPress: () => router.navigate('/events') },
      { text: 'Ad-Hoc sale', onPress: () => void beginSale(AD_HOC_EVENT_ID) },
    ]);
  }

  async function startScanning() {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Camera permission needed', 'Allow camera access in Settings to scan barcodes.');
        return;
      }
    }
    scanLock.current = false;
    usedCamera.current = true;
    setMessage(null);
    setScanning(true);
  }

  function handleScan({ data }: { data: string }) {
    if (scanLock.current) return;
    scanLock.current = true;
    setScanning(false);
    void lookup(data);
  }

  function stepQuantity(delta: number) {
    const current = parseQuantity(qtyText) ?? 0;
    setQtyText(String(Math.max(1, Math.floor(current) + delta)));
  }

  async function handleAddItem() {
    if (!sale || !item) return;
    const quantity = parseQuantity(qtyText);
    const priceEach = parsePrice(priceText);
    if (quantity === null) {
      setMessage({ kind: 'error', text: 'Enter a quantity greater than zero.' });
      return;
    }
    if (priceEach === null) {
      setMessage({ kind: 'error', text: 'Enter a valid price.' });
      return;
    }

    setBusy(true);
    try {
      const merged = await addSaleLine(db, sale.ID, { stockCode: item.StockCode, priceEach, quantity });
      await loadLines(sale.ID);
      let text = `Added ${formatQuantity(quantity)} × ${item.StockDescription || item.StockCode}`;
      if (merged.previousPrice !== null) {
        text += ` (now ${formatQuantity(merged.quantity)} on one line`;
        if (merged.previousPrice !== priceEach) text += `, all at ${formatPrice(priceEach)} each`;
        text += ')';
      }
      setMessage({ kind: 'success', text });
      resetItem();
      if (usedCamera.current) {
        scanLock.current = false;
        setScanning(true);
      }
    } catch (e) {
      setMessage({ kind: 'error', text: `Could not add item: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  function confirmRemoveLine(line: SaleLine) {
    if (!sale) return;
    Alert.alert('Remove item?', `${formatQuantity(line.Quantity)} × ${line.StockDescription || line.StockCode}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await removeSaleLine(db, line.SaleId);
          await loadLines(sale.ID);
        },
      },
    ]);
  }

  async function handleChangePaymentType(paymentType: PaymentType) {
    if (!sale) return;
    setSale({ ...sale, PaymentType: paymentType });
    try {
      await setCustomerSalePaymentType(db, sale.ID, paymentType);
    } catch (e) {
      setMessage({ kind: 'error', text: `Could not change payment type: ${(e as Error).message}` });
    }
  }

  async function handleCompleteSale() {
    if (!sale || lines.length === 0) return;
    setBusy(true);
    try {
      const { itemCount, stockCodeCount } = await completeCustomerSale(db, sale.ID);
      await refreshCurrentEvent();
      setMessage({
        kind: 'success',
        text:
          `Sale #${sale.ID} completed: ${formatQuantity(itemCount)} item${itemCount === 1 ? '' : 's'} ` +
          `of ${stockCodeCount} different stock code${stockCodeCount === 1 ? '' : 's'}.`,
      });
      setSale(null);
      setLines([]);
      resetItem();
      setScanning(false);
    } catch (e) {
      setMessage({ kind: 'error', text: `Could not complete sale: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  function confirmCancelSale() {
    if (!sale) return;
    const discard = async () => {
      await cancelCustomerSale(db, sale.ID);
      setSale(null);
      setLines([]);
      resetItem();
      setScanning(false);
      setMessage(null);
    };
    if (lines.length === 0) {
      void discard();
      return;
    }
    Alert.alert('Cancel sale?', `Discard this sale and its ${lines.length} item${lines.length === 1 ? '' : 's'}?`, [
      { text: 'Keep sale', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => void discard() },
    ]);
  }

  const runningTotal = roundMoney(lines.reduce((sum, l) => sum + lineTotal(l), 0));
  const itemCount = Math.round(lines.reduce((sum, l) => sum + l.Quantity, 0) * 1000) / 1000;
  const quantity = parseQuantity(qtyText);
  const priceEach = parsePrice(priceText);
  const pendingTotal = item && quantity !== null && priceEach !== null ? roundMoney(quantity * priceEach) : null;

  return (
    <View style={ui.screen}>
      <ScrollView
        contentContainerStyle={ui.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Pressable onPress={() => router.navigate('/events')} style={s.eventBanner}>
          <Ionicons name="calendar-outline" size={18} color={colors.primary} />
          <Text style={s.eventText} numberOfLines={1}>
            {sale
              ? `Sale #${sale.ID} · ${sale.EventName}`
              : currentEvent
                ? `Current event: ${currentEvent.EventName}`
                : 'No current event selected'}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </Pressable>

        {!sale ? (
          <Button title="New Sale" icon="add-circle-outline" onPress={handleNewSale} busy={busy} />
        ) : (
          <>
            {scanning ? (
              <View style={s.cameraBox}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
                  onBarcodeScanned={handleScan}
                />
                <View style={s.cameraOverlay} pointerEvents="box-none">
                  <Text style={s.cameraHint}>Point the camera at a barcode</Text>
                  <Pressable
                    accessibilityLabel="Stop scanning"
                    onPress={() => {
                      usedCamera.current = false;
                      setScanning(false);
                    }}
                    style={s.cameraClose}
                  >
                    <Ionicons name="close" size={24} color="#fff" />
                  </Pressable>
                </View>
              </View>
            ) : (
              <Button title="Scan barcode" icon="camera-outline" onPress={startScanning} />
            )}

            <Card>
              <Field
                label="Stock code"
                value={codeText}
                onChangeText={(t) => {
                  setCodeText(t);
                  if (item) setItem(null);
                }}
                onSubmitEditing={() => lookup(codeText)}
                placeholder="Scan or type a stock code"
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="search"
                maxLength={MAX_STOCK_CODE_LENGTH}
              />
              {!item && (
                <Button
                  title="Look up"
                  variant="secondary"
                  icon="search"
                  onPress={() => lookup(codeText)}
                  disabled={!codeText.trim()}
                />
              )}
            </Card>

            {item && (
              <Card>
                <View>
                  <Text style={ui.title}>{item.StockDescription || '(no description)'}</Text>
                  <Text style={ui.subtitle}>
                    {item.StockCode} · list price {formatPrice(item.Price)}
                  </Text>
                </View>

                <View style={s.qtyRow}>
                  <Pressable accessibilityLabel="Decrease quantity" onPress={() => stepQuantity(-1)} style={s.stepper}>
                    <Ionicons name="remove" size={24} color={colors.primary} />
                  </Pressable>
                  <View style={{ flex: 1 }}>
                    <Field
                      label="Quantity"
                      value={qtyText}
                      onChangeText={setQtyText}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      style={{ textAlign: 'center', fontSize: 20 }}
                    />
                  </View>
                  <Pressable accessibilityLabel="Increase quantity" onPress={() => stepQuantity(1)} style={s.stepper}>
                    <Ionicons name="add" size={24} color={colors.primary} />
                  </Pressable>
                </View>

                <Field
                  label={`Price each (${CURRENCY_SYMBOL})`}
                  value={priceText}
                  onChangeText={setPriceText}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                />

                {pendingTotal !== null && (
                  <Text style={s.itemTotal}>
                    Item {formatPrice(pendingTotal)} · sub total would be {formatPrice(runningTotal + pendingTotal)}
                  </Text>
                )}

                <Button title="Add to sale" icon="add-circle-outline" onPress={handleAddItem} busy={busy} />
                <Button title="Cancel item" variant="secondary" onPress={resetItem} />
              </Card>
            )}

            <Card>
              <Text style={ui.title}>Items in this sale</Text>
              {lines.length === 0 ? (
                <Text style={ui.subtitle}>No items yet. Scan or enter a stock code to add one.</Text>
              ) : (
                lines.map((line) => (
                  <View key={line.SaleId} style={s.line}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.lineTitle} numberOfLines={1}>
                        {line.StockDescription || line.StockCode}
                      </Text>
                      <Text style={ui.subtitle}>
                        {line.StockCode} · {formatQuantity(line.Quantity)} × {formatPrice(line.PriceEach)}
                      </Text>
                    </View>
                    <Text style={s.lineTitle}>{formatPrice(lineTotal(line))}</Text>
                    <Pressable
                      accessibilityLabel={`Remove ${line.StockCode}`}
                      onPress={() => confirmRemoveLine(line)}
                      hitSlop={10}
                    >
                      <Ionicons name="close-circle-outline" size={22} color={colors.danger} />
                    </Pressable>
                  </View>
                ))
              )}
              <Button title="Cancel sale" variant="secondary" icon="close-outline" onPress={confirmCancelSale} />
            </Card>
          </>
        )}

        {message && (
          <Text style={[s.message, { color: message.kind === 'success' ? colors.success : colors.danger }]}>
            {message.text}
          </Text>
        )}
      </ScrollView>

      {sale && (
        <View style={s.footer}>
          <View style={s.paymentRow}>
            <Text style={ui.subtitle}>Payment</Text>
            <View style={{ flex: 1 }}>
              <PaymentTypePicker value={sale.PaymentType} onChange={handleChangePaymentType} disabled={busy} />
            </View>
          </View>
          <View style={s.totalRow}>
            <View style={{ flex: 1 }}>
              <Text style={ui.subtitle}>
                Sub Total · {formatQuantity(itemCount)} item{itemCount === 1 ? '' : 's'}
              </Text>
              <Text style={s.footerTotal}>{formatPrice(runningTotal)}</Text>
            </View>
            <Button
              title="Complete Sale"
              icon="checkmark-done-outline"
              onPress={handleCompleteSale}
              disabled={lines.length === 0}
              busy={busy}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  eventBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#E3EEFB',
  },
  eventText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  cameraBox: { height: 260, borderRadius: 10, overflow: 'hidden', backgroundColor: '#000' },
  cameraOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end', padding: 12 },
  cameraHint: { color: '#fff', textAlign: 'center', fontWeight: '600', textShadowColor: '#000', textShadowRadius: 4 },
  cameraClose: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
    padding: 6,
  },
  qtyRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  stepper: {
    width: 48,
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTotal: { fontSize: 15, fontWeight: '600', textAlign: 'right', color: colors.text },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  message: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  footer: {
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  paymentRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerTotal: { fontSize: 24, fontWeight: '800', color: colors.text },
});
