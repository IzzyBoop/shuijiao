import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import shots from '../../src/modules/help/shots.json';
import { TOPICS } from '../../src/modules/help/topics';
import { matchRoute } from '../../src/core/router';
import { ROUTES } from '../../src/core/registry';

const SOURCE = readFileSync('src/modules/help/topics.tsx', 'utf8');
const SHOTS: Record<string, { file: string; width: number; height: number }> = shots;

describe('the How-to guide', () => {
  it('has topics with unique, link-safe names, each with a title, a summary, and a page', () => {
    expect(TOPICS.length).toBeGreaterThanOrEqual(10);
    const slugs = TOPICS.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const t of TOPICS) {
      expect(t.slug).toMatch(/^[a-z0-9-]{1,64}$/);
      expect(t.title.trim()).not.toBe('');
      expect(t.summary.trim()).not.toBe('');
      expect(typeof t.Body).toBe('function');
    }
  });

  it('links only to pages that exist', () => {
    const paths = [...SOURCE.matchAll(/<To path="([^"]+)">/g)].map((m) => m[1] ?? '');
    expect(paths.length).toBeGreaterThan(10);
    for (const path of paths) {
      expect(matchRoute(path, ROUTES), path).not.toBeNull();
      const topic = /^\/help\/(.+)$/.exec(path)?.[1];
      if (topic) expect(TOPICS.map((t) => t.slug)).toContain(topic);
    }
  });

  it('has a picture for every <Shot>, with alt text and a caption, and no unused pictures', () => {
    const used = [...SOURCE.matchAll(/<Shot\s+name="([^"]+)"\s+alt="([^"]+)"\s+caption="([^"]+)"/g)];
    // Every <Shot> in the file was matched, so each one has its alt text and caption.
    expect(used.length).toBe((SOURCE.match(/<Shot\b/g) ?? []).length - 1); // minus the definition
    const names = used.map((m) => m[1] ?? '');
    expect(new Set(names).size).toBe(names.length);
    expect(Object.keys(SHOTS).sort()).toEqual([...names].sort());

    const files = readdirSync('public/help').sort();
    expect(files).toEqual(
      Object.values(SHOTS)
        .map((s) => s.file.replace(/^help\//, ''))
        .sort(),
    );
    let bytes = 0;
    for (const s of Object.values(SHOTS)) {
      expect(s.file).toMatch(/^help\/[a-z0-9-]+-[0-9a-f]{10}\.jpg$/);
      expect(existsSync(`public/${s.file}`)).toBe(true);
      expect(s.width).toBeGreaterThan(0);
      expect(s.height).toBeGreaterThan(0);
      bytes += readFileSync(`public/${s.file}`).length;
    }
    // Pictures are downloaded only as they're viewed, but keep the whole set modest.
    expect(bytes).toBeLessThan(2.5 * 1024 * 1024);
  });
});
