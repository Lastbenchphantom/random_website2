# SignalForge OTC — Quotex Read-only Signal Dashboard

A read-only Quotex OTC market dashboard powered by the independent OTCharts market-data API.

## Features

- Quotex OTC instrument catalogue and open/closed status
- Historical M1 candles and an in-browser candlestick chart
- EMA 9/21/50, RSI 14, MACD, five-minute trend and price-action checks
- CALL / PUT / WAIT rule-based setup summaries
- Manual five-market scan
- Bangladesh time display
- API key kept server-side in a Vercel serverless function

## Important data limitations

Quotex does not publish an official public trading API. OTCharts is an independent data provider; it is not affiliated with Quotex. This app is read-only and cannot place orders.

OTCharts free access has a limited initial request allowance and does not include live streaming. It exposes a limited set of instruments and recent candles. Live tick streaming requires an eligible paid OTCharts plan. This dashboard deliberately does not poll the candle endpoint continuously, because that would rapidly consume the request allowance. Refresh a selected pair or run the market scan manually.

OTC instruments are broker-generated quotes and are not the interbank forex market. A signal score is the count of aligned technical rules, not a win probability or guarantee. Verify every setup on the Quotex platform and test on a demo account.

## Deploy on Vercel

1. Create an OTCharts account at https://otcharts.com/account and create an API key.
2. In Vercel, open the `signalforge-quotex-desk-live` project.
3. Add `OTCHARTS_API_KEY` under Settings → Environment Variables for Production and Preview.
4. Redeploy the project.
5. Open the deployment and confirm that the status says OTCharts connected.

Never put the API key in `index.html`, a `VITE_*` variable, or any browser-side code.

## Local development

Requirements: Node.js 18+.

```bash
npm install
cp .env.example .env.local
# Add your OTCHARTS_API_KEY to .env.local
npx vercel dev
```

The app calls `/api/market?action=symbols`, `usage`, `signal&symbol=EURUSD_otc`, and `scan`.

## Source

- OTCharts API reference: https://otcharts.com/api
- OTCharts Quotex API examples: https://github.com/otcharts/quotex-api
