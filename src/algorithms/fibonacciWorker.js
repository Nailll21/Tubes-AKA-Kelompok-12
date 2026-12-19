const MAX_RECURSIVE_N = 42;

function fibonacciIterative(n) {
  if (n === 0) {
    return { value: 0n, prev1: 0n, prev2: 0n, prev3: 0n, steps: 1 };
  }
  if (n === 1) {
    return { value: 1n, prev1: 0n, prev2: 0n, prev3: 0n, steps: 1 };
  }

  let prev3 = 0n;
  let prev2 = 0n;
  let prev1 = 1n;
  let steps = 1;

  for (let i = 2; i <= n; i++) {
    const current = prev1 + prev2;
    prev3 = prev2;
    prev2 = prev1;
    prev1 = current;
    steps++;
  }

  return { value: prev1, prev1: prev2, prev2: prev3, prev3: prev2 - prev3, steps };
}

let recursiveCallCounter = 0;

function fibonacciRecursiveNaive(n) {
  recursiveCallCounter++;
  if (n <= 1) return n;
  return fibonacciRecursiveNaive(n - 1) + fibonacciRecursiveNaive(n - 2);
}

function safeBigIntRatio(numerator, denominator) {
  if (denominator === 0n) return null;
  const SCALE = 1000000000n;
  const scaled = (numerator * SCALE) / denominator;
  return Number(scaled) / 1e9;
}

function classifyScenario(n) {
  if (n <= 1) return 'Best Case';
  if (n <= 25) return 'Moderate';
  if (n <= MAX_RECURSIVE_N) return 'Worst Case';
  return 'Stress Test (Iteratif)';
}

const TARGET_BATCH_MS = 5;
const TRIAL_COUNT = 5;
const MAX_REPS = 2000000;

function measureMedianMs(fn) {
  const w0 = performance.now();
  fn();
  let elapsed = performance.now() - w0;

  if (elapsed < 0.5) {
    for (let w = 0; w < 64; w++) fn();
  }

  let reps = 1;
  while (elapsed < TARGET_BATCH_MS && reps < MAX_REPS) {
    if (elapsed <= 0.05) {
      reps = Math.min(MAX_REPS, reps * 16);
    } else {
      const scaled = Math.ceil(reps * (TARGET_BATCH_MS / elapsed));
      reps = Math.min(MAX_REPS, Math.max(reps + 1, scaled));
    }

    const c0 = performance.now();
    for (let r = 0; r < reps; r++) {
      fn();
    }
    elapsed = performance.now() - c0;
  }

  const samples = [];
  for (let t = 0; t < TRIAL_COUNT; t++) {
    const t0 = performance.now();
    for (let r = 0; r < reps; r++) {
      fn();
    }
    const t1 = performance.now();
    samples.push((t1 - t0) / reps);
  }

  samples.sort((a, b) => a - b);
  return {
    medianMs: samples[Math.floor(TRIAL_COUNT / 2)],
    reps,
  };
}

function computeExtensionRatios(n) {
  const sample = fibonacciIterative(n);
  return {
    valueStr: sample.value.toString(),
    steps: sample.steps,
    ext1618: n >= 2 ? safeBigIntRatio(sample.value, sample.prev1) : null,
    ext2618: n >= 3 ? safeBigIntRatio(sample.value, sample.prev2) : null,
    ext4236: n >= 4 ? safeBigIntRatio(sample.value, sample.prev3) : null,
  };
}

function measureIterative(n) {
  const info = computeExtensionRatios(n);
  const { medianMs, reps } = measureMedianMs(() => fibonacciIterative(n));

  return {
    valueStr: info.valueStr,
    timeMs: medianMs,
    steps: info.steps,
    reps,
    ext1618: info.ext1618,
    ext2618: info.ext2618,
    ext4236: info.ext4236,
  };
}

function measureRecursive(n) {
  if (n > MAX_RECURSIVE_N) {
    return {
      skipped: true,
      reason: `Melebihi batas aman (n > ${MAX_RECURSIVE_N}) untuk O(2^n)`,
      timeMs: null,
      calls: null,
    };
  }

  recursiveCallCounter = 0;
  const value = fibonacciRecursiveNaive(n);
  const calls = recursiveCallCounter;

  const { medianMs, reps } = measureMedianMs(() => fibonacciRecursiveNaive(n));

  return {
    skipped: false,
    valueStr: String(value),
    timeMs: medianMs,
    calls,
    reps,
  };
}

self.onmessage = function (e) {
  const { id, inputs, mode } = e.data;
  const total = inputs.length;

  for (let idx = 0; idx < total; idx++) {
    const n = inputs[idx];

    self.postMessage({
      type: 'progress',
      id,
      currentIndex: idx,
      total,
      currentN: n,
    });

    let iterResult = null;
    let recResult = null;

    if (mode === 'iterative' || mode === 'both') {
      iterResult = measureIterative(n);
    }

    if (mode === 'recursive' || mode === 'both') {
      recResult = measureRecursive(n);
    }

    const ratioSource = iterResult ?? computeExtensionRatios(n);
    const valueStr = iterResult?.valueStr ?? recResult?.valueStr ?? ratioSource.valueStr;

    let speedup = null;
    if (
      iterResult &&
      recResult &&
      !recResult.skipped &&
      iterResult.timeMs > 0 &&
      recResult.timeMs !== null
    ) {
      speedup = recResult.timeMs / iterResult.timeMs;
    }

    self.postMessage({
      type: 'result',
      id,
      row: {
        n,
        scenario: classifyScenario(n),
        mode,
        valueStr,
        iterativeMs: iterResult ? iterResult.timeMs : null,
        iterativeSteps: iterResult ? iterResult.steps : null,
        recursiveMs: recResult && !recResult.skipped ? recResult.timeMs : null,
        recursiveCalls: recResult && !recResult.skipped ? recResult.calls : null,
        recursiveSkipped: recResult ? Boolean(recResult.skipped) : false,
        recursiveReason: recResult?.reason ?? null,
        speedup,
        ext1618: ratioSource.ext1618,
        ext2618: ratioSource.ext2618,
        ext4236: ratioSource.ext4236,
      },
    });
  }

  self.postMessage({
    type: 'done',
    id,
  });
};
