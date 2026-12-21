import { useState } from 'preact/hooks';
import { useAppStatus } from '../../core/app-status';
import { checkForUpdate, type UpdateCheck as Result } from '../../core/sw-register';

const MESSAGE: Record<Result, string> = {
  ready: 'A new version is ready.',
  current: "You're on the newest version.",
  failed: "Couldn't check just now. Make sure you're online, then try again.",
  unavailable: "This window can't update itself. Reload the page to get the newest version.",
};

/**
 * "Check for updates" on the About page. The portal looks for new versions by itself, but
 * an installed app can take a while to notice one; this looks right now and says what it found.
 */
export function UpdateCheck() {
  const { update } = useAppStatus();
  const [state, setState] = useState<Result | 'checking' | null>(null);
  return (
    <div class="row update-check">
      <button
        type="button"
        class="ink-button"
        disabled={state === 'checking'}
        onClick={() => {
          setState('checking');
          void checkForUpdate().then(setState, () => {
            setState('failed');
          });
        }}
      >
        Check for updates
      </button>
      <span class="ink-small ink-muted" role="status">
        {state === 'checking' ? 'Checking…' : state ? MESSAGE[state] : ''}
      </span>
      {state === 'ready' && update && (
        <button type="button" class="ink-button is-primary" onClick={update}>
          Reload
        </button>
      )}
    </div>
  );
}
