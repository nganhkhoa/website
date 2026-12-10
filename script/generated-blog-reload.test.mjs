import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { generatedBlogReloadPlugin } from '../elm-pages.config.mjs';

test('reloads blog pages on generated HTML changes, not manifest or other files', () => {
  const root = path.resolve('/tmp/site');
  const dir = path.join(root, 'public/generated-blog');
  const watcher = new EventEmitter();
  const watched = []; watcher.add = file => watched.push(file);
  const messages = [];
  generatedBlogReloadPlugin().configureServer({ config: { root }, watcher, ws: { send: value => messages.push(value) } });
  assert.deepEqual(watched, [dir]);
  for (const event of ['add', 'change', 'unlink']) watcher.emit(event, path.join(dir, 'post.html'));
  watcher.emit('change', path.join(dir, '.generated-blog-manifest.json'));
  watcher.emit('change', path.join(root, 'public/other.html'));
  assert.deepEqual(messages, Array(3).fill({ type: 'full-reload', path: '*' }));
});
