import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Card, colors, Field, styles as ui } from '@/components/ui';
import { recordSale } from '@/db/sales';
import { getStockItem, type StockItem } from '@/db/stock';
import {
  CURRENCY_SYMBOL,
  formatPrice,
  formatQuantity,
  MAX_STOCK_CODE_LENGTH,
  parsePrice,
  parseQuantity,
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

export default function SellScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();

  const [codeText, setCodeText] = useState('');
  const [item, setItem] = useState<StockItem | null>(null);
  const [qtyText, setQtyText] = useState('1');
  const [priceText, setPriceText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [saving, setSaving] = useState(false);

  // Prevents the camera firing the handler repeatedly for the same barcode.
  const scanLock = useRef(false);
  // Code the user chose to add; re-checked when this screen regains focus.
  const pendingAddCode = useRef<string | null>(null);
  // Re-open the camera after a sale if the last item was scanned.
  const usedCamera = useRef(false);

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
      const code = pendingAddCode.current;
      if (code) {
        pendingAddCode.current = null;
        void lookup(code, false);
      }
      // Turn the camera off when leaving the tab.
      return () => setScanning(false);
    }, [lookup]),
  );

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

  function clear() {
    setItem(null);
    setCodeText('');
    setQtyText('1');
    setPriceText('');
  }

  function stepQuantity(delta: number) {
    const current = parseQuantity(qtyText) ?? 0;
    const next = Math.max(1, Math.floor(current) + delta);
    setQtyText(String(next));
  }

  async function handleRecordSale() {
    if (!item) return;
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

    setSaving(true);
    try {
      await recordSale(db, { stockCode: item.StockCode, priceEach, quantity });
      setMessage({
        kind: 'success',
        text: `Recorded ${formatQuantity(quantity)} × ${item.StockDescription || item.StockCode} at ${formatPrice(
          priceEach,
        )} = ${formatPrice(priceEach * quantity)}`,
      });
      clear();
      if (usedCamera.current) {
        scanLock.current = false;
        setScanning(true);
      }
    } catch (e) {
      setMessage({ kind: 'error', text: `Could not record sale: ${(e as Error).message}` });
    } finally {
      setSaving(false);
    }
  }

  const quantity = parseQuantity(qtyText);
  const priceEach = parsePrice(priceText);

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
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

          {quantity !== null && priceEach !== null && (
            <Text style={s.total}>Total {formatPrice(quantity * priceEach)}</Text>
          )}

          <Button title="Record sale" icon="checkmark-circle-outline" onPress={handleRecordSale} busy={saving} />
          <Button title="Cancel" variant="secondary" onPress={clear} />
        </Card>
      )}

      {message && (
        <Text style={[s.message, { color: message.kind === 'success' ? colors.success : colors.danger }]}>
          {message.text}
        </Text>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  cameraBox: { height: 280, borderRadius: 10, overflow: 'hidden', backgroundColor: '#000' },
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
  total: { fontSize: 18, fontWeight: '700', textAlign: 'right', color: colors.text },
  message: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
});
