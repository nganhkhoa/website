import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { watchBlog } from './watch-blog.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, message, timeout = 5000) {
  const end = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() > end) throw new Error(`Timed out: ${message}`);
    await sleep(20);
  }
}
async function fixture(t, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-watch-'));
  const watcher = await watchBlog({ root, debounceMs: 80, ...options });
  t.after(async () => { await watcher.close(); await fs.rm(root, { recursive: true, force: true }); });
  await watcher.ready;
  return { root, blog: path.join(root, 'content', 'blog'), watcher };
}

test('watches flat sources, metadata and nested assets, not generated outputs', async t => {
  let builds = 0;
  const { root, blog } = await fixture(t, {
    runGenerator: async root => {
      builds++;
      await fs.writeFile(path.join(root, 'content/blog/post.md'), `generated ${builds}`);
      await fs.writeFile(path.join(root, 'content/blog/post.md.123.tmp'), 'temporary');
      await fs.mkdir(path.join(root, 'public/generated-blog'), { recursive: true });
      await fs.writeFile(path.join(root, 'public/generated-blog/post.html'), 'generated');
    },
  });
  await sleep(250);
  assert.equal(builds, 0, 'prestart, not the watcher, performs the initial build');
  await fs.writeFile(path.join(blog, 'flat.typ'), 'one');
  await fs.writeFile(path.join(blog, 'flat.yaml'), 'title: one');
  await until(() => builds === 1, 'debounced flat inputs');
  await sleep(350);
  assert.equal(builds, 1, 'generated markdown, temporary files and public output do not feed back');
  await fs.writeFile(path.join(blog, 'flat.typ'), 'two');
  await until(() => builds === 2, 'flat source change');
  await fs.unlink(path.join(blog, 'flat.typ'));
  await until(() => builds === 3, 'flat source removal');
  await fs.writeFile(path.join(blog, 'proof.v'), 'Check nat.');
  await until(() => builds === 4, 'flat Rocq addition');
  const dir = path.join(blog, 'post');
  await fs.mkdir(path.join(dir, 'assets'), { recursive: true });
  await fs.writeFile(path.join(dir, 'main.typ'), 'hello');
  await fs.writeFile(path.join(dir, 'metadata.yaml'), 'title: post');
  await fs.writeFile(path.join(dir, 'assets', 'include.md'), 'asset');
  await until(() => builds >= 5, 'post directory addition');
  // Wait until all events from creating the tree have settled.
  await sleep(400);
  let previous = builds;
  await fs.writeFile(path.join(dir, 'assets', 'include.md'), 'changed asset');
  await until(() => builds > previous, 'nested asset change');
  await sleep(300);
  previous = builds;
  await fs.unlink(path.join(dir, 'assets', 'include.md'));
  await until(() => builds > previous, 'nested asset removal');
  await sleep(300);
  previous = builds;
  await fs.rm(dir, { recursive: true });
  await until(() => builds > previous, 'post directory removal');
  await sleep(300);
  previous = builds;
  await fs.writeFile(path.join(root, 'public/generated-blog/post.html'), 'external output');
  await fs.writeFile(path.join(blog, 'handwritten.md'), 'ordinary markdown');
  await sleep(350);
  assert.equal(builds, previous, 'unrelated and output files are ignored');
});

test('serializes builds, coalesces changes during a build and recovers from errors', async t => {
  let calls = 0;
  let active = 0;
  let maxActive = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const errors = [];
  // Register before fixture cleanup so a failed assertion cannot strand a build.
  t.after(() => release());
  const { blog } = await fixture(t, {
    logger: { error: message => errors.push(message) },
    runGenerator: async () => {
      calls++;
      active++;
      maxActive = Math.max(maxActive, active);
      try {
        if (calls === 1) { await gate; throw new Error('fake generator failed'); }
      } finally { active--; }
    },
  });
  const file = path.join(blog, 'post.v');
  await fs.writeFile(file, 'first');
  await until(() => calls === 1, 'first build');
  await fs.writeFile(file, 'second');
  await sleep(200);
  await fs.writeFile(file, 'third');
  await sleep(200);
  assert.equal(calls, 1, 'no overlapping build');
  release();
  await until(() => calls === 2 && errors.length === 1, 'follow-up after failure');
  await sleep(250);
  assert.equal(calls, 2, 'changes during build are coalesced');
  assert.equal(maxActive, 1);
  assert.match(errors[0], /fake generator failed/);
  await fs.writeFile(file, 'fourth');
  await until(() => calls === 3, 'watcher stays alive after failure');
});

test('close aborts an active build and drops queued work', async t => {
  let calls = 0;
  let aborted = false;
  const { blog, watcher } = await fixture(t, {
    runGenerator: async (_root, signal) => {
      calls++;
      await new Promise(resolve => signal.addEventListener('abort', () => { aborted = true; resolve(); }, { once: true }));
    },
  });
  const file = path.join(blog, 'post.typ');
  await fs.writeFile(file, 'first');
  await until(() => calls === 1, 'active build');
  await fs.writeFile(file, 'queued');
  await sleep(200);
  await watcher.close();
  assert.equal(aborted, true);
  await fs.writeFile(file, 'after close');
  await sleep(250);
  assert.equal(calls, 1);
});

test('CLI closes cleanly on Ctrl-C', { skip: process.platform === 'win32' }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-watch-cli-'));
  const script = fileURLToPath(new URL('./watch-blog.mjs', import.meta.url));
  const child = spawn(process.execPath, [script, root], { stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await fs.rm(root, { recursive: true, force: true }); });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', data => { stdout += data; });
  child.stderr.on('data', data => { stderr += data; });
  const exited = once(child, 'exit');
  await until(() => stdout.includes('watching blog inputs') || child.exitCode !== null, 'CLI ready');
  assert.match(stdout, /watching blog inputs/, stderr);
  child.kill('SIGINT');
  let timeout;
  const [code, signal] = await Promise.race([exited, new Promise((_, reject) => {
    timeout = setTimeout(() => reject(new Error('CLI failed to exit')), 5000);
  })]).finally(() => clearTimeout(timeout));
  assert.equal(code, 0, stderr);
  assert.equal(signal, null);
});
