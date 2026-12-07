import { describe, it, expect } from 'vitest';
import { Emulator } from '../src/core/emulator';

function run(source: string): Emulator {
  const emu = new Emulator(source);
  for (let i = 0; i < 200; i++) if (emu.emulationStep()) break;
  return emu;
}

describe('comments', () => {
  it('ignores full-line * and ; comments', () => {
    const emu = run('* header\nORG $1000\n; note\nMOVE.L #5,D0\nEND');
    expect(emu.getErrors()).toEqual([]);
    expect(emu.getRegisters()[8]).toBe(5);
  });

  it('ignores trailing * comments after operands, labels and directives', () => {
    const emu = run(
      [
        'ORG $1000 * start here',
        'START: MOVE.L #5,D0   * load five',
        'MOVE.L #2, D1 * space after comma',
        'ADD.L D1,D0 * sum',
        'NOP * no operands',
        'END START * done',
      ].join('\n')
    );
    expect(emu.getException()).toBeUndefined();
    expect(emu.getErrors()).toEqual([]);
    expect(emu.getRegisters()[8]).toBe(7);
  });

  it('keeps * as an operand', () => {
    const emu = run('ORG $1000\nMOVEQ #1,D0\nDBRA D0,*\nMOVEQ #99,D1\nEND');
    expect(emu.getErrors()).toEqual([]);
    expect(emu.getRegisters()[9]).toBe(99);
  });

  it('keeps * inside quoted strings', () => {
    const emu = run("ORG $1000\nMSG: DC.B 'a * b',0 ; trailing\nEND");
    expect(emu.getErrors()).toEqual([]);
    expect(emu.readByte(0x1002)).toBe('*'.charCodeAt(0));
  });

  it('supports * comments in the TRAP #15 example style', () => {
    const emu = run(['ORG $1000', 'MOVE.B #4,D0   * read number', 'TRAP #15', 'END'].join('\n'));
    expect(emu.getErrors()).toEqual([]);
    expect(emu.isAwaitingInput()).toBe('number');
  });

  it('allows a * comment after a label on its own', () => {
    const emu = run('ORG $1000\nSTART: * entry point\nMOVE.L #1,D0\nEND');
    expect(emu.getErrors()).toEqual([]);
    expect(emu.getRegisters()[8]).toBe(1);
  });

  it('allows a trailing * comment after DC.B with a quoted string', () => {
    const emu = run("ORG $1000\nMSG: DC.B 'hi',0 * text\nEND");
    expect(emu.getErrors()).toEqual([]);
    expect(emu.readByte(0x1000)).toBe('h'.charCodeAt(0));
  });

  it.each(['NOP', 'RTS', 'RTE', 'RTR', 'TRAPV', 'RESET'])(
    'allows a trailing * comment after %s',
    (mnemonic) => {
      const emu = run(`ORG $1000\n${mnemonic} * note\nEND`);
      expect(emu.getErrors()).toEqual([]);
    }
  );
});
