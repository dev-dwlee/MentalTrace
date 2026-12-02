# MentalTrace Windows Native Agent (`apps/windows-agent`)

웹 브라우저 탭 밖의 일상 문서 작업 환경에서 글자 원문이나 창 제목·URL 없이 **물리 키 시간 지표와 마우스 상대 이동 리듬**만 로컬 계측하기 위한 Windows WinAPI 기반 에이전트 소스입니다.

```mermaid
flowchart LR
    A["RAWKEYBOARD / RAWMOUSE (MakeCode · dx, dy · hDevice 해시)"] --> B["RAM 리듬 요약 (Hold · IKI 중앙값 · 유휴/이상치 분리)"]
    C["SetWinEventHook · GetLastInputInfo (전환 수 · 보안창 정지 · 15초 유휴)"] --> B
    B --> D["RtlZeroMemory 즉시 소거"]
    B --> E["DPAPI 마스터키 + AES-256-CBC/HMAC 로컬 금고"]
```

---

## 핵심 구현 구조 (`MentalTraceWinApi.cs`)

| 모듈 | 사용 WinAPI / 기법 | 구현 세부 사항 |
|---|---|---|
| **키보드 계측** | `RegisterRawInputDevices` (`RAWKEYBOARD`), `QueryPerformanceCounter` | `ToUnicode` 미호출로 글자 원문 0 Byte 유지. `MakeCode`는 누름·뗌 쌍 계산 직후 `_downTicks`에서 즉시 삭제하며 15ms 미만 이상치는 필터링 |
| **마우스 계측** | `RAWMOUSE` | 상대 이동 변화량(`lLastX`, `lLastY`)과 클릭 유지 시간만 추출, 화면 절대 좌표 미수집, 키:마우스 비율(`kbMouseRatio`) 산출 |
| **창·유휴·장치 감시** | `SetWinEventHook`, `GetRawInputDeviceInfo`, `GetLastInputInfo` | 창 전환 횟수 집계 및 비밀번호 관리자·금융 프로세스 감지 시 자동 일시정지. `hDevice` 경로를 12자리 SHA-256 익명 해시로 변환해 기기 변경 감지, 15초 이상 유휴 구간 마스킹 |
| **메모리·로컬 보호** | `RtlZeroMemory`, `DPAPI` + `AES-256-CBC` + `HMAC-SHA256` | 비관리 입력 버퍼를 `RtlZeroMemory`로 즉시 0 소거하며, 요약 파일은 Windows `DPAPI` 보호 마스터키로 Encrypt-then-MAC 암호 저장 |

---

## 빌드 및 실행

보안 정책상 미서명 실행 파일(`.exe`)은 저장소에 포함하지 않았습니다. Windows 환경에서 직접 빌드해 실행할 수 있습니다.

```powershell
cd apps/windows-agent
.\build.ps1
```

* `run_mentaltrace.bat`: 빌드된 `MentalTrace_WinAPI.exe` 실행을 시도하며, Windows 앱 제어 정책(Smart App Control)으로 비서명 실행이 차단될 경우 독립 로컬 대시보드(`dashboard.html`)를 자동으로 엽니다.
