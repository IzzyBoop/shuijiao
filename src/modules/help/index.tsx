import type { PortalModule, RouteProps } from '../../core/modules';
import { useAsync } from '../../core/ui/useAsync';

// The guide's text and pictures load only when it's opened, so they don't slow down app start.
const loadPage = () => import('./HelpPage');

function Help({ params }: RouteProps) {
  const page = useAsync(loadPage, []);
  if (page.error) {
    return (
      <div class="ink-notice is-bad" role="alert">
        <span>The guide couldn't load. Check your internet connection, then try again.</span>
        <button class="ink-button" type="button" onClick={page.reload}>
          Try again
        </button>
      </div>
    );
  }
  if (!page.data) return <p class="ink-muted">Loading…</p>;
  const { HelpPage } = page.data;
  return <HelpPage topic={params.topic} />;
}

export const helpModule: PortalModule = {
  id: 'help',
  nav: [{ label: 'How to', path: '/help', icon: 'help', order: 45 }],
  routes: [
    { path: '/help', title: 'How to', component: Help },
    { path: '/help/:topic', title: 'How to', component: Help },
  ],
};
