import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App, { KiranaLedgerApp } from '../App';

describe('Kirana Voice Ledger Integration (RTL + Mocked Speech API)', () => {
  it('renders role-based AuthPage when unauthenticated', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Shopkeeper|दुकानदार/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Customer|ग्राहक/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Admin|एडमिन/i })).toBeInTheDocument();
    });
  });

  it('renders dashboard with seeded customers, supports mocked voice entry confirmation, and navigates tabs', async () => {
    const user = userEvent.setup();

    // Mock SpeechRecognition & speechSynthesis
    let latestRec: {
      onstart: (() => void) | null;
      onresult: ((ev: unknown) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    } | null = null;

    class MockSpeechRecognition {
      lang = 'hi-IN';
      continuous = true;
      interimResults = true;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onresult: ((ev: unknown) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        latestRec = this;
        this.onstart?.();
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }

    Object.defineProperty(window, 'SpeechRecognition', {
      configurable: true,
      writable: true,
      value: MockSpeechRecognition,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        cancel: vi.fn(),
        speak: vi.fn(),
        getVoices: () => [],
      },
    });

    render(<KiranaLedgerApp />);

    // Wait for lazy DashboardPage & 96px mic button
    const micBtn = await screen.findByRole('button', {
      name: /बोलने के लिए दबाएँ|Tap to Speak/i,
    });
    await user.click(micBtn);

    expect(latestRec).not.toBeNull();
    await act(async () => {
      latestRec!.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: {
            isFinal: true,
            length: 1,
            0: { transcript: 'Sharma ji ko paanch sau udhaar likho', confidence: 0.94 },
          },
        },
      });
      latestRec!.stop();
    });

    // Confirmation card must appear without auto-committing
    await waitFor(() => {
      expect(screen.getByText('₹500')).toBeInTheDocument();
      expect(screen.getAllByText('Ramesh Sharma').length).toBeGreaterThanOrEqual(1);
    });

    const confirmBtn = screen.getByRole('button', { name: /पक्का करें|Confirm & Save/i });
    await user.click(confirmBtn);

    // Navigate to Customers tab
    const customersNav = screen.getAllByRole('button', { name: /ग्राहक|Customers/i })[0];
    await user.click(customersNav);

    await waitFor(() => {
      expect(screen.getByText('Ramesh Sharma')).toBeInTheDocument();
      expect(screen.getByText('Sunita Gupta')).toBeInTheDocument();
    });

    // Navigate to Overdue tab
    const overdueNav = screen.getAllByRole('button', { name: /बकाया|Overdue/i })[0];
    await user.click(overdueNav);
    await waitFor(() => {
      expect(screen.getByText(/FIFO/i)).toBeInTheDocument();
    });

    // Navigate to Reports tab and toggle language to English
    const reportsNav = screen.getAllByRole('button', { name: /रिपोर्ट|Reports/i })[0];
    await user.click(reportsNav);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /JSON बैकअप|JSON Backup/i })).toBeInTheDocument();
    });

    const langBtn = screen.getByRole('button', { name: /Switch language/i });
    await user.click(langBtn);
    await waitFor(() => {
      expect(screen.getByText('किराना वॉइस लेजर')).toBeInTheDocument();
    });
    await user.click(langBtn);
    await waitFor(() => {
      expect(screen.getByText('Kirana Voice Ledger')).toBeInTheDocument();
    });
  });

  it('requires extra confirmation for ₹50,000+ entries via permanent text fallback', async () => {
    const user = userEvent.setup();
    render(<KiranaLedgerApp />);

    const input = await screen.findByPlaceholderText(/शर्मा जी को 500|Sharma ji ko 500/i);
    await user.type(input, 'Verma ji ko 55000 udhaar');
    await user.click(screen.getByRole('button', { name: /समझें|Parse/i }));

    await waitFor(() => {
      expect(screen.getByText('₹55,000')).toBeInTheDocument();
    });

    const confirmBtn = screen.getByRole('button', { name: /पक्का करें|Confirm & Save/i });
    expect(confirmBtn).toBeDisabled();

    const checkbox = screen.getByRole('checkbox');
    await user.click(checkbox);
    expect(confirmBtn).toBeEnabled();
  });
});

