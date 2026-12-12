import { useState } from 'preact/hooks';
import type { PortalModule } from '../../core/modules';
import { href } from '../../core/router';
import { store } from '../../core/db/store';
import {
  isFirefoxOnMac,
  isNoveltyVoice,
  listChineseVoices,
  pickVoice,
  speak,
  ttsSupported,
} from '../../core/lang/tts';
import { speechProblem } from '../../core/ui/chinese';
import { updateStudyPrefs, useStudyPrefs, type HanziFont } from '../../core/study-prefs';
import { THEME_FAMILIES, THEME_MODES, type SiteStyle, type ThemeMode } from '../../core/theme/themes';
import { ExternalLink } from '../../core/ui/ExternalLink';
import { reportProblemUrl } from '../../core/report';
import { setThemeState, useThemeState } from '../../app/ThemeToggle';
import { SettingRow } from '../../core/ui/SettingRow';
import { useAsync } from '../../core/ui/useAsync';
import { AudioCheck } from './AudioCheck';
import { ImportPage } from './ImportPage';
import { BackupPanel } from './BackupPanel';
import { SharePanel } from './SharePanel';
import { UndoLast } from './UndoLast';
import { requestPersistentStorage } from '../../core/db/persist';
import { problemFrom, ProblemNotice, type Problem } from '../../core/ui/problem';

const MODE_LABEL: Record<ThemeMode, string> = { light: 'Light', dark: 'Dark', system: 'System' };
const SITE_STYLES: readonly [SiteStyle, string][] = [
  ['classic', 'Classic'],
  ['ink', '墨 Ink'],
];
const FONT_LABEL: Record<HanziFont, string> = {
  sans: 'Sans',
  serif: 'Serif (Song)',
  kai: 'Handwriting (Kai)',
};

