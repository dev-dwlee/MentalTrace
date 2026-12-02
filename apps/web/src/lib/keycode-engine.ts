// Physical KeyboardEvent.code-only telemetry engine with key-position masking.
// NEVER accesses KeyboardEvent.key or retains individual letter key positions (rawChar: null strictly enforced).

export type KeyClass = 'CHAR_KEY' | 'BACKSPACE' | 'EDIT_KEY' | 'NAV_KEY';

export const ALLOWED_KEY_CLASSES = new Set<KeyClass>([
  'CHAR_KEY',
  'BACKSPACE',
  'EDIT_KEY',
  'NAV_KEY',
]);

export function classifyPhysicalCode(code: string): KeyClass {
  if (code === 'Backspace') return 'BACKSPACE';
  if (code === 'Delete' || code === 'Enter' || code === 'NumpadEnter' || code === 'Tab' || code === 'Space') {
    return 'EDIT_KEY';
  }
  if (
    code.startsWith('Arrow') ||
    code === 'Home' ||
    code === 'End' ||
    code === 'PageUp' ||
    code === 'PageDown' ||
    code === 'Escape'
  ) {
    return 'NAV_KEY';
  }
  return 'CHAR_KEY';
}

export interface KeyPacket {
  seq: number;
  t: string;
  code: KeyClass; // Masked anonymous key category — NEVER individual letter position!
  hold: number;
  iki: number;
  flight: number;
  bs: boolean;
  pause: boolean;
  rawChar: null;
}

export interface MouseSample {
  t: string;
  vel: number;
  rev: number;
}

export interface ActiveResult {
  dur: number;
  trials: number;
  meanRt: number;
  rtvSd: number;
  rtvCv: number;
  rtvIqr: number;
  hold: number;
  om: number;
  com: number;
}

export interface VaultRow {
  id: number;
  ts: string;
  dose: string;
  focus: number;
  fatigue: number;
  sleep: number;
  activeRtv: number;
  ikiMean: number;
  ikiSd: number;
  holdMean: number;
  bsPct: number;
  sw: number;
  hash: string;
}

export interface TelemetrySnapshot {
  passiveRunning: boolean;
  autoPaused: boolean;
  autoPauseReason: string;
  rawBytesStored: 0;
  totalKeys: number;
  backspaceCount: number;
  backspacePct: number;
  pauseCount: number;
  windowSwitches: number;
  holdMean: number;
  holdSd: number;
  holdIqr: number;
  ikiMean: number;
  ikiMedian: number;
  ikiSd: number;
  ikiCv: number;
  ikiIqr: number;
  ikiP90: number;
  ikiRobustZ: number;
  kbMouseRatio: number;
  idleMaskedCount: number;
  outlierFilteredCount: number;
  totalReversals: number;
  ikiHist: number[];
  recentKeys: KeyPacket[];
  recentMouse: MouseSample[];
  lastActive: ActiveResult | null;
}

export interface StatSummary {
  mean: number;
  median: number;
  sd: number;
  cv: number;
  iqr: number;
  p10: number;
  p90: number;
  p95: number;
}

function sortedQuantile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = p * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function calcStats(arr: number[]): StatSummary {
  if (!arr.length) {
    return { mean: 0, median: 0, sd: 0, cv: 0, iqr: 0, p10: 0, p90: 0, p95: 0 };
  }
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const sd =
    arr.length > 1
      ? Math.sqrt(arr.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (arr.length - 1))
      : 0;
  const s = [...arr].sort((a, b) => a - b);
  const q1 = sortedQuantile(s, 0.25);
  const median = sortedQuantile(s, 0.5);
  const q3 = sortedQuantile(s, 0.75);
  return {
    mean,
    median,
    sd,
    cv: mean > 0.001 ? (sd / mean) * 100 : 0,
    iqr: Math.max(0, q3 - q1),
    p10: sortedQuantile(s, 0.1),
    p90: sortedQuantile(s, 0.9),
    p95: sortedQuantile(s, 0.95),
  };
}

export function calcRobustZScore(value: number, baselineMedian: number, baselineIqr: number): number {
  if (!Number.isFinite(value) || baselineIqr < 1e-6) return 0;
  return (value - baselineMedian) / baselineIqr;
}

export function normalizePhysicalCode(e: KeyboardEvent): string {
  // Reads physical KeyboardEvent.code ONLY for pairing keydown/keyup hold times, never e.key
  return e.code && e.code.length > 0 ? e.code : 'TOUCH_PHYSICAL_KEY';
}

