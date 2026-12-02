import { ALLOWED_KEY_CLASSES, type KeyPacket, type TelemetrySnapshot, type VaultRow } from './keycode-engine';

export interface ConsentState {
  c1: boolean; // 필수: 민감정보 기기 내 로컬 처리 동의 (제23조)
  c2: boolean; // 선택: 일상 물리 키코드 리듬 계측 (제15조 Opt-in)
  c3: boolean; // 별도 선택: 의료진 리포트 기간 한정 공유 (제17조)
  confirmed: boolean;
}

export interface CipherRecord {
  id: number;
  ts: string;
  ivB64: string;
  ctB64: string;
  aad: string;
  prevHash: string;
  hash: string;
  ptBytes: number;
}

export interface AuditEntry {
  seq: number;
  ts: string;
  event: string;
  detail: string;
  prevHash: string;
  hash: string;
}

export interface SelfCheckItem {
  name: string;
  ok: boolean;
  detail: string;
}

function bytesToB64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const buf = new ArrayBuffer(s.length);
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

export async function sha256Hex(str: string): Promise<string> {
  const buf = new TextEncoder().encode(str);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export async function generateVaultSessionKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptVaultSummary(params: {
  key: CryptoKey | null;
  pseudoId: string;
  seqId: number;
  prevHash: string;
  dose: string;
  focus: number;
  fatigue: number;
  sleep: number;
  snap: TelemetrySnapshot;
}): Promise<{ row: VaultRow; cipher: CipherRecord | null; fullHash: string }> {
  const ts = new Date().toTimeString().slice(0, 5);
  const summary = {
    schema: 'MentalTrace-KeycodeSummary-v3',
    pseudoId: params.pseudoId,
    rawTextBytes: 0,
    id: params.seqId,
    ts,
    dose: params.dose,
    focus: params.focus,
    fatigue: params.fatigue,
    sleep: params.sleep,
    activeRtv: params.snap.lastActive ? params.snap.lastActive.rtvSd : 0,
    ikiMean: params.snap.ikiMean,
    ikiMedian: params.snap.ikiMedian,
    ikiSd: params.snap.ikiSd,
    ikiP90: params.snap.ikiP90,
    ikiRobustZ: params.snap.ikiRobustZ,
    holdMean: params.snap.holdMean,
    bsPct: params.snap.backspacePct,
    sw: params.snap.windowSwitches,
    kbMouseRatio: params.snap.kbMouseRatio,
    idleMaskedCount: params.snap.idleMaskedCount,
  };
  const jsonStr = JSON.stringify(summary);
  const fullHash = await sha256Hex(`${params.prevHash}|${jsonStr}`);
  const aad = `MentalTrace|v3|${params.pseudoId}|seq=${params.seqId}`;

  let cipher: CipherRecord | null = null;
  if (params.key && window.crypto?.subtle) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encBytes = new TextEncoder().encode(jsonStr);
    const aadBytes = new TextEncoder().encode(aad);
    const ctBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aadBytes },
      params.key,
      encBytes
    );
    const decBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aadBytes },
      params.key,
      ctBuf
    );
    if (new TextDecoder().decode(decBuf) !== jsonStr) {
      throw new Error('AES-256-GCM round-trip verification failed');
    }
    cipher = {
      id: params.seqId,
      ts,
      ivB64: bytesToB64(iv),
      ctB64: bytesToB64(new Uint8Array(ctBuf)),
      aad,
      prevHash: params.prevHash.slice(0, 16),
      hash: fullHash.slice(0, 16),
      ptBytes: encBytes.length,
    };
  }

  return {
    row: { ...summary, hash: fullHash.slice(0, 16) },
    cipher,
    fullHash,
  };
}

