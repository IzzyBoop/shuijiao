import { href } from '../../core/router';
import { TOPICS } from './topics';

/** The guide: its contents (#/help), or one topic (#/help/<slug>). */
export function HelpPage({ topic }: { topic?: string | undefined }) {
  if (topic === undefined) return <Contents />;
  const at = TOPICS.findIndex((t) => t.slug === topic);
  const shown = TOPICS[at];
  if (!shown) {
    return (
      <section class="ink-panel stack">
        <h1>That topic doesn't exist</h1>
        <p>
          The link may be out of date. <a href={href('/help')}>See every topic in the guide</a>.
        </p>
      </section>
    );
  }
  const previous = TOPICS[at - 1];
  const next = TOPICS[at + 1];
  const { Body } = shown;
  return (
    <article class="help-topic">
      <nav class="ink-small" aria-label="Breadcrumb">
        <a href={href('/help')}>How to</a> <span aria-hidden="true">›</span>{' '}
        <span class="ink-muted">
          {at + 1} of {TOPICS.length}
        </span>
      </nav>
      <h1>{shown.title}</h1>
      <div class="help-body">
        <Body />
      </div>
      <nav class="help-pager" aria-label="Guide topics">
        {previous ? (
          <a class="ink-button" href={href(`/help/${previous.slug}`)} rel="prev">
            <span aria-hidden="true">←</span> <span class="ink-muted ink-small">Previous:</span>{' '}
            {previous.title}
          </a>
        ) : (
          <a class="ink-button" href={href('/help')}>
            <span aria-hidden="true">←</span> All topics
          </a>
        )}
        {next ? (
          <a class="ink-button is-primary" href={href(`/help/${next.slug}`)} rel="next">
            <span class="ink-small">Next:</span> {next.title} <span aria-hidden="true">→</span>
          </a>
        ) : (
          <a class="ink-button is-primary" href={href('/help')}>
            All topics <span aria-hidden="true">→</span>
          </a>
        )}
      </nav>
    </article>
  );
}

function Contents() {
  return (
    <>
      <div class="page-head">
        <h1>How to</h1>
      </div>
      <p>
        A step-by-step guide to Shuijiao. Start at the top and use <strong>Next</strong> at the bottom of each
        page to go through it all, or pick the topic you need.
      </p>
      <section class="ink-panel">
        <ol class="help-contents">
          {TOPICS.map((t) => (
            <li key={t.slug}>
              <a href={href(`/help/${t.slug}`)}>{t.title}</a>
              <span class="ink-muted ink-small">{t.summary}</span>
            </li>
          ))}
        </ol>
      </section>
      <p class="ink-small ink-muted">
        Pictures show the 墨 Ink look in dark mode, so yours may look different.
      </p>
    </>
  );
}