export function isSensitiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement && target.type === 'password') return true;
  if (target.dataset.sensitive === 'true') return true;
  return false;
}

export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return (
    (h ? String(h).padStart(2, '0') + ':' : '') +
    String(m % 60).padStart(2, '0') +
    ':' +
    String(s % 60).padStart(2, '0')
  );
}

export interface EngineMutableBuffer {
  downMap: Map<string, number>;
  lastDown: number;
  lastUp: number;
  seq: number;
  totalKeys: number;
  backspaceCount: number;
  pauseCount: number;
  windowSwitches: number;
  mouseMoveCount: number;
  idleMaskedCount: number;
  outlierFilteredCount: number;
  baselineIkiMedian: number | null;
  baselineIkiIqr: number | null;
  holdVals: number[];
  ikiVals: number[];
  recentKeys: KeyPacket[];
  lastMouseT: number;
  lastDxS: number;
  lastDyS: number;
  bDist: number;
  bDt: number;
  bRev: number;
  bStart: number;
  totalReversals: number;
  recentMouse: MouseSample[];
}

export function createEmptyBuffer(): EngineMutableBuffer {
  return {
    downMap: new Map(),
    lastDown: 0,
    lastUp: 0,
    seq: 0,
    totalKeys: 0,
    backspaceCount: 0,
    pauseCount: 0,
    windowSwitches: 0,
    mouseMoveCount: 0,
    idleMaskedCount: 0,
    outlierFilteredCount: 0,
    baselineIkiMedian: null,
    baselineIkiIqr: null,
    holdVals: [],
    ikiVals: [],
    recentKeys: [],
    lastMouseT: 0,
    lastDxS: 0,
    lastDyS: 0,
    bDist: 0,
    bDt: 0,
    bRev: 0,
    bStart: 0,
    totalReversals: 0,
    recentMouse: [],
  };
}

export function buildSnapshot(
  buf: EngineMutableBuffer,
  passiveRunning: boolean,
  autoPaused: boolean,
  autoPauseReason: string,
  lastActive: ActiveResult | null
): TelemetrySnapshot {
  const hs = calcStats(buf.holdVals);
  const is = calcStats(buf.ikiVals);

  // Establish initial session baseline after 20 valid keystrokes when not yet anchored
  if (buf.baselineIkiMedian === null && buf.ikiVals.length >= 20 && is.iqr >= 1) {
    const baseStats = calcStats(buf.ikiVals.slice(0, 20));
    buf.baselineIkiMedian = baseStats.median;
    buf.baselineIkiIqr = Math.max(10, baseStats.iqr);
  }
  const ikiRobustZ =
    buf.baselineIkiMedian !== null && buf.baselineIkiIqr !== null && buf.ikiVals.length > 0
      ? calcRobustZScore(is.median, buf.baselineIkiMedian, buf.baselineIkiIqr)
      : 0;

  const edges = [80, 120, 160, 200, 260, 350, 500, 800, 1500];
  const hist = new Array<number>(10).fill(0);
  for (const v of buf.ikiVals) {
    let idx = 9;
    for (let j = 0; j < edges.length; j++) {
      if (v < edges[j]) {
        idx = j;
        break;
      }
    }
    hist[idx]++;
  }
  return {
    passiveRunning,
    autoPaused,
    autoPauseReason,
    rawBytesStored: 0,
    totalKeys: buf.totalKeys,
    backspaceCount: buf.backspaceCount,
    backspacePct: buf.totalKeys ? +((buf.backspaceCount * 100) / buf.totalKeys).toFixed(1) : 0,
    pauseCount: buf.pauseCount,
    windowSwitches: buf.windowSwitches,
    holdMean: +hs.mean.toFixed(1),
    holdSd: +hs.sd.toFixed(1),
    holdIqr: +hs.iqr.toFixed(1),
    ikiMean: +is.mean.toFixed(1),
    ikiMedian: +is.median.toFixed(1),
    ikiSd: +is.sd.toFixed(1),
    ikiCv: +is.cv.toFixed(1),
    ikiIqr: +is.iqr.toFixed(1),
    ikiP90: +is.p90.toFixed(1),
    ikiRobustZ: +ikiRobustZ.toFixed(2),
    kbMouseRatio: +(buf.totalKeys / Math.max(1, buf.mouseMoveCount)).toFixed(2),
    idleMaskedCount: buf.idleMaskedCount,
    outlierFilteredCount: buf.outlierFilteredCount,
    totalReversals: buf.totalReversals,
    ikiHist: hist,
    recentKeys: [...buf.recentKeys],
    recentMouse: [...buf.recentMouse],
    lastActive,
  };
}

