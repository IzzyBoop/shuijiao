import { useEffect } from 'preact/hooks';
import { FOOTER_NAV, MAIN_NAV, ROUTES } from '../core/registry';
import { href, matchRoute, usePath } from '../core/router';
import { Icon } from '../core/ui/Icon';
import { ThemeToggle } from './ThemeToggle';
import { VersionEgg } from './VersionEgg';
import { ChromeNotice } from './ChromeNotice';
import { UpdateBanner } from './UpdateBanner';
import { ErrorBoundary } from '../core/ui/ErrorBoundary';

/** Each page's character, drawn big and outlined behind it in the Ink look (Ink's glyph). */
const GLYPH: Record<string, string> = {
  '': '學',
  review: '習',
  'study-ahead': '習',
  browse: '翻',
  add: '寫',
  cards: '卡',
  decks: '組',
  templates: '型',
  course: '課',
  import: '入',
  resources: '源',
  help: '問',
  settings: '設',
  about: '餃',
};

function isActive(navPath: string, current: string): boolean {
  if (navPath === '/')
    return current === '/' || current.startsWith('/review') || current.startsWith('/browse');
  return current === navPath || current.startsWith(navPath + '/');
}

export function App() {
  const path = usePath();
  const match = matchRoute(path, ROUTES);

  useEffect(() => {
    document.title = match ? `${match.route.title} · 水餃 Shuǐjiǎo` : 'Not found · 水餃 Shuǐjiǎo';
    window.scrollTo(0, 0);
  }, [path]);

  return (
    <div class="app ink-app">
      <a
        class="ink-skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <header class="ink-topbar">
        <div class="topbar-inner">
          <a class="ink-brand" href={href('/')} aria-label="水餃 (shuǐjiǎo), home">
            <span class="brand-mark" aria-hidden="true">
              🥟
            </span>
            <span class="brand-name" aria-hidden="true">
              <span lang="zh-Hant" class="hanzi-trad">
                水餃
              </span>{' '}
              (shuǐjiǎo)
            </span>
          </a>
          <nav class="ink-nav" aria-label="Main">
            {MAIN_NAV.map((item) => (
              <a
                key={item.path}
                href={href(item.path)}
                aria-label={item.label}
                title={item.label}
                aria-current={isActive(item.path, path) ? 'page' : undefined}
              >
                <Icon name={item.icon} />
                <span class="nav-label" aria-hidden="true">
                  {item.label}
                </span>
              </a>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </header>

      <main
        id="main"
        class="ink-sections"
        tabIndex={-1}
        data-ink-glyph={GLYPH[path.split('/')[1] ?? ''] ?? '水'}
      >
        <ChromeNotice />
        {match ? (
          // A crash on one page leaves the menu working; going to another page tries again.
          <ErrorBoundary resetKey={path}>
            <match.route.component params={match.params} />
          </ErrorBoundary>
        ) : (
          <div class="ink-panel">
            <h1>Page not found</h1>
            <p>
              <a href={href('/')}>Back to studying</a>
            </p>
          </div>
        )}
      </main>

      <footer class="ink-footer">
        <div class="footer-inner">
          <span>Your cards are stored only in this browser.</span>
          <VersionEgg version={__APP_VERSION__} />
          <span class="row">
            {FOOTER_NAV.map((item) => (
              <a key={item.path} href={href(item.path)}>
                {item.label}
              </a>
            ))}
          </span>
        </div>
      </footer>

      <UpdateBanner />
    </div>
  );
}
