import { describe, it, expect } from 'vitest';
import ace from 'ace-builds/src-noconflict/ace';
import { registerM68kMode } from '../src/editor/m68kAceMode';

interface Token {
  type: string;
  value: string;
}
interface AceRuntime {
  require: (name: string) => { Mode: new () => { getTokenizer: () => Tokenizer } };
}
interface Tokenizer {
  getLineTokens: (line: string, state: string) => { tokens: Token[] };
}

function tokenize(line: string): Token[] {
  registerM68kMode();
  const { Mode } = (ace as unknown as AceRuntime).require('ace/mode/m68k');
  return new Mode().getTokenizer().getLineTokens(line, 'start').tokens;
}
const comment = (line: string): string | undefined =>
  tokenize(line).find((t) => t.type.startsWith('comment'))?.value;

describe('M68K Ace mode comments', () => {
  it.each([
    ['* header', '* header'],
    ['  ; note', '; note'],
    ['MOVE.B #4,D0   * read number', '* read number'],
    ['MOVE.L #2, D1 * space after comma', '* space after comma'],
    ['START: MOVE.L #5,D0 * load', '* load'],
    ['NOP * nothing', '* nothing'],
    ['rts * lower case', '* lower case'],
    ['START: * entry point', '* entry point'],
    ["MSG: DC.B 'a * b',0 * text", '* text'],
    ['ORG $1000 * start', '* start'],
  ])('colors the trailing comment in %j', (line, expected) => {
    expect(comment(line)).toBe(expected);
  });

  it.each(['BRA *', 'DBRA D0,*', "MSG: DC.B 'a * b',0", 'MOVE.L D0, *', 'LEA *+4,A0'])(
    'does not treat the operand * in %j as a comment',
    (line) => {
      expect(comment(line)).toBeUndefined();
    }
  );
});
