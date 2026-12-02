# MentalTrace

> **성인 ADHD 약물 용량 조절기의 외래 간 관찰 공백을 채우는 온디바이스 주의력 변동 추적 시제품 및 기술 보고서**  
> 라이브 시제품: https://mentaltrace-hub.netlify.app/ · SBOM 명세: https://mentaltrace-hub.netlify.app/sbom.cdx.json

---

## 1. 프로젝트 개요

성인 ADHD 환자의 약물 용량 조절기(Titration)에는 2~4주 간격의 외래 진료 사이에 **회상 편향**, **약효와 수면·피로의 혼동**, **전용 검사 장비의 접근성 한계**가 겹쳐 객관적인 경과를 파악하기 어려운 **관찰 공백**이 생깁니다.

**MentalTrace**는 환자가 이미 사용하는 일반 PC 환경에서 별도 장비 없이 작동하는 소프트웨어 시제품으로, 다음 세 가지 신호를 결합해 외래 문진을 보조합니다.

1. **90초/15초 반응검사(Active Go/No-Go)**: 간헐적 주의 이탈을 반영하는 반응시간 변동성(RTV)과 누락·억제 오류를 측정합니다.
2. **일상 키보드·마우스 리듬(선택 동의)**: 글자 원문이나 창 제목·URL 없이, 웹에서는 익명 키 분류(`CHAR_KEY` / `BACKSPACE` / `EDIT_KEY` / `NAV_KEY`)만, Windows 네이티브 에이전트에서는 `Raw Input` 시간 지표만 메모리에서 요약하고 개별 입력 위치·문자는 남기지 않습니다.
3. **10초 일일 체크인**: 복약 용량과 집중·피로·수면 점수를 같은 시간축에 기록해 로컬 암호 금고(웹 세션 `AES-256-GCM` / WinAPI `DPAPI + AES-256-CBC/HMAC-SHA256`)에 저장하고, 환자 동의 시 가명 ID(`#MT-XXXX`) 기반 외래 진료 리포트를 생성합니다.

```mermaid
flowchart LR
    A["환자 PC 입력 (반응검사 · 선택 일상 리듬 · 체크인)"] --> B["RAM 즉시 요약 및 개별 신호 소거 (원문 0 Byte)"]
    B --> C["로컬 암호 금고 (웹 AES-256-GCM · WinAPI DPAPI)"]
    C -->|"별도 동의 시 기간 선택"| D["가명 외래 진료 리포트 (#MT-XXXX · 의사 판단 보조)"]
```

---

## 2. 발표팀 MentalTrace 및 역할 정의

| 이름 | 직책 | 담당 역할 | 주요 기여 |
|---|---|---|---|
| **이다연** | 팀장 | 임상 문헌 조사 · 정신건강의학 평가지표 분석 · API 정량화 설계 | 임상 선행 문헌 조사, 정신건강의학 평가지표 및 표준 검사지 특성 분석, 키보드·마우스 API 데이터를 활용한 행동 지표 정량화 방안 설계 |
| **김가을** | 팀원 | 총괄 기획 · 발표 | 프로젝트 총괄 기획, 문제 정의 및 발표 스토리라인 구성, 본선 발표 총괄 |
| **이동우** ([@dev-dwlee](https://github.com/dev-dwlee)) | 팀원 | 기술 구현 · 보안 아키텍처 · 정규화 로직 설계 | 웹·WinAPI 온디바이스 시제품 구현, 4계층 보안·암호 금고·SBOM·자가점검 체계 구축, 기기 스펙 4중 정규화 설계 |
| **이민경** ([@iw181029](https://github.com/iw181029)) | 팀원 | 인허가 · 사업화 모델 설계 | 2026 대한민국 SaMD 인허가·사후검증 로드맵 정리, 1·2단계 사업화 전략 및 수익·손익분기점(BEP) 모델 설계 |

---

## 3. 저장소 구성

```text
MentalTrace/
├── README.md                              # 프로젝트 요약, 시스템 구조, 팀원 역할 정의
├── LICENSE                                # MIT License
├── apps/
│   ├── web/                               # React + TypeScript + Web Crypto 웹 시제품 (Netlify 배포)
│   └── windows-agent/                     # Windows WinAPI Raw Input 네이티브 에이전트 소스
├── docs/
│   ├── 01_background_and_regulatory.md    # 임상 배경, HW→SaMD 전환, 인허가·사업화 요약
│   ├── 02_security_and_privacy.md         # 4계층 보안, 0 Byte 데이터 흐름, 특허 회피 설계
│   ├── 03_data_and_validation.md          # 구현 vs 설계 구분, 조건 메타데이터, 정규화 및 검증 계획
│   └── 04_references.md                   # 1차 문헌, 국내 통계 및 적용 법령 목록
└── sbom/
    └── sbom.cdx.json                      # CycloneDX 1.5 소프트웨어 자재명세서
```

---

## 4. 핵심 기술 요약

* **원문 0 Byte 및 키 위치 비식별**: 글자 변환 함수(`ToUnicode`, `KeyboardEvent.key`), 화면 좌표, 앱 이름, URL을 수집하지 않으며 비밀번호·금융 입력창에서 즉시 정지합니다. 개별 키 위치 역시 웹에서는 익명 범주로 마스킹하고 WinAPI에서는 메모리에서 즉시 소거합니다.
* **기기 스펙 정규화 및 품질 필터링**: 15ms 미만 기계적 이상치와 15초 이상 유휴 구간(`GetLastInputInfo` / IKI 임계)을 분리하고, 본인 기준선 기반 Robust Z-score(웹)·`hDevice` 익명 장치 해시 교체 감지(WinAPI)·키:마우스 비율 산출을 구현했습니다. 모니터 주사율·CPU 부하 자동 마스킹과 장기 다일차 재귀 보정은 후속 고도화 사양으로 설계되어 있습니다.
* **명확한 의료적 경계**: 질환의 자동 진단이나 약물 용량 자동 처방을 수행하지 않으며, 전문의의 외래 문진을 보조하는 정보 제공 도구로 기능을 제한합니다. *(웹 시제품의 리포트 미리보기를 위해 5일 차 기준선 시드 데이터가 초기 로드됩니다.)*

---

## 5. 빠른 실행

### 웹 시제품 (`apps/web`)
```bash
cd apps/web
npm install
npm run build   # TypeScript 검사 + WASM 번들링 + CycloneDX 1.5 SBOM 생성
npm run dev     # 로컬 개발 서버 실행
```

### Windows 네이티브 에이전트 (`apps/windows-agent`)
```powershell
cd apps/windows-agent
.\build.ps1     # .NET Framework csc.exe로 실행 파일 빌드
```

---

## 6. 상세 보고서 (`docs/`)

1. [01. 임상 배경, HW→SaMD 전환 및 인허가·사업화 요약](./docs/01_background_and_regulatory.md)
2. [02. 4계층 보안 체계, 0 Byte 데이터 흐름 및 특허 회피 설계](./docs/02_security_and_privacy.md)
3. [03. 신호 파라미터화, 구현 vs 후속 설계 구분, 조건 메타데이터 및 검증 계획](./docs/03_data_and_validation.md)
4. [04. 참고 문헌 및 법령 출처](./docs/04_references.md)

---

*본 저장소는 제1회 DHC NEXUS 전공학술경진대회 본선 연구·기술 시제품 기록입니다. 실제 임상 적용은 향후 탐색 연구와 확증임상 및 식약처 품목허가 절차를 전제로 합니다.*
