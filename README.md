# 딸깍 (ddalkkak)

기계식 키보드 스위치 소리를 브라우저에서 눌러보는 3D 프로토타입입니다.

- 축 고르기 → 키보드 고르기 → 타이핑 순서로 진행합니다. 배경은 2D이고 시점은 고정이며, 고르는 단계에서는 물체만 드래그로 돌릴 수 있습니다.
- 타이핑 단계에서 키보드를 치거나 화면의 키를 누르면 키가 내려가고 스위치 소리가 납니다.
- 스위치는 리니어, 택타일, 클릭 세 가지입니다. 지금 소리는 녹음 파일 없이 브라우저에서 합성한 근사치입니다(`src/audio/synth.ts`). 저작권 걱정이 없는 대신 실제 녹음보다는 덜 사실적입니다.
- 기기 성능에 따라 화질이 높음/보통/낮음으로 자동으로 정해지고, 실제로 느리면 한 단계씩 내려갑니다. 주소 뒤에 `?q=low` 처럼 붙이면 강제로 고를 수 있습니다.

## 실행

```bash
npm install
npm run dev      # 개발 서버
npm run build    # dist/ 에 정적 파일 생성
```

## 구조

| 파일 | 내용 |
| --- | --- |
| `src/main.ts` | 렌더러, 카메라, 입력, UI, 화질 전환 |
| `src/keyboard/layout.ts` | 75% ANSI 배열과 한글 자판 |
| `src/keyboard/keycapGeometry.ts` | 줄마다 높이와 기울기가 다른 키캡 모양 |
| `src/keyboard/legends.ts` | 키캡 색과 글자 텍스처, 테마 |
| `src/keyboard/keyboard.ts` | 케이스, 보강판, 키 누름 스프링 |
| `src/scene/studio.ts` | 소프트박스로 만든 반사 환경맵 |
| `src/scene/desk.ts` | 접지 그림자 |
| `src/scene/switchModel.ts` | 스위치(축) 3D 모델 |
| `src/turntable.ts` | 고르는 물체만 드래그로 돌리기 |
| `src/audio/synth.ts` | 스위치 소리 합성 |
| `src/audio/engine.ts` | Web Audio 재생 |
| `src/quality.ts` | 화질 단계와 프레임 감시 |

## 배포

`main` 브랜치에 푸시하면 `.github/workflows/deploy.yml` 이 GitHub Pages로 배포합니다. 저장소 Settings → Pages 에서 Source를 GitHub Actions로 골라야 합니다.

조명과 렌더링 방식은 [pocketling](https://github.com/kevintngo/pocketling)(MIT)을 참고했습니다.
