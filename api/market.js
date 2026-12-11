const BASE = "https://otcharts.com";
const VENUE = "quotex";
const cache = new Map();
const TTL = 12_000;

async function otc(path) {
  const key = process.env.OTCHARTS_API_KEY;
  if (!key) throw new Error("OTCHARTS_API_KEY is not configured in Vercel environment variables.");
  const response = await fetch(BASE + path, {
    headers: { Authorization: "Bearer " + key, Accept: "application/json", "User-Agent": "QX-Pulse/1.0" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.error || body.message || ("OTCharts returned HTTP " + response.status);
    throw new Error(message);
  }
  return body;
}
async function cached(key, load, ttl = TTL) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}
const ema = (values, period) => {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let value = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) value = values[i] * k + value * (1 - k);
  return value;
};
function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change; else losses -= change;
  }
  let avgGain = gains / period, avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  return avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
}
function parseCandles(payload) {
  const source = Array.isArray(payload.candles) ? payload.candles : [];
  return source.map(c => ({
    time: Number(c.time),
    open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close)
  })).filter(c => Number.isFinite(c.time) && [c.open,c.high,c.low,c.close].every(Number.isFinite))
    .sort((a,b) => a.time - b.time);
}
function toFiveMinute(oneMinute) {
  const groups = new Map();
  for (const candle of oneMinute) {
    const start = Math.floor(candle.time / 300) * 300;
    if (!groups.has(start)) groups.set(start, []);
    groups.get(start).push(candle);
  }
  return [...groups.entries()].map(([time, bars]) => {
    bars.sort((a,b) => a.time - b.time);
    if (bars.length !== 5 || bars.some((bar, i) => bar.time !== time + i * 60)) return null;
    return { time, open: bars[0].open, high: Math.max(...bars.map(x=>x.high)), low: Math.min(...bars.map(x=>x.low)), close: bars[4].close };
  }).filter(Boolean).sort((a,b)=>a.time-b.time);
}
function macdDirection(values) {
  if (values.length < 40) return "FLAT";
  const fast = [], slow = [];
  for (let i = 0; i < values.length; i++) {
    fast.push(ema(values.slice(0, i + 1), 12));
    slow.push(ema(values.slice(0, i + 1), 26));
  }
  const line = fast.map((v, i) => v == null || slow[i] == null ? null : v - slow[i]).filter(v => v != null);
  const signal = ema(line, 9);
  const current = line.at(-1);
  return current > signal && current > 0 ? "CALL" : current < signal && current < 0 ? "PUT" : "FLAT";
}
function noTrade(symbol, reason, candles = []) {
  return {
    symbol, side: "WAIT", score: 0, entryAt: null, reason,
    setup: "NO CONFIRMED EDGE",
    details: [reason],
    evidence: { trend: "Unconfirmed", momentum: "Unconfirmed", data: candles.length ? "Insufficient" : "Unavailable" },
    chart: candles.slice(-50)
  };
}
function analyse(symbol, candles, meta = {}) {
  const now = Math.floor(Date.now() / 1000);
  const currentMinute = Math.floor(now / 60) * 60;
  const closed = candles.filter(c => c.time < currentMinute);
  const m5 = toFiveMinute(closed);
  if (closed.length < 55 || m5.length < 50) {
    return noTrade(symbol, "Not enough complete history (M1 " + closed.length + "/55; M5 " + m5.length + "/50).");
  }
  const last = closed.at(-1);
  if (currentMinute - last.time > 180) return noTrade(symbol, "The latest completed candle is stale; no signal issued.", closed);
  const closes = closed.map(c=>c.close), five = m5.map(c=>c.close);
  const e9 = ema(closes,9), e21 = ema(closes,21), e50 = ema(closes,50);
  const h20 = ema(five,20), h50 = ema(five,50), strength = rsi(closes);
  const trend = h20 > h50 && five.at(-1) > h20 ? "CALL" : h20 < h50 && five.at(-1) < h20 ? "PUT" : "FLAT";
  const ranges = closed.slice(-15).map(c=>c.high-c.low);
  const avgRange = ranges.reduce((a,b)=>a+b,0)/ranges.length;
  const recentHigh = Math.max(...closed.slice(-11,-1).map(c=>c.high));
  const recentLow = Math.min(...closed.slice(-11,-1).map(c=>c.low));
  const tests = [
    ["M5 trend", trend],
    ["EMA 9 / 21", e9 > e21 ? "CALL" : e9 < e21 ? "PUT" : "FLAT"],
    ["EMA 50", last.close > e50 ? "CALL" : last.close < e50 ? "PUT" : "FLAT"],
    ["RSI 14", strength >= 52 && strength <= 68 ? "CALL" : strength <= 48 && strength >= 32 ? "PUT" : "FLAT"],
    ["MACD", macdDirection(closes)],
    ["Candle body", Math.abs(last.close-last.open) > avgRange*0.15 ? (last.close>last.open?"CALL":"PUT") : "FLAT"],
    ["10-candle breakout", last.close > recentHigh ? "CALL" : last.close < recentLow ? "PUT" : "FLAT"]
  ];
  const up = tests.filter(([,v])=>v==="CALL").length;
  const down = tests.filter(([,v])=>v==="PUT").length;
  const side = up >= 4 && up > down ? "CALL" : down >= 4 && down > up ? "PUT" : "WAIT";
  const entryAt = side === "WAIT" ? null : currentMinute + 60;
  const score = Math.max(up, down);
  const details = tests.map(([name, value])=>name+": "+value);
  details.push("Confirmation score is a rule count, not a win probability.");
  if (meta.gaps?.missingBars > 0) details.push("Provider reported "+meta.gaps.missingBars+" missing bars in the requested history.");
  return {
    symbol, side, score, entryAt,
    reason: side === "WAIT" ? "Fewer than four aligned confirmations; stand aside." : score + " of 7 rules align. Confirm the next candle on Quotex before acting.",
    setup: side === "CALL" ? "BULLISH MOMENTUM SETUP" : side === "PUT" ? "BEARISH MOMENTUM SETUP" : "NO CONFIRMED EDGE",
    details,
    evidence: { trend: trend === "FLAT" ? "Not confirmed" : trend+" confirmed", momentum: score >= 5 ? "Strong alignment" : "Partial alignment", data: meta.gaps?.missingBars ? "Gaps reported" : "History received" },
    indicators: { rsi: Number(strength.toFixed(2)), ema9: e9, ema21: e21, ema50: e50 },
    chart: closed.slice(-50),
    candleCounts: { m1: closed.length, m5: m5.length },
    dataTime: last.time
  };
}
async function symbols() {
  return cached("symbols", async () => {
    const payload = await otc("/v1/symbols?venue=" + VENUE);
    const list = Array.isArray(payload.symbols) ? payload.symbols : [];
    return list.filter(x => /_otc$/i.test(String(x.symbol || ""))).map(x => ({
      symbol: String(x.symbol), name: String(x.name || x.symbol),
      payout: Number.isFinite(Number(x.payout)) ? Number(x.payout) : null,
      active: x.open === true
    }));
  }, 300_000);
}
async function getCandles(symbol) {
  if (!/^[A-Z0-9#]+_otc$/i.test(symbol)) throw new Error("Invalid Quotex OTC symbol.");
  return cached("candles:" + symbol, async () => {
    const qs = new URLSearchParams({ venue: VENUE, symbol, tf: "60", limit: "360" });
    const payload = await otc("/v1/candles?" + qs.toString());
    return { candles: parseCandles(payload), gaps: payload.gaps || { missingBars: 0, runs: 0 } };
  }, 10_000);
}
async function usage() {
  const [u, venues] = await Promise.all([otc("/v1/usage"), otc("/v1/venues")]);
  return { usage: u, venue: (venues.venues || []).find(v => v.id === VENUE) || null };
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  try {
    const action = String(req.query.action || "");
    if (action === "symbols") return res.status(200).json({ ok: true, provider: "OTCharts", venue: VENUE, symbols: await symbols() });
    if (action === "usage") return res.status(200).json({ ok: true, provider: "OTCharts", ...(await usage()) });
    if (action === "signal") {
      const symbol = String(req.query.symbol || "");
      const info = (await symbols()).find(x=>x.symbol===symbol);
      if (!info) return res.status(404).json({ ok:false, error:"Symbol is not available in the Quotex OTC catalogue for this API key." });
      if (!info.active) return res.status(200).json({ ok:true, signal:noTrade(symbol,"This instrument is currently marked closed by the provider.") });
      const result = await getCandles(symbol);
      if (!result.candles.length) return res.status(502).json({ ok:false, error:"OTCharts returned no candle history for this instrument." });
      return res.status(200).json({ ok:true, provider:"OTCharts", signal:analyse(symbol,result.candles,result) });
    }
    if (action === "scan") {
      const list = (await symbols()).filter(x=>x.active).slice(0,5);
      const signals = await Promise.all(list.map(async item => {
        try {
          const result = await getCandles(item.symbol);
          return analyse(item.symbol,result.candles,result);
        } catch (error) {
          return noTrade(item.symbol,error.message);
        }
      }));
      return res.status(200).json({ ok:true, provider:"OTCharts", signals, at:Math.floor(Date.now()/1000) });
    }
    return res.status(400).json({ ok:false, error:"Unknown action. Use symbols, usage, signal or scan." });
  } catch (error) {
    return res.status(502).json({ ok:false, error:error.message || "Market data request failed." });
  }
}
