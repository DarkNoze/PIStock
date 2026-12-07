# PIStock

PIStock is a React Native (Expo) app that records sales by scanning product barcodes. Stock items and sales are stored in an on-device SQLite database.

## Features

- **Sell**: scan a barcode with the camera, or type a stock code. The app looks up the code in the stock table. If the code is found, you enter a quantity (the price defaults to the stock price and can be changed) and record the sale. If the code is not found, the app offers to add it as a new stock item and then returns you to the sale.
- **Stock**: lists every stock item, filtered by stock code or description. Tap an item to update its description or price, or to delete it (only items with no sales can be deleted). Use **+** to add an item.
- **Sales**: lists sales (newest first) with stock code, description and quantity, filtered by product code or description. The share button exports the filtered list to CSV. Long-press a sale to delete it.
- **Data**: imports stock from a CSV file and exports all sales to CSV.

## Prerequisites

- Node.js and npm
- To try the app quickly: the **Expo Go** app on an Android or iOS phone
- For a standalone build: Android Studio (Android) or macOS with Xcode (iOS), or an [EAS Build](https://docs.expo.dev/build/introduction/) account

## Getting started

Install the dependencies from the repository directory:

```sh
npm install
```

Start the development server:

```sh
npx expo start
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS) to open PIStock on your phone. Barcode scanning needs a real device with a camera.

To build and run a native development build instead:

```sh
npx expo run:android
npx expo run:ios      # macOS only
```

## Checks

```sh
npm run typecheck     # TypeScript
npx expo-doctor       # dependency and config checks
```

## Database

The database file is `pistock.db`. It is created on first launch by [src/db/schema.ts](src/db/schema.ts).

SQLite has no currency or fixed-length text types. The declared types below document what each column holds. Prices are stored as numbers rounded to 2 decimal places, and the app enforces the text lengths.

**StockItems**

| Column           | Type          |
| ---------------- | ------------- |
| StockCode        | VARCHAR(50), primary key |
| StockDescription | VARCHAR(255)  |
| Price            | DECIMAL(10,2) |

**Sales**

| Column    | Type          |
| --------- | ------------- |
| SaleId    | INTEGER, auto-increment primary key |
| StockCode | VARCHAR(50), references StockItems |
| SaleDate  | DATETIME, local time as `YYYY-MM-DD HH:MM:SS` |
| PriceEach | DECIMAL(10,2) |
| Quantity  | NUMERIC (decimals allowed, e.g. for items sold by weight) |

## CSV formats

**Stock import** (Data tab): three columns, `StockCode,StockDescription,Price`. A header row is optional. Quoted fields are supported. Prices may include `£`, `$` or `€` and thousands separators. Existing stock codes are updated and new codes are added. Invalid rows are skipped and listed with their line numbers. If a code appears more than once, the last row wins.

```csv
StockCode,StockDescription,Price
5012345678900,"Widget, large",4.99
ABC123,Small gadget,£12.50
```

**Sales export**: `StockCode,StockDescription,SaleDate,PriceEach,Quantity,LineTotal`. The file is written to the app's cache and opened in the system share sheet, so you can save it to Files or Drive, email it, and so on.

## Project layout

```
src/app/            screens (Expo Router: each file is a route)
  (tabs)/index.tsx    Sell / scan
  (tabs)/stock.tsx    stock list and filter
  (tabs)/sales.tsx    sales list, filter, and export
  (tabs)/data.tsx     CSV import and export
  stock-edit.tsx      add or edit a stock item
src/db/             SQLite schema and queries
src/lib/            CSV parsing and formatting helpers
src/components/     shared UI components
```
