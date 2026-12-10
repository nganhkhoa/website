#!/usr/bin/env node
// Usage: node script/new-blog.mjs <slug> <md|typst|rocq> [--root <site-root>]
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const usage = 'Usage: node script/new-blog.mjs <slug> <md|typst|rocq> [--root <site-root>]';
const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function exists(file) {
  try { fs.lstatSync(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

function ensureDirectory(dir, create = false) {
  if (!exists(dir) && create) fs.mkdirSync(dir);
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Not a safe directory: ${dir}`);
}

function main(args) {
  let root = defaultRoot;
  const rootIndex = args.indexOf('--root');
  if (rootIndex !== -1) {
    if (!args[rootIndex + 1] || args[rootIndex + 1].startsWith('--')) throw new Error(usage);
    root = path.resolve(args[rootIndex + 1]);
    args = [...args.slice(0, rootIndex), ...args.slice(rootIndex + 2)];
  }
  if (args.length !== 2) throw new Error(usage);
  const [slug, format] = args;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Invalid slug: use lowercase letters, digits, and single hyphens');
  if (!['md', 'typst', 'rocq'].includes(format)) throw new Error(`Invalid format '${format}'. ${usage}`);

  // Avoid following symlinks for the content directories or existing destinations.
  const content = path.join(root, 'content');
  const blog = path.join(content, 'blog');
  ensureDirectory(root);
  ensureDirectory(content, true);
  ensureDirectory(blog, true);
  for (const name of [slug, `${slug}.md`, `${slug}.typ`, `${slug}.v`, `${slug}.yaml`]) {
    if (exists(path.join(blog, name))) throw new Error(`Blog slug conflict: ${path.join(blog, name)} already exists`);
  }
  const generatedHtml = path.join(root, 'public', 'generated-blog', `${slug}.html`);
  if (exists(generatedHtml)) throw new Error(`Blog slug conflict: ${generatedHtml} already exists`);

  const date = new Date().toISOString().slice(0, 10);
  const metadata = `title: ${JSON.stringify(slug.replaceAll('-', ' '))}\nsubtitle: ""\nsummary: ""\npublished: "${date}"\ndraft: true\n`;
  if (format === 'md') {
    const file = path.join(blog, `${slug}.md`);
    fs.writeFileSync(file, `---\n${metadata}---\n`, { flag: 'wx' });
    console.log(`Created ${file}`);
    return;
  }
  const dir = path.join(blog, slug);
  fs.mkdirSync(dir); // exclusive: never reuse an existing post directory
  const created = [];
  try {
    const sidecar = metadata + (format === 'rocq' ? 'rocqFiles: [main.v]\nrocqCheck: true\n' : '');
    for (const [name, data] of [['metadata.yaml', sidecar], [format === 'typst' ? 'main.typ' : 'main.v', '']]) {
      const file = path.join(dir, name);
      fs.writeFileSync(file, data, { flag: 'wx' });
      created.push(file);
    }
  } catch (error) {
    for (const file of created) { try { fs.unlinkSync(file); } catch {} }
    try { fs.rmdirSync(dir); } catch {}
    throw error;
  }
  console.log(`Created ${dir}`);
}

try { main(process.argv.slice(2)); }
catch (error) { console.error(`new-blog: ${error.message}`); process.exitCode = 1; }
