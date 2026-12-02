import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Clock,
  Command,
  Download,
  FileText,
  Lock,
  Moon,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  ActiveRtBars,
  ClinicianTrendChart,
  IkiHistogram,
  IkiOscilloscope,
  MouseVelocityChart,
} from '@/components/Charts';
import { CommandPalette, type PaletteCommand } from '@/components/CommandPalette';
import { ConsentDialog } from '@/components/ConsentDialog';
import { HardwareMonitor, type HardwarePulseProps } from '@/components/HardwareMonitor';
import {
  buildSnapshot,
  calcStats,
  classifyPhysicalCode,
  createDemoSeed,
  createEmptyBuffer,
  createSeedVaultHistory,
  exportMetricsCsv,
  formatElapsed,
  isSensitiveTarget,
  normalizePhysicalCode,
  type ActiveResult,
  type TelemetrySnapshot,
  type VaultRow,
} from '@/lib/keycode-engine';
import {
  encryptVaultSummary,
  generateVaultSessionKey,
  runRuntimeSelfCheck,
  sha256Hex,
  type AuditEntry,
  type CipherRecord,
  type ConsentState,
  type SelfCheckItem,
} from '@/lib/crypto-vault';

type TabKey = 'passive' | 'active' | 'vault' | 'report';

export default function App() {
  const isDemoInitial = useMemo(() => new URLSearchParams(location.search).has('demo'), []);
  const [tab, setTab] = useState<TabKey>(() => {
    const h = location.hash.replace('#', '');
    return h === 'passive' || h === 'active' || h === 'vault' || h === 'report' ? h : 'passive';
  });
  const [light, setLight] = useState(false);
  const [selectedDose, setSelectedDose] = useState('27mg 변경 후');
  const [focusScore, setFocusScore] = useState(7);
  const [fatigueScore, setFatigueScore] = useState(5);
  const [sleepHours, setSleepHours] = useState(6.5);
  const [shareScope, setShareScope] = useState<'today' | '7d' | '14d'>('7d');

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [consentOpen, setConsentOpen] = useState(!isDemoInitial);
  const [consent, setConsent] = useState<ConsentState>(() => ({
    c1: isDemoInitial,
    c2: isDemoInitial,
    c3: isDemoInitial,
    confirmed: isDemoInitial,
  }));

  const [passiveRunning, setPassiveRunning] = useState(false);
  const [autoPaused, setAutoPaused] = useState(false);
  const [autoPauseReason, setAutoPauseReason] = useState('');
  const [pwdGuardLabel, setPwdGuardLabel] = useState('감시 대기');
  const [pwdBlocked, setPwdBlocked] = useState(false);

  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const [elapsedText, setElapsedText] = useState('00:00');
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  const demoSeedRef = useRef<ReturnType<typeof createDemoSeed> | null>(isDemoInitial ? createDemoSeed() : null);
  const bufRef = useRef(demoSeedRef.current ? demoSeedRef.current.buf : createEmptyBuffer());
  const lastActiveRef = useRef<ActiveResult | null>(demoSeedRef.current ? demoSeedRef.current.lastActive : null);

  const [snap, setSnap] = useState<TelemetrySnapshot>(() =>
    buildSnapshot(bufRef.current, false, false, '', lastActiveRef.current)
  );
  const [vaultHistory, setVaultHistory] = useState<VaultRow[]>(() =>
    demoSeedRef.current ? demoSeedRef.current.demoVault : createSeedVaultHistory()
  );
  const [ciphers, setCiphers] = useState<CipherRecord[]>([]);
  const [vaultMsg, setVaultMsg] = useState('');
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const auditHeadRef = useRef('GENESIS_00000000');
  const auditSeqRef = useRef(0);
  const vaultKeyRef = useRef<CryptoKey | null>(null);
  const [selfChecks, setSelfChecks] = useState<SelfCheckItem[] | null>(null);
  const [selfSummary, setSelfSummary] = useState('대기 중 — 버튼 실행 시 암호·키코드·SBOM 무결성을 검증합니다');

  const pseudoId = useMemo(() => '#MT-' + Math.floor(1000 + Math.random() * 9000), []);
  const reportDate = useMemo(
    () => new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }),
    []
  );

  // Hardware SVG visualizer state
  const [hwPulse, setHwPulse] = useState<HardwarePulseProps>({
    kbPulse: 'none',
    lastHoldLabel: isDemoInitial ? 'Hold 96 ms (샘플)' : '대기',
    lastPhysicalCode: '',
    mousePulse: 'none',
    mouseOffset: { x: 80, y: 70 },
    mouseVel: isDemoInitial ? 482 : 0,
  });
  const kbTimerRef = useRef<number | null>(null);
  const msTimerRef = useRef<number | null>(null);

  // Active Go/No-Go state
  const [actDurSec, setActDurSec] = useState<15 | 90>(15);
  const [actRunning, setActRunning] = useState(false);
  const [actRts, setActRts] = useState<number[]>([]);
  const [actHolds, setActHolds] = useState<number[]>([]);
  const [actOm, setActOm] = useState(0);
  const [actCom, setActCom] = useState(0);
  const [actStim, setActStim] = useState<'none' | 'go' | 'nogo'>('none');
  const [actProgPct, setActProgPct] = useState(0);
  const [arenaChip, setArenaChip] = useState('대기 중 · 00:00 / 00:15');
  const [arenaDoneMsg, setArenaDoneMsg] = useState(false);

  const actTimersRef = useRef<number[]>([]);
  const actProgTickRef = useRef<number | null>(null);
  const actRunningRef = useRef(false);
  const actCurTypeRef = useRef<'go' | 'nogo' | null>(null);
  const actStimOnRef = useRef(0);
  const actDownAtRef = useRef(0);
  const actRespondedRef = useRef(false);
  const actEndAtRef = useRef(0);
  const actRtsRef = useRef<number[]>([]);
  const actHoldsRef = useRef<number[]>([]);
  const actOmRef = useRef(0);
  const actComRef = useRef(0);

  const practiceRef = useRef<HTMLTextAreaElement | null>(null);
  const pwdInputRef = useRef<HTMLInputElement | null>(null);
  const reportShellRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    window.clearTimeout((showToast as unknown as { t?: number }).t);
    (showToast as unknown as { t?: number }).t = window.setTimeout(() => setToastVisible(false), 2500);
  }, []);

  const appendAudit = useCallback(async (event: string, detail: string) => {
    auditSeqRef.current += 1;
    const seq = auditSeqRef.current;
    const ts = new Date().toTimeString().slice(0, 8);
    const prevHash = auditHeadRef.current;
    const hash = await sha256Hex(`${prevHash}|${seq}|${ts}|${event}|${detail}`);
    auditHeadRef.current = hash;
    setAuditLog((prev) => [...prev.slice(-49), { seq, ts, event, detail, prevHash, hash }]);
  }, []);

  const syncSnapshot = useCallback(
    (running = passiveRunning, paused = autoPaused, reason = autoPauseReason) => {
      setSnap(buildSnapshot(bufRef.current, running, paused, reason, lastActiveRef.current));
    },
    [passiveRunning, autoPaused, autoPauseReason]
  );

  const zeroVolatileInputs = useCallback(() => {
    if (practiceRef.current) practiceRef.current.value = '';
    if (pwdInputRef.current) pwdInputRef.current.value = '';
  }, []);

  // Theme sync
  useEffect(() => {
    document.body.classList.toggle('light', light);
  }, [light]);

  // Initial session restore / audit boot
  useEffect(() => {
    if (isDemoInitial) {
      appendAudit('DEMO_MODE_INIT', '시연용 샘플 모드 (실제 키로깅 없음)');
    } else {
      try {
        const raw = sessionStorage.getItem('mt_consent_v3');
        if (raw) {
          const parsed = JSON.parse(raw) as ConsentState;
          if (parsed && parsed.confirmed && parsed.c1) {
            setConsent(parsed);
            setConsentOpen(false);
            appendAudit('CONSENT_RESTORED', `c1=${parsed.c1} c2=${parsed.c2} c3=${parsed.c3}`);
            return;
          }
        }
      } catch {
        // Ignore storage errors
      }
      appendAudit('CONSENT_GATE_WAIT', '목적별 3분리 동의 대기');
    }
  }, [appendAudit, isDemoInitial]);

  // Session timer ticker
  useEffect(() => {
    if (!sessionStartMs) {
      setElapsedText('00:00');
      return;
    }
    const id = window.setInterval(() => {
      setElapsedText(formatElapsed(Date.now() - sessionStartMs));
    }, 500);
    return () => window.clearInterval(id);
  }, [sessionStartMs]);

  useEffect(() => {
    const onBeforeUnload = () => zeroVolatileInputs();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [zeroVolatileInputs]);

  const switchTab = useCallback((next: TabKey) => {
    setTab(next);
    history.replaceState(null, '', '#' + next);
  }, []);

  const togglePassive = useCallback(
    async (desired?: boolean) => {
      const targetState = desired !== undefined ? desired : !passiveRunning;
      if (!targetState) {
        setPassiveRunning(false);
        setAutoPaused(false);
        setAutoPauseReason('');
        setSessionStartMs(null);
        zeroVolatileInputs();
        syncSnapshot(false, false, '');
        await appendAudit('PASSIVE_STOP', '키코드 계측 중지 · 휘발성 입력창 0바이트 소거');
        showToast('Passive 측정을 중지했습니다.');
        return;
      }
      if (!consent.c2) {
        showToast('선택 동의(② 일상 리듬)가 꺼져 있습니다. 동의 설정에서 켜거나 90초 검사를 단독 이용하세요.');
        setConsentOpen(true);
        return;
      }
      setPassiveRunning(true);
      setAutoPaused(false);
      setAutoPauseReason('');
      setSessionStartMs(Date.now());
      syncSnapshot(true, false, '');
      await appendAudit('PASSIVE_START', '물리 키코드(e.code) 계측 시작 · 원문 0 Byte');
      showToast('측정 시작 — 글자 원문(e.key)은 읽거나 저장하지 않습니다.');
      requestAnimationFrame(() => practiceRef.current?.focus());
    },
    [passiveRunning, consent.c2, zeroVolatileInputs, syncSnapshot, appendAudit, showToast]
  );

  const handleReset = useCallback(async () => {
    bufRef.current = createEmptyBuffer();
    zeroVolatileInputs();
    syncSnapshot(passiveRunning, false, '');
    if (passiveRunning) setSessionStartMs(Date.now());
    await appendAudit('SESSION_RESET', '휘발성 버퍼·입력창 0바이트 초기화');
    showToast('측정 세션을 초기화했습니다.');
  }, [passiveRunning, zeroVolatileInputs, syncSnapshot, appendAudit, showToast]);

  const handleConfirmConsent = useCallback(
    async (c1: boolean, c2: boolean, c3: boolean) => {
      const next: ConsentState = { c1, c2, c3, confirmed: true };
      setConsent(next);
      setConsentOpen(false);
      try {
        sessionStorage.setItem('mt_consent_v3', JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      if (!c2 && passiveRunning) {
        setPassiveRunning(false);
        setAutoPaused(false);
        setAutoPauseReason('');
        setSessionStartMs(null);
        zeroVolatileInputs();
        syncSnapshot(false, false, '');
      }
      await appendAudit('CONSENT_CONFIRMED', `c1=${c1} c2=${c2} c3=${c3}`);
      showToast('개인정보 3분리 동의가 적용되었습니다 (원문 0 Byte).');
    },
    [passiveRunning, zeroVolatileInputs, syncSnapshot, appendAudit, showToast]
  );

  const handleRevokeAll = useCallback(async () => {
    setConsent({ c1: false, c2: false, c3: false, confirmed: false });
    setPassiveRunning(false);
    setAutoPaused(false);
    setAutoPauseReason('');
    setSessionStartMs(null);
    vaultKeyRef.current = null;
    setCiphers([]);
    setVaultHistory([]);
    zeroVolatileInputs();
    try {
      sessionStorage.removeItem('mt_consent_v3');
    } catch {
      // Ignore
    }
    syncSnapshot(false, false, '');
    await appendAudit('CRYPTO_SHRED_WIPE', '동의 철회 · 비추출 암호키 및 금고 즉시 파기');
    showToast('모든 동의를 철회하고 암호화 키·기록을 즉시 파기했습니다.');
  }, [zeroVolatileInputs, syncSnapshot, appendAudit, showToast]);

  const handleSaveVault = useCallback(async () => {
    if (!consent.c1) {
      showToast('① 필수 로컬 처리 동의가 필요합니다.');
      setConsentOpen(true);
      return;
    }
    if (!vaultKeyRef.current) {
      vaultKeyRef.current = await generateVaultSessionKey();
    }
    const curSnap = buildSnapshot(bufRef.current, passiveRunning, autoPaused, autoPauseReason, lastActiveRef.current);
    const seqId = vaultHistory.length + 1;
    const prevHash = ciphers.length ? ciphers[ciphers.length - 1].hash : 'VAULT_GENESIS_00';

    const { row, cipher, fullHash } = await encryptVaultSummary({
      key: vaultKeyRef.current,
      pseudoId,
      seqId,
      prevHash,
      dose: selectedDose,
      focus: focusScore,
      fatigue: fatigueScore,
      sleep: sleepHours,
      snap: curSnap,
    });

    if (cipher) setCiphers((prev) => [...prev, cipher]);
    setVaultHistory((prev) => [...prev, row]);
    setVaultMsg(
      `✓ ${cipher ? 'AES-256-GCM 암호·복호 검증 저장' : '구간 요약 저장 완료'} · SHA-256 ${fullHash.slice(0, 16)}…`
    );
    await appendAudit('VAULT_AES_ENCRYPT', `seq=#${seqId} dose=${selectedDose.split(' ')[0]} hash=${fullHash.slice(0, 12)}`);
    showToast('AES-256-GCM 암호화 저장 완료 (원문 0 Byte)');
  }, [
    consent.c1,
    passiveRunning,
    autoPaused,
    autoPauseReason,
    vaultHistory.length,
    ciphers,
    pseudoId,
    selectedDose,
    focusScore,
    fatigueScore,
    sleepHours,
    appendAudit,
    showToast,
  ]);

  const handleRunSelfCheck = useCallback(async () => {
    const results = await runRuntimeSelfCheck({
      vaultKey: vaultKeyRef.current,
      ciphers,
      auditLog,
      recentKeys: bufRef.current.recentKeys,
      consent,
      reportText: reportShellRef.current?.textContent || '',
    });
    const passCount = results.filter((c) => c.ok).length;
    setSelfChecks(results);
    setSelfSummary(`${passCount}/6 항목 통과 (${new Date().toTimeString().slice(0, 8)} 실측)`);
    await appendAudit('SELF_CHECK_PASS', `${passCount}/6 보안·키코드·SBOM 실측 완료`);
    showToast(`실시간 SaMD 보안 자가점검: ${passCount}/6 통과`);
  }, [ciphers, auditLog, consent, appendAudit, showToast]);

  // ===================== ACTIVE GO/NO-GO ENGINE (Space code) =====================
  const finishActive = useCallback(() => {
    if (!actRunningRef.current) return;
    actRunningRef.current = false;
    setActRunning(false);
    actTimersRef.current.forEach((t) => clearTimeout(t));
    actTimersRef.current = [];
    if (actProgTickRef.current) clearInterval(actProgTickRef.current);
    setActStim('none');
    setActProgPct(100);
    setArenaDoneMsg(true);
    setArenaChip(`완료 · 유효 반응 ${actRtsRef.current.length}회`);

    const st = calcStats(actRtsRef.current);
    const hs = calcStats(actHoldsRef.current);
    const payload: ActiveResult = {
      dur: actDurSec,
      trials: actRtsRef.current.length,
      meanRt: +st.mean.toFixed(1),
      rtvSd: +st.sd.toFixed(1),
      rtvCv: +st.cv.toFixed(1),
      rtvIqr: +st.iqr.toFixed(1),
      hold: +hs.mean.toFixed(1),
      om: actOmRef.current,
      com: actComRef.current,
    };
    lastActiveRef.current = payload;
    syncSnapshot();
    showToast(`검사 완료 · 반응시간 변동성(SD) ${payload.rtvSd}ms`);
  }, [actDurSec, syncSnapshot, showToast]);

  const scheduleNextTrial = useCallback(() => {
    if (!actRunningRef.current) return;
    if (performance.now() >= actEndAtRef.current) {
      finishActive();
      return;
    }
    setActStim('none');
    actCurTypeRef.current = null;
    actRespondedRef.current = false;
    const t1 = window.setTimeout(() => {
      if (!actRunningRef.current || performance.now() >= actEndAtRef.current) {
        finishActive();
        return;
      }
      const nextType = Math.random() < 0.78 ? 'go' : 'nogo';
      actCurTypeRef.current = nextType;
      actStimOnRef.current = performance.now();
      setActStim(nextType);
      const t2 = window.setTimeout(() => {
        if (!actRunningRef.current) return;
        if (actCurTypeRef.current === 'go' && !actRespondedRef.current) {
          actOmRef.current += 1;
          setActOm(actOmRef.current);
        }
        scheduleNextTrial();
      }, 900);
      actTimersRef.current.push(t2);
    }, 450 + Math.random() * 550);
    actTimersRef.current.push(t1);
  }, [finishActive]);

  const handleActivePress = useCallback(() => {
    if (!actRunningRef.current || !actCurTypeRef.current || actRespondedRef.current) return;
    actRespondedRef.current = true;
    actDownAtRef.current = performance.now();
    const rt = actDownAtRef.current - actStimOnRef.current;
    if (actCurTypeRef.current === 'go') {
      actRtsRef.current = [...actRtsRef.current, rt];
      setActRts(actRtsRef.current);
      setArenaChip(`반응 ${rt.toFixed(0)} ms`);
    } else {
      actComRef.current += 1;
      setActCom(actComRef.current);
      setArenaChip('억제 실패 (분홍 원)');
    }
  }, []);

  const handleActiveRelease = useCallback(() => {
    if (!actRunningRef.current || !actDownAtRef.current) return;
    const h = performance.now() - actDownAtRef.current;
    actDownAtRef.current = 0;
    if (h >= 15 && h <= 1000) {
      actHoldsRef.current = [...actHoldsRef.current, h];
      setActHolds(actHoldsRef.current);
    }
  }, []);

  const startActiveTest = useCallback(() => {
    actTimersRef.current.forEach((t) => clearTimeout(t));
    actTimersRef.current = [];
    if (actProgTickRef.current) clearInterval(actProgTickRef.current);
    actRtsRef.current = [];
    actHoldsRef.current = [];
    actOmRef.current = 0;
    actComRef.current = 0;
    setActRts([]);
    setActHolds([]);
    setActOm(0);
    setActCom(0);
    setArenaDoneMsg(false);
    setActProgPct(0);
    actRunningRef.current = true;
    setActRunning(true);

    const start = performance.now();
    actEndAtRef.current = start + actDurSec * 1000;
    actProgTickRef.current = window.setInterval(() => {
      if (!actRunningRef.current) {
        if (actProgTickRef.current) clearInterval(actProgTickRef.current);
        return;
      }
      const el = performance.now() - start;
      setActProgPct(Math.min(100, el / (actDurSec * 10)));
      if (!actRespondedRef.current || !actCurTypeRef.current) {
        setArenaChip(`진행 중 · ${formatElapsed(el)} / ${formatElapsed(actDurSec * 1000)}`);
      }
    }, 100);
    scheduleNextTrial();
  }, [actDurSec, scheduleNextTrial]);

  // ===================== GLOBAL PHYSICAL KEYCODE (e.code) LISTENERS =====================
  useEffect(() => {
    const triggerKbVisual = (isBs: boolean, codeLabel: string, holdMs: number) => {
      setHwPulse((prev) => ({
        ...prev,
        kbPulse: isBs ? 'bs' : 'normal',
        lastPhysicalCode: codeLabel,
        lastHoldLabel: holdMs > 0 ? `Hold ${holdMs.toFixed(0)} ms` : prev.lastHoldLabel,
      }));
      if (kbTimerRef.current) clearTimeout(kbTimerRef.current);
      kbTimerRef.current = window.setTimeout(() => {
        setHwPulse((prev) => ({ ...prev, kbPulse: 'none' }));
      }, 190);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const code = normalizePhysicalCode(e);

      // 1. Global physical e.code shortcuts (Ctrl/Meta+KeyK always active; Alt shortcuts active everywhere)
      if ((e.ctrlKey || e.metaKey) && code === 'KeyK') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (code === 'Digit1') { e.preventDefault(); switchTab('passive'); return; }
        if (code === 'Digit2') { e.preventDefault(); switchTab('active'); return; }
        if (code === 'Digit3') { e.preventDefault(); switchTab('vault'); return; }
        if (code === 'Digit4') { e.preventDefault(); switchTab('report'); return; }
        if (code === 'KeyP') { e.preventDefault(); void togglePassive(); return; }
        if (code === 'KeyD') { e.preventDefault(); setDetailsOpen((prev) => !prev); return; }
        if (code === 'KeyS') { e.preventDefault(); switchTab('vault'); void handleRunSelfCheck(); return; }
      }

      // 2. Active Reaction Test Spacebar (physical e.code === 'Space')
      if (actRunningRef.current && code === 'Space') {
        if (!e.repeat) {
          e.preventDefault();
          handleActivePress();
        }
        return;
      }

      // 3. Passive physical keycode telemetry (NEVER accesses e.key!)
      if (!passiveRunning || actRunningRef.current) return;
      if (isSensitiveTarget(e.target)) {
        setAutoPaused(true);
        setAutoPauseReason('비밀번호 입력창 감지 (수집 0건)');
        syncSnapshot(true, true, '비밀번호 입력창 감지 (수집 0건)');
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (autoPaused) {
        setAutoPaused(false);
        setAutoPauseReason('');
      }
      if (e.repeat) return;

      const buf = bufRef.current;
      const now = performance.now();
      if (buf.downMap.has(code)) return;
      buf.downMap.set(code, now); // transient pairing only; deleted on keyUp
      const keyClass = classifyPhysicalCode(code);
      buf.totalKeys += 1;
      const isBs = keyClass === 'BACKSPACE';
      if (isBs) buf.backspaceCount += 1;

      triggerKbVisual(isBs, keyClass, 0);

      let iki = 0;
      let flight = 0;
      let isPause = false;
      if (buf.lastDown > 0) {
        iki = now - buf.lastDown;
        if (iki > 15000) {
          // Idle / away >= 15s masked from cognitive pauses & IKI distribution
          buf.idleMaskedCount += 1;
        } else if (iki >= 1500) {
          buf.pauseCount += 1;
          isPause = true;
        }
        if (iki >= 20 && iki <= 5000) {
          buf.ikiVals.push(iki);
          if (buf.ikiVals.length > 2000) buf.ikiVals.shift();
        }
      }
      if (buf.lastUp > 0) flight = now - buf.lastUp;
      buf.lastDown = now;

      buf.seq += 1;
      const d = new Date();
      const t = d.toTimeString().slice(0, 8) + '.' + String(d.getMilliseconds()).padStart(3, '0');
      buf.recentKeys.push({
        seq: buf.seq,
        t,
        code: keyClass,
        hold: 0,
        iki: +Math.min(iki, 5000).toFixed(1),
        flight: +Math.max(-300, Math.min(flight, 5000)).toFixed(1),
        bs: isBs,
        pause: isPause,
        rawChar: null,
      });
      if (buf.recentKeys.length > 80) buf.recentKeys.shift();
      syncSnapshot(true, false, '');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = normalizePhysicalCode(e);
      if (actRunningRef.current && code === 'Space') {
        handleActiveRelease();
        return;
      }
      if (!passiveRunning || actRunningRef.current || isSensitiveTarget(e.target)) return;

      const buf = bufRef.current;
      const now = performance.now();
      const downAt = buf.downMap.get(code);
      if (downAt === undefined) return;
      buf.downMap.delete(code);

      const keyClass = classifyPhysicalCode(code);
      const hold = now - downAt;
      buf.lastUp = now;
      if (hold > 0 && hold < 15) {
        // Mask sub-physiological (<15ms) mechanical/synthetic bursts
        buf.outlierFilteredCount += 1;
        return;
      }
      if (hold >= 15 && hold <= 2000) {
        buf.holdVals.push(hold);
        if (buf.holdVals.length > 2000) buf.holdVals.shift();
        triggerKbVisual(keyClass === 'BACKSPACE', keyClass, hold);
        for (let i = buf.recentKeys.length - 1; i >= Math.max(0, buf.recentKeys.length - 4); i--) {
          if (buf.recentKeys[i].hold === 0) {
            buf.recentKeys[i].hold = +hold.toFixed(1);
            break;
          }
        }
        syncSnapshot(true, false, '');
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!passiveRunning || autoPaused) return;
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      if (dx === 0 && dy === 0) return;
      const buf = bufRef.current;
      buf.mouseMoveCount += 1;
      const now = performance.now();
      const dist = Math.hypot(dx, dy);
      const sx = Math.sign(dx);
      const sy = Math.sign(dy);
      let revNow = false;
      if (
        (sx !== 0 && buf.lastDxS !== 0 && sx !== buf.lastDxS) ||
        (sy !== 0 && buf.lastDyS !== 0 && sy !== buf.lastDyS)
      ) {
        buf.bRev += 1;
        buf.totalReversals += 1;
        revNow = true;
      }
      if (sx !== 0) buf.lastDxS = sx;
      if (sy !== 0) buf.lastDyS = sy;

      let instVel = 0;
      if (buf.lastMouseT > 0) {
        const dt = (now - buf.lastMouseT) / 1000;
        if (dt > 0.0001 && dt < 0.5) {
          buf.bDist += dist;
          buf.bDt += dt;
          instVel = Math.min(dist / dt, 5000);
        }
      }
      buf.lastMouseT = now;

      const cx = Math.max(64, Math.min(96, 80 + dx * 0.45));
      const cy = Math.max(54, Math.min(86, 70 + dy * 0.45));
      setHwPulse((prev) => ({
        ...prev,
        mousePulse: revNow && buf.bRev >= 3 ? 'rev' : 'move',
        mouseOffset: { x: cx, y: cy },
        mouseVel: instVel,
      }));
      if (msTimerRef.current) clearTimeout(msTimerRef.current);
      msTimerRef.current = window.setTimeout(() => {
        setHwPulse((prev) => ({ ...prev, mousePulse: 'none', mouseOffset: { x: 80, y: 70 } }));
      }, 240);

      if (!buf.bStart) buf.bStart = now;
      if (now - buf.bStart >= 350) {
        const vel = buf.bDt > 0.005 ? buf.bDist / buf.bDt : 0;
        buf.recentMouse.push({
          t: new Date().toTimeString().slice(0, 8),
          vel: +Math.min(vel, 6000).toFixed(1),
          rev: buf.bRev,
        });
        if (buf.recentMouse.length > 50) buf.recentMouse.shift();
        buf.bDist = 0;
        buf.bDt = 0;
        buf.bRev = 0;
        buf.bStart = now;
        syncSnapshot(true, autoPaused, autoPauseReason);
      }
    };

    const onVisChange = () => {
      if (passiveRunning && document.hidden) {
        bufRef.current.windowSwitches += 1;
        syncSnapshot(true, autoPaused, autoPauseReason);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [
    passiveRunning,
    autoPaused,
    autoPauseReason,
    switchTab,
    togglePassive,
    handleActivePress,
    handleActiveRelease,
    handleRunSelfCheck,
    syncSnapshot,
  ]);

  const commands: PaletteCommand[] = useMemo(
    () => [
      { id: 'tab1', group: '이동', label: '오늘의 모니터링 열기', shortcut: 'Alt+1', keywords: 'passive overview', onSelect: () => switchTab('passive') },
      { id: 'tab2', group: '이동', label: '90초 반응검사 (Go/No-Go) 열기', shortcut: 'Alt+2', keywords: 'active test', onSelect: () => switchTab('active') },
      { id: 'tab3', group: '이동', label: '프로필 · 보안 금고 열기', shortcut: 'Alt+3', keywords: 'vault aes security', onSelect: () => switchTab('vault') },
      { id: 'tab4', group: '이동', label: '의료진 리포트 열기', shortcut: 'Alt+4', keywords: 'clinician report', onSelect: () => switchTab('report') },
      { id: 'pass', group: '제어', label: passiveRunning ? 'Passive 키코드 측정 중지' : 'Passive 키코드 측정 시작', shortcut: 'Alt+P', keywords: 'toggle passive', onSelect: () => void togglePassive() },
      { id: 'det', group: '보기', label: detailsOpen ? '세부 지표 서랍 접기' : '세부 지표 서랍 펼치기', shortcut: 'Alt+D', keywords: 'details histogram stream', onSelect: () => setDetailsOpen((p) => !p) },
      { id: 'act', group: '검사', label: '15초/90초 반응검사 즉시 시작', keywords: 'start reaction test', onSelect: () => { switchTab('active'); startActiveTest(); } },
      { id: 'save', group: '보안', label: '현재 구간 AES-256-GCM 암호화 저장', keywords: 'encrypt save vault', onSelect: () => { switchTab('vault'); void handleSaveVault(); } },
      { id: 'sec', group: '보안', label: '실시간 SaMD 보안 자가점검 (6항목) 실행', shortcut: 'Alt+S', keywords: 'selfcheck sbom audit', onSelect: () => { switchTab('vault'); void handleRunSelfCheck(); } },
      { id: 'con', group: '보안', label: '목적별 3분리 동의 · 철회 창 열기', keywords: 'consent privacy', onSelect: () => setConsentOpen(true) },
      { id: 'thm', group: '테마', label: light ? '다크 모드 (#101217) 전환' : '라이트 모드 전환', keywords: 'theme dark light', onSelect: () => setLight((p) => !p) },
    ],
    [passiveRunning, detailsOpen, light, switchTab, togglePassive, startActiveTest, handleSaveVault, handleRunSelfCheck]
  );

  const actStats = useMemo(() => calcStats(actRts), [actRts]);
  const actHoldStats = useMemo(() => calcStats(actHolds), [actHolds]);
  const consentCount = (consent.c1 ? 1 : 0) + (consent.c2 ? 1 : 0) + (consent.c3 ? 1 : 0);
  const shareScopeText = shareScope === 'today' ? '오늘 세션' : shareScope === '7d' ? '최근 7일' : '최근 14일';

  const navItems: Array<{ id: TabKey; label: string; group: string; kbd: string; icon: typeof Activity }> = [
    { id: 'passive', label: '오늘의 모니터링', group: 'Monitoring', kbd: 'Alt+1', icon: Activity },
    { id: 'active', label: '90초 반응검사', group: 'Monitoring', kbd: 'Alt+2', icon: Clock },
    { id: 'vault', label: '프로필 · 보안 금고', group: 'Security & Clinical', kbd: 'Alt+3', icon: Lock },
    { id: 'report', label: '의료진 리포트', group: 'Security & Clinical', kbd: 'Alt+4', icon: FileText },
  ];

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* ===================== LEFT DESKTOP SIDEBAR (G HUB) ===================== */}
      <aside className="no-print hidden md:flex fixed left-0 top-0 bottom-0 w-[240px] z-40 flex-col bg-[var(--sidebar)] border-r border-[var(--line)] px-4 py-5 gap-4">
        <div className="flex items-center gap-2.5 px-1">
          <div className="w-9 h-9 rounded-[10px] bg-[var(--panel)] border border-[var(--primary-line)] grid place-items-center shrink-0">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none">
              <path d="M3 13C6 13 7.5 6 10.5 6C13.5 6 14.5 18 17.5 18C19.5 18 20.5 12 22 12" stroke="var(--primary)" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="10.5" cy="6" r="2.2" fill="var(--ink)" />
            </svg>
          </div>
          <div>
            <b className="block text-[15.5px] font-black tracking-tight leading-none text-[var(--ink)]">MentalTrace</b>
            <span className="block text-[9px] font-extrabold tracking-[0.1em] text-[var(--primary)] mt-1">
              PERSONAL MONITORING CENTER
            </span>
          </div>
        </div>

        <nav className="flex flex-col gap-1 flex-1" role="tablist" aria-label="주 메뉴">
          {['Monitoring', 'Security & Clinical'].map((grp, gi) => (
            <div key={grp} className={gi > 0 ? 'mt-2' : ''}>
              <div className="px-2.5 pt-1 pb-1.5 text-[9.5px] font-extrabold tracking-[0.09em] uppercase text-[var(--faint)]">
                {grp}
              </div>
              {navItems
                .filter((it) => it.group === grp)
                .map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-tab={item.id}
                      onClick={() => switchTab(item.id)}
                      className={`tab w-full flex items-center justify-between rounded-[10px] border px-3 py-2.5 text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'active bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary-line)] font-extrabold'
                          : 'border-transparent text-[var(--muted)] font-bold hover:bg-[var(--panel)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      <kbd className="opacity-70">{item.kbd}</kbd>
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="border-t border-[var(--line)] pt-3.5 flex flex-col gap-2">
          <div className="rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-2.5 flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10.5px] font-extrabold text-[var(--primary)]">
              <span>RAW TEXT: 0 BYTE</span>
              <span>● 로컬 보호</span>
            </div>
            <div id="mode-badge" className="text-[10.5px] font-semibold text-[var(--muted)] leading-snug">
              {isDemoInitial ? '샘플 데이터 미리보기 (시연용)' : '물리 키코드(e.code) · 브라우저 독립'}
            </div>
          </div>
          <Button id="btn-open-consent" type="button" variant="outline" className="justify-between" onClick={() => setConsentOpen(true)}>
            <span>🛡 동의 · 보안 설정</span>
            <span id="side-consent-dot">{consentCount}/3</span>
          </Button>
          <Button id="btn-theme" type="button" variant="outline" className="justify-between" onClick={() => setLight((p) => !p)}>
            <span>{light ? '🌙 다크 모드로 전환' : '☀ 라이트 모드로 전환'}</span>
            {light ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </aside>

      {/* ===================== MOBILE BOTTOM DOCK (<= 760px) ===================== */}
      <nav
        className="no-print flex md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--sidebar)] border-t border-[var(--line)] justify-around px-1.5 py-1.5"
        role="tablist"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-tab={item.id}
              onClick={() => switchTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                active ? 'bg-[var(--primary-soft)] text-[var(--primary)]' : 'text-[var(--muted)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label.replace('오늘의 ', '').replace('프로필 · ', '')}</span>
            </button>
          );
        })}
      </nav>

      {/* ===================== MAIN COLUMN ===================== */}
      <div className="print-main flex-1 md:ml-[240px] min-w-0 flex flex-col pb-20 md:pb-0">
        {/* Sticky Control Center Bar (Synapse 4) */}
        <header className="no-print sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--sidebar)]/95 backdrop-blur-md px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[10.5px] font-extrabold tracking-[0.07em] uppercase text-[var(--muted)]">용량 프로필</span>
            <div id="top-dose-seg" className="inline-flex rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] p-0.5 gap-0.5">
              {['18mg 기준선', '27mg 변경 후'].map((d) => (
                <button
                  key={d}
                  type="button"
                  data-dose={d}
                  onClick={() => setSelectedDose(d)}
                  className={`dose-sync rounded-[7px] px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer ${
                    selectedDose === d
                      ? 'active bg-[var(--primary)] text-[var(--on-primary)] font-extrabold'
                      : 'text-[var(--muted)] font-bold hover:text-[var(--ink)]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <Badge id="engine-chip" variant="neutral">
              물리 키코드(e.code)
            </Badge>
            {passiveRunning && autoPaused && (
              <Badge id="status-warn" variant="amber">
                ⚠ {autoPauseReason}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              id="btn-open-cmd"
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPaletteOpen(true)}
              title="키보드 커맨드 팔레트 (Ctrl+K)"
            >
              <Command className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span className="hidden sm:inline">명령</span>
              <kbd>Ctrl+K</kbd>
            </Button>
            <div className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-1.5 text-[12.5px] font-extrabold">
              <span
                id="rec-dot"
                className={`w-2 h-2 rounded-full ${
                  passiveRunning ? (autoPaused ? 'bg-[var(--amber)]' : 'bg-[var(--primary)]') : 'bg-[var(--faint)]'
                }`}
              />
              <span id="session-timer">{elapsedText}</span>
            </div>
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11.5px] font-extrabold transition-colors ${
                passiveRunning && !autoPaused
                  ? 'border-[var(--primary-line)] bg-[var(--primary-soft)] text-[var(--primary)]'
                  : 'border-[var(--line)] bg-[var(--panel)] text-[var(--slate)]'
              }`}
            >
              <Switch id="btn-master" checked={passiveRunning} onCheckedChange={(v) => void togglePassive(v)} />
              <span id="master-lbl">{passiveRunning ? (autoPaused ? '일시정지됨' : 'PASSIVE ON') : 'PASSIVE OFF'}</span>
            </div>
            <Button id="btn-reset" type="button" variant="outline" size="sm" onClick={() => void handleReset()}>
              <RotateCcw className="w-3.5 h-3.5" />
              초기화
            </Button>
            <Button
              id="btn-csv"
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                exportMetricsCsv(snap.recentKeys);
                showToast('물리 키코드·시간 지표를 CSV로 저장했습니다 (글자 없음).');
              }}
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </Button>
          </div>
        </header>

        <main className="p-4 md:p-6 max-w-[1400px] w-full mx-auto">
          {/* ===================== TAB 1: OVERVIEW / DAILY MONITORING ===================== */}
          {tab === 'passive' && (
            <section id="view-passive" className="space-y-3.5">
              {/* G HUB 3-Module Overview Hero */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                <Card className="border-[var(--primary-line)] flex flex-col justify-between gap-2.5">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-extrabold tracking-[0.08em] text-[var(--primary)]">01 · ACTIVE ANCHOR</span>
                      <span className="font-bold text-[var(--muted)]">오늘 권장 1회</span>
                    </div>
                    <div className="text-[15px] font-extrabold mt-1">비언어 시각 반응 검사</div>
                    <div id="ov-rtv" className="text-[13px] font-semibold text-[var(--slate)] mt-0.5">
                      {snap.lastActive
                        ? `최근 RTV ${snap.lastActive.rtvSd} ms · 평균 ${snap.lastActive.meanRt} ms`
                        : '대기 중 · 15초 / 90초 선택 가능'}
                    </div>
                  </div>
                  <div>
                    <Button id="btn-hero-active" type="button" onClick={() => switchTab('active')}>
                      ▶ 반응 검사 시작
                    </Button>
                  </div>
                </Card>

                <Card className="flex flex-col justify-between gap-2.5">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-extrabold tracking-[0.08em] text-[var(--primary)]">02 · PASSIVE KEYCODE</span>
                      <Badge variant="neutral" className="py-0.5 text-[10px]">
                        원문 0 Byte
                      </Badge>
                    </div>
                    <div className="text-[15px] font-extrabold mt-1">일상 입력 패턴 계측 (e.code)</div>
                    <div id="ov-passive" className="text-[13px] font-semibold text-[var(--slate)] mt-0.5">
                      {passiveRunning
                        ? autoPaused
                          ? `⚠ ${autoPauseReason}`
                          : `측정 중 · IKI ${snap.ikiMean > 0 ? snap.ikiMean + ' ms' : '--'} · ${snap.totalKeys}회`
                        : snap.totalKeys > 0
                          ? `누적 ${snap.totalKeys}회 · IKI ${snap.ikiMean} ms (SD ${snap.ikiSd})`
                          : '상단 스위치 OFF · 글자 원문 미수집'}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>비밀번호창 자동 일시정지</span>
                    <kbd>Alt+P</kbd>
                  </div>
                </Card>

                <Card className="flex flex-col justify-between gap-2.5">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-extrabold tracking-[0.08em] text-[var(--primary)]">03 · CLINICAL SUMMARY</span>
                      <span className="font-bold text-[var(--muted)]">AES-256-GCM</span>
                    </div>
                    <div className="text-[15px] font-extrabold mt-1">기록 추이 · 의료진 리포트</div>
                    <div id="ov-history" className="text-[13px] font-semibold text-[var(--slate)] mt-0.5">
                      {vaultHistory.length
                        ? `암호 저장 ${vaultHistory.length}건 · ${vaultHistory[vaultHistory.length - 1].dose}`
                        : '저장된 구간 요약 0건'}
                    </div>
                  </div>
                  <div>
                    <Button id="btn-hero-report" type="button" variant="outline" onClick={() => switchTab('report')}>
                      리포트 보기 →
                    </Button>
                  </div>
                </Card>
              </div>

              {/* Focused 2-Column Workspace */}
              <div className="grid grid-cols-12 gap-3.5">
                <Card className="col-span-12 lg:col-span-7">
                  <CardHeader>
                    <div>
                      <CardTitle>실시간 입력 간격(IKI) 추이 · 최근 45회</CardTitle>
                      <div className="flex flex-wrap gap-3 mt-1.5 text-[11px] font-bold text-[var(--slate)]">
                        <span className="inline-flex items-center gap-1.5">
                          <i className="w-2 h-2 rounded-[3px] bg-[#64debe] inline-block" /> 안정 입력
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <i className="w-2 h-2 rounded-[3px] bg-[#7dd3fc] inline-block" /> 백스페이스
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <i className="w-2 h-2 rounded-[3px] bg-[#f59e0b] inline-block" /> 지연·멈춤 (&gt;600ms)
                        </span>
                      </div>
                    </div>
                    <Badge>e.key 미참조 · 익명 키 분류</Badge>
                  </CardHeader>

                  <IkiOscilloscope keysData={snap.recentKeys} light={light} />

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-3">
                    <div className="rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-2">
                      <span className="block text-[10.5px] font-bold text-[var(--muted)]">평균 키 누름 (Hold)</span>
                      <span id="k-hold" className="block text-[17px] font-extrabold mt-0.5">
                        {snap.holdMean > 0 ? `${snap.holdMean} ms` : '-- ms'}
                      </span>
                      <span className="block text-[10px] text-[var(--faint)]">
                        SD {snap.holdSd} · IQR {snap.holdIqr} ms
                      </span>
                    </div>
                    <div className="rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-2">
                      <span className="block text-[10.5px] font-bold text-[var(--muted)]">평균 입력 간격 (IKI)</span>
                      <span id="k-iki" className="block text-[17px] font-extrabold mt-0.5">
                        {snap.ikiMean > 0 ? `${snap.ikiMean} ms` : '-- ms'}
                      </span>
                      <span className="block text-[10px] text-[var(--faint)]">
                        누적 {snap.totalKeys}회 · 중앙값 {snap.ikiMedian} · P90 {snap.ikiP90} ms
                      </span>
                    </div>
                    <div className="rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-2">
                      <span className="block text-[10.5px] font-bold text-[var(--muted)]">일상 리듬 변동성 (SD)</span>
                      <span id="k-ikisd" className="block text-[17px] font-extrabold mt-0.5">
                        {snap.ikiSd > 0 ? `${snap.ikiSd} ms` : '-- ms'}
                      </span>
                      <span className="block text-[10px] text-[var(--faint)]">
                        CV {snap.ikiCv}% · IQR {snap.ikiIqr} ms · Z {snap.ikiRobustZ >= 0 ? `+${snap.ikiRobustZ}` : snap.ikiRobustZ}
                      </span>
                    </div>
                    <div className="rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-2">
                      <span className="block text-[10.5px] font-bold text-[var(--muted)]">입력 멈춤 (1.5~15초)</span>
                      <span id="k-pause" className="block text-[17px] font-extrabold mt-0.5">
                        {snap.pauseCount}회
                      </span>
                      <span className="block text-[10px] text-[var(--faint)]">
                        15초↑ 유휴 마스킹 {snap.idleMaskedCount}건 분리
                      </span>
                    </div>
                    <div className="rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-2">
                      <span className="block text-[10.5px] font-bold text-[var(--muted)]">백스페이스 입력 비율</span>
                      <span id="k-bs" className="block text-[17px] font-extrabold mt-0.5">
                        {snap.backspacePct}%
                      </span>
                      <span className="block text-[10px] text-[var(--faint)]">Backspace {snap.backspaceCount}회</span>
                    </div>
                    <div className="rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] px-3 py-2">
                      <span className="block text-[10.5px] font-bold text-[var(--muted)]">창 전환 · 마우스 방향 전환</span>
                      <span id="k-sw" className="block text-[17px] font-extrabold mt-0.5">
                        {snap.windowSwitches} · {snap.totalReversals}
                      </span>
                      <span className="block text-[10px] text-[var(--faint)]">키:마우스 비 {snap.kbMouseRatio} · 좌표 미수집</span>
                    </div>
                  </div>
                </Card>

                <Card className="col-span-12 lg:col-span-5">
                  <CardHeader>
                    <div>
                      <CardTitle>입력장치 계측 &amp; 보안 테스트</CardTitle>
                      <CardDescription>상단 스위치를 ON으로 켜고 자유롭게 입력해 보세요.</CardDescription>
                    </div>
                  </CardHeader>

                  <HardwareMonitor {...hwPulse} />

                  <textarea
                    ref={practiceRef}
                    id="practice-box"
                    className="w-full h-[104px] rounded-[10px] border border-dashed border-[var(--line-hover)] bg-[var(--panel3)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-solid focus:border-[var(--primary)] outline-none"
                    placeholder="예: 오늘 아침 8시 15분에 약을 복용했고, 오전에는 집중이 잘 유지됐지만 오후 4시 이후 피로가 올라왔다."
                  />

                  <div className="mt-2.5 rounded-[10px] border border-dashed border-[var(--line)] bg-[var(--panel2)] p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--slate)] mb-1.5">
                      <span>🔒 보안 검증 · 비밀번호 입력창 자동 일시정지</span>
                      <Badge id="pwd-guard-pill" variant={pwdBlocked ? 'amber' : 'default'}>
                        {pwdGuardLabel}
                      </Badge>
                    </div>
                    <input
                      ref={pwdInputRef}
                      id="pwd-guard-test"
                      type="password"
                      autoComplete="off"
                      placeholder="여기에 입력해 보세요 → 즉시 자동 일시정지 (수집 0건)"
                      onFocus={() => {
                        setPwdBlocked(true);
                        setPwdGuardLabel('⚠ 차단 작동 · 0건 수집');
                        setDetailsOpen(true);
                        if (passiveRunning) {
                          setAutoPaused(true);
                          setAutoPauseReason('비밀번호 입력창 감지 (수집 0건)');
                          syncSnapshot(true, true, '비밀번호 입력창 감지 (수집 0건)');
                          void appendAudit('PASSWORD_AUTO_PAUSE', '민감 입력창(type=password) 포커스 · 수집 차단');
                          showToast('보안 일시정지 — 비밀번호 입력창에서는 키·마우스를 수집하지 않습니다.');
                        }
                      }}
                      onKeyDown={() => {
                        setPwdBlocked(true);
                        setPwdGuardLabel('⚠ 입력 차단됨 · 0건');
                      }}
                      onBlur={(e) => {
                        e.currentTarget.value = '';
                        setPwdBlocked(false);
                        setPwdGuardLabel('차단 검증 완료');
                        if (autoPaused) {
                          setAutoPaused(false);
                          setAutoPauseReason('');
                          syncSnapshot(passiveRunning, false, '');
                        }
                      }}
                      className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel3)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--amber)]"
                    />
                  </div>
                </Card>
              </div>

              {/* Progressive Disclosure Collapsible Drawer (Radix UI) */}
              <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
                <div className="flex items-center justify-between gap-2.5 flex-wrap">
                  <span className="text-xs text-[var(--muted)]">
                    초기 화면 집중을 위해 세부 분포 · 물리 키코드 스트림 · 마우스 속도 그래프는 필요할 때 펼쳐서 확인합니다.
                  </span>
                  <CollapsibleTrigger asChild>
                    <Button id="btn-toggle-details" type="button" variant="outline">
                      {detailsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>{detailsOpen ? '세부 지표 · 0 Byte 스트림 접기' : '세부 지표 · 0 Byte 스트림 펼치기'}</span>
                      <kbd>Alt+D</kbd>
                    </Button>
                  </CollapsibleTrigger>
                </div>

                <CollapsibleContent className="mt-3.5">
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>입력 간격 분포 (우측 꼬리 τ)</CardTitle>
                          <CardDescription>간헐적 지연이 늘수록 오른쪽 호박색 꼬리 빈도가 증가합니다</CardDescription>
                        </div>
                      </CardHeader>
                      <IkiHistogram bins={snap.ikiHist} light={light} />
                    </Card>

                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>원문 미저장 확인 스트림</CardTitle>
                          <CardDescription>익명 키 분류(CHAR_KEY/BACKSPACE) 시간만 기록하고 글자·키는 폐기(rawChar: null)</CardDescription>
                        </div>
                        <Badge variant="neutral">0 Byte 증명</Badge>
                      </CardHeader>
                      <div
                        id="term"
                        className="h-[185px] overflow-y-auto rounded-[11px] border border-[var(--line)] bg-[#0d1015] p-3 font-mono text-[11px] leading-relaxed text-[#c9d1d9]"
                      >
                        {passiveRunning && autoPaused && (
                          <div className="border-b border-white/10 py-0.5 text-[#f59e0b] font-extrabold">
                            [보안 일시정지] {autoPauseReason} — 수집 차단됨 (0건 기록)
                          </div>
                        )}
                        {snap.recentKeys.length ? (
                          snap.recentKeys
                            .slice(-16)
                            .reverse()
                            .map((k) => (
                              <div key={k.seq} className="border-b border-white/10 py-0.5 truncate">
                                <span className="text-[#6b7683]">
                                  #{k.seq} {k.t} [{k.code}]
                                </span>{' '}
                                누름 {k.hold}ms · 간격 {k.iki}ms
                                {k.bs ? ' · ⌫' : ''}
                                {k.pause && <span className="text-[#f59e0b] font-bold"> [중단]</span>} ·{' '}
                                <span className="text-[#64debe] font-extrabold">글자 null</span>
                              </div>
                            ))
                        ) : (
                          <div className="text-[#6b7683]">
                            [대기 중] PASSIVE 스위치를 ON으로 켜고 입력하면 물리 키코드 시간 패킷이 표시됩니다.
                          </div>
                        )}
                      </div>
                    </Card>

                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>마우스 상대 이동 속도 (dx, dy)</CardTitle>
                          <CardDescription>호박색 점: 방향 급전환 구간 (수정 움직임 후보)</CardDescription>
                        </div>
                      </CardHeader>
                      <MouseVelocityChart samples={snap.recentMouse} light={light} />
                    </Card>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </section>
          )}

          {/* ===================== TAB 2: ACTIVE 90s/15s REACTION TEST ===================== */}
          {tab === 'active' && (
            <section id="view-active" className="grid grid-cols-12 gap-3.5">
              <Card className="col-span-12 lg:col-span-7">
                <CardHeader className="flex-wrap">
                  <div>
                    <CardTitle>단기 표준화 비언어 시각 반응검사 (Active Anchor)</CardTitle>
                    <CardDescription>민트 사각형(Go)에 반응하고, 분홍 원(No-Go)에는 참으세요</CardDescription>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="inline-flex rounded-[10px] border border-[var(--line)] bg-[var(--panel3)] p-0.5 gap-0.5">
                      {[15, 90].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          disabled={actRunning}
                          onClick={() => {
                            setActDurSec(sec as 15 | 90);
                            setArenaChip(`대기 중 · 00:00 / ${formatElapsed(sec * 1000)}`);
                          }}
                          className={`rounded-[7px] px-2.5 py-1 text-[11.5px] cursor-pointer ${
                            actDurSec === sec
                              ? 'bg-[var(--primary)] text-[var(--on-primary)] font-extrabold'
                              : 'text-[var(--muted)] font-bold'
                          }`}
                        >
                          {sec === 15 ? '시연 15초' : '표준 90초'}
                        </button>
                      ))}
                    </div>
                    <Button id="btn-start-active" type="button" onClick={startActiveTest}>
                      {actRunning ? '진행 중...' : arenaDoneMsg ? '↺ 다시 검사' : '▶ 검사 시작'}
                    </Button>
                  </div>
                </CardHeader>

                <div className="h-[5px] w-full rounded-full bg-[var(--panel3)] overflow-hidden">
                  <div className="h-full bg-[var(--primary)] transition-[width] duration-100" style={{ width: `${actProgPct}%` }} />
                </div>

                <div
                  id="arena"
                  tabIndex={0}
                  onMouseDown={handleActivePress}
                  onMouseUp={handleActiveRelease}
                  onTouchStart={(e) => {
                    if (actRunning) {
                      e.preventDefault();
                      handleActivePress();
                    }
                  }}
                  onTouchEnd={(e) => {
                    if (actRunning) {
                      e.preventDefault();
                      handleActiveRelease();
                    }
                  }}
                  className="my-3 h-[310px] rounded-[14px] relative overflow-hidden border border-[var(--line)] bg-[radial-gradient(circle_at_50%_42%,#192028_0%,#0f1217_75%)] flex flex-col items-center justify-center cursor-pointer select-none touch-manipulation"
                >
                  <span className="hidden sm:inline-flex items-center gap-1 absolute top-3.5 right-4 text-[11px] font-bold text-[#929ca7]">
                    <kbd>Space</kbd> (e.code) 또는 클릭·터치
                  </span>
                  {!actRunning && (
                    <div className="text-center px-6 text-sm font-semibold text-[#c9d1d9] leading-relaxed">
                      {arenaDoneMsg ? (
                        <>
                          <strong className="text-[#f2f6f5]">검사 완료</strong>
                          <br />
                          결과가 의료진 리포트에 반영되었습니다.
                        </>
                      ) : (
                        <>
                          <strong className="text-[#f2f6f5]">검사 시작</strong>을 누르면 자극이 무작위로 출현합니다.
                          <div className="flex gap-4 justify-center mt-3 text-[12.5px]">
                            <span className="inline-flex items-center gap-1.5">
                              <i className="w-3 h-3 rounded-[4px] bg-[#64debe] inline-block" /> 민트 사각형 → 즉시 반응
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <i className="w-3 h-3 rounded-full border-2 border-dashed border-[#fb7185] inline-block" /> 분홍 원 → 참기
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  {actStim === 'go' && (
                    <div id="stim-go" className="w-[92px] h-[92px] rounded-[18px] bg-[#64debe] border-[3px] border-[#a7f3d0]" />
                  )}
                  {actStim === 'nogo' && (
                    <div
                      id="stim-nogo"
                      className="w-[90px] h-[90px] rounded-full bg-[rgba(251,113,133,.20)] border-[3px] border-dashed border-[#fb7185] text-[#fda4af] text-[32px] font-black flex items-center justify-center"
                    >
                      ×
                    </div>
                  )}
                  <div className="absolute bottom-4 px-3.5 py-1.5 rounded-full bg-[#101217]/90 border border-[var(--line)] text-[var(--primary)] text-xs font-extrabold">
                    {arenaChip}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-[12px] border border-[var(--line)] bg-[var(--panel3)] p-3">
                    <span className="block text-[11px] font-bold text-[var(--muted)]">평균 반응시간</span>
                    <span className="block text-[19px] font-black mt-0.5">{actRts.length ? `${actStats.mean.toFixed(1)} ms` : '-- ms'}</span>
                  </div>
                  <div className="rounded-[12px] border border-[var(--line)] bg-[var(--panel3)] p-3">
                    <span className="block text-[11px] font-bold text-[var(--muted)]">반응시간 변동성 (SD)</span>
                    <span className="block text-[19px] font-black mt-0.5 text-[var(--primary)]">
                      {actRts.length > 1 ? `${actStats.sd.toFixed(1)} ms` : '-- ms'}
                    </span>
                    <span className="block text-[10px] text-[var(--faint)]">
                      CV {actStats.cv.toFixed(1)}% · IQR {actStats.iqr.toFixed(1)} ms
                    </span>
                  </div>
                  <div className="rounded-[12px] border border-[var(--line)] bg-[var(--panel3)] p-3">
                    <span className="block text-[11px] font-bold text-[var(--muted)]">평균 키 누름</span>
                    <span className="block text-[19px] font-black mt-0.5 text-[var(--sky)]">
                      {actHolds.length ? `${actHoldStats.mean.toFixed(1)} ms` : '-- ms'}
                    </span>
                  </div>
                  <div className="rounded-[12px] border border-[var(--line)] bg-[var(--panel3)] p-3">
                    <span className="block text-[11px] font-bold text-[var(--muted)]">누락 · 억제 실패</span>
                    <span className="block text-[19px] font-black mt-0.5 text-[var(--amber)]">
                      {actOm} · {actCom}
                    </span>
                  </div>
                </div>
              </Card>

              <Card className="col-span-12 lg:col-span-5">
                <CardHeader>
                  <div>
                    <CardTitle>시행별 반응시간(RT) 추이</CardTitle>
                    <CardDescription>호박색 막대: 개인 평균 + 1.2SD 초과 주의 이탈 시행</CardDescription>
                  </div>
                  <Badge variant="neutral">Space e.code</Badge>
                </CardHeader>
                <ActiveRtBars rts={actRts} light={light} />
                <div className="mt-3 rounded-[12px] border border-[var(--line)] bg-[var(--panel3)] p-3 text-[11.8px] text-[var(--slate)] leading-relaxed">
                  <b className="text-[var(--primary)]">추정 안정성 원칙 (Kofler et al., 2013)</b>
                  <br />
                  단일 세션에서는 견고한 SD·CV·IQR을 기본 산출하며, Ex-Gaussian(μ, σ, τ)은 다회 측정 누적(Pooling) 안정성 확인 후 보조 모형으로만 사용합니다.
                </div>
              </Card>
            </section>
          )}

          {/* ===================== TAB 3: PROFILE & ENCRYPTED VAULT ===================== */}
          {tab === 'vault' && (
            <section id="view-vault" className="space-y-3.5">
              <div className="grid grid-cols-12 gap-3.5">
                <Card className="col-span-12 lg:col-span-5">
                  <CardHeader>
                    <div>
                      <CardTitle>복약 · 컨디션 체크인 &amp; 암호화 저장</CardTitle>
                      <CardDescription>
                        개인 기준선 대비 Robust Z-score {snap.ikiRobustZ >= 0 ? `+${snap.ikiRobustZ}` : snap.ikiRobustZ} · 유휴 마스킹 {snap.idleMaskedCount}건 · 이상치 필터 {snap.outlierFilteredCount}건
                      </CardDescription>
                    </div>
                  </CardHeader>

                  <span className="block text-[11.5px] font-extrabold text-[var(--muted)] mb-2">현재 복약 용량 프로필</span>
                  <div className="grid grid-cols-2 gap-2 mb-4">
                    {[
                      { dose: '18mg 기준선', sub: '초기 기준선', label: '18mg' },
                      { dose: '27mg 변경 후', sub: '용량 변경 후', label: '27mg' },
                    ].map((d) => (
                      <button
                        key={d.dose}
                        type="button"
                        onClick={() => setSelectedDose(d.dose)}
                        className={`rounded-[11px] border px-3 py-2.5 text-left cursor-pointer transition-colors ${
                          selectedDose === d.dose
                            ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--panel3)] text-[var(--slate)]'
                        }`}
                      >
                        <div className="text-[13px] font-extrabold">{d.label}</div>
                        <small className="block text-[11px] font-semibold text-[var(--muted)] mt-0.5">{d.sub}</small>
                      </button>
                    ))}
                  </div>

                  <div className="space-y-3.5">
                    <div>
                      <div className="flex justify-between text-[12.5px] font-extrabold mb-1">
                        <span>지금 느끼는 집중력</span>
                        <strong className="text-[var(--primary)]">{focusScore} / 10</strong>
                      </div>
                      <Slider min={1} max={10} step={1} value={[focusScore]} onValueChange={([v]) => setFocusScore(v)} />
                      <div className="flex justify-between text-[10px] font-bold text-[var(--faint)]">
                        <span>매우 낮음</span>
                        <span>매우 높음</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[12.5px] font-extrabold mb-1">
                        <span>피로 · 졸림</span>
                        <strong className="text-[var(--amber)]">{fatigueScore} / 10</strong>
                      </div>
                      <Slider min={1} max={10} step={1} value={[fatigueScore]} onValueChange={([v]) => setFatigueScore(v)} />
                      <div className="flex justify-between text-[10px] font-bold text-[var(--faint)]">
                        <span>없음</span>
                        <span>매우 심함</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[12.5px] font-extrabold mb-1">
                        <span>어젯밤 수면 시간</span>
                        <strong className="text-[var(--sky)]">{sleepHours}시간</strong>
                      </div>
                      <Slider min={3} max={10} step={0.5} value={[sleepHours]} onValueChange={([v]) => setSleepHours(v)} />
                      <div className="flex justify-between text-[10px] font-bold text-[var(--faint)]">
                        <span>3시간</span>
                        <span>10시간</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2.5 mt-4">
                    <Button id="btn-save-vault" type="button" className="flex-1 py-2.5" onClick={() => void handleSaveVault()}>
                      🔒 현재 구간 암호화 저장
                    </Button>
                    <Button
                      id="btn-wipe-vault"
                      type="button"
                      variant="destructive"
                      onClick={async () => {
                        vaultKeyRef.current = null;
                        setCiphers([]);
                        setVaultHistory([]);
                        zeroVolatileInputs();
                        setVaultMsg('✓ 비추출 암호키·암호문·입력창 완전 파기 완료');
                        await appendAudit('CRYPTO_SHRED_WIPE', '사용자 요청 전체 파기(Crypto-Shredding)');
                        showToast('암호키 및 로컬 금고를 완전히 파기했습니다.');
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      전체 파기
                    </Button>
                  </div>
                  <div className="mt-2.5 text-xs font-bold text-[var(--primary)] min-h-[18px]">{vaultMsg}</div>
                </Card>

                <Card className="col-span-12 lg:col-span-7">
                  <CardHeader>
                    <div>
                      <CardTitle>로컬 보안 금고 저장 내역 (기준선 대비 변화 Δ)</CardTitle>
                      <CardDescription>원문 0 Byte 구간 통계 요약 · SHA-256 무결성 해시 검증</CardDescription>
                    </div>
                    <Badge>AES-256-GCM · SHA-256</Badge>
                  </CardHeader>
                  <div className="overflow-x-auto rounded-[12px] border border-[var(--line)]">
                    <table className="w-full text-xs border-collapse min-w-[520px]">
                      <thead>
                        <tr className="bg-[var(--panel3)] text-[var(--muted)] font-extrabold text-left border-b border-[var(--line)]">
                          <th className="p-2.5">저장 시각</th>
                          <th className="p-2.5">용량 프로필</th>
                          <th className="p-2.5">집중·피로·수면</th>
                          <th className="p-2.5">반응 변동성</th>
                          <th className="p-2.5">입력 간격(SD)</th>
                          <th className="p-2.5">SHA-256 해시</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vaultHistory.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-7 text-center text-[var(--muted)]">
                              아직 저장된 기록이 없습니다. 왼쪽에서 첫 기준선을 저장해 보세요.
                            </td>
                          </tr>
                        ) : (
                          vaultHistory
                            .slice()
                            .reverse()
                            .map((v) => (
                              <tr key={v.id} className="border-b border-[var(--line)] last:border-b-0 text-[var(--slate)] font-semibold">
                                <td className="p-2.5">{v.ts}</td>
                                <td className="p-2.5">
                                  <span
                                    className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                                      v.dose.includes('18')
                                        ? 'bg-[var(--panel3)] text-[var(--muted)]'
                                        : 'bg-[var(--primary-soft)] text-[var(--primary)]'
                                    }`}
                                  >
                                    {v.dose}
                                  </span>
                                </td>
                                <td className="p-2.5">
                                  {v.focus} · {v.fatigue} · {v.sleep}h
                                </td>
                                <td className="p-2.5">{v.activeRtv} ms</td>
                                <td className="p-2.5">
                                  {v.ikiMean} ({v.ikiSd}) ms
                                </td>
                                <td className="p-2.5 font-mono text-[11px] text-[var(--primary)]">{v.hash}…</td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>

              {/* Security, Privacy & Medical Law Compliance Strip */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>보안 아키텍처 · 개인정보 · 의료법 준수 현황</CardTitle>
                    <CardDescription>민감 건강정보 로컬 처리, 목적별 3분리 동의 및 자동 진단·처방 불가 법적 경계를 실시간으로 보장합니다</CardDescription>
                  </div>
                  <Badge variant="neutral">식약처 고시 제2025-30호</Badge>
                </CardHeader>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  <div className="rounded-[11px] border border-[var(--line)] bg-[var(--panel2)] p-3 space-y-1.5">
                    <div className="text-[11.5px] font-extrabold text-[var(--ink)]">🛡 원문 0 Byte · 민감창 차단</div>
                    <div className="text-[11px] text-[var(--muted)] leading-relaxed">
                      <code>e.key</code> 미참조 · 물리 <code>e.code</code>만 계측 · 비밀번호/보안창 포커스 시 즉시 차단
                    </div>
                  </div>
                  <div className="rounded-[11px] border border-[var(--line)] bg-[var(--panel2)] p-3 space-y-1.5">
                    <div className="text-[11.5px] font-extrabold text-[var(--ink)]">🔐 로컬 암호화 · 즉시 파기</div>
                    <div className="text-[11px] text-[var(--muted)] leading-relaxed">
                      비추출 <code>AES-256-GCM</code> · <code>SHA-256</code> 해시체인 · 1클릭 키 파기(Crypto-Shredding)
                    </div>
                  </div>
                  <div className="rounded-[11px] border border-[var(--line)] bg-[var(--panel2)] p-3 space-y-2">
                    <div className="text-[11.5px] font-extrabold text-[var(--ink)]">📋 목적별 3분리 동의 (제23조)</div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant={consent.c1 ? 'default' : 'neutral'} className="px-2 py-0.5 text-[10px]">
                        ① 로컬 {consent.c1 ? 'ON' : 'OFF'}
                      </Badge>
                      <Badge variant={consent.c2 ? 'default' : 'neutral'} className="px-2 py-0.5 text-[10px]">
                        ② 키코드 {consent.c2 ? 'ON' : 'OFF'}
                      </Badge>
                      <Badge variant={consent.c3 ? 'default' : 'neutral'} className="px-2 py-0.5 text-[10px]">
                        ③ 공유 {consent.c3 ? 'ON' : 'OFF'}
                      </Badge>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => setConsentOpen(true)}>
                      동의 변경 · 철회
                    </Button>
                  </div>
                  <div className="rounded-[11px] border border-[var(--line)] bg-[var(--panel2)] p-3 space-y-1.5">
                    <div className="text-[11.5px] font-extrabold text-[var(--ink)]">⚖ 의료법 제27조 · SaMD 경계</div>
                    <div className="text-[11px] text-[var(--muted)] leading-relaxed">
                      질환 자동 진단·용량 자동 처방 불가 · 환자/의료진 뷰 분리 · CycloneDX SBOM · CSP/HSTS
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 pt-3.5 border-t border-[var(--line)] flex items-center justify-between gap-2.5 flex-wrap">
                  <div>
                    <strong className="text-[12.5px] text-[var(--ink)]">실시간 SaMD 보안·법적 준수 검증 (6대 항목 런타임 실측)</strong>
                    <span id="selfcheck-summary" className="ml-2 text-[11px] text-[var(--muted)]">
                      {selfSummary}
                    </span>
                  </div>
                  <Button id="btn-run-selfcheck" type="button" size="sm" onClick={() => void handleRunSelfCheck()}>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    실시간 보안 자가점검 실행 (6항목)
                  </Button>
                </div>

                <div id="selfcheck-grid" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 mt-2.5">
                  {(selfChecks ?? [
                    { name: '1. HTTPS 보안 컨텍스트', ok: null, detail: 'window.isSecureContext 확인 대기' },
                    { name: '2. AES-256-GCM 암복호화 왕복', ok: null, detail: '비추출 키 실암호화 검증 대기' },
                    { name: '3. 원문 0 Byte · 물리 키코드 검사', ok: null, detail: '메모리·스토리지 원문 스캔 대기' },
                    { name: '4. 외부 전송 0건 (Zero Exfil)', ok: null, detail: 'Resource Timing 외부 도메인 확인 대기' },
                    { name: '5. 암호 금고 · 감사 해시체인', ok: null, detail: 'SHA-256 연쇄 검증 대기' },
                    { name: '6. SBOM(CycloneDX) · 법적 경계', ok: null, detail: 'SBOM · 3분리 동의 · 제27조 확인 대기' },
                  ]).map((item) => (
                    <div
                      key={item.name}
                      className={`rounded-[9px] border p-2.5 flex flex-col gap-1 ${
                        item.ok === true
                          ? 'border-[var(--primary-line)] bg-[var(--primary-soft)]'
                          : item.ok === false
                            ? 'border-[var(--rose-line)] bg-[var(--rose-soft)]'
                            : 'border-[var(--line)] bg-[var(--panel3)]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-extrabold">
                        <span>{item.name}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                            item.ok === true
                              ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                              : item.ok === false
                                ? 'bg-[var(--rose)] text-[#101217]'
                                : 'bg-[var(--panel2)] text-[var(--muted)]'
                          }`}
                        >
                          {item.ok === true ? 'PASS' : item.ok === false ? 'CHECK' : '대기'}
                        </span>
                      </div>
                      <div className="text-[10.5px] font-mono text-[var(--muted)] break-all">{item.detail}</div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mt-3">
                  <div className="rounded-[10px] border border-[var(--line)] bg-[#0d1015] p-3">
                    <div className="flex items-center justify-between text-[11px] font-extrabold text-[#f2f6f5] mb-1.5">
                      <span>🔒 AES-256-GCM 실제 저장 암호문 &amp; 해시체인 프리뷰</span>
                      <span className="text-[#7dd3fc]">{ciphers.length}건 AES-GCM</span>
                    </div>
                    <div id="vault-cipher-box" className="font-mono text-[10.5px] leading-relaxed text-[#929ca7] break-all">
                      {ciphers.length === 0 ? (
                        '암호화 저장 실행 시 IV(12B) + AES-256-GCM 암호문(Base64) + AAD + SHA-256 해시체인이 표시됩니다.'
                      ) : (
                        <>
                          <span className="text-[#64debe]">
                            [#{ciphers[ciphers.length - 1].id} {ciphers[ciphers.length - 1].ts}]
                          </span>{' '}
                          <span className="text-[#7dd3fc]">AES-256-GCM (비추출 Session Key)</span> · 원문 0 Byte
                          <br />
                          IV(12B): {ciphers[ciphers.length - 1].ivB64}
                          <br />
                          Cipher : {ciphers[ciphers.length - 1].ctB64.slice(0, 74)}… ({ciphers[ciphers.length - 1].ptBytes}B→GCM Tag)
                          <br />
                          AAD : {ciphers[ciphers.length - 1].aad}
                          <br />
                          Chain : <span className="text-[#7dd3fc]">{ciphers[ciphers.length - 1].prevHash}</span> →{' '}
                          <span className="text-[#64debe]">{ciphers[ciphers.length - 1].hash}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="rounded-[10px] border border-[var(--line)] bg-[#0d1015] p-3">
                    <div className="flex items-center justify-between text-[11px] font-extrabold text-[#f2f6f5] mb-1.5">
                      <span>🧾 비식별 해시체인 보안 감사 로그 (Tamper-Evident)</span>
                      <span className="text-[#64debe]">{auditLog.length}건 체인</span>
                    </div>
                    <div id="sec-audit-log" className="font-mono text-[10.5px] leading-relaxed text-[#929ca7] max-h-[116px] overflow-y-auto break-all">
                      {auditLog
                        .slice(-10)
                        .reverse()
                        .map((a) => (
                          <div key={a.seq} className="border-b border-white/10 py-0.5 truncate">
                            <span className="text-[#6b7683]">
                              #{a.seq} {a.ts}
                            </span>{' '}
                            <span className="text-[#64debe] font-bold">{a.event}</span> · {a.detail} ·{' '}
                            <span className="text-[#7dd3fc]">{a.hash.slice(0, 12)}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </Card>
            </section>
          )}

          {/* ===================== TAB 4: CLINICIAN REPORT (ALWAYS CLINICAL WHITE PAPER) ===================== */}
          {tab === 'report' && (
            <section id="view-report">
              <div
                ref={reportShellRef}
                className="rounded-[18px] border-2 border-[#3B52D4] bg-white text-[#0F172A] overflow-hidden shadow-xl"
              >
                <div className="bg-[#0F172A] text-white px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2 className="text-base font-black text-white">MentalTrace Clinician View · 외래 진료 보조 리포트</h2>
                    <div className="text-[11.5px] text-[#94A3B8] font-semibold mt-0.5">
                      작성일 {reportDate} · 가명 ID <strong className="text-white">{pseudoId}</strong> · 실명/연락처 미수집 · 원문 0 Byte · 전문가용 SW 분리
                    </div>
                  </div>
                  <div className="no-print flex items-center gap-2 flex-wrap">
                    <select
                      id="share-scope"
                      value={shareScope}
                      onChange={(e) => {
                        const val = e.target.value as 'today' | '7d' | '14d';
                        setShareScope(val);
                        void appendAudit('REPORT_SHARE_UPDATED', `scope=${val}`);
                      }}
                      className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] px-2.5 py-1.5 text-[11.5px] font-bold cursor-pointer"
                    >
                      <option value="today">공유 범위: 오늘 세션</option>
                      <option value="7d">공유 범위: 최근 7일</option>
                      <option value="14d">공유 범위: 최근 14일</option>
                    </select>
                    <span
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${
                        consent.c3
                          ? 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]'
                          : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                      }`}
                    >
                      {consent.c3 ? `✓ 환자 별도 공유 동의 (${shareScopeText} · 제17조)` : '✕ 공유 동의 미선택 (비공개)'}
                    </span>
                    <button
                      type="button"
                      disabled={!consent.c3}
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#3B52D4] px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer disabled:opacity-40"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      인쇄 · PDF 저장
                    </button>
                  </div>
                </div>

                <div className="p-6 space-y-4 bg-white">
                  {!consent.c3 && (
                    <div className="rounded-[10px] border border-[#FDBA74] bg-[#FFF7ED] px-3.5 py-2.5 text-xs font-bold text-[#9A3412] flex items-center justify-between gap-2.5 flex-wrap">
                      <span>🔒 「개인정보 보호법」 제17조에 따른 ③ 의료진 외래 공유 동의가 꺼져 있어 출력·공유가 제한되어 있습니다.</span>
                      <button
                        type="button"
                        onClick={() => void handleConfirmConsent(true, consent.c2, true)}
                        className="rounded-lg bg-[#3B52D4] px-3 py-1.5 text-[11.5px] font-extrabold text-white cursor-pointer"
                      >
                        공유 동의 활성화
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="rounded-[13px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 border-l-4 border-l-[#3B52D4]">
                      <span className="block text-[11px] font-extrabold text-[#64748B]">반응검사 변동성 (RTV)</span>
                      <span className="block text-[21px] font-black text-[#3B52D4] mt-0.5">
                        {snap.lastActive ? `${snap.lastActive.rtvSd} ms` : '미측정'}
                      </span>
                      <span className="block text-[10.5px] font-bold text-[#475569] mt-0.5">
                        {snap.lastActive
                          ? `평균 ${snap.lastActive.meanRt}ms · CV ${snap.lastActive.rtvCv}% · 오류 ${snap.lastActive.om}/${snap.lastActive.com}`
                          : '90초 반응검사 탭에서 측정'}
                      </span>
                    </div>
                    <div className="rounded-[13px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 border-l-4 border-l-[#0EA5E9]">
                      <span className="block text-[11px] font-extrabold text-[#64748B]">일상 입력 간격 평균</span>
                      <span className="block text-[21px] font-black text-[#0F172A] mt-0.5">
                        {snap.ikiMean > 0 ? `${snap.ikiMean} ms` : '-- ms'}
                      </span>
                      <span className="block text-[10.5px] font-bold text-[#475569] mt-0.5">
                        누름 {snap.holdMean}ms · 변동성 {snap.ikiSd}ms
                      </span>
                    </div>
                    <div className="rounded-[13px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 border-l-4 border-l-[#64748B]">
                      <span className="block text-[11px] font-extrabold text-[#64748B]">백스페이스 · 중단 · 창 전환</span>
                      <span className="block text-[21px] font-black text-[#0F172A] mt-0.5">
                        {snap.backspacePct}% · {snap.pauseCount} · {snap.windowSwitches}
                      </span>
                      <span className="block text-[10.5px] font-bold text-[#475569] mt-0.5">익명 물리 키코드 지표</span>
                    </div>
                    <div className="rounded-[13px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 border-l-4 border-l-[#E11D48]">
                      <span className="block text-[11px] font-extrabold text-[#64748B]">최근 체크인</span>
                      <span className="block text-[21px] font-black text-[#E11D48] mt-0.5">{selectedDose}</span>
                      <span className="block text-[10.5px] font-bold text-[#475569] mt-0.5">
                        집중 {focusScore} · 피로 {fatigueScore} · 수면 {sleepHours}h
                      </span>
                    </div>
                  </div>

                  <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-4">
                    <div className="flex items-start justify-between gap-2 mb-3 flex-wrap">
                      <div>
                        <h3 className="text-[14.5px] font-black text-[#0F172A]">저장 구간별 주의력·리듬 변화 추이</h3>
                        <div className="flex gap-3 mt-1 text-[11px] font-bold text-[#334155]">
                          <span className="inline-flex items-center gap-1.5">
                            <i className="w-2 h-2 rounded-[3px] bg-[#3B52D4] inline-block" /> 반응검사 변동성 (RTV · SD)
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <i className="w-2 h-2 rounded-[3px] bg-[#0EA5E9] inline-block" /> 일상 입력 간격 변동성 (IKI · SD)
                          </span>
                        </div>
                      </div>
                      <span className="rounded-full bg-[#0F172A] px-2.5 py-1 text-[11px] font-extrabold text-[#7dd3fc]">
                        {vaultHistory.length ? `SHA-256 ${vaultHistory[vaultHistory.length - 1].hash}…` : '무결성 검증 대기'}
                      </span>
                    </div>
                    <ClinicianTrendChart history={vaultHistory} />
                  </div>

                  <div className="rounded-[10px] border border-[#CBD5E1] border-l-4 border-l-[#3B52D4] bg-[#F8FAFC] px-4 py-2.5 text-xs font-bold text-[#334155] flex items-center justify-between gap-2.5 flex-wrap">
                    <span>※ 본 리포트는 질환 자동 진단·약물 용량 자동 처방 도구가 아니며, 의료진의 추가 문진 및 표준 척도(K-ASRS·PHQ-9) 검토를 보조합니다.</span>
                    <b className="text-[#3B52D4]">「의료법」 제27조 · 「개인정보 보호법」 제23조 준수</b>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* ===================== MODALS & TOAST ===================== */}
      <ConsentDialog
        open={consentOpen}
        onOpenChange={setConsentOpen}
        consent={consent}
        onConfirm={(a, b, c) => void handleConfirmConsent(a, b, c)}
        onRevokeAll={() => void handleRevokeAll()}
      />

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} commands={commands} />

      <div
        id="toast"
        className={`no-print fixed left-1/2 bottom-20 md:bottom-6 -translate-x-1/2 z-50 rounded-xl border border-[var(--line)] bg-[#0d1015] text-[#f2f6f5] px-4 py-2.5 text-xs font-extrabold transition-all duration-200 pointer-events-none max-w-[calc(100%-32px)] ${
          toastVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
        }`}
      >
        {toastMsg}
      </div>
    </div>
  );
}
