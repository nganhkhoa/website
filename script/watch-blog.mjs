#!/usr/bin/env node
// Watch blog inputs after prestart has performed the initial generation.
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import chokidar from 'chokidar';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(scriptDir, '..');

// Flat posts have only these inputs. Anything below a post directory may be an
// include or asset, including Markdown. Generated stubs are flat .md files.
export function isBlogInput(blog, file, event) {
  const relative = path.relative(blog, file);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return false;
  const parts = relative.split(path.sep);
  if (parts.length > 1) return true;
  if (event === 'addDir' || event === 'unlinkDir') return true;
  return ['.typ', '.v', '.yaml'].includes(path.extname(relative));
}

function generate(root, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(scriptDir, 'generate-blog.mjs'), root], {
      cwd: root, stdio: 'inherit', signal,
    });
    child.once('error', reject);
    child.once('exit', (code, killedBy) => {
      if (code === 0) resolve();
      else reject(new Error(`generator exited ${killedBy ? `on ${killedBy}` : `with code ${code}`}`));
    });
  });
}

/** Start watching without an initial build. Await `ready` before making edits. */
export async function watchBlog({ root = defaultRoot, debounceMs = 200, runGenerator = generate, logger = console } = {}) {
  root = path.resolve(root);
  const blog = path.join(root, 'content', 'blog');
  // The generator need not create this directory when there are no posts.
  // Having a real watch root also makes later first-post creation portable.
  await mkdir(blog, { recursive: true });
  const watcher = chokidar.watch(blog, { ignoreInitial: true, followSymlinks: false });
  let timer;
  let running = null;
  let pending = false;
  let closed = false;
  let closePromise;
  const controller = new AbortController();

  function startIfNeeded() {
    if (closed || running || !pending) return;
    pending = false;
    running = Promise.resolve().then(() => runGenerator(root, controller.signal))
      .catch(error => { if (!closed) logger.error(`watch-blog: ${error?.message ?? error}`); })
      .finally(() => {
        running = null;
        // If the debounce already expired during the build, run once more.
        if (!timer) startIfNeeded();
      });
  }
  function schedule() {
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; startIfNeeded(); }, debounceMs);
  }
  watcher.on('all', (event, file) => {
    if (!closed && isBlogInput(blog, file, event)) schedule();
  });
  watcher.on('error', error => logger.error(`watch-blog: ${error.message}`));
  const ready = new Promise(resolve => watcher.once('ready', resolve));
  function close() {
    if (!closePromise) {
      closed = true;
      clearTimeout(timer);
      timer = null;
      pending = false;
      controller.abort();
      closePromise = Promise.all([watcher.close(), running]).then(() => {});
    }
    return closePromise;
  }
  return { ready, close };
}

async function main() {
  if (process.argv.length > 3) throw new Error('Usage: node script/watch-blog.mjs [site-root]');
  const watcher = await watchBlog({ root: process.argv[2] ?? defaultRoot });
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await watcher.close();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await watcher.ready;
  if (!stopping) console.log('watch-blog: watching blog inputs');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`watch-blog: ${error.message}`); process.exitCode = 1; });
}
