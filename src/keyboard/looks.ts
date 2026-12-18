import { CHERRY, LOW, SA, type Profile } from './keycapGeometry';
import { THEMES, type Theme } from './legends';

// 키보드 디자인 시안. 2단계에서 고른다.
export interface Look {
  id: 'classic' | 'studio' | 'toon' | 'slim';
  name: string;
  desc: string;
  theme: Theme;
  profile: Profile;
  bezel: number; // 케이스 테두리 폭(cm)
  caseH: number; // 케이스 높이(cm)
  capLift: number; // 보강판에서 키캡 바닥까지
  caseRadius: number;
  caseMetal: number;
  caseRough: number;
  capRough: number;
  toon: boolean; // 만화풍 셀 셰이딩 + 외곽선
  knob: boolean; // Del 자리에 노브
  bodyClass: string; // 2D 배경
  envIntensity: number;
  lightIntensity: number;
}

export const LOOKS: Look[] = [
  {
    id: 'classic', name: '지금 디자인', desc: '크림 키캡 · SA 높이 · 알루미늄',
    theme: THEMES[0], profile: SA, bezel: 1.1, caseH: 2.0, capLift: 0.75, caseRadius: 0.9,
    caseMetal: 0.85, caseRough: 0.38, capRough: 0.62, toon: false, knob: false, bodyClass: 'bg-paper', envIntensity: 0.45, lightIntensity: 3.8,
  },
  {
    id: 'studio', name: '스튜디오 실사', desc: '제품 사진처럼 · 화이트 케이스 · 노브',
    theme: {
      name: '스튜디오',
      caps: {
        alpha: { bg: '#F2F1EE', fg: '#E0522F' },
        mod: { bg: '#7FA6D6', fg: '#FFFFFF' },
        accent: { bg: '#E0522F', fg: '#FFFFFF' },
      },
      case: '#E9E8E4',
      plate: '#C9CCD2',
    },
    profile: CHERRY, bezel: 0.85, caseH: 1.9, capLift: 0.7, caseRadius: 0.7,
    caseMetal: 0.15, caseRough: 0.32, capRough: 0.45, toon: false, knob: true, bodyClass: 'bg-studio', envIntensity: 1.05, lightIntensity: 3.2,
  },
  {
    id: 'toon', name: '카툰', desc: '완전히 그림처럼 · 외곽선 · 파스텔',
    theme: {
      name: '카툰',
      caps: {
        alpha: { bg: '#FFF6E6', fg: '#4A3F55' },
        mod: { bg: '#B9E3D6', fg: '#3E5A55' },
        accent: { bg: '#FF9F80', fg: '#FFFFFF' },
      },
      case: '#FFC7D1',
      plate: '#6C5C7A',
    },
    profile: CHERRY, bezel: 1.3, caseH: 2.2, capLift: 0.75, caseRadius: 1.4,
    caseMetal: 0, caseRough: 1, capRough: 1, toon: true, knob: false, bodyClass: 'bg-toon', envIntensity: 0, lightIntensity: 2.2,
  },
  {
    id: 'slim', name: '슬림', desc: '낮은 키캡 · 얇은 테두리 · 스페이스 그레이',
    theme: {
      name: '슬림',
      caps: {
        alpha: { bg: '#2C2D31', fg: '#F2F2F2' },
        mod: { bg: '#2C2D31', fg: '#B9BBC2' },
        accent: { bg: '#2C2D31', fg: '#7FD1AE' },
      },
      case: '#8E9097',
      plate: '#1A1B1E',
    },
    profile: LOW, bezel: 0.55, caseH: 1.15, capLift: 0.12, caseRadius: 0.55,
    caseMetal: 0.9, caseRough: 0.3, capRough: 0.5, toon: false, knob: false, bodyClass: 'bg-slim', envIntensity: 0.8, lightIntensity: 2.6,
  },
];
