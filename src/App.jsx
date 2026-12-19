import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  LogarithmicScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { Play, Square, Download, Trash2, Upload } from 'lucide-react';

ChartJS.register(
  CategoryScale,
  LinearScale,
  LogarithmicScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

const INITIAL_INPUTS = [0, 1, 5, 10, 15, 20, 25, 30, 34];

const PRESETS = [
  { label: 'Best Case (0, 1)', inputs: '0, 1', mode: 'both' },
  { label: 'Standard (1..38)', inputs: '1, 5, 10, 15, 20, 25, 30, 35, 38', mode: 'both' },
  { label: 'Worst Case (30..40)', inputs: '30, 32, 35, 37, 39, 40', mode: 'both' },
  { label: 'Iteratif Besar (10..10000)', inputs: '10, 100, 500, 1000, 5000, 10000', mode: 'iterative' },
];

const BUILTIN_TICKERS = ['AAPL', 'MSFT', 'TSLA'];

function formatTime(ms) {
  if (ms === null || ms === undefined) return '—';
  if (ms < 0.001) return `${(ms * 1000).toFixed(3)} µs`;
  if (ms < 1) return `${ms.toFixed(4)} ms`;
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s (${ms.toFixed(1)} ms)`;
  return `${ms.toFixed(3)} ms`;
}

function formatFibValue(valStr) {
  if (!valStr) return '—';
  if (valStr.length <= 16) return valStr;
  return `${valStr.slice(0, 8)}...${valStr.slice(-5)} (${valStr.length} digit)`;
}

function splitCSVLine(line, delimiter) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseCSVNumber(raw, delimiter) {
  if (raw === undefined || raw === null) return NaN;
  let cleaned = String(raw).trim().replace(/^"|"$/g, '').replace(/\s+/g, '');
  if (!cleaned) return NaN;

  if (delimiter === ';') {
    if (cleaned.includes(',') && cleaned.includes('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (cleaned.includes(',')) {
      cleaned = cleaned.replace(',', '.');
    }
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }

  return parseFloat(cleaned);
}

/**
 * Parse CSV format Yahoo Finance / Kaggle Stock Market Dataset
 * (Date,Open,High,Low,Close,Volume) maupun format Excel (pemisah ';' & desimal ',')
 */
function parseStockCSV(csvText, label) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.replace(/^\uFEFF/, '').trim())
    .filter(Boolean);
  if (lines.length < 5) {
    throw new Error('File CSV harus memiliki header dan minimal 4 baris data historis.');
  }

  const headerLine = lines[0];
  const delimiter =
    headerLine.split(';').length > headerLine.split(',').length ? ';' : ',';

  const headers = splitCSVLine(headerLine, delimiter).map((h) =>
    h.replace(/^"|"$/g, '').trim().toLowerCase()
  );
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const highIdx = headers.findIndex((h) => h === 'high');
  const lowIdx = headers.findIndex((h) => h === 'low');
  const closeIdx = headers.findIndex((h) => h === 'close' || h === 'adj close');

  if (dateIdx === -1 || closeIdx === -1) {
    throw new Error('Kolom Date dan Close tidak ditemukan pada CSV.');
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCSVLine(lines[i], delimiter);
    const close = parseCSVNumber(cols[closeIdx], delimiter);
    if (Number.isNaN(close)) continue;
    const parsedHigh = highIdx !== -1 ? parseCSVNumber(cols[highIdx], delimiter) : NaN;
    const parsedLow = lowIdx !== -1 ? parseCSVNumber(cols[lowIdx], delimiter) : NaN;
    rows.push({
      date: cols[dateIdx]?.replace(/^"|"$/g, '').trim() || `Hari-${i}`,
      high: Number.isNaN(parsedHigh) ? close : parsedHigh,
      low: Number.isNaN(parsedLow) ? close : parsedLow,
      close,
    });
  }

  if (rows.length < 4) {
    throw new Error('Data harga historis yang valid kurang dari 4 baris.');
  }

  // Ambil 120 hari terakhir agar titik Swing A, B, C relevan
  const recent = rows.length > 120 ? rows.slice(-120) : rows;

  // Deteksi 3 titik Fibonacci Extension:
  // A = Swing Low pada 2/3 periode awal
  // B = Swing High tertinggi setelah A
  // C = Pullback Low terendah setelah B (atau close terakhir jika belum pullback)
  const splitA = Math.max(2, Math.floor(recent.length * 0.65));
  let idxA = 0;
  for (let i = 1; i < splitA; i++) {
    if (recent[i].low < recent[idxA].low) idxA = i;
  }

  let idxB = Math.min(idxA + 1, recent.length - 1);
  for (let i = idxA + 1; i < recent.length; i++) {
    if (recent[i].high > recent[idxB].high) idxB = i;
  }

  let idxC = idxB < recent.length - 1 ? idxB + 1 : idxB;
  for (let i = idxB + 1; i < recent.length; i++) {
    if (recent[i].low < recent[idxC].low) idxC = i;
  }

  return {
    label,
    totalRows: rows.length,
    windowRows: recent.length,
    latest: recent[recent.length - 1],
    pointA: { price: recent[idxA].low, date: recent[idxA].date },
    pointB: { price: recent[idxB].high, date: recent[idxB].date },
    pointC: { price: recent[idxC].low, date: recent[idxC].date },
  };
}

export default function App() {
  const [method, setMethod] = useState('both');
  const [inputText, setInputText] = useState('0, 1, 5, 10, 15, 20, 25, 30, 34');
  const [errorMsg, setErrorMsg] = useState('');

  const [results, setResults] = useState([]);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [scaleType, setScaleType] = useState('linear');

  // State dataset saham nyata (Yahoo Finance / Kaggle CSV)
  const [selectedTicker, setSelectedTicker] = useState('AAPL');
  const [stockData, setStockData] = useState(null);
  const [stockError, setStockError] = useState('');
  const fileInputRef = useRef(null);

  const workerRef = useRef(null);
  const activeRunIdRef = useRef(0);
  const chartRef = useRef(null);

  // Load CSV saham nyata dari public/data/<TICKER>.csv
  const loadBuiltinCSV = useCallback(async (ticker) => {
    setStockError('');
    try {
      const res = await fetch(`/data/${ticker}.csv`);
      if (!res.ok) throw new Error(`Gagal memuat /data/${ticker}.csv`);
      const text = await res.text();
      setStockData(parseStockCSV(text, `${ticker}.csv — Yahoo Finance (diambil 11 Des 2026)`));
    } catch (err) {
      setStockError(err.message);
    }
  }, []);

  useEffect(() => {
    if (BUILTIN_TICKERS.includes(selectedTicker)) {
      loadBuiltinCSV(selectedTicker);
    }
  }, [selectedTicker, loadBuiltinCSV]);

  const handleUploadCSV = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStockError('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = parseStockCSV(String(ev.target.result), `${file.name} (Uploaded CSV)`);
        setStockData(parsed);
        setSelectedTicker('CUSTOM');
      } catch (err) {
        setStockError(err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const createWorker = useCallback(() => {
    const worker = new Worker(
      new URL('./algorithms/fibonacciWorker.js', import.meta.url),
      { type: 'module' }
    );

    worker.onmessage = (e) => {
      const msg = e.data;
      if (msg.id !== activeRunIdRef.current) return;

      if (msg.type === 'progress') {
        setProgress({
          currentIndex: msg.currentIndex,
          total: msg.total,
          currentN: msg.currentN,
        });
      } else if (msg.type === 'result') {
        setResults((prev) => {
          const map = new Map(prev.map((item) => [item.n, item]));
          const existing = map.get(msg.row.n);
          if (existing) {
            map.set(msg.row.n, {
              ...existing,
              ...msg.row,
              iterativeMs:
                msg.row.iterativeMs !== null
                  ? msg.row.iterativeMs
                  : existing.iterativeMs,
              iterativeSteps:
                msg.row.iterativeSteps !== null
                  ? msg.row.iterativeSteps
                  : existing.iterativeSteps,
              recursiveMs:
                msg.row.recursiveMs !== null
                  ? msg.row.recursiveMs
                  : msg.row.recursiveSkipped
                    ? null
                    : existing.recursiveMs,
              recursiveCalls:
                msg.row.recursiveCalls !== null
                  ? msg.row.recursiveCalls
                  : msg.row.recursiveSkipped
                    ? null
                    : existing.recursiveCalls,
            });
          } else {
            map.set(msg.row.n, msg.row);
          }
          return Array.from(map.values()).sort((a, b) => a.n - b.n);
        });
      } else if (msg.type === 'done') {
        setIsRunning(false);
        setProgress(null);
      }
    };

    worker.onerror = () => {
      setIsRunning(false);
      setProgress(null);
    };

    workerRef.current = worker;
    return worker;
  }, []);

  const runBenchmark = useCallback(
    (inputs, selectedMode) => {
      if (!workerRef.current) createWorker();
      const runId = ++activeRunIdRef.current;
      setIsRunning(true);
      setProgress({ currentIndex: 0, total: inputs.length, currentN: inputs[0] });
      setResults([]);
      workerRef.current.postMessage({ id: runId, inputs, mode: selectedMode });
    },
    [createWorker]
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg('');

    const tokens = inputText
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (tokens.length === 0) {
      setErrorMsg('Masukkan minimal satu ukuran input n (contoh: 10 atau 1, 10, 20, 30).');
      return;
    }

    const nums = [];
    for (const tok of tokens) {
      const val = parseInt(tok, 10);
      if (Number.isNaN(val) || val < 0 || val > 20000) {
        setErrorMsg(`Input "${tok}" tidak valid. Gunakan bilangan bulat 0 – 20.000.`);
        return;
      }
      nums.push(val);
    }

    const uniqueSorted = Array.from(new Set(nums)).sort((a, b) => a - b);
    runBenchmark(uniqueSorted, method);
  };

  const handleStop = () => {
    activeRunIdRef.current++;
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    createWorker();
    setIsRunning(false);
    setProgress(null);
  };

  useEffect(() => {
    createWorker();
    runBenchmark(INITIAL_INPUTS, 'both');
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, [createWorker, runBenchmark]);

  // Hitung target harga Fibonacci Extension dari dataset saham & hasil F(n) terbaru
  const extensionTargets = useMemo(() => {
    if (!stockData) return null;
    if (stockData.pointC.price <= stockData.pointA.price) {
      return { isValid: false, levels: [] };
    }

    const latestWithRatio = [...results].reverse().find((r) => r.n >= 4 && r.ext1618);
    const r1618 = latestWithRatio?.ext1618 ?? 1.618034;
    const r2618 = latestWithRatio?.ext2618 ?? 2.618034;
    const r4236 = latestWithRatio?.ext4236 ?? 4.236068;
    const usedN = latestWithRatio?.n ?? 34;

    const swingRange = Math.max(0.01, stockData.pointB.price - stockData.pointA.price);
    const baseC = stockData.pointC.price;

    return {
      isValid: true,
      usedN,
      swingRange,
      levels: [
        {
          name: '100.0% Extension',
          formula: '1.000',
          price: baseC + swingRange * 1.0,
          accent: 'text-zinc-200',
        },
        {
          name: `${(r1618 * 100).toFixed(1)}% Golden Extension`,
          formula: `F(${usedN})/F(${usedN - 1})`,
          price: baseC + swingRange * r1618,
          accent: 'text-emerald-400',
        },
        {
          name: `${(r2618 * 100).toFixed(1)}% Extended Target`,
          formula: `F(${usedN})/F(${usedN - 2})`,
          price: baseC + swingRange * r2618,
          accent: 'text-amber-300',
        },
        {
          name: `${(r4236 * 100).toFixed(1)}% Deep Extension`,
          formula: `F(${usedN})/F(${usedN - 3})`,
          price: baseC + swingRange * r4236,
          accent: 'text-rose-400',
        },
      ],
    };
  }, [stockData, results]);

  const handleExportCSV = () => {
    if (!results.length) return;
    const headers = [
      'Input_n',
      'Skenario',
      'Nilai_Fibonacci',
      'Iteratif_ms',
      'Rekursif_ms',
      'Speedup_x',
    ];
    const rows = results.map((r) => [
      r.n,
      `"${r.scenario}"`,
      `"${r.valueStr}"`,
      r.iterativeMs !== null ? r.iterativeMs.toFixed(6) : '',
      r.recursiveMs !== null ? r.recursiveMs.toFixed(6) : r.recursiveSkipped ? 'SKIPPED' : '',
      r.speedup ? r.speedup.toFixed(2) : '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'perbandingan_fibonacci_aka.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPNG = () => {
    if (!chartRef.current) return;
    const url = chartRef.current.toBase64Image('image/png', 1);
    const a = document.createElement('a');
    a.href = url;
    a.download = `grafik_fibonacci_${scaleType}.png`;
    a.click();
  };

  const chartData = useMemo(
    () => ({
      labels: results.map((r) => r.n),
      datasets: [
        {
          label: 'Iteratif O(n)',
          data: results.map((r) => {
            if (r.iterativeMs === null) return null;
            return scaleType === 'logarithmic'
              ? Math.max(r.iterativeMs, 0.00002)
              : Number(r.iterativeMs.toFixed(6));
          }),
          borderColor: '#34d399',
          backgroundColor: 'rgba(52, 211, 153, 0.16)',
          borderWidth: 2.5,
          pointRadius: 4,
          pointBackgroundColor: '#0d0b0a',
          pointBorderColor: '#34d399',
          pointBorderWidth: 2,
          tension: 0.25,
          spanGaps: true,
        },
        {
          label: 'Rekursif Naif O(2ⁿ)',
          data: results.map((r) => {
            if (r.recursiveMs === null) return null;
            return scaleType === 'logarithmic'
              ? Math.max(r.recursiveMs, 0.00002)
              : Number(r.recursiveMs.toFixed(6));
          }),
          borderColor: '#fb7185',
          backgroundColor: 'rgba(251, 113, 133, 0.16)',
          borderWidth: 2.5,
          pointRadius: 4,
          pointBackgroundColor: '#0d0b0a',
          pointBorderColor: '#fb7185',
          pointBorderWidth: 2,
          tension: 0.25,
          spanGaps: true,
        },
      ],
    }),
    [results, scaleType]
  );

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            color: '#e4e4e7',
            font: { size: 12, weight: '600' },
            usePointStyle: true,
            padding: 16,
          },
        },
        tooltip: {
          backgroundColor: 'rgba(15, 14, 14, 0.92)',
          borderColor: 'rgba(255, 255, 255, 0.14)',
          borderWidth: 1,
          titleColor: '#ffffff',
          bodyColor: '#e4e4e7',
          padding: 10,
          cornerRadius: 12,
          callbacks: {
            title: (items) => `Jumlah Data (n) = ${items[0]?.label}`,
            label: (ctx) => {
              const v = ctx.parsed.y;
              if (v === null || v === undefined) return `${ctx.dataset.label}: —`;
              return `${ctx.dataset.label}: ${v < 0.01 ? v.toFixed(6) : v.toFixed(3)} ms`;
            },
          },
        },
      },
      scales: {
        x: {
          title: {
            display: true,
            text: 'Jumlah Data / Input Size (n)',
            color: '#a1a1aa',
            font: { size: 12, weight: '600' },
          },
          ticks: { color: '#a1a1aa' },
          grid: { color: 'rgba(255, 255, 255, 0.07)' },
        },
        y: {
          type: scaleType,
          beginAtZero: scaleType === 'linear',
          suggestedMin: scaleType === 'logarithmic' ? 0.00001 : 0,
          title: {
            display: true,
            text: `Running Time (ms) — ${scaleType === 'linear' ? 'Linear' : 'Logaritmik'}`,
            color: '#a1a1aa',
            font: { size: 12, weight: '600' },
          },
          ticks: { color: '#a1a1aa' },
          grid: { color: 'rgba(255, 255, 255, 0.07)' },
        },
      },
    }),
    [scaleType]
  );

  return (
    <div className="glassify-canvas min-h-screen py-8 px-4 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* 1. Judul */}
        <header className="glassify-panel rounded-3xl p-6 sm:p-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1 text-[11px] font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Tugas Besar Analisis Kompleksitas Algoritma • Topik 209
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Perbandingan Algoritma Fibonacci: Iteratif O(n) vs Rekursif Naif O(2ⁿ)
          </h1>
          <p className="mt-1.5 text-sm text-zinc-300">
            Menghitung level Fibonacci Extension untuk memproyeksikan target harga saham berikutnya berdasarkan data harga historis (Yahoo Finance / Kaggle Stock Market Dataset).
          </p>
          <p className="mt-2.5 text-xs text-zinc-400">
            S1IF-13-07 (MIH) — Jeremy Christian Sihombing (109082500178) &amp; Nabil Nailur Ridho (109082530008)
          </p>
        </header>

        {/* 2. Panel Input */}
        <section className="glassify-panel rounded-3xl p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Metode Algoritma
                </label>
                <select
                  value={method}
                  disabled={isRunning}
                  onChange={(e) => setMethod(e.target.value)}
                  className="glassify-input w-full rounded-full px-4 py-2.5 text-sm outline-none transition"
                >
                  <option value="both">Iteratif &amp; Rekursif (Bandingkan)</option>
                  <option value="iterative">Iteratif — O(n)</option>
                  <option value="recursive">Rekursif Naif — O(2ⁿ)</option>
                </select>
              </div>

              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Ukuran Input / Jumlah Data (n)
                </label>
                <input
                  type="text"
                  value={inputText}
                  disabled={isRunning}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Contoh: 0, 1, 5, 10, 20, 30, 35, 38"
                  className="glassify-input w-full rounded-full px-4 py-2.5 font-mono text-sm placeholder-zinc-500 outline-none transition"
                />
              </div>

              <div className="flex items-end sm:col-span-2">
                {!isRunning ? (
                  <button
                    type="submit"
                    className="glassify-btn-green inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Jalankan
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="glassify-btn-red inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98]"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    Stop
                  </button>
                )}
              </div>
            </div>

            {/* Preset cepat */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-xs font-medium text-zinc-400">Preset:</span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    setInputText(p.inputs);
                    setMethod(p.mode);
                    setErrorMsg('');
                  }}
                  className="glassify-pill rounded-full px-3 py-1 text-xs font-medium text-zinc-200 transition hover:text-emerald-300 disabled:opacity-40"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span>
                Pisahkan beberapa nilai <code className="font-mono text-zinc-200">n</code> dengan koma.
                Batas aman Rekursif Naif: <code className="font-mono text-zinc-200">n ≤ 42</code>.
              </span>
              {isRunning && progress && (
                <span className="font-semibold text-emerald-300">
                  Menghitung n = {progress.currentN} ({progress.currentIndex + 1}/{progress.total})...
                </span>
              )}
            </div>

            {errorMsg && (
              <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-300">
                {errorMsg}
              </p>
            )}
          </form>
        </section>

        {/* 3. Proyeksi Target Harga Fibonacci Extension (Data Historis Saham Nyata) */}
        <section className="glassify-panel rounded-3xl p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Proyeksi Target Harga Saham — Fibonacci Extension
              </h2>
              <p className="text-xs text-zinc-400">
                {stockData
                  ? `Dataset aktif: ${stockData.label} (${stockData.totalRows} hari perdagangan; swing A-B-C dari ${stockData.windowRows ?? Math.min(stockData.totalRows, 120)} hari terakhir) • Close terakhir: $${stockData.latest.close.toFixed(2)} (${stockData.latest.date})`
                  : 'Memuat data historis saham...'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {BUILTIN_TICKERS.map((ticker) => (
                <button
                  key={ticker}
                  type="button"
                  onClick={() => setSelectedTicker(ticker)}
                  className={`rounded-full px-3 py-1 font-mono text-xs font-semibold transition ${
                    selectedTicker === ticker
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                      : 'glassify-pill text-zinc-300 hover:text-white'
                  }`}
                >
                  {ticker}
                </button>
              ))}
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleUploadCSV}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="glassify-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-zinc-200 transition hover:text-emerald-300"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload CSV Kaggle
              </button>
            </div>
          </div>

          {stockError && (
            <p className="mb-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-300">
              {stockError}
            </p>
          )}

          {stockData && extensionTargets && (
            <div className="space-y-3">
              {/* 3 Titik Swing A, B, C */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="glassify-inner rounded-2xl px-4 py-3">
                  <p className="text-[11px] text-zinc-400">Swing Low (A)</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-white">
                    ${stockData.pointA.price.toFixed(2)}
                  </p>
                  <p className="font-mono text-[11px] text-zinc-500">{stockData.pointA.date}</p>
                </div>
                <div className="glassify-inner rounded-2xl px-4 py-3">
                  <p className="text-[11px] text-zinc-400">Swing High (B)</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-emerald-400">
                    ${stockData.pointB.price.toFixed(2)}
                  </p>
                  <p className="font-mono text-[11px] text-zinc-500">{stockData.pointB.date}</p>
                </div>
                <div className="glassify-inner rounded-2xl px-4 py-3">
                  <p className="text-[11px] text-zinc-400">Pullback Low (C)</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-amber-300">
                    ${stockData.pointC.price.toFixed(2)}
                  </p>
                  <p className="font-mono text-[11px] text-zinc-500">{stockData.pointC.date}</p>
                </div>
              </div>

              {/* 4 Target Harga Extension */}
              {extensionTargets.isValid ? (
                <div className="grid gap-3 sm:grid-cols-4">
                  {extensionTargets.levels.map((lvl) => (
                    <div key={lvl.name} className="glassify-inner rounded-2xl px-4 py-3">
                      <p className="text-[11px] text-zinc-400">{lvl.name}</p>
                      <p className={`mt-1 font-mono text-base font-bold ${lvl.accent}`}>
                        ${lvl.price.toFixed(2)}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        Rasio: {lvl.formula}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
                  Pola extension tidak valid
                </div>
              )}
            </div>
          )}
        </section>

        {/* 4. Tabel Perbandingan Hasil */}
        <section className="glassify-panel rounded-3xl p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Tabel Perbandingan Running Time (Iteratif vs Rekursif)
              </h2>
              <p className="text-xs text-zinc-400">
                Hasil pengukuran waktu eksekusi pada setiap ukuran input n.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!results.length}
                onClick={handleExportCSV}
                className="glassify-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:text-emerald-300 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                disabled={!results.length}
                onClick={() => setResults([])}
                className="glassify-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:text-rose-300 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="glassify-inner overflow-x-auto rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-white/[0.03] text-[11px] uppercase tracking-wider text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Input (n)</th>
                  <th className="px-4 py-3 font-semibold">Skenario</th>
                  <th className="px-4 py-3 font-semibold">Nilai F(n)</th>
                  <th className="px-4 py-3 font-semibold text-emerald-400">Iteratif O(n)</th>
                  <th className="px-4 py-3 font-semibold text-rose-400">Rekursif O(2ⁿ)</th>
                  <th className="px-4 py-3 font-semibold text-zinc-200">Speedup</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {results.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                      Belum ada data. Klik <strong className="text-zinc-300">Jalankan</strong> untuk memulai pengujian.
                    </td>
                  </tr>
                ) : (
                  results.map((r) => (
                    <tr key={r.n} className="transition-colors hover:bg-white/[0.04]">
                      <td className="px-4 py-2.5 font-mono font-bold text-white">
                        {r.n}
                      </td>
                      <td className="px-4 py-2.5 text-zinc-400">{r.scenario}</td>
                      <td
                        className="px-4 py-2.5 font-mono text-zinc-300"
                        title={r.valueStr}
                      >
                        {formatFibValue(r.valueStr)}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-emerald-400">
                        {formatTime(r.iterativeMs)}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-rose-400">
                        {r.recursiveSkipped ? 'Skipped (n > 42)' : formatTime(r.recursiveMs)}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-zinc-100">
                        {r.speedup
                          ? r.speedup >= 1000
                            ? `${Math.round(r.speedup).toLocaleString('en-US')}×`
                            : `${r.speedup.toFixed(1)}×`
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5. Grafik Perbandingan Jumlah Data vs Running Time */}
        <section className="glassify-panel rounded-3xl p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Grafik Perbandingan Jumlah Data (n) terhadap Running Time
              </h2>
              <p className="text-xs text-zinc-400">
                Perbandingan kurva waktu eksekusi Iteratif O(n) dan Rekursif Naif O(2ⁿ).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-full border border-white/12 bg-black/35 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setScaleType('linear')}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    scaleType === 'linear'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Linear
                </button>
                <button
                  type="button"
                  onClick={() => setScaleType('logarithmic')}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    scaleType === 'logarithmic'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Logaritmik
                </button>
              </div>
              <button
                type="button"
                disabled={!results.length}
                onClick={handleDownloadPNG}
                className="glassify-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:text-emerald-300 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Download PNG
              </button>
            </div>
          </div>

          <div className="glassify-inner h-80 rounded-2xl p-4 sm:h-96">
            {results.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                Grafik akan ditampilkan setelah pengujian dijalankan.
              </div>
            ) : (
              <Line ref={chartRef} data={chartData} options={chartOptions} />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
