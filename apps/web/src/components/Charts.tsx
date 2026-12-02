import { useEffect, useRef } from 'react';
import { calcStats, type KeyPacket, type MouseSample, type VaultRow } from '@/lib/keycode-engine';

const FONT = "'Inter','Pretendard','Noto Sans KR','Malgun Gothic',sans-serif";

interface ThemeColors {
  grid: string;
  lbl: string;
  empty: string;
  emptySub: string;
  primary: string;
  sky: string;
  amber: string;
  text: string;
}

function getThemeColors(light: boolean): ThemeColors {
  return {
    grid: light ? '#E2E8F0' : '#262c34',
    lbl: light ? '#57606A' : '#929ca7',
    empty: light ? '#8C959F' : '#929ca7',
    emptySub: light ? '#AFB8C1' : '#6b7683',
    primary: light ? '#0F766E' : '#64debe',
    sky: light ? '#0284C7' : '#7dd3fc',
    amber: light ? '#D97706' : '#f59e0b',
    text: light ? '#334155' : '#c9d1d9',
  };
}

function prepCanvas(cv: HTMLCanvasElement | null) {
  if (!cv) return null;
  const rect = cv.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(rect.width * dpr);
  cv.height = Math.round(rect.height * dpr);
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, rect.width, rect.height);
  return { ctx, w: rect.width, h: rect.height };
}

function drawEmpty(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  sub: string,
  tc: ThemeColors
) {
  ctx.textAlign = 'center';
  ctx.fillStyle = tc.empty;
  ctx.font = '700 13px ' + FONT;
  ctx.fillText(title, w / 2, h / 2 - (sub ? 6 : 0));
  if (sub) {
    ctx.fillStyle = tc.emptySub;
    ctx.font = '600 11px ' + FONT;
    ctx.fillText(sub, w / 2, h / 2 + 14);
  }
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  pad: { l: number; r: number; t: number; b: number },
  w: number,
  ph: number,
  maxV: number,
  tc: ThemeColors
) {
  ctx.strokeStyle = tc.grid;
  ctx.lineWidth = 1;
  for (const f of [0.25, 0.5, 0.75, 1]) {
    const y = pad.t + ph * (1 - f);
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.fillStyle = tc.lbl;
    ctx.font = '700 10px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(maxV * f) + 'ms', pad.l - 6, y + 3);
  }
}

