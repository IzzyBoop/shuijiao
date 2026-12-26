import { afterEach, describe, expect, it, vi } from 'vitest';
import { isNoveltyVoice, listChineseVoices, minPlausibleMs, pickVoice } from '../../src/core/lang/tts';

const voice = (name: string, lang: string, localService = true) =>
  ({ name, lang, localService, voiceURI: name, default: false }) as SpeechSynthesisVoice;

// The Chinese voices Chrome reports on a stock macOS install, in its own order.
const MAC_VOICES = [
  voice('Eddy (Chinese (China mainland))', 'zh-CN'),
  voice('Eddy (Chinese (Taiwan))', 'zh-TW'),
  voice('Flo (Chinese (China mainland))', 'zh-CN'),
  voice('Grandma (Chinese (China mainland))', 'zh-CN'),
  voice('Meijia', 'zh-TW'),
  voice('Rocko (Chinese (China mainland))', 'zh-CN'),
  voice('Tingting', 'zh-CN'),
  voice('Samantha', 'en-US'),
];

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubVoices(voices: SpeechSynthesisVoice[]) {
  vi.stubGlobal('window', {
    speechSynthesis: { getVoices: () => voices },
    // Only its presence is checked (ttsSupported); it is never constructed here.
    SpeechSynthesisUtterance: vi.fn(),
  });
}

describe('voice selection', () => {
  it('flags Apple novelty voices', () => {
    expect(isNoveltyVoice(voice('Eddy (Chinese (China mainland))', 'zh-CN'))).toBe(true);
    expect(isNoveltyVoice(voice('Tingting', 'zh-CN'))).toBe(false);
  });

  it('defaults to Tingting rather than a novelty voice', async () => {
    stubVoices(MAC_VOICES);
    const list = await listChineseVoices();
    expect(list.map((v) => v.name)).not.toContain('Samantha');
    expect(pickVoice(list, '')?.name).toBe('Tingting');
    expect(list.findIndex((v) => v.name === 'Meijia')).toBeLessThan(
      list.findIndex((v) => v.name.startsWith('Eddy')),
    );
  });

  it('prefers premium Mainland voices, and honours an explicit choice', async () => {
    stubVoices([...MAC_VOICES, voice('Lilian (Premium)', 'zh-CN')]);
    const list = await listChineseVoices();
    expect(pickVoice(list, '')?.name).toBe('Lilian (Premium)');
    expect(pickVoice(list, 'Flo (Chinese (China mainland))')?.name).toBe('Flo (Chinese (China mainland))');
  });
});

