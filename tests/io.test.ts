import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { Emulator } from '../src/core/emulator';

function run(emulator: Emulator, maxSteps = 500): void {
  for (let i = 0; i < maxSteps; i++) {
    if (emulator.emulationStep()) return;
    if (emulator.isAwaitingInput()) return;
  }
}

const program = (body: string, data = '') => `
  ORG $1000
${body}
  END
${data}`;

describe('TRAP #15 console I/O', () => {
  it('task 13/14 print NUL-terminated strings with and without CR LF', () => {
    const emu = new Emulator(`
      ORG $1000
      LEA MSG,A1
      MOVE.B #13,D0
      TRAP #15
      MOVE.B #14,D0
      TRAP #15
      MOVE.B #9,D0
      TRAP #15
      MSG: DC.B 'Hi',0
      END
    `);
    run(emu);
    expect(emu.getException()).toBeUndefined();
    expect(emu.getErrors()).toEqual([]);
    expect(emu.getOutput()).toBe('Hi\r\nHi');
  });

  it('task 0/1 print D1.W characters', () => {
    const emu = new Emulator(`
      ORG $1000
      LEA MSG,A1
      MOVE.W #2,D1
      MOVE.B #0,D0
      TRAP #15
      MOVE.B #1,D0
      TRAP #15
      MSG: DC.B 'abcd'
      END
    `);
    run(emu);
    expect(emu.getOutput()).toBe('ab\r\nab');
  });

  it('task 3 prints signed and task 15 prints unsigned in a base', () => {
    const emu = new Emulator(
      program(`
      MOVE.L #-5,D1
      MOVE.B #3,D0
      TRAP #15
      MOVE.L #255,D1
      MOVE.B #16,D2
      MOVE.B #15,D0
      TRAP #15
      MOVE.L #-1,D1
      MOVE.B #2,D2
      MOVE.B #15,D0
      TRAP #15`)
    );
    run(emu);
    expect(emu.getErrors()).toEqual([]);
    expect(emu.getOutput()).toBe('-5FF' + '1'.repeat(32));
  });

  it('task 6 prints a character and task 9 ends the program cleanly', () => {
    const emu = new Emulator(
      program(`
      MOVE.B #65,D1
      MOVE.B #6,D0
      TRAP #15
      MOVE.B #9,D0
      TRAP #15
      MOVE.B #66,D1
      MOVE.B #6,D0
      TRAP #15`)
    );
    run(emu);
    expect(emu.getOutput()).toBe('A');
    expect(emu.getException()).toBeUndefined();
    expect(emu.isStopped()).toBe(false);
    expect(emu.emulationStep()).toBe(true);
  });

  it('task 4 pauses for input and resumes after provideInput', () => {
    const emu = new Emulator(
      program(`
      MOVE.B #4,D0
      TRAP #15
      ADD.L D1,D1`)
    );
    run(emu);
    expect(emu.isAwaitingInput()).toBe('number');
    const pc = emu.getPC();
    // Stepping while blocked is a no-op
    expect(emu.emulationStep()).toBe(false);
    expect(emu.getPC()).toBe(pc);

    emu.provideInput('21');
    run(emu);
    expect(emu.isAwaitingInput()).toBeUndefined();
    expect(emu.getRegisters()[9]).toBe(42);
  });

  it('task 4 accepts $hex and re-prompts on garbage', () => {
    const emu = new Emulator(program(`MOVE.B #4,D0\n TRAP #15`));
    run(emu);
    emu.provideInput('abc');
    run(emu);
    expect(emu.isAwaitingInput()).toBe('number');
    expect(emu.getOutput()).toContain('is not a number');
    expect(emu.getErrors()).toEqual([]);
    emu.provideInput('$FF');
    run(emu);
    expect(emu.getRegisters()[9]).toBe(255);
  });

  it('task 2 stores a NUL-terminated string and its length', () => {
    const emu = new Emulator(
      program(`
      LEA $2000,A1
      MOVE.B #2,D0
      TRAP #15`)
    );
    run(emu);
    expect(emu.isAwaitingInput()).toBe('string');
    emu.provideInput('ciao');
    run(emu);
    expect(emu.readByte(0x2000)).toBe('c'.charCodeAt(0));
    expect(emu.readByte(0x2003)).toBe('o'.charCodeAt(0));
    expect(emu.readByte(0x2004)).toBe(0);
    expect(emu.getRegisters()[9] & 0xffff).toBe(4);
  });

  it('task 5 reads a single character into D1.B', () => {
    const emu = new Emulator(program(`MOVE.B #5,D0\n TRAP #15`));
    run(emu);
    emu.provideInput('Z');
    run(emu);
    expect(emu.getRegisters()[9] & 0xff).toBe('Z'.charCodeAt(0));
  });

  it('undo removes printed output and restores consumed input', () => {
    const emu = new Emulator(
      program(`
      MOVE.L #7,D1
      MOVE.B #3,D0
      TRAP #15
      MOVE.B #4,D0
      TRAP #15`)
    );
    // Directives (ORG) also take a step, so step until the observable state changes
    const stepUntil = (done: () => boolean): void => {
      for (let i = 0; i < 20 && !done(); i++) emu.emulationStep();
    };
    stepUntil(() => emu.getOutput() === '7');
    expect(emu.getOutput()).toBe('7');
    emu.undoFromStack();
    expect(emu.getOutput()).toBe('');

    stepUntil(() => emu.isAwaitingInput() !== undefined);
    expect(emu.isAwaitingInput()).toBe('number');
    emu.provideInput('9');
    emu.emulationStep(); // consumes the queued input
    expect(emu.getRegisters()[9]).toBe(9);
    emu.undoFromStack();
    expect(emu.isAwaitingInput()).toBeUndefined();
  });

  it('reset clears output and pending input', () => {
    const emu = new Emulator(program(`MOVE.B #4,D0\n TRAP #15`));
    run(emu);
    emu.provideInput('5');
    emu.reset();
    expect(emu.getOutput()).toBe('');
    expect(emu.isAwaitingInput()).toBeUndefined();
  });

  it('an unsupported task is a line-specific error', () => {
    const emu = new Emulator(program(`MOVE.B #8,D0\n TRAP #15`));
    run(emu);
    expect(emu.getErrors().join()).toMatch(/unsupported task 8/);
  });

  it('other TRAP numbers still halt with an exception', () => {
    const emu = new Emulator(program(`TRAP #3`));
    run(emu);
    expect(emu.getException()).toBe('TRAP #3');
  });

  it('examples/hello_io.asm doubles the number typed in', () => {
    const emu = new Emulator(readFileSync('examples/hello_io.asm', 'utf8'));
    run(emu);
    expect(emu.isAwaitingInput()).toBe('number');
    emu.provideInput('21');
    run(emu);
    expect(emu.getErrors()).toEqual([]);
    expect(emu.getOutput()).toBe('Enter a number: 21\r\nDoubled: 42');
  });
});
