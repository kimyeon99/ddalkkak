// 75% ANSI 배열. 단위는 u(키 1칸 = 19.05mm).
export type KeyKind = 'alpha' | 'mod' | 'accent';

export interface KeyDef {
  code: string; // KeyboardEvent.code
  label: string;
  sub?: string; // 한글 자모 또는 Shift 기호
  w: number; // 폭(u)
  x: number; // 왼쪽 위치(u)
  row: number; // 0 = 펑션 줄
  y: number; // 위쪽 위치(u)
  kind: KeyKind;
}

type Entry = [code: string, label: string, w?: number, kind?: KeyKind, sub?: string] | number; // 숫자 = 빈칸(u)

const HANGUL: Record<string, string> = {
  KeyQ: 'ㅂ', KeyW: 'ㅈ', KeyE: 'ㄷ', KeyR: 'ㄱ', KeyT: 'ㅅ', KeyY: 'ㅛ', KeyU: 'ㅕ', KeyI: 'ㅑ', KeyO: 'ㅐ', KeyP: 'ㅔ',
  KeyA: 'ㅁ', KeyS: 'ㄴ', KeyD: 'ㅇ', KeyF: 'ㄹ', KeyG: 'ㅎ', KeyH: 'ㅗ', KeyJ: 'ㅓ', KeyK: 'ㅏ', KeyL: 'ㅣ',
  KeyZ: 'ㅋ', KeyX: 'ㅌ', KeyC: 'ㅊ', KeyV: 'ㅍ', KeyB: 'ㅠ', KeyN: 'ㅜ', KeyM: 'ㅡ',
};

const letters = (s: string): Entry[] => [...s].map((c) => [`Key${c}`, c, 1, 'alpha', HANGUL[`Key${c}`]] as Entry);

const ROWS: Entry[][] = [
  [['Escape', 'Esc', 1, 'accent'], 0.5,
    ['F1', 'F1', 1, 'mod'], ['F2', 'F2', 1, 'mod'], ['F3', 'F3', 1, 'mod'], ['F4', 'F4', 1, 'mod'], 0.5,
    ['F5', 'F5'], ['F6', 'F6'], ['F7', 'F7'], ['F8', 'F8'], 0.5,
    ['F9', 'F9', 1, 'mod'], ['F10', 'F10', 1, 'mod'], ['F11', 'F11', 1, 'mod'], ['F12', 'F12', 1, 'mod'], 0.5,
    ['Delete', 'Del', 1, 'mod']],
  [['Backquote', '`', 1, 'alpha', '~'], ['Digit1', '1', 1, 'alpha', '!'], ['Digit2', '2', 1, 'alpha', '@'], ['Digit3', '3', 1, 'alpha', '#'],
    ['Digit4', '4', 1, 'alpha', '$'], ['Digit5', '5', 1, 'alpha', '%'], ['Digit6', '6', 1, 'alpha', '^'], ['Digit7', '7', 1, 'alpha', '&'],
    ['Digit8', '8', 1, 'alpha', '*'], ['Digit9', '9', 1, 'alpha', '('], ['Digit0', '0', 1, 'alpha', ')'], ['Minus', '-', 1, 'alpha', '_'],
    ['Equal', '=', 1, 'alpha', '+'], ['Backspace', 'Backspace', 2, 'mod'], ['Home', 'Home', 1, 'mod']],
  [['Tab', 'Tab', 1.5, 'mod'], ...letters('QWERTYUIOP'), ['BracketLeft', '[', 1, 'alpha', '{'], ['BracketRight', ']', 1, 'alpha', '}'],
    ['Backslash', '\\', 1.5, 'alpha', '|'], ['PageUp', 'PgUp', 1, 'mod']],
  [['CapsLock', 'Caps', 1.75, 'mod'], ...letters('ASDFGHJKL'), ['Semicolon', ';', 1, 'alpha', ':'], ['Quote', "'", 1, 'alpha', '"'],
    ['Enter', 'Enter', 2.25, 'accent'], ['PageDown', 'PgDn', 1, 'mod']],
  [['ShiftLeft', 'Shift', 2.25, 'mod'], ...letters('ZXCVBNM'), ['Comma', ',', 1, 'alpha', '<'], ['Period', '.', 1, 'alpha', '>'],
    ['Slash', '/', 1, 'alpha', '?'], ['ShiftRight', 'Shift', 1.75, 'mod'], ['ArrowUp', '↑', 1, 'mod'], ['End', 'End', 1, 'mod']],
  [['ControlLeft', 'Ctrl', 1.25, 'mod'], ['MetaLeft', 'Win', 1.25, 'mod'], ['AltLeft', 'Alt', 1.25, 'mod'], ['Space', '', 6.25, 'alpha'],
    ['AltRight', '한/영', 1, 'mod'], ['Fn', 'Fn', 1, 'mod'], ['ControlRight', 'Ctrl', 1, 'mod'],
    ['ArrowLeft', '←', 1, 'mod'], ['ArrowDown', '↓', 1, 'mod'], ['ArrowRight', '→', 1, 'mod']],
];

export const LAYOUT_W = 16;
export const LAYOUT_H = 6.25;

export const KEYS: KeyDef[] = ROWS.flatMap((entries, row) => {
  let x = 0;
  const y = row === 0 ? 0 : row + 0.25;
  const out: KeyDef[] = [];
  for (const e of entries) {
    if (typeof e === 'number') { x += e; continue; }
    const [code, label, w = 1, kind = 'mod', sub] = e;
    out.push({ code, label, sub, w, x, row, y, kind });
    x += w;
  }
  return out;
});

// 한글 IME 등에서 오른쪽 Alt 대신 들어오는 코드도 같은 키로 처리
export const CODE_ALIAS: Record<string, string> = { Lang1: 'AltRight', HangulMode: 'AltRight', MetaRight: 'AltRight', ContextMenu: 'Fn', OSLeft: 'MetaLeft' };
