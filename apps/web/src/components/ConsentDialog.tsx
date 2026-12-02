import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { ConsentState } from '@/lib/crypto-vault';

interface ConsentDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  consent: ConsentState;
  onConfirm: (c1: boolean, c2: boolean, c3: boolean) => void;
  onRevokeAll: () => void;
}

export function ConsentDialog({
  open,
  onOpenChange,
  consent,
  onConfirm,
  onRevokeAll,
}: ConsentDialogProps) {
  const [c1, setC1] = useState(consent.c1);
  const [c2, setC2] = useState(consent.c2);
  const [c3, setC3] = useState(consent.c3);

  useEffect(() => {
    if (open) {
      setC1(consent.c1);
      setC2(consent.c2);
      setC3(consent.c3);
    }
  }, [open, consent]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby="consent-desc">
        <div className="mb-3">
          <Badge variant="neutral">개인정보 보호법 제15 · 17 · 23조 · 의료법 제27조</Badge>
          <DialogTitle className="mt-2">MentalTrace 목적별 3분리 동의 및 보안·의료법 고지</DialogTitle>
          <DialogDescription id="consent-desc">
            물리 키코드(<code>e.code</code>)만 계측해 입력 글자 원문을 0 Byte로 폐기하며, 필수·선택·제3자 공유 동의를 분리 수집합니다.
          </DialogDescription>
        </div>

        <div className="flex flex-col gap-2.5 my-3">
          <label className="flex items-start gap-3 rounded-[11px] border border-[var(--line)] bg-[var(--panel2)] p-3 cursor-pointer hover:border-[var(--primary-line)]">
            <input
              id="chk-c1"
              type="checkbox"
              checked={c1}
              onChange={(e) => setC1(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--primary)] cursor-pointer shrink-0"
            />
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-extrabold text-[var(--ink)]">
                <span className="rounded-full border border-[var(--primary-line)] bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] text-[var(--primary)]">
                  필수
                </span>
                ① 민감정보(건강·수행 지표) 기기 내 로컬 처리 동의 (제23조)
              </div>
              <div className="mt-1 text-[11.5px] text-[var(--muted)] leading-relaxed">
                <b>목적:</b> 90초 반응검사·복약 체크인 경과 요약 | <b>항목:</b> RT·RTV(ms), 복약·집중·피로·수면 점수 (실명·원문 0 Byte 미수집) | <b>보유·거부권:</b> 본인 기기 AES-256-GCM 암호 저장 후 즉시 파기 가능.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-[11px] border border-[var(--line)] bg-[var(--panel2)] p-3 cursor-pointer hover:border-[var(--primary-line)]">
            <input
              id="chk-c2"
              type="checkbox"
              checked={c2}
              onChange={(e) => setC2(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--primary)] cursor-pointer shrink-0"
            />
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-extrabold text-[var(--ink)]">
                <span className="rounded-full border border-[var(--sky-line)] bg-[var(--sky-soft)] px-2 py-0.5 text-[10px] text-[var(--sky)]">
                  선택 · Opt-in
                </span>
                ② 일상 물리 키코드(e.code)·마우스 리듬 측정 동의 (제15조)
              </div>
              <div className="mt-1 text-[11.5px] text-[var(--muted)] leading-relaxed">
                <b>목적:</b> 일상 주의 변동(Hold·IKI·상대 속도) 보조 추적 | <b>항목:</b> 물리 키코드 기반 누름·간격 ms (비밀번호창 자동 정지) | <b>보유·거부권:</b> 거부해도 90초 반응검사는 단독 정상 이용 가능.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-[11px] border border-[var(--line)] bg-[var(--panel2)] p-3 cursor-pointer hover:border-[var(--primary-line)]">
            <input
              id="chk-c3"
              type="checkbox"
              checked={c3}
              onChange={(e) => setC3(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--primary)] cursor-pointer shrink-0"
            />
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-extrabold text-[var(--ink)]">
                <span className="rounded-full border border-[var(--sky-line)] bg-[var(--sky-soft)] px-2 py-0.5 text-[10px] text-[var(--sky)]">
                  별도 선택
                </span>
                ③ 의료진 외래 진료 리포트 기간 한정 공유 동의 (제17조)
              </div>
              <div className="mt-1 text-[11.5px] text-[var(--muted)] leading-relaxed">
                <b>목적:</b> 외래 문진 보조용 가명 진료 리포트 출력 | <b>항목:</b> 환자 지정 기간(세션/7일/14일) 통계·해시 요약 | <b>보유·거부권:</b> 언제든 철회·키 파기 가능 (미동의 시 비공개 잠금).
              </div>
            </div>
          </label>
        </div>

        <div className="rounded-[10px] border border-[var(--rose-line)] bg-[var(--rose-soft)] p-3 text-[11.5px] leading-relaxed text-[var(--slate)]">
          <strong className="text-[var(--rose)]">「의료법」 제27조 및 「디지털의료제품법」 준수 고지:</strong> 본 소프트웨어는 질환 자동 진단 또는 약물 용량 자동 처방 도구가 아니며, 의사의 외래 문진·임상 판단을 보조하는 독립형 소프트웨어(SaMD)입니다.
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-2">
            <Button
              id="btn-consent-all"
              type="button"
              variant="outline"
              onClick={() => {
                setC1(true);
                setC2(true);
                setC3(true);
              }}
            >
              ✓ 전체 항목 동의 선택
            </Button>
            {consent.confirmed && (
              <Button
                id="btn-revoke-consent"
                type="button"
                variant="destructive"
                onClick={() => {
                  onRevokeAll();
                  setC1(false);
                  setC2(false);
                  setC3(false);
                }}
              >
                🗑 동의 철회 · 즉시 파기
              </Button>
            )}
          </div>
          <Button
            id="btn-consent-confirm"
            type="button"
            disabled={!c1}
            onClick={() => onConfirm(c1, c2, c3)}
          >
            동의하고 시작하기
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
