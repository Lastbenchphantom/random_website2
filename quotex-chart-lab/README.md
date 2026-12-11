# QX Chart Lab

A read-only Quotex candle analysis dashboard. The web app does not call OTCharts or another hosted market-data API. It analyses CSV candle files exported locally with the community project [usmanch96/quotex-historical-data](https://github.com/usmanch96/quotex-historical-data).

## What it does

- Imports Quotex OHLC CSV files (timestamp, datetime, open, high, low, close, ticks).
- Displays a candlestick chart and data-quality summary.
- Calculates EMA 9/21/50, RSI 14 and MACD.
- Produces CALL / PUT / WAIT research labels from seven transparent rule checks.
- Runs entirely in the browser after the CSV is loaded. No password, cookie, SSID, API key or market data is sent to this website.

## Get candle data (locally)

The source project requires your own Quotex login to connect to its unofficial WebSocket integration. It is not an official Quotex SDK and may stop working when the platform changes.

1. On your own computer, clone the upstream project:
   ```bash
   git clone https://github.com/usmanch96/quotex-historical-data.git
   cd quotex-historical-data
   pip install -r requirements.txt
   ```
2. Copy `.env.example` to `.env` and add your own credentials **locally only**.
3. Run `python download_data.py`, select an OTC instrument and timeframe (60 seconds = M1, 300 seconds = M5), and let it export a CSV.
4. Open QX Chart Lab and upload the generated CSV.

**Never commit the upstream `.env` file, upload your Quotex password, or share cookies/session tokens.** Use only an account you control, preferably demo. Check Quotex's current terms before using third-party software. This project never places or manages trades.

## Signal logic

The app checks seven conditions: EMA 9 vs EMA 21, price vs EMA 50, RSI zone, MACD direction, last candle body, 10-candle breakout, and EMA 21 slope. CALL or PUT is shown only when at least four checks align; otherwise it shows WAIT.

The score is a rule-alignment count, **not** a win rate, probability, or guarantee. It is a research aid, not financial advice or a trade instruction. Validate any idea against the original Quotex terminal and independent backtests.

## Deployment

This folder is a static site and can be deployed to Vercel with the project root directory set to `quotex-chart-lab`. No server-side environment variables are required.
