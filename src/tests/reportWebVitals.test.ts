import { vi } from 'vitest';
import * as webVitals from 'web-vitals';

import reportWebVitals from '../reportWebVitals';

vi.mock('web-vitals', () => ({
  onCLS: vi.fn(),
  onINP: vi.fn(),
  onFCP: vi.fn(),
  onLCP: vi.fn(),
  onTTFB: vi.fn(),
}));

describe('Report Web Vitals', () => {
  const subscribers = [
    webVitals.onCLS,
    webVitals.onINP,
    webVitals.onFCP,
    webVitals.onLCP,
    webVitals.onTTFB,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Should subscribe the callback to every metric', async () => {
    const onPerfEntry = vi.fn();

    reportWebVitals(onPerfEntry);

    await vi.waitFor(() =>
      subscribers.forEach((subscribe) => expect(subscribe).toHaveBeenCalledWith(onPerfEntry)),
    );
  });

  it('Should not subscribe to anything without a callback', async () => {
    reportWebVitals();
    await vi.dynamicImportSettled();

    subscribers.forEach((subscribe) => expect(subscribe).not.toHaveBeenCalled());
  });
});
