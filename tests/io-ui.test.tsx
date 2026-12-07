import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Output from '../src/components/Output';
import { useEmulatorStore } from '../src/stores/emulatorStore';

beforeEach(() => useEmulatorStore.getState().reset());
afterEach(cleanup);

describe('Output console I/O', () => {
  it('hides the transcript until the program prints something', () => {
    render(<Output />);
    expect(screen.queryByLabelText('Program output')).toBeNull();
  });

  it('renders program output without an input box when not waiting', () => {
    render(<Output />);
    act(() => useEmulatorStore.getState().setExecutionState({ output: 'Hello\r\n' }));
    expect(screen.getByLabelText('Program output').textContent).toContain('Hello');
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });

  it('shows a focused input while waiting and dispatches it on submit', async () => {
    const user = userEvent.setup();
    const received = vi.fn();
    window.addEventListener('emulator:input', (e) => received((e as CustomEvent<string>).detail));
    render(<Output />);
    act(() =>
      useEmulatorStore.getState().setExecutionState({ output: 'Number? ', awaitingInput: 'number' })
    );
    expect(screen.getByRole('status').textContent).toContain('Waiting');
    const input = screen.getByLabelText('Enter a number');
    expect(document.activeElement).toBe(input);

    await user.type(input, '42{Enter}');
    expect(received).toHaveBeenCalledWith('42');
    expect((input as HTMLInputElement).value).toBe('');
  });
});
