import type { PortalModule } from '../../core/modules';
import { useAsync } from '../../core/ui/useAsync';

// The page and its track list load when the tab is first opened, so they don't slow down
// starting the app.
const loadPage = () => import('./ListenPage');

function Listen() {
  const page = useAsync(loadPage, []);
  if (page.error) {
    return (
      <div class="ink-notice is-bad" role="alert">
        <span>The Listen page couldn't load. Check your internet connection, then try again.</span>
        <button class="ink-button" type="button" onClick={page.reload}>
          Try again
        </button>
      </div>
    );
  }
  if (!page.data) return <p class="ink-muted">Loading…</p>;
  const { ListenPage } = page.data;
  return <ListenPage />;
}

/** Listen: the textbook's audio, played from Pearson's site with Shuijiao's own player. */
export const listenModule: PortalModule = {
  id: 'listen',
  nav: [{ label: 'Listen', path: '/listen', icon: 'sound', order: 35 }],
  routes: [{ path: '/listen', title: 'Listen', component: Listen }],
};
