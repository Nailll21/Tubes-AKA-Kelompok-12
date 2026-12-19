# Tubes AKA — Analisis Efisiensi Fibonacci Iteratif $O(n)$ vs Rekursif Naif $O(2^n)$

Aplikasi web interaktif untuk membandingkan efisiensi algoritma **Fibonacci Iteratif $O(n)$** dan **Fibonacci Rekursif Naif $O(2^n)$** pada studi kasus **Keuangan & Pasar Saham** (menghitung proyeksi target harga *Fibonacci Extension* dari data historis Yahoo Finance / Kaggle Stock Market Dataset).

- **Live Web (Vercel):** https://tubes-aka-fibonacci.vercel.app
- **Topik:** 209 — Fibonacci ($O(2^n)$ Rekursif Naif / $O(n)$ Iteratif)
- **Kelas / Dosen:** S1IF-13-07 / MIH
- **Anggota Kelompok:**
  - Jeremy Christian Sihombing (`109082500178`)
  - Nabil Nailur Ridho (`109082530008`)

## Fitur Utama
1. **Simulator & Benchmark Non-Blocking (Web Worker):** Pilihan metode Iteratif, Rekursif Naif, atau perbandingan keduanya dengan dukungan preset *Best Case*, *Standard*, *Worst Case*, dan *Stress Test Iteratif* hingga $n = 10.000$.
2. **Proyeksi Target Harga Saham (Fibonacci Extension):** Memuat data historis saham (`AAPL`, `MSFT`, `TSLA`) serta mendukung unggah file CSV dari Kaggle Stock Market Dataset.
3. **Tabel Perbandingan & Export CSV:** Menampilkan *running time* dan *speedup* tiap ukuran input $n$.
4. **Grafik Interaktif & Download PNG:** Visualisasi perbandingan jumlah data $n$ terhadap *running time* (skala Linear & Logaritmik).

## Menjalankan Secara Lokal
```bash
npm install
npm run dev
```
