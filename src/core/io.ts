/**
 * Easy68K-style console I/O for TRAP #15 (task number in D0.B).
 * Kept separate from emulator.ts so the engine only has to expose a tiny surface (IoHost).
 */

import { InstructionError } from './instructions';

export type InputKind = 'string' | 'number' | 'char';

/** What the I/O layer needs from the emulator. Indices follow the emulator layout (A0-A7 = 0-7, D0-D7 = 8-15). */
export interface IoHost {
  getReg(index: number): number;
  setReg(index: number, value: number): void;
  readByte(address: number): number;
  writeByte(address: number, value: number): void;
  print(text: string): void;
  /** Next queued input line, or undefined when the program has to wait. */
  takeInput(): string | undefined;
}

export type IoResult = 'done' | 'wait' | 'halt';

const D0 = 8;
const D1 = 9;
const D2 = 10;
const A1 = 1;
// Easy68K caps these; unbounded loops on a missing NUL would hang the tab.
const MAX_DISPLAY_LEN = 255;
const MAX_READ_LEN = 80;
const CRLF = '\r\n';

/** Replace only the low bits of a register, like a real sized write. */
function setLow(host: IoHost, index: number, value: number, mask: number): void {
  host.setReg(index, (host.getReg(index) & ~mask) | (value & mask) | 0);
}

function readFixed(host: IoHost, address: number, length: number): string {
  let text = '';
  for (let i = 0; i < length; i++) {
    const byte = host.readByte(address + i);
    // Task 0/1 stop early on NUL.
    if (byte === 0) break;
    text += String.fromCharCode(byte);
  }
  return text;
}

function readNullTerminated(host: IoHost, address: number): string {
  let text = '';
  for (let i = 0; ; i++) {
    const byte = host.readByte(address + i);
    if (byte === 0) return text;
    text += String.fromCharCode(byte);
    if (i >= 0xffff) throw new InstructionError('TRAP #15: string is not NUL-terminated');
  }
}

/** Easy68K reads numbers as decimal, or hex with a $ prefix. */
export function parseNumberInput(text: string): number | undefined {
  const trimmed = text.trim();
  const match = /^([+-]?)(\$[0-9a-f]+|\d+)$/i.exec(trimmed);
  if (!match) return undefined;
  const magnitude = match[2].startsWith('$') ? parseInt(match[2].slice(1), 16) : Number(match[2]);
  const value = match[1] === '-' ? -magnitude : magnitude;
  return value >= -0x80000000 && value <= 0xffffffff ? value | 0 : undefined;
}

export function inputKindFor(task: number): InputKind | undefined {
  if (task === 2) return 'string';
  if (task === 4) return 'number';
  if (task === 5) return 'char';
  return undefined;
}

export function executeTrap15(host: IoHost): IoResult {
  const task = host.getReg(D0) & 0xff;
  const d1 = host.getReg(D1);
  const a1 = host.getReg(A1) >>> 0;

  switch (task) {
    case 0:
      host.print(readFixed(host, a1, Math.min(d1 & 0xffff, MAX_DISPLAY_LEN)) + CRLF);
      return 'done';
    case 1:
      host.print(readFixed(host, a1, Math.min(d1 & 0xffff, MAX_DISPLAY_LEN)));
      return 'done';
    case 13:
      host.print(readNullTerminated(host, a1) + CRLF);
      return 'done';
    case 14:
      host.print(readNullTerminated(host, a1));
      return 'done';
    case 3:
      host.print(String(d1 | 0));
      return 'done';
    case 15: {
      const base = host.getReg(D2) & 0xff;
      if (base < 2 || base > 36) {
        throw new InstructionError(`TRAP #15 task 15: base ${base} out of range (2..36)`);
      }
      host.print((d1 >>> 0).toString(base).toUpperCase());
      return 'done';
    }
    case 6:
      host.print(String.fromCharCode(d1 & 0xff));
      return 'done';
    case 9:
      return 'halt';
    case 2:
    case 4:
    case 5: {
      const line = host.takeInput();
      if (line === undefined) return 'wait';
      if (task === 2) {
        const text = line.slice(0, MAX_READ_LEN);
        for (let i = 0; i < text.length; i++) host.writeByte(a1 + i, text.charCodeAt(i));
        host.writeByte(a1 + text.length, 0);
        setLow(host, D1, text.length, 0xffff);
      } else if (task === 4) {
        const value = parseNumberInput(line);
        if (value === undefined) {
          // Re-prompt instead of killing the program on a typo
          host.print(`"${line}" is not a number, try again${CRLF}`);
          return 'wait';
        }
        host.setReg(D1, value);
      } else {
        setLow(host, D1, line.length > 0 ? line.charCodeAt(0) : 0, 0xff);
      }
      return 'done';
    }
    default:
      throw new InstructionError(`TRAP #15: unsupported task ${task}`);
  }
}