export function IkiOscilloscope({ keysData, light }: { keysData: KeyPacket[]; light: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const draw = () => {
      const c = prepCanvas(ref.current);
      if (!c) return;
      const { ctx, w, h } = c;
      const tc = getThemeColors(light);
      const slice = keysData.slice(-45);
      if (!slice.length) {
        drawEmpty(ctx, w, h, '스위치를 ON으로 켜고 입력해 보세요', '물리 키코드(e.code) 간격이 실시간으로 그려집니다', tc);
        return;
      }
      const pad = { l: 44, r: 12, t: 16, b: 14 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;
      const maxV = Math.max(800, ...slice.map((k) => Math.min(k.iki, 2000)));
      drawGrid(ctx, pad, w, ph, maxV, tc);
      const slot = pw / slice.length;
      const bw = Math.max(3, slot - 3);
      slice.forEach((k, i) => {
        const bh = Math.max(3, (Math.min(k.iki, maxV) / maxV) * ph);
        ctx.fillStyle = k.pause || k.iki > 600 ? tc.amber : k.bs ? tc.sky : tc.primary;
        ctx.beginPath();
        ctx.roundRect(pad.l + i * slot + 1.5, pad.t + ph - bh, bw, bh, [3, 3, 0, 0]);
        ctx.fill();
      });
    };
    draw();
    const ro = new ResizeObserver(draw);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [keysData, light]);

  return (
    <canvas
      ref={ref}
      id="cv-iki"
      className="w-full h-[220px] block rounded-[11px] bg-[var(--panel3)] border border-[var(--line)]"
    />
  );
}

export function IkiHistogram({ bins, light }: { bins: number[]; light: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const draw = () => {
      const c = prepCanvas(ref.current);
      if (!c) return;
      const { ctx, w, h } = c;
      const tc = getThemeColors(light);
      const total = bins.reduce((a, b) => a + b, 0);
      if (!total) {
        drawEmpty(ctx, w, h, '아직 입력 데이터가 없습니다', '입력이 쌓이면 우측 꼬리 분포가 표시됩니다', tc);
        return;
      }
      const maxC = Math.max(1, ...bins);
      const labels = ['~80', '~120', '~160', '~200', '~260', '~350', '~500', '~800', '~1.5s', '1.5s~'];
      const pad = { l: 12, r: 12, t: 22, b: 28 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;
      const slot = pw / bins.length;
      bins.forEach((cnt, i) => {
        const bh = (cnt / maxC) * ph;
        const x = pad.l + i * slot + 3;
        const bw = Math.max(6, slot - 6);
        ctx.fillStyle = i >= 7 ? tc.amber : i >= 5 ? tc.sky : tc.primary;
        ctx.beginPath();
        ctx.roundRect(x, pad.t + ph - Math.max(2, bh), bw, Math.max(2, bh), [4, 4, 0, 0]);
        ctx.fill();
        if (cnt) {
          ctx.fillStyle = tc.text;
          ctx.font = '800 10px ' + FONT;
          ctx.textAlign = 'center';
          ctx.fillText(String(cnt), x + bw / 2, pad.t + ph - bh - 5);
        }
        ctx.fillStyle = tc.lbl;
        ctx.font = '700 9.5px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText(labels[i], x + bw / 2, h - 10);
      });
    };
    draw();
    const ro = new ResizeObserver(draw);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [bins, light]);

  return (
    <canvas
      ref={ref}
      id="cv-hist"
      className="w-full h-[185px] block rounded-[11px] bg-[var(--panel3)] border border-[var(--line)]"
    />
  );
}

export function MouseVelocityChart({ samples, light }: { samples: MouseSample[]; light: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const draw = () => {
      const c = prepCanvas(ref.current);
      if (!c) return;
      const { ctx, w, h } = c;
      const tc = getThemeColors(light);
      if (!samples || samples.length < 2) {
        drawEmpty(ctx, w, h, '마우스를 움직여 보세요', '상대 이동 속도가 그래프로 표시됩니다', tc);
        return;
      }
      const pad = { l: 12, r: 12, t: 16, b: 14 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;
      const maxV = Math.max(500, ...samples.map((s) => s.vel));
      const pts: [number, number][] = samples.map((s, i) => [
        pad.l + (i / (samples.length - 1)) * pw,
        pad.t + ph - (s.vel / maxV) * ph,
      ]);
      const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ph);
      grad.addColorStop(0, 'rgba(100,222,190,.22)');
      grad.addColorStop(1, 'rgba(100,222,190,0)');
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pad.t + ph);
      pts.forEach((p) => ctx.lineTo(p[0], p[1]));
      ctx.lineTo(pts[pts.length - 1][0], pad.t + ph);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = tc.primary;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
      samples.forEach((s, i) => {
        if (s.rev >= 4) {
          ctx.fillStyle = tc.amber;
          ctx.beginPath();
          ctx.arc(pts[i][0], pts[i][1], 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    };
    draw();
    const ro = new ResizeObserver(draw);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [samples, light]);

  return (
    <canvas
      ref={ref}
      id="cv-mouse"
      className="w-full h-[185px] block rounded-[11px] bg-[var(--panel3)] border border-[var(--line)]"
    />
  );
}

export function ActiveRtBars({ rts, light }: { rts: number[]; light: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const draw = () => {
      const c = prepCanvas(ref.current);
      if (!c) return;
      const { ctx, w, h } = c;
      const tc = getThemeColors(light);
      if (!rts.length) {
        drawEmpty(ctx, w, h, '검사를 시작하면', '시행마다 반응시간이 막대로 표시됩니다', tc);
        return;
      }
      const st = calcStats(rts);
      const pad = { l: 46, r: 14, t: 16, b: 14 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;
      const maxV = Math.max(650, ...rts);
      drawGrid(ctx, pad, w, ph, maxV, tc);
      const slot = pw / rts.length;
      const bw = Math.min(26, Math.max(4, slot - 4));
      rts.forEach((v, i) => {
        const bh = (v / maxV) * ph;
        ctx.fillStyle = st.sd > 0 && v > st.mean + 1.2 * st.sd ? tc.amber : tc.primary;
        ctx.beginPath();
        ctx.roundRect(pad.l + i * slot + (slot - bw) / 2, pad.t + ph - bh, bw, bh, [4, 4, 0, 0]);
        ctx.fill();
      });
      const my = pad.t + ph - (st.mean / maxV) * ph;
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = tc.lbl;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pad.l, my);
      ctx.lineTo(w - pad.r, my);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = tc.lbl;
      ctx.font = '800 10px ' + FONT;
      ctx.textAlign = 'right';
      ctx.fillText('평균 ' + st.mean.toFixed(0) + 'ms', w - pad.r - 2, my - 5);
    };
    draw();
    const ro = new ResizeObserver(draw);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [rts, light]);

  return (
    <canvas
      ref={ref}
      id="cv-active"
      className="w-full h-[290px] block rounded-[11px] bg-[var(--panel3)] border border-[var(--line)]"
    />
  );
}

export function ClinicianTrendChart({ history }: { history: VaultRow[] }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const draw = () => {
      const c = prepCanvas(ref.current);
      if (!c) return;
      const { ctx, w, h } = c;
      const tc: ThemeColors = {
        grid: '#E2E8F0',
        lbl: '#64748B',
        empty: '#94A3B8',
        emptySub: '#94A3B8',
        primary: '#3B52D4',
        sky: '#0EA5E9',
        amber: '#D97706',
        text: '#334155',
      };
      if (!history.length) {
        drawEmpty(ctx, w, h, '저장된 구간이 없습니다', '프로필 · 보안 금고 탭에서 구간 요약을 저장하면 변화 추이가 그려집니다', tc);
        return;
      }
      const pad = { l: 50, r: 54, t: 24, b: 34 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;
      const maxV = Math.max(150, ...history.map((v) => Math.max(v.activeRtv, v.ikiSd))) * 1.1;
      drawGrid(ctx, pad, w, ph, maxV, tc);
      const xAt = (i: number) => (history.length === 1 ? pad.l + pw / 2 : pad.l + (i / (history.length - 1)) * pw);
      const series: Array<['ikiSd' | 'activeRtv', string, number]> = [
        ['ikiSd', '#0EA5E9', 2.4],
        ['activeRtv', '#3B52D4', 3],
      ];
      for (const [field, color, lw] of series) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        history.forEach((v, i) => {
          const y = pad.t + ph - (v[field] / maxV) * ph;
          if (i === 0) ctx.moveTo(xAt(i), y);
          else ctx.lineTo(xAt(i), y);
        });
        ctx.stroke();
      }
      history.forEach((v, i) => {
        const x = xAt(i);
        const y1 = pad.t + ph - (v.activeRtv / maxV) * ph;
        const y2 = pad.t + ph - (v.ikiSd / maxV) * ph;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#3B52D4';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y1, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#0EA5E9';
        ctx.beginPath();
        ctx.arc(x, y2, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#334155';
        ctx.font = '800 10.5px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText(`${v.ts} · ${String(v.dose).split(' ')[0]}`, x, h - 12);
      });
    };
    draw();
    const ro = new ResizeObserver(draw);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [history]);

  return (
    <canvas
      ref={ref}
      id="cv-report"
      className="w-full h-[235px] block rounded-[11px] bg-[#FAFBFE] border border-[#E2E8F0]"
    />
  );
}