export function createSeedVaultHistory(): VaultRow[] {
  return [
    { id: 1, ts: '11/28', dose: '18mg 기준선', focus: 5, fatigue: 6, sleep: 6, activeRtv: 94.2, ikiMean: 228.4, ikiSd: 128.6, holdMean: 97.4, bsPct: 9.1, sw: 8, hash: '3f9a1c07be52d8e4' },
    { id: 2, ts: '11/29', dose: '18mg 기준선', focus: 5, fatigue: 5, sleep: 6.5, activeRtv: 89.4, ikiMean: 221.3, ikiSd: 119.3, holdMean: 95.8, bsPct: 8.4, sw: 7, hash: '8b2c4e91fa30d175' },
    { id: 3, ts: '11/30 오전', dose: '27mg 변경 후', focus: 8, fatigue: 3, sleep: 7, activeRtv: 58.6, ikiMean: 194.2, ikiSd: 78.4, holdMean: 90.1, bsPct: 5.9, sw: 4, hash: 'a71e04c3d9b2f586' },
    { id: 4, ts: '11/30 오후', dose: '27mg 변경 후', focus: 5, fatigue: 7, sleep: 7, activeRtv: 82.1, ikiMean: 234.8, ikiSd: 112.5, holdMean: 98.9, bsPct: 8.8, sw: 9, hash: 'c2d85f19e0a47b63' },
    { id: 5, ts: '12/01 오전', dose: '27mg 변경 후', focus: 8, fatigue: 3, sleep: 7.5, activeRtv: 54.8, ikiMean: 189.5, ikiSd: 74.2, holdMean: 88.7, bsPct: 5.6, sw: 3, hash: 'e49d72a6b1c80f31' },
  ];
}

export function createDemoSeed(): {
  buf: EngineMutableBuffer;
  lastActive: ActiveResult;
  demoVault: VaultRow[];
} {
  const buf = createEmptyBuffer();
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 180; i++) {
    const lapse = rnd() < 0.08 ? 500 + rnd() * 900 : 0;
    const iki = 150 + rnd() * 90 + lapse;
    const hold = 75 + rnd() * 40;
    const bs = rnd() < 0.07;
    const keyClass: KeyClass = bs ? 'BACKSPACE' : i % 6 === 5 ? 'EDIT_KEY' : 'CHAR_KEY';
    buf.ikiVals.push(iki);
    buf.holdVals.push(hold);
    buf.totalKeys++;
    if (bs) buf.backspaceCount++;
    buf.seq++;
    if (i >= 100) {
      buf.recentKeys.push({
        seq: buf.seq,
        t: '샘플',
        code: keyClass,
        hold: +hold.toFixed(1),
        iki: +iki.toFixed(1),
        flight: +(iki - hold).toFixed(1),
        bs,
        pause: lapse > 1200,
        rawChar: null,
      });
    }
  }
  buf.pauseCount = 6;
  buf.windowSwitches = 4;
  buf.mouseMoveCount = 40;
  buf.totalReversals = 37;
  for (let i = 0; i < 40; i++) {
    buf.recentMouse.push({
      t: '샘플',
      vel: +(420 + Math.sin(i / 4) * 240 + rnd() * 260).toFixed(1),
      rev: rnd() < 0.15 ? 5 : 1,
    });
  }
  const lastActive: ActiveResult = {
    dur: 90,
    trials: 58,
    meanRt: 338.4,
    rtvSd: 61.2,
    rtvCv: 18.1,
    rtvIqr: 54.0,
    hold: 91.3,
    om: 2,
    com: 3,
  };
  const demoVault: VaultRow[] = createSeedVaultHistory();
  return { buf, lastActive, demoVault };
}

export function exportMetricsCsv(packets: KeyPacket[]) {
  const rows = ['seq,time,key_class,hold_ms,iki_ms,flight_ms,is_backspace,is_pause,raw_char_stored'];
  for (const k of packets) {
    rows.push(`${k.seq},${k.t},${k.code},${k.hold},${k.iki},${k.flight},${k.bs ? 1 : 0},${k.pause ? 1 : 0},NULL_0_BYTE`);
  }
  const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'MentalTrace_Keycode_Metrics.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
