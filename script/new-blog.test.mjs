import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const script = fileURLToPath(new URL('./new-blog.mjs', import.meta.url));
const yaml = createRequire(import.meta.url)('js-yaml');
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'new-blog-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, blog: path.join(root, 'content/blog') };
}
function run(root, ...args) {
  return spawnSync(process.execPath, [script, ...args, '--root', root], { encoding: 'utf8', cwd: os.tmpdir() });
}
function metadata(text, dates) {
  const m = yaml.safeLoad(text);
  assert.equal(m.title, 'my post 2');
  assert.equal(m.subtitle, ''); assert.equal(m.summary, '');
  assert.ok(dates.includes(m.published), `unexpected date ${m.published}`);
  assert.equal(m.draft, true);
}

for (const format of ['md', 'typst', 'rocq']) {
  test(`creates an empty ${format} draft with metadata`, t => {
    const c = setup(t);
    const before = new Date().toISOString().slice(0, 10);
    const r = run(c.root, 'my-post-2', format);
    const after = new Date().toISOString().slice(0, 10);
    assert.equal(r.status, 0, r.stderr);
    if (format === 'md') {
      const text = fs.readFileSync(path.join(c.blog, 'my-post-2.md'), 'utf8');
      const match = /^---\n([\s\S]*?)---\n$/.exec(text);
      assert.ok(match); metadata(match[1], [before, after]);
    } else {
      const dir = path.join(c.blog, 'my-post-2');
      const source = format === 'typst' ? 'main.typ' : 'main.v';
      assert.deepEqual(fs.readdirSync(dir).sort(), [source, 'metadata.yaml'].sort());
      assert.equal(fs.readFileSync(path.join(dir, source), 'utf8'), '');
      const sidecar = fs.readFileSync(path.join(dir, 'metadata.yaml'), 'utf8');
      metadata(sidecar, [before, after]);
      if (format === 'rocq') {
        assert.deepEqual(yaml.safeLoad(sidecar).rocqFiles, ['main.v']);
        assert.equal(yaml.safeLoad(sidecar).rocqCheck, true);
      } else assert.equal(yaml.safeLoad(sidecar).rocqFiles, undefined);
    }
  });
}

test('rejects malformed invocations and unsafe slugs before creating files', t => {
  const c = setup(t);
  for (const args of [[], ['post'], ['post', 'md', 'extra'], ['post', 'invalid'], ['../escape', 'md'], ['a/b', 'md'], ['A', 'md'], ['-a', 'md'], ['a--b', 'md'], ['a-', 'md'], ['', 'md'], ['post', 'md', '--root']]) {
    const r = run(c.root, ...args);
    assert.notEqual(r.status, 0, JSON.stringify(args));
    assert.notEqual(r.stderr, '');
    assert.deepEqual(fs.readdirSync(c.root), []);
  }
});

test('rejects conflicts across all source types without changing existing files', t => {
  for (const format of ['md', 'typst', 'rocq']) {
    for (const suffix of ['', '.md', '.typ', '.v', '.yaml', '.html']) {
      const c = setup(t);
      const dir = suffix === '.html' ? path.join(c.root, 'public/generated-blog') : c.blog;
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `post${suffix}`);
      fs.writeFileSync(file, 'existing');
      const r = run(c.root, 'post', format);
      assert.notEqual(r.status, 0, `${format} ${suffix}`);
      assert.match(r.stderr, /conflict/i);
      assert.equal(fs.readFileSync(file, 'utf8'), 'existing');
      assert.equal(fs.existsSync(path.join(c.blog, 'post', 'metadata.yaml')), false);
    }
  }
});

test('repeat creation and symlink conflicts do not overwrite anything', t => {
  const c = setup(t);
  assert.equal(run(c.root, 'post', 'typst').status, 0);
  const original = fs.readFileSync(path.join(c.blog, 'post/metadata.yaml'), 'utf8');
  assert.notEqual(run(c.root, 'post', 'rocq').status, 0);
  assert.equal(fs.readFileSync(path.join(c.blog, 'post/metadata.yaml'), 'utf8'), original);
  fs.symlinkSync(path.join(c.root, 'missing'), path.join(c.blog, 'other.md'));
  assert.notEqual(run(c.root, 'other', 'md').status, 0);
  assert.ok(fs.lstatSync(path.join(c.blog, 'other.md')).isSymbolicLink());
});

test('refuses a symlinked content directory', t => {
  const c = setup(t);
  const target = path.join(c.root, 'target'); fs.mkdirSync(target);
  fs.symlinkSync(target, path.join(c.root, 'content'));
  const r = run(c.root, 'post', 'md');
  assert.notEqual(r.status, 0); assert.match(r.stderr, /safe directory/);
  assert.deepEqual(fs.readdirSync(target), []);
});
