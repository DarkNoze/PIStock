# PIStock

PIStock is a React Native (Expo) app that records sales by scanning product barcodes. Stock items and sales are stored in an on-device SQLite database.

## Features

- **Sell**: tap **New Sale** to start a sale for the current customer. Then scan a barcode or type a stock code for each item. If the code is in the stock table, you enter a quantity (the price defaults to the stock price and can be changed) and add the item to the sale. A sale has one line per stock code: adding a code that is already in the sale adds to that line's quantity, and the line takes the price just entered. If the code isn't found, the app offers to add it as a new stock item and then returns you to the sale. The sub total and the payment type are always shown at the bottom. Each sale starts with the default payment type from Settings and can be changed for that sale only. Tap **Complete Sale** to close the sale, which adds its total to the event's total sales and leaves the screen ready for the next customer. Items can be removed, or the whole sale cancelled, before it is completed. An unfinished sale is resumed if the app is closed.
- **Events**: add (**Add Event**), edit and delete events (events with sales can't be deleted). Tap the circle next to an event to make it the **current event**, which new sales are recorded against. If no event is selected, **New Sale** asks you to choose one or record the sale as an **Ad-Hoc sale**. The built-in Ad-Hoc sale event holds sales made outside events and can't be renamed or deleted. Open an event and tap **Export this event's sales** to export only that event's sales, in the same CSV format as the full export.
- **Stock**: lists every stock item, filtered by stock code or description. Tap an item to update its description or price, or to delete it (only items with no sales can be deleted). Use **Add Item** to add an item.
- **Sales**: lists the rows of completed sales (newest first) with stock code, description and quantity, plus the sale number, payment type and event. By default only the current event's sales are shown; untick **Current Event** to see all events. Filter by product code or description. The share button exports the filtered list to CSV. Long-press a row to delete it; the sale and event totals are reduced to match.
- **Data**: imports stock from a CSV file and exports all sales to CSV.
- **Settings**:
  - Choose the default payment type for new sales: No Charge, Cash, Card, Cheque or Invoice. It is Cash on first use.
  - **Remove old sales**: delete completed sales over 1 week, 1 month or 1 year old (by completion date), or all sales. Event totals are reduced to match, and a sale in progress is never removed.
  - **Clear database**: delete all stock, events, sales and settings, returning the app to its initial state (only the Ad-Hoc sale event, and Cash as the default payment type).
  - Every deletion shows how much will be removed and warns that it can't be undone before anything is deleted. Clearing the database asks twice.
  - **About**: shows the app version and a **Terms and Conditions** button, which displays `assets/tcsandcs.md`.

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

The app icon and splash screen come from `assets/MarketUpFavicon.png`. Android's adaptive icon uses `assets/MarketUpFavicon-adaptive.png`, a padded copy that stays within the area Android's icon masks keep. Expo Go shows its own icon and splash screen, so you only see these in a development, preview or production build (for example `npx expo run:android` or `npx eas-cli@latest build`).

To build and run a native development build instead:

```sh
npx expo run:android
npx expo run:ios      # macOS only
```

## Checks

```sh
npm run typecheck     # TypeScript
npm run lint          # ESLint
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

**Events**

| Column     | Type          |
| ---------- | ------------- |
| ID         | INTEGER, auto-increment primary key |
| EventName  | VARCHAR(255)  |
| EventDate  | DATETIME      |
| TotalSales | DECIMAL(10,2), the sum of the event's completed customer sales |

ID 1 is the built-in "Ad-Hoc sale" event.

**CustomerSales** (one row per customer sale)

| Column     | Type          |
| ---------- | ------------- |
| ID         | INTEGER, auto-increment primary key |
| TotalValue | DECIMAL(10,2), kept up to date as items are added |
| SaleDate   | DATETIME, set when the sale is completed |
| EventId    | INTEGER, references Events |
| Completed  | INTEGER, 0 while the sale is being entered and 1 once completed |
| PaymentType | VARCHAR(20): `No Charge`, `Cash`, `Card`, `Cheque` or `Invoice` |

**Sales** (one row per stock item sold)

| Column         | Type          |
| -------------- | ------------- |
| SaleId         | INTEGER, auto-increment primary key |
| StockCode      | VARCHAR(50), references StockItems |
| SaleDate       | DATETIME, local time as `YYYY-MM-DD HH:MM:SS` |
| PriceEach      | DECIMAL(10,2) |
| Quantity       | NUMERIC (decimals allowed, e.g. for items sold by weight) |
| CustomerSaleId | INTEGER, references CustomerSales |

**AppSettings**: key/value pairs: `CurrentEventId` (the selected current event) and `DefaultPaymentType`.

Upgrading from database version 1 turns each existing sale row into its own completed customer sale under the Ad-Hoc sale event. Upgrading to version 3 records existing customer sales as Cash.

## CSV formats

**Stock import** (Data tab): three columns, `StockCode,StockDescription,Price`. A header row is optional. Quoted fields are supported. Prices may include `£`, `$` or `€` and thousands separators. Existing stock codes are updated and new codes are added. Invalid rows are skipped and listed with their line numbers. If a code appears more than once, the last row wins.

```csv
StockCode,StockDescription,Price
5012345678900,"Widget, large",4.99
ABC123,Small gadget,£12.50
```

**Sales export**: `SaleId,CustomerSaleId,EventId,EventName,PaymentType,StockCode,StockDescription,SaleDate,PriceEach,Quantity,LineTotal`, one line per item sold, for completed sales only. The file is written to the app's cache and opened in the system share sheet, so you can save it to Files or Drive, email it, and so on.

## Project layout

```
src/app/            screens (Expo Router: each file is a route)
  (tabs)/index.tsx    Sell: new sale, scan items, complete sale
  (tabs)/events.tsx   event list and current event
  (tabs)/stock.tsx    stock list and filter
  (tabs)/sales.tsx    sales list, filter, and export
  (tabs)/data.tsx     CSV import and export
  (tabs)/settings.tsx default payment type
  stock-edit.tsx      add or edit a stock item
  event-edit.tsx      add, edit or delete an event
src/db/             SQLite schema, migrations and queries
src/lib/            CSV parsing, formatting, current-event context
src/components/     shared UI components
```