describe('speak fallback', () => {
  interface FakeUtterance {
    text: string;
    lang: string;
    rate: number;
    voice: SpeechSynthesisVoice | null;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onerror: ((e: { error: string }) => void) | null;
  }

  /** A fake speech engine; `behave` decides what each utterance does. */
  function stubEngine(voices: SpeechSynthesisVoice[], behave: (u: FakeUtterance) => void) {
    const spoken: FakeUtterance[] = [];
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      speechSynthesis: {
        getVoices: () => voices,
        speaking: false,
        pending: false,
        paused: false,
        cancel: vi.fn(),
        resume: vi.fn(),
        speak: (u: FakeUtterance) => {
          spoken.push(u);
          behave(u);
        },
      },
      SpeechSynthesisUtterance: class {
        text: string;
        lang = '';
        rate = 1;
        voice: SpeechSynthesisVoice | null = null;
        onstart = null;
        onend = null;
        onerror = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance,
    );
    return spoken;
  }

  /** Behaves like real speech: starts at once, ends after 400 ms. */
  const speakNormally = (u: FakeUtterance) => {
    queueMicrotask(() => u.onstart?.());
    setTimeout(() => u.onend?.(), 400);
  };

  it('retries with the browser default voice when the chosen voice errors', async () => {
    const { speak } = await import('../../src/core/lang/tts');
    const spoken = stubEngine(MAC_VOICES, (u) => {
      if (u.voice) queueMicrotask(() => u.onerror?.({ error: 'synthesis-failed' }));
      else speakNormally(u);
    });
    const log: string[] = [];
    const result = await speak('你好', { voiceUri: '', rate: 1, onEvent: (m) => log.push(m) });
    expect(result).toBe('played');
    expect(spoken.map((u) => u.voice?.name ?? 'default')).toEqual(['Tingting', 'default']);
    expect(spoken[1]?.lang).toBe('zh-CN');
    expect(log.join('\n')).toMatch(/retrying with the browser default voice/);
  });

  it('retries when the chosen voice never starts', async () => {
    vi.useFakeTimers();
    try {
      const { speak } = await import('../../src/core/lang/tts');
      const spoken = stubEngine(MAC_VOICES, (u) => {
        if (!u.voice) speakNormally(u);
      });
      const done = speak('你好', { voiceUri: '', rate: 1 });
      await vi.advanceTimersByTimeAsync(5000);
      expect(await done).toBe('played');
      expect(spoken).toHaveLength(2);
      expect(spoken[1]?.voice).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not retry when speech is fine', async () => {
    const { speak } = await import('../../src/core/lang/tts');
    const spoken = stubEngine(MAC_VOICES, speakNormally);
    expect(await speak('你好', { voiceUri: '', rate: 1 })).toBe('played');
    expect(spoken).toHaveLength(1);
  });

  it('reports "silent" (and does not retry) when the browser claims to finish instantly', async () => {
    const { speak } = await import('../../src/core/lang/tts');
    // What Firefox on macOS does: start and end immediately, no audio.
    const spoken = stubEngine(MAC_VOICES, (u) => {
      queueMicrotask(() => {
        u.onstart?.();
        u.onend?.();
      });
    });
    expect(await speak('你好，欢迎学习中文。', { voiceUri: '', rate: 1.5 })).toBe('silent');
    expect(spoken).toHaveLength(1);
  });

  /**
   * Like Safari (iPhone, iPad, and Mac): no voices until they have loaded, which takes a moment
   * after the page opens, and speech only starts if it is asked for during a tap (after one
   * that worked, any time). Anything else is ignored: no "start", no error.
   */
  function stubSafari() {
    let voices: SpeechSynthesisVoice[] = [];
    let unlocked = false;
    let inTap = false;
    const listeners: (() => void)[] = [];
    const spoken: { voice: string; inTap: boolean }[] = [];
    const synth = {
      getVoices: () => voices,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      speaking: false,
      // Speech that was ignored waits in the queue until it is cancelled.
      pending: false,
      paused: false,
      cancel: () => {
        synth.pending = false;
      },
      resume: vi.fn(),
      speak: (u: FakeUtterance) => {
        spoken.push({ voice: u.voice?.name ?? 'default', inTap });
        if (!inTap && !unlocked) {
          synth.pending = true;
          return;
        }
        unlocked = true;
        speakNormally(u);
      },
    };
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      speechSynthesis: synth,
      SpeechSynthesisUtterance: class {
        text: string;
        lang = '';
        rate = 1;
        voice: SpeechSynthesisVoice | null = null;
        onstart = null;
        onend = null;
        onerror = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance,
    );
    // The voices arrive shortly after anyone first asks for them.
    setTimeout(() => {
      voices = MAC_VOICES;
      for (const fn of listeners.splice(0)) fn();
    }, 300);
    /** A tap on Play: whatever speak() does straight away happens during the tap. */
    const tap = <T>(play: () => Promise<T>): Promise<T> => {
      inTap = true;
      try {
        return play();
      } finally {
        inTap = false;
      }
    };
    return { spoken, tap };
  }

  it('plays on the very first tap, before the voices have loaded', async () => {
    vi.useFakeTimers();
    vi.resetModules(); // a fresh page: nothing has been spoken yet
    try {
      const { speak } = await import('../../src/core/lang/tts');
      const { spoken, tap } = stubSafari();
      const first = tap(() => speak('你好', { voiceUri: '', rate: 1 }));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await first).toBe('played');
      expect(spoken[0]?.inTap).toBe(true);
      expect(spoken).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('plays on the first tap even while speech that started without a tap is stuck', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    try {
      const { speak } = await import('../../src/core/lang/tts');
      const { spoken, tap } = stubSafari();
      await vi.advanceTimersByTimeAsync(1000); // the voices have loaded
      // A listening card says its word as it appears: no tap, so Safari ignores it.
      void speak('你好', { voiceUri: '', rate: 1 });
      await vi.advanceTimersByTimeAsync(1000);
      const played = tap(() => speak('你好', { voiceUri: '', rate: 1 }));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await played).toBe('played');
      expect(spoken[1]).toEqual({ voice: 'Tingting', inTap: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks for the voices as soon as the app opens', async () => {
    const getVoices = vi.fn(() => []);
    const addEventListener = vi.fn();
    vi.stubGlobal('window', {
      speechSynthesis: { getVoices, addEventListener },
      SpeechSynthesisUtterance: vi.fn(),
    });
    const { loadVoicesEarly } = await import('../../src/core/lang/tts');
    loadVoicesEarly();
    expect(getVoices).toHaveBeenCalled();
    expect(addEventListener).toHaveBeenCalledWith('voiceschanged', expect.any(Function), { once: true });
  });

  it('sets a plausible minimum duration from the number of characters', () => {
    expect(minPlausibleMs('你好，欢迎学习中文。', 1)).toBe(800);
    expect(minPlausibleMs('你好', 2)).toBe(100);
    expect(minPlausibleMs('hello', 1)).toBe(0);
  });
});
