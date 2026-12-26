import { act } from '@testing-library/react';
import { vi } from 'vitest';

describe('Index', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('Should mount the game into #root', async () => {
    document.body.innerHTML = '<div id="root"></div>';

    await act(async () => {
      await import('../index');
    });

    expect(document.querySelector('#root .info-board')).toBeInTheDocument();
  });

  it('Should throw when there is no #root to mount into', async () => {
    await expect(import('../index')).rejects.toThrowError(
      'No #root element to mount Battle Ships into',
    );
  });
});