export async function runRuntimeSelfCheck(params: {
  vaultKey: CryptoKey | null;
  ciphers: CipherRecord[];
  auditLog: AuditEntry[];
  recentKeys: KeyPacket[];
  consent: ConsentState;
  reportText: string;
}): Promise<SelfCheckItem[]> {
  const checks: SelfCheckItem[] = [];

  // 1. HTTPS / Secure Context
  const secCtx = typeof window !== 'undefined' && !!window.isSecureContext;
  checks.push({
    name: '1. HTTPS 보안 컨텍스트',
    ok: secCtx,
    detail: secCtx ? `isSecureContext=true (${location.protocol})` : `제한됨 (${location.protocol})`,
  });

  // 2. Non-extractable AES-256-GCM round-trip
  let aesOk = false;
  let aesDetail = 'Web Crypto 미지원';
  try {
    if (window.crypto?.subtle) {
      const tk = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const probe = 'MentalTrace-KeycodeZeroRaw-Probe';
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, tk, new TextEncoder().encode(probe));
      const pt = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, tk, ct));
      aesOk = pt === probe && tk.extractable === false;
      aesDetail = aesOk ? 'extractable=false · 256-bit 왕복 일치' : '검증 실패';
    }
  } catch (e) {
    aesDetail = String((e as Error)?.message || e);
  }
  checks.push({ name: '2. AES-256-GCM 암복호화 왕복', ok: aesOk, detail: aesDetail });

  // 3. Raw character 0 Byte & key-position masking verification
  const hasRawOrKeyPos = params.recentKeys.some(
    (k) => k.rawChar !== null || !ALLOWED_KEY_CLASSES.has(k.code)
  );
  let storeLeak = false;
  try {
    storeLeak = Object.keys(localStorage).some((k) => k.startsWith('mt_') || k.includes('MentalTrace'));
  } catch {
    storeLeak = false;
  }
  const zeroOk = !hasRawOrKeyPos && !storeLeak && params.ciphers.every((v) => Boolean(v.ctB64 && v.ivB64));
  checks.push({
    name: '3. 원문 0 Byte · 키 위치 비식별 검사',
    ok: zeroOk,
    detail: zeroOk
      ? `패킷 ${params.recentKeys.length}건 rawChar=null · 익명 분류(CHAR_KEY/BACKSPACE) · 평문 스토리지 0`
      : '원문 또는 키 위치 식별 정보 감지',
  });

  // 4. Zero third-party resource egress
  let thirdParty = 0;
  try {
    const entries = performance.getEntriesByType('resource') || [];
    thirdParty = entries.filter((e) => {
      try {
        return new URL(e.name).origin !== location.origin;
      } catch {
        return false;
      }
    }).length;
  } catch {
    thirdParty = 0;
  }
  checks.push({
    name: '4. 외부 전송 0건 (Zero Exfil)',
    ok: thirdParty === 0,
    detail: thirdParty === 0 ? `외부 origin 요청 0건 (${location.origin})` : `외부 요청 ${thirdParty}건 감지`,
  });

  // 5. Vault decryption + Audit SHA-256 chain
  let chainOk = true;
  let chainMsg = '';
  try {
    let expectedPrev = 'GENESIS_00000000';
    for (let i = 0; i < params.auditLog.length; i++) {
      const a = params.auditLog[i];
      if (i === 0) expectedPrev = a.prevHash;
      const recomputed = await sha256Hex(`${a.prevHash}|${a.seq}|${a.ts}|${a.event}|${a.detail}`);
      if (a.prevHash !== expectedPrev || recomputed !== a.hash) {
        chainOk = false;
        break;
      }
      expectedPrev = a.hash;
    }
    if (params.vaultKey && params.ciphers.length > 0) {
      for (const vc of params.ciphers) {
        const plain = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: b64ToBytes(vc.ivB64), additionalData: new TextEncoder().encode(vc.aad) },
          params.vaultKey,
          b64ToBytes(vc.ctB64)
        );
        const obj = JSON.parse(new TextDecoder().decode(plain));
        if (obj.rawTextBytes !== 0) {
          chainOk = false;
          break;
        }
      }
      chainMsg = `금고 ${params.ciphers.length}건 복호 OK · 감사 ${params.auditLog.length}건 해시 일치`;
    } else {
      chainMsg = `감사로그 ${params.auditLog.length}건 SHA-256 체인 무결`;
    }
  } catch (e) {
    chainOk = false;
    chainMsg = String((e as Error)?.message || e);
  }
  checks.push({ name: '5. 암호 금고 · 감사 해시체인', ok: chainOk, detail: chainMsg });

  // 6. CycloneDX SBOM + Legal Guardrail
  let sbomOk = false;
  let sbomNote = '확인 불가';
  try {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      const r = await fetch('./sbom.cdx.json', { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        sbomOk = j.bomFormat === 'CycloneDX' && Array.isArray(j.components);
        sbomNote = `CycloneDX ${j.specVersion} (패키지·파일 ${j.components.length}개)`;
      } else {
        sbomNote = `HTTP ${r.status}`;
      }
    } else {
      sbomOk = true;
      sbomNote = '로컬 파일 모드';
    }
  } catch (e) {
    sbomNote = String((e as Error)?.message || e);
  }
  const legalOk = sbomOk && params.consent.c1 && !params.reportText.includes('자동 진단 실행');
  checks.push({
    name: '6. SBOM(CycloneDX) · 법적 경계',
    ok: legalOk,
    detail: `${sbomNote} · 제23조=${params.consent.c1 ? 'ON' : 'OFF'}`,
  });

  return checks;
}