function AppearancePanel() {
  const theme = useThemeState();
  const prefs = useStudyPrefs();
  const family = THEME_FAMILIES.find((f) => f.id === theme.familyId);
  return (
    <section class="ink-panel">
      <h2 class="ink-heading">Appearance</h2>
      <SettingRow
        id="set-style"
        label="Site style"
        hint="墨 Ink is a different look: serif type, ink and paper colours."
      >
        <div class="ink-segmented" role="group" aria-label="Site style" id="set-style">
          {SITE_STYLES.map(([style, label]) => (
            <button
              class="ink-button"
              key={style}
              type="button"
              aria-pressed={theme.style === style}
              onClick={() => {
                setThemeState({ ...theme, style });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </SettingRow>
      <SettingRow id="set-mode" label="Mode">
        <div class="ink-segmented" role="group" aria-label="Colour mode" id="set-mode">
          {THEME_MODES.map((m) => (
            <button
              class="ink-button"
              key={m}
              type="button"
              aria-pressed={theme.mode === m}
              onClick={() => {
                setThemeState({ ...theme, mode: m });
              }}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      </SettingRow>
      {theme.style === 'ink' ? (
        <p class="ink-small ink-muted">
          墨 Ink has its own colours: black ink in dark mode, paper in light mode. Switch back to Classic to
          choose a colour theme.{' '}
          <ExternalLink url={reportProblemUrl('Feedback on the 墨 Ink style.')}>
            Tell us what you think
          </ExternalLink>
        </p>
      ) : (
        <>
          <SettingRow id="set-theme" label="Theme">
            <select
              class="ink-select"
              id="set-theme"
              aria-label="Theme"
              value={theme.familyId}
              onChange={(e) => {
                const f = THEME_FAMILIES.find((x) => x.id === e.currentTarget.value);
                if (f) setThemeState({ ...theme, familyId: f.id, darkId: f.dark[0]?.id ?? '' });
              }}
            >
              {THEME_FAMILIES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </SettingRow>
          {family && family.dark.length > 1 && (
            <SettingRow id="set-dark" label="Dark variant">
              <select
                class="ink-select"
                id="set-dark"
                aria-label="Dark variant"
                value={theme.darkId}
                onChange={(e) => {
                  setThemeState({ ...theme, darkId: e.currentTarget.value });
                }}
              >
                {family.dark.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </SettingRow>
          )}
        </>
      )}
      <SettingRow
        id="set-font"
        label="Character style"
        hint="Uses your device's fonts if it has them. If not (most phones), Serif and Handwriting download what they need as characters appear, then work offline."
      >
        <select
          class="ink-select"
          id="set-font"
          aria-label="Character style"
          value={prefs.hanziFont}
          onChange={(e) => {
            const v = e.currentTarget.value;
            if (v === 'sans' || v === 'serif' || v === 'kai') updateStudyPrefs({ hanziFont: v });
          }}
        >
          {(Object.keys(FONT_LABEL) as HanziFont[]).map((f) => (
            <option key={f} value={f}>
              {FONT_LABEL[f]}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow id="set-tones" label="Colour pinyin by tone" compact>
        <input
          id="set-tones"
          type="checkbox"
          class="ink-switch"
          checked={prefs.toneColors}
          onChange={(e) => {
            updateStudyPrefs({ toneColors: e.currentTarget.checked });
          }}
        />
      </SettingRow>
      <SettingRow
        id="set-simp"
        label="Show simplified in lists"
        hint="Next to the traditional characters."
        compact
      >
        <input
          id="set-simp"
          type="checkbox"
          class="ink-switch"
          checked={prefs.showSimplified}
          onChange={(e) => {
            updateStudyPrefs({ showSimplified: e.currentTarget.checked });
          }}
        />
      </SettingRow>
    </section>
  );
}

function StudyPanel() {
  const prefs = useStudyPrefs();
  return (
    <section class="ink-panel">
      <h2 class="ink-heading">Study</h2>
      <SettingRow id="set-new" label="New cards per day" compact>
        <input
          id="set-new"
          type="number"
          class="ink-input narrow"
          min={0}
          max={500}
          value={prefs.newPerDay}
          onChange={(e) => {
            const n = Math.round(Number(e.currentTarget.value));
            if (Number.isFinite(n) && n >= 0 && n <= 500) updateStudyPrefs({ newPerDay: n });
          }}
        />
      </SettingRow>
      <SettingRow id="set-autoplay" label="Auto-play audio" hint="When the answer is shown." compact>
        <input
          id="set-autoplay"
          type="checkbox"
          class="ink-switch"
          checked={prefs.autoPlay}
          onChange={(e) => {
            updateStudyPrefs({ autoPlay: e.currentTarget.checked });
          }}
        />
      </SettingRow>
      <SettingRow
        id="set-breakdown"
        label="Word-by-word meanings"
        hint="Under the answer: each word of a sentence, or each character of a word."
        compact
      >
        <input
          id="set-breakdown"
          type="checkbox"
          class="ink-switch"
          checked={prefs.showBreakdown}
          onChange={(e) => {
            updateStudyPrefs({ showBreakdown: e.currentTarget.checked });
          }}
        />
      </SettingRow>
      <SettingRow
        id="set-strokes"
        label="Stroke order"
        hint="Under the answer: how each character is written, stroke by stroke."
        compact
      >
        <input
          id="set-strokes"
          type="checkbox"
          class="ink-switch"
          checked={prefs.showStrokes}
          onChange={(e) => {
            updateStudyPrefs({ showStrokes: e.currentTarget.checked });
          }}
        />
      </SettingRow>
      <p class="mt">
        <a href={href('/templates')}>Choose which card types you study →</a>
      </p>
    </section>
  );
}

function VoicePanel() {
  const prefs = useStudyPrefs();
  const voices = useAsync(listChineseVoices, []);
  const [testing, setTesting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!ttsSupported()) {
    return (
      <section class="ink-panel">
        <h2 class="ink-heading">Pronunciation</h2>
        <div class="ink-notice is-caution">
          This browser doesn't support speech, so the play buttons won't work.
        </div>
      </section>
    );
  }
  const list = voices.data ?? [];
  const selected = pickVoice(list, prefs.voiceUri);
  const hasMainland = list.some((v) => /^(zh[-_]cn|cmn)/i.test(v.lang) && !isNoveltyVoice(v));
  const good = list.filter((v) => !isNoveltyVoice(v));
  const novelty = list.filter(isNoveltyVoice);

  const test = async () => {
    setTesting(true);
    setProblem(
      speechProblem(
        await speak('你好，欢迎学习中文。', { voiceUri: prefs.voiceUri, rate: prefs.speechRate }),
      ),
    );
    setTesting(false);
  };

  const option = (v: SpeechSynthesisVoice) => (
    <option key={v.voiceURI} value={v.voiceURI}>
      {v.name} ({v.lang})
    </option>
  );

  return (
    <section class="ink-panel">
      <h2 class="ink-heading">Pronunciation</h2>
      {isFirefoxOnMac() && (
        <div class="ink-notice is-caution">
          <div>
            <strong>Firefox on Mac often can't play Chinese audio.</strong>
            <p class="ink-small">
              It uses an older Apple speech system that only sees some voices and is often silent or makes a
              clicking sound. Everything else works in Firefox; for pronunciation, use Chrome, Edge, or
              Safari.
            </p>
          </div>
        </div>
      )}
      {!voices.loading && list.length === 0 && (
        <div class="ink-notice is-caution">
          <div>
            <strong>No Chinese voice is installed on this device.</strong>
            <p class="ink-small">
              Add one in your system settings, then reload: on iPhone/iPad and Mac, Settings → Accessibility →
              Spoken Content → Voices → Chinese (China mainland). On Windows, Settings → Time &amp; language →
              Speech → Add voices → Chinese (Simplified, China). On Android, Settings → Text-to-speech →
              install Chinese (Mandarin) voice data.
            </p>
          </div>
        </div>
      )}
      {list.length > 0 && !hasMainland && (
        <div class="ink-notice is-caution">
          No standard Mainland voice was found; some words may be pronounced with Taiwan or Hong Kong
          readings. On a Mac or iPhone, add “Tingting” under Accessibility → Spoken Content → Voices.
        </div>
      )}
      {list.length > 0 && (
        <SettingRow
          id="set-voice"
          label="Voice"
          wide
          hint={
            selected && isNoveltyVoice(selected)
              ? 'Novelty voices can click or stop working in browsers.'
              : 'Premium voices sound much better.'
          }
        >
          <select
            class="ink-select"
            id="set-voice"
            aria-label="Voice"
            value={selected?.voiceURI ?? ''}
            onChange={(e) => {
              updateStudyPrefs({ voiceUri: e.currentTarget.value.slice(0, 300) });
            }}
          >
            <optgroup label="Recommended">{good.map(option)}</optgroup>
            {novelty.length > 0 && (
              <optgroup label="Novelty voices (not recommended)">{novelty.map(option)}</optgroup>
            )}
          </select>
        </SettingRow>
      )}
      <SettingRow id="set-rate" label={`Speed: ${prefs.speechRate.toFixed(2)}×`} wide>
        <input
          id="set-rate"
          type="range"
          min={0.5}
          max={1.5}
          step={0.05}
          value={prefs.speechRate}
          onInput={(e) => {
            updateStudyPrefs({ speechRate: Number(e.currentTarget.value) });
          }}
        />
      </SettingRow>
      <div class="mt">
        <button class="ink-button" type="button" disabled={testing} onClick={() => void test()}>
          {testing ? 'Playing…' : 'Test voice'}
        </button>
        {problem && (
          <p class="ink-small warn-text mt" role="status">
            {problem}
          </p>
        )}
      </div>
      <AudioCheck />
    </section>
  );
}

function StoragePanel() {
  const info = useAsync(async () => {
    const s = navigator.storage as StorageManager | undefined;
    const [persisted, estimate, cards] = await Promise.all([
      s?.persisted ? s.persisted() : Promise.resolve(false),
      s?.estimate ? s.estimate() : Promise.resolve({} as StorageEstimate),
      store.countCards(),
    ]);
    return { persisted, used: estimate.usage ?? 0, cards };
  }, []);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [keepCopy, setKeepCopy] = useState(true);
  const [undoRefresh, setUndoRefresh] = useState(0);

  const askPersist = async () => {
    const granted = await requestPersistentStorage();
    setMessage(
      granted
        ? 'Storage is now protected from automatic clean-up.'
        : 'The browser declined. Installing the portal to your home screen usually allows it.',
    );
    info.reload();
  };

  const erase = async () => {
    try {
      await store.eraseAll({ keepCopy });
      setConfirmText('');
      setMessage(
        keepCopy
          ? 'All study data in this browser was erased. You can still undo this below.'
          : 'All study data in this browser was erased.',
      );
      setUndoRefresh((n) => n + 1);
      info.reload();
    } catch (err) {
      setProblem(problemFrom(err, 'Erasing all study data'));
    }
  };

  return (
    <section class="ink-panel stack">
      <h2 class="ink-heading">Storage in this browser</h2>
      {info.data && (
        <p class="ink-muted">
          {info.data.cards} cards · {(info.data.used / 1e6).toFixed(1)} MB used ·{' '}
          {info.data.persisted
            ? 'protected from automatic clean-up'
            : 'may be cleared by the browser if space runs low'}
        </p>
      )}
      {message && (
        <div class="ink-notice" role="status">
          {message}
        </div>
      )}
      {problem && <ProblemNotice problem={problem} />}
      {info.data && !info.data.persisted && (
        <div>
          <button class="ink-button" type="button" onClick={() => void askPersist()}>
            Protect my data from clean-up
          </button>
        </div>
      )}
      <UndoLast
        refresh={undoRefresh}
        onUndone={() => {
          setMessage(null);
          info.reload();
        }}
      />
      <details>
        <summary>Erase all study data</summary>
        <div class="stack mt">
          <p class="ink-small">
            This deletes every card, deck, and review in this browser. Download a backup first. Type{' '}
            <strong>ERASE</strong> to confirm.
          </p>
          <label class="ink-check ink-small">
            <input
              type="checkbox"
              checked={keepCopy}
              onChange={(e) => {
                setKeepCopy(e.currentTarget.checked);
              }}
            />
            Keep a copy in this browser so I can undo this. Untick it on a shared computer, to remove
            everything for good.
          </label>
          <div class="row">
            <input
              type="text"
              class="ink-input grow"
              value={confirmText}
              onInput={(e) => {
                setConfirmText(e.currentTarget.value);
              }}
              aria-label="Type ERASE to confirm"
              autocomplete="off"
            />
            <button
              type="button"
              class="ink-button is-danger"
              disabled={confirmText !== 'ERASE'}
              onClick={() => void erase()}
            >
              Erase everything
            </button>
          </div>
        </div>
      </details>
    </section>
  );
}

function SettingsPage() {
  return (
    <>
      <div class="page-head">
        <h1>Settings</h1>
      </div>
      <div class="settings-grid">
        <AppearancePanel />
        <VoicePanel />
        <StudyPanel />
        <BackupPanel />
        <SharePanel />
        <StoragePanel />
      </div>
    </>
  );
}

export const settingsModule: PortalModule = {
  id: 'settings',
  nav: [{ label: 'Settings', path: '/settings', icon: 'settings', order: 50 }],
  routes: [
    { path: '/settings', title: 'Settings', component: SettingsPage },
    { path: '/import', title: 'Import a backup', component: ImportPage },
  ],
};
