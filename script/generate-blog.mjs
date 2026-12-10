#!/usr/bin/env node
// Generate blog stubs and HTML. See script/README-generated-blog.md.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { combineRocqDocs, renderRocqBlog } from './rocq-blog.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const blog = path.join(root, 'content', 'blog');
const publicDir = path.join(root, 'public');
const out = path.join(publicDir, 'generated-blog');
const manifestPath = path.join(out, '.generated-blog-manifest.json');
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hashPattern = /^[a-f0-9]{64}$/;
const marker = 'script/generate-blog.mjs';
const hash = data => createHash('sha256').update(data).digest('hex');
const fail = message => { throw new Error(message); };

function stat(file) {
  try { return fs.lstatSync(file); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}
function directory(dir, create = false) {
  const s = stat(dir);
  if (!s && create) { fs.mkdirSync(dir); return; }
  if (s && (!s.isDirectory() || s.isSymbolicLink())) fail(`Not a safe directory: ${dir}`);
}
function readRegular(file) {
  const s = stat(file);
  if (!s) return null;
  if (!s.isFile() || s.isSymbolicLink()) fail(`Not a regular file: ${file}`);
  return fs.readFileSync(file);
}
function readManifest() {
  const bytes = readRegular(manifestPath);
  if (!bytes) return {};
  let data;
  try { data = JSON.parse(bytes); } catch { fail(`Invalid manifest: ${manifestPath}`); }
  if (!data || data.version !== 1 || !data.files || Array.isArray(data.files) || typeof data.files !== 'object') fail(`Invalid manifest: ${manifestPath}`);
  for (const [slug, entry] of Object.entries(data.files)) {
    if (!slugPattern.test(slug) || !entry || typeof entry !== 'object' || !['md', 'html'].every(k => entry[k] === null || (typeof entry[k] === 'string' && hashPattern.test(entry[k])))) fail(`Invalid manifest entry: ${slug}`);
  }
  return data.files;
}
function assertOwned(file, expected) {
  const data = readRegular(file);
  if (data && (!expected || hash(data) !== expected)) fail(`Refusing to overwrite handwritten or modified file: ${file}`);
}
function validateMetadata(file, yaml) {
  const bytes = readRegular(file);
  if (!bytes) fail(`Missing metadata sidecar: ${file}`);
  let metadata;
  try { metadata = yaml.safeLoad(bytes.toString('utf8'), { schema: yaml.JSON_SCHEMA, json: false }); }
  catch (error) { fail(`Invalid YAML in ${file}: ${error.message}`); }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) fail(`Metadata must be a mapping: ${file}`);
  for (const key of ['generatedHtml', 'generatedBy', 'generatedFormat']) {
    if (Object.hasOwn(metadata, key)) fail(`Reserved metadata field ${key}: ${file}`);
  }
  for (const key of ['title', 'subtitle', 'summary', 'published']) {
    if (typeof metadata[key] !== 'string' || (key === 'title' && !metadata[key].trim())) fail(`Metadata ${key} must be ${key === 'title' ? 'a nonempty' : 'a'} string: ${file}`);
  }
  const date = metadata.published;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) fail(`Metadata published must be a valid YYYY-MM-DD date: ${file}`);
  for (const key of ['draft', 'featured']) if (key in metadata && typeof metadata[key] !== 'boolean') fail(`Metadata ${key} must be a boolean: ${file}`);
  for (const key of ['tags', 'categories']) if (key in metadata && (!Array.isArray(metadata[key]) || metadata[key].some(x => typeof x !== 'string'))) fail(`Metadata ${key} must be a list of strings: ${file}`);
  return metadata;
}
function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') fail(`Required tool '${command}' not found on PATH`);
  if (result.error) fail(`Could not run ${command}: ${result.error.message}`);
  if (result.status !== 0) fail(`${command} failed (${result.status ?? result.signal}): ${(result.stderr || result.stdout || '').trim()}`);
}
function inlineCoqdocCss(html, css) {
  if (css === null) return html;
  // Prevent CSS from closing its surrounding HTML style element.
  const style = `<style>\n${css.toString('utf8').replace(/<\/style/gi, '\\3C /style')}\n</style>`;
  let inserted = false;
  let result = html.toString('utf8').replace(/<link\b[^>]*>/gi, tag => {
    if (!/\shref\s*=\s*(?:"(?:\.\/)?coqdoc\.css"|'(?:\.\/)?coqdoc\.css'|(?:\.\/)?coqdoc\.css(?=\s|\/?>))/i.test(tag)) return tag;
    if (inserted) return '';
    inserted = true;
    return style;
  });
  if (!inserted) {
    if (/<head\b[^>]*>/i.test(result)) result = result.replace(/<head\b[^>]*>/i, match => `${match}\n${style}`);
    else result = `${style}\n${result}`;
  }
  return Buffer.from(result);
}
function atomicWrite(file, content) {
  const existing = readRegular(file);
  if (existing && existing.equals(Buffer.isBuffer(content) ? content : Buffer.from(content))) return;
  const temp = `${file}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
  try { fs.writeFileSync(temp, content, { flag: 'wx' }); fs.renameSync(temp, file); }
  finally { try { fs.unlinkSync(temp); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
}
function main() {
  if (process.argv.length > 3) fail('Usage: node script/generate-blog.mjs [site-root]');
  directory(root);
  directory(path.join(root, 'content'));
  directory(blog);
  directory(publicDir);
  directory(out);
  const entries = stat(blog) ? fs.readdirSync(blog).sort() : [];
  const sources = new Map();
  for (const name of entries) {
    const ext = path.extname(name);
    if (ext !== '.typ' && ext !== '.v') continue;
    const slug = name.slice(0, -ext.length);
    if (!slugPattern.test(slug)) fail(`Invalid source slug '${slug}': use lowercase letters, digits, and single hyphens`);
    if (sources.has(slug)) fail(`Source collision for '${slug}': both .typ and .v exist`);
    readRegular(path.join(blog, name));
    sources.set(slug, { name, ext });
  }
  // A directory represents one post when it has metadata or an entry point.
  for (const name of entries) {
    const dir = path.join(blog, name);
    const info = stat(dir);
    if (!info || !info.isDirectory() || info.isSymbolicLink()) continue;
    const typ = stat(path.join(dir, 'main.typ'));
    const rocq = stat(path.join(dir, 'main.v'));
    const metadata = stat(path.join(dir, 'metadata.yaml'));
    if (!typ && !rocq && !metadata) continue;
    if (!slugPattern.test(name)) fail(`Invalid source slug '${name}': use lowercase letters, digits, and single hyphens`);
    if (sources.has(name) || (typ && rocq)) fail(`Source collision for '${name}': choose exactly one entry point`);
    if (!typ && !rocq) fail(`Missing main.typ or main.v in ${dir}`);
    const ext = typ ? '.typ' : '.v';
    readRegular(path.join(dir, `main${ext}`));
    sources.set(name, { name: path.join(name, `main${ext}`), ext, dir });
  }
  const manifest = readManifest();
  let yaml;
  if (sources.size) {
    try { yaml = require('js-yaml'); } catch { fail("Missing Node dependency 'js-yaml'; run npm install in the site repository"); }
    if (typeof yaml.safeLoad !== 'function') fail('Unsupported js-yaml version; expected js-yaml 3.x');
  }
  // Validate all inputs and destinations before invoking tools or changing any outputs.
  for (const [slug, source] of sources) {
    source.metadata = validateMetadata(source.dir ? path.join(source.dir, 'metadata.yaml') : path.join(blog, `${slug}.yaml`), yaml);
    for (const key of ['rocqCheck', 'rocqNamespace']) {
      if (key in source.metadata && source.ext !== '.v') fail(`${key} is only valid for Rocq posts: ${slug}`);
    }
    if ('rocqCheck' in source.metadata && typeof source.metadata.rocqCheck !== 'boolean') fail(`rocqCheck must be a boolean: ${slug}`);
    if ('rocqNamespace' in source.metadata && (typeof source.metadata.rocqNamespace !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(source.metadata.rocqNamespace))) fail(`Invalid rocqNamespace: ${slug}`);
    if ('rocqFiles' in source.metadata) {
      const files = source.metadata.rocqFiles;
      if (!source.dir || source.ext !== '.v' || !Array.isArray(files) || !files.length || files.some(file => typeof file !== 'string' || !file.endsWith('.v') || path.isAbsolute(file) || file.split(/[\\/]/).some(part => !part || part === '.' || part === '..'))) {
        fail(`rocqFiles must be a nonempty list of relative .v paths inside a Rocq post directory: ${slug}`);
      }
      const base = fs.realpathSync(source.dir);
      source.inputs = files.map(file => {
        const input = path.join(source.dir, file);
        if (!readRegular(input)) fail(`Missing Rocq file: ${input}`);
        const real = fs.realpathSync(input);
        if (!real.startsWith(base + path.sep)) fail(`Rocq file is outside the post directory: ${input}`);
        return input;
      });
      if (new Set(source.inputs).size !== source.inputs.length) fail(`Duplicate rocqFiles in ${slug}`);
    }
    assertOwned(path.join(blog, `${slug}.md`), manifest[slug]?.md);
    assertOwned(path.join(out, `${slug}.html`), manifest[slug]?.html);
  }
  const tmp = sources.size ? fs.mkdtempSync(path.join(os.tmpdir(), 'generated-blog-')) : null;
  try {
    for (const [slug, source] of sources) {
      // coqdoc.css belongs to one invocation; isolate it from other posts.
      const workDir = path.join(tmp, slug);
      fs.mkdirSync(workDir);
      const output = path.join(workDir, `${slug}.html`);
      const input = path.join(blog, source.name);
      if (source.ext === '.v' && source.metadata.rocqCheck !== false) {
        // A flat post is a one-file project; don't accidentally build other posts.
        let project = source.dir;
        let files = source.inputs ?? [input];
        if (!project) {
          project = path.join(workDir, 'flat-source');
          fs.mkdirSync(project);
          const flatInput = path.join(project, 'main.v');
          fs.copyFileSync(input, flatInput);
          files = [flatInput];
        }
        source.html = renderRocqBlog({ sourceDir: project, sourceFiles: files, namespace: source.metadata.rocqNamespace ?? 'Blog', workDir: path.join(workDir, 'build') });
      } else if (source.ext === '.typ') {
        run('typst', ['compile', '--features', 'html', input, output], root);
        source.html = readRegular(output);
        if (!source.html) fail(`Compiler did not produce HTML for ${source.name}`);
      } else {
        // Render each file separately so boundaries and anchors identify the
        // right module even when coqdoc combines multiple inputs without glob data.
        const namespace = source.metadata.rocqNamespace ?? 'Blog';
        const docs = (source.inputs ?? [input]).map((file, index) => {
          const docDir = path.join(workDir, `doc${index}`);
          fs.mkdirSync(docDir);
          const docOutput = path.join(docDir, 'module.html');
          run('rocq', ['doc', '--html', '--no-index', '--utf8', '--no-glob', '--short', '-o', docOutput, file], source.dir ?? root);
          let html = readRegular(docOutput);
          if (!html) fail(`Compiler did not produce HTML for ${file}`);
          if (index === 0) html = inlineCoqdocCss(html, readRegular(path.join(docDir, 'coqdoc.css')));
          // Flat checked posts are copied to main.v; give fallback the same name.
          const relative = source.dir ? path.relative(source.dir, file) : 'main.v';
          const name = `${namespace}.${relative.slice(0, -2).split(path.sep).join('.')}`;
          return { name, html: html.toString('utf8') };
        });
        source.html = combineRocqDocs({ docs, namespace, preserveFirstDocument: true, preserveSingleAnchors: true });
      }
      const metadata = { ...source.metadata, generatedBy: marker, generatedHtml: `/generated-blog/${slug}.html`, generatedFormat: source.ext === '.v' ? 'rocq' : 'typst' };
      source.md = Buffer.from(`---\n${yaml.safeDump(metadata, { noRefs: true, lineWidth: -1, sortKeys: false })}---\n`);
    }
    // Create only directories that are actually needed.
    if (sources.size) {
      directory(path.join(root, 'content'), true); directory(blog, true);
      directory(publicDir, true); directory(out, true);
    }
    for (const [slug, source] of sources) {
      atomicWrite(path.join(blog, `${slug}.md`), source.md);
      atomicWrite(path.join(out, `${slug}.html`), source.html);
      manifest[slug] = { md: hash(source.md), html: hash(source.html) };
    }
    for (const slug of Object.keys(manifest)) {
      if (sources.has(slug)) continue;
      for (const [kind, file] of [['md', path.join(blog, `${slug}.md`)], ['html', path.join(out, `${slug}.html`)]]) {
        const expected = manifest[slug][kind];
        const bytes = readRegular(file);
        if (!bytes) manifest[slug][kind] = null;
        else if (expected && hash(bytes) === expected) { fs.unlinkSync(file); manifest[slug][kind] = null; }
        else console.warn(`Preserving modified stale file: ${file}`);
      }
      if (manifest[slug].md === null && manifest[slug].html === null) delete manifest[slug];
    }
    if (stat(out) && (stat(manifestPath) || Object.keys(manifest).length)) atomicWrite(manifestPath, `${JSON.stringify({ version: 1, files: manifest }, null, 2)}\n`);
    console.log(`Generated ${sources.size} blog post(s).`);
  } finally { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
}
try { main(); } catch (error) { console.error(`generate-blog: ${error.message}`); process.exitCode = 1; }
