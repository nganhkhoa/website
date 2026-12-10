import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const script = fileURLToPath(new URL('./generate-blog.mjs', import.meta.url));
const yaml = createRequire(import.meta.url)('js-yaml');
const meta = 'title: My post\nsubtitle: ""\nsummary: Summary\npublished: 2026-07-16\ntags: [a, b]\ndraft: false\n';
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const blog = path.join(root, 'content/blog');
  const out = path.join(root, 'public/generated-blog');
  const bin = path.join(root, 'bin');
  fs.mkdirSync(blog, { recursive: true }); fs.mkdirSync(bin);
  return { root, blog, out, bin };
}
function compiler(bin, name) {
  const program = name === 'typst'
    ? '#!/bin/sh\n[ "$1" = compile ] && [ "$2" = --features ] && [ "$3" = html ] || exit 9\nprintf "<html>typst:%s</html>" "$(cat "$4")" > "$5"\n'
    : '#!/bin/sh\n[ "$1" = doc ] || exit 9\nshift\n[ "$1" = --html ] && [ "$2" = --no-index ] && [ "$3" = --utf8 ] && [ "$4" = --no-glob ] && [ "$5" = --short ] && [ "$6" = -o ] || exit 9\nprintf "<html><body><div id=\\\"main\\\">coqdoc:%s</div></body></html>" "$(cat "$8")" > "$7"\n';
  fs.writeFileSync(path.join(bin, name), program, { mode: 0o755 });
}
function source(ctx, slug, ext = 'typ', metadata = meta) {
  fs.writeFileSync(path.join(ctx.blog, `${slug}.${ext}`), `${slug} source`);
  fs.writeFileSync(path.join(ctx.blog, `${slug}.yaml`), metadata + (ext === 'v' ? 'rocqCheck: false\n' : ''));
}
function run(ctx) {
  return spawnSync(process.execPath, [script, ctx.root], { encoding: 'utf8', env: { ...process.env, PATH: `${ctx.bin}:/usr/bin:/bin` } });
}
function text(file) { return fs.readFileSync(file, 'utf8'); }

test('generates both formats, valid frontmatter and no body; updates on changes', t => {
  const c = setup(t); compiler(c.bin, 'typst'); compiler(c.bin, 'rocq');
  source(c, 'typ-example'); source(c, 'coq-example', 'v');
  let r = run(c); assert.equal(r.status, 0, r.stderr);
  for (const [slug, kind] of [['typ-example', 'typst'], ['coq-example', 'coqdoc']]) {
    const md = text(path.join(c.blog, `${slug}.md`));
    const match = /^---\n([\s\S]*?)---\n$/.exec(md); assert.ok(match, md);
    const data = yaml.safeLoad(match[1]);
    assert.equal(data.title, 'My post'); assert.equal(data.published, '2026-07-16');
    assert.equal(data.generatedHtml, `/generated-blog/${slug}.html`);
    assert.equal(data.generatedBy, 'script/generate-blog.mjs');
    assert.equal(data.generatedFormat, kind === 'typst' ? 'typst' : 'rocq');
    assert.deepEqual(data.tags, ['a', 'b']);
    const html = text(path.join(c.out, `${slug}.html`));
    if (kind === 'typst') assert.equal(html, `<html>${kind}:${slug} source</html>`);
    else assert.match(new JSDOM(html).window.document.querySelector('#main').textContent, /\(\* Module main \*\)coqdoc:coq-example source\(\* End main \*\)/);
  }
  const htmlFile = path.join(c.out, 'typ-example.html');
  const before = fs.statSync(htmlFile).mtimeMs;
  // Unchanged output must not trigger a needless live-preview reload.
  r = run(c); assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.statSync(htmlFile).mtimeMs, before);
  fs.writeFileSync(path.join(c.blog, 'typ-example.typ'), 'changed');
  r = run(c); assert.equal(r.status, 0, r.stderr);
  assert.equal(text(path.join(c.out, 'typ-example.html')), '<html>typst:changed</html>');
});

test('no sources needs no compilers and does not create output directories', t => {
  const c = setup(t); const r = run(c);
  assert.equal(r.status, 0, r.stderr); assert.ok(!fs.existsSync(c.out));
});

test('missing compiler and failing compiler report errors without creating output', t => {
  const c = setup(t); source(c, 'post', 'v');
  let r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /rocq.*not found/);
  fs.writeFileSync(path.join(c.bin, 'rocq'), '#!/bin/sh\necho compiler-error >&2\nexit 3\n', { mode: 0o755 });
  r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /rocq failed.*compiler-error/);
  assert.ok(!fs.existsSync(path.join(c.blog, 'post.md'))); assert.ok(!fs.existsSync(c.out));
});

test('detects source collisions, handwritten outputs, modified outputs and invalid slugs', t => {
  const c = setup(t); compiler(c.bin, 'typst'); compiler(c.bin, 'rocq');
  source(c, 'post'); source(c, 'post', 'v');
  let r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /collision/);
  fs.unlinkSync(path.join(c.blog, 'post.v'));
  fs.writeFileSync(path.join(c.blog, 'post.yaml'), meta);
  fs.writeFileSync(path.join(c.blog, 'post.md'), 'handwritten');
  r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /Refusing to overwrite/);
  assert.equal(text(path.join(c.blog, 'post.md')), 'handwritten');
  fs.unlinkSync(path.join(c.blog, 'post.md')); fs.mkdirSync(c.out, { recursive: true });
  fs.writeFileSync(path.join(c.out, 'post.html'), 'handwritten html');
  r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /Refusing to overwrite/);
  fs.unlinkSync(path.join(c.out, 'post.html')); r = run(c); assert.equal(r.status, 0, r.stderr);
  fs.appendFileSync(path.join(c.blog, 'post.md'), 'manual edit');
  r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /modified/);
  fs.writeFileSync(path.join(c.blog, 'Bad_Slug.typ'), 'bad');
  r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /Invalid source slug/);
});

test('validates metadata and rejects reserved keys and duplicate keys', t => {
  const c = setup(t); compiler(c.bin, 'typst'); source(c, 'post');
  const sidecar = path.join(c.blog, 'post.yaml');
  for (const [content, message] of [
    ['', /mapping/], ['title: x\n', /subtitle/], [meta.replace('2026-07-16', '2026-02-30'), /valid YYYY-MM-DD/],
    [meta + 'generatedHtml: /evil\n', /Reserved/], [meta + 'draft: true\n', /Invalid YAML/],
    [meta.replace('draft: false', 'draft: nope'), /draft must be a boolean/],
    [meta + 'rocqCheck: false\n', /only valid for Rocq/],
  ]) {
    fs.writeFileSync(sidecar, content); const r = run(c);
    assert.notEqual(r.status, 0); assert.match(r.stderr, message);
  }
  fs.unlinkSync(sidecar); const r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /Missing metadata sidecar/);
});

test('cleans only owned stale outputs without compiler; retains changed and untracked files', t => {
  const c = setup(t); compiler(c.bin, 'typst'); source(c, 'first'); source(c, 'second');
  let r = run(c); assert.equal(r.status, 0, r.stderr);
  fs.appendFileSync(path.join(c.blog, 'second.md'), 'manual');
  fs.writeFileSync(path.join(c.out, 'handwritten.html'), 'keep');
  for (const slug of ['first', 'second']) fs.unlinkSync(path.join(c.blog, `${slug}.typ`));
  fs.unlinkSync(path.join(c.bin, 'typst'));
  r = run(c); assert.equal(r.status, 0, r.stderr); assert.match(r.stderr, /Preserving modified stale/);
  assert.ok(!fs.existsSync(path.join(c.blog, 'first.md'))); assert.ok(!fs.existsSync(path.join(c.out, 'first.html')));
  assert.ok(fs.existsSync(path.join(c.blog, 'second.md'))); assert.ok(!fs.existsSync(path.join(c.out, 'second.html')));
  assert.equal(text(path.join(c.out, 'handwritten.html')), 'keep');
  assert.ok(fs.existsSync(path.join(c.blog, 'first.yaml')));
});

test('does not follow symlinks or trust a corrupt manifest', t => {
  const c = setup(t); compiler(c.bin, 'typst'); source(c, 'post');
  fs.symlinkSync(path.join(c.blog, 'post.yaml'), path.join(c.blog, 'post.md'));
  let r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /Not a regular file/);
  fs.unlinkSync(path.join(c.blog, 'post.md')); fs.mkdirSync(c.out, { recursive: true });
  fs.writeFileSync(path.join(c.out, '.generated-blog-manifest.json'), '{');
  r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /Invalid manifest/);
});

test('embeds per-post coqdoc CSS, preserves other links, and handles missing CSS', t => {
  const c = setup(t);
  // Every invocation checks the requested flags. Only the first emits CSS.
  fs.writeFileSync(path.join(c.bin, 'rocq'), `#!/bin/sh
[ "$1" = doc ] || exit 9
shift
[ "$1" = --html ] && [ "$2" = --no-index ] && [ "$3" = --utf8 ] && [ "$4" = --no-glob ] && [ "$5" = --short ] && [ "$6" = -o ] || exit 9
case "$8" in
  */alpha.v)
    printf 'body { color: red; }\n' > "$(dirname "$7")/coqdoc.css"
    printf '<html><head><link href="other.css" rel="stylesheet"><link rel="stylesheet" href="coqdoc.css" /><link href="./coqdoc.css" rel="stylesheet"></head><body><div id="main">A</div></body></html>' > "$7" ;;
  *) printf '<html><head><link href="coqdoc.css" rel="stylesheet"></head><body><div id="main">B</div></body></html>' > "$7" ;;
esac
`, { mode: 0o755 });
  source(c, 'alpha', 'v'); source(c, 'beta', 'v');
  const r = run(c); assert.equal(r.status, 0, r.stderr);
  const alpha = text(path.join(c.out, 'alpha.html'));
  assert.match(alpha, /<style>\nbody \{ color: red; \}\n\n<\/style>/);
  assert.match(alpha, /href="other\.css"/); assert.doesNotMatch(alpha, /href="(?:\.\/)?coqdoc\.css"/);
  assert.equal((alpha.match(/<style>/g) || []).length, 1);
  const beta = text(path.join(c.out, 'beta.html'));
  assert.match(beta, /href="coqdoc\.css"/); assert.doesNotMatch(beta, /<style>/);
  assert.ok(!fs.existsSync(path.join(c.out, 'coqdoc.css')));
  // The manifest hashes the final, inlined HTML, so regeneration remains safe.
  const again = run(c); assert.equal(again.status, 0, again.stderr);
});

test('embeds CSS even without a stylesheet link and escapes a style closing tag', t => {
  const c = setup(t);
  fs.writeFileSync(path.join(c.bin, 'rocq'), `#!/bin/sh
[ "$1" = doc ] || exit 9
shift
[ "$2" = --no-index ] && [ "$3" = --utf8 ] && [ "$4" = --no-glob ] && [ "$5" = --short ] || exit 9
printf 'p::after { content: "</style>"; }' > "$(dirname "$7")/coqdoc.css"
printf '<html><head><title>Title</title></head><body><div id="main">Post</div></body></html>' > "$7"
`, { mode: 0o755 });
  source(c, 'post', 'v'); const r = run(c); assert.equal(r.status, 0, r.stderr);
  const html = text(path.join(c.out, 'post.html'));
  assert.ok(html.includes('<head>\n<style>\np::after { content: "\\3C /style>"; }\n</style>'));
  assert.equal((html.match(/<\/style>/g) || []).length, 1);
});

test('generates a folder Typst post and regenerates when an included source changes', t => {
  const c = setup(t); const dir = path.join(c.blog, 'typ-post'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'main.typ'), '#include "part.typ"');
  fs.writeFileSync(path.join(dir, 'part.typ'), 'first'); fs.writeFileSync(path.join(dir, 'metadata.yaml'), meta);
  fs.writeFileSync(path.join(c.bin, 'typst'), '#!/bin/sh\ncat "$(dirname "$4")/part.typ" > "$5"\n', { mode: 0o755 });
  let r = run(c); assert.equal(r.status, 0, r.stderr); assert.equal(text(path.join(c.out, 'typ-post.html')), 'first');
  fs.writeFileSync(path.join(dir, 'part.typ'), 'second'); r = run(c);
  assert.equal(r.status, 0, r.stderr); assert.equal(text(path.join(c.out, 'typ-post.html')), 'second');
  fs.rmSync(dir, { recursive: true }); r = run(c); assert.equal(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(c.blog, 'typ-post.md')));
});

test('Rocq folder uses ordered listed files, validates paths and rejects collisions', t => {
  const c = setup(t); const dir = path.join(c.blog, 'proof'); fs.mkdirSync(dir); fs.mkdirSync(path.join(dir, 'parts'));
  fs.writeFileSync(path.join(dir, 'main.v'), 'main'); fs.writeFileSync(path.join(dir, 'parts/extra.v'), 'extra');
  const sidecar = path.join(dir, 'metadata.yaml');
  fs.writeFileSync(sidecar, meta + 'rocqCheck: false\nrocqFiles: [parts/extra.v, main.v]\n');
  fs.writeFileSync(path.join(c.bin, 'rocq'), '#!/bin/sh\n[ "$1" = doc ] || exit 9; shift\nout="$7"; shift 7; printf "<html><div id=\\\"main\\\">" > "$out"; cat "$@" >> "$out"; printf "</div></html>" >> "$out"\n', { mode: 0o755 });
  let r = run(c); assert.equal(r.status, 0, r.stderr); assert.equal(new JSDOM(text(path.join(c.out, 'proof.html'))).window.document.querySelector('#main').textContent, '(* Module parts.extra *)extra(* End parts.extra *)(* Module main *)main(* End main *)');
  fs.writeFileSync(sidecar, meta + 'rocqFiles: [../outside.v]\n'); r = run(c);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /rocqFiles/);
  fs.writeFileSync(sidecar, meta); fs.writeFileSync(path.join(c.blog, 'proof.typ'), 'duplicate');
  r = run(c); assert.notEqual(r.status, 0); assert.match(r.stderr, /collision/);
});

test('checked Rocq posts compile all files, link definitions, and keep last good output on errors', { skip: spawnSync('rocq', ['--version']).status !== 0 }, t => {
  const c = setup(t); const dir = path.join(c.blog, 'proof'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'metadata.yaml'), meta + 'rocqFiles: [A.v, main.v]\n');
  fs.writeFileSync(path.join(dir, 'A.v'), 'Definition value := 1.\n');
  fs.writeFileSync(path.join(dir, 'main.v'), 'From Blog Require Import A.\nDefinition use := A.value.\n');
  fs.writeFileSync(path.join(dir, 'Other.v'), 'From Blog Require Import A.\nCheck A.value.\n');
  const actual = () => spawnSync(process.execPath, [script, c.root], { encoding: 'utf8', env: process.env });
  let r = actual(); assert.equal(r.status, 0, r.stderr);
  const file = path.join(c.out, 'proof.html');
  const original = fs.readFileSync(file);
  assert.match(original.toString(), /href="#rocq-Blog.A--value"/);
  assert.equal(fs.existsSync(path.join(dir, 'main.vo')), false);
  fs.writeFileSync(path.join(dir, 'Other.v'), 'Theorem broken : False. Proof. exact I. Qed.\n');
  r = actual(); assert.notEqual(r.status, 0); assert.match(r.stderr, /rocq compile failed/);
  assert.deepEqual(fs.readFileSync(file), original);
});

test('unchecked multi-file generation wraps each file, preserves order, anchors and custom namespace', t => {
  const c = setup(t), dir = path.join(c.blog, 'proof'); fs.mkdirSync(dir); fs.mkdirSync(path.join(dir, 'Sub'));
  const a = path.join(dir, 'main.v'), b = path.join(dir, 'Sub/B.v');
  fs.writeFileSync(a, 'main source'); fs.writeFileSync(b, 'B source');
  fs.writeFileSync(path.join(dir, 'metadata.yaml'), meta + 'rocqCheck: false\nrocqNamespace: My.Blog\nrocqFiles: [Sub/B.v, main.v]\n');
  fs.writeFileSync(path.join(c.bin, 'rocq'), `#!/bin/sh
[ "$1" = doc ] && [ "$5" = --no-glob ] || exit 9
out="$8"; file="$9"
case "$file" in
  */Sub/B.v) printf '<html><head><style>.code{color:red}</style></head><body><div id="main"><div class="code"><a id="same">B body</a></div><a href="My.Blog.main.html#same">main</a></div></body></html>' > "$out" ;;
  *) printf '<html><body><div id="main"><div class="code"><a name="same">main body</a></div><a href="My.Blog.Sub.B.html#same">B</a></div></body></html>' > "$out" ;;
esac
`, { mode: 0o755 });
  const r = run(c); assert.equal(r.status, 0, r.stderr);
  const doc = new JSDOM(text(path.join(c.out, 'proof.html'))).window.document;
  assert.equal(doc.querySelectorAll('#main').length, 1);
  const sections = [...doc.querySelectorAll('#main > section')];
  assert.deepEqual(sections.map(s => [...s.querySelectorAll('.rocq-module-boundary')].map(n => n.textContent)), [
    ['(* Module Sub.B *)', '(* End Sub.B *)'], ['(* Module main *)', '(* End main *)'],
  ]);
  assert.match(sections[0].textContent, /B body/); assert.match(sections[1].textContent, /main body/);
  const ids = [...doc.querySelectorAll('[id]')].map(n => n.id);
  assert.equal(ids.length, new Set(ids).size);
  const links = [...doc.querySelectorAll('#main a[href]')];
  assert.deepEqual(links.map(a => a.getAttribute('href')), ['#rocq-My.Blog.main--same', '#rocq-My.Blog.Sub.B--same']);
  for (const link of links) assert.ok(doc.getElementById(link.getAttribute('href').slice(1)));
  assert.match(doc.querySelector('style').textContent, /color:red/);
  assert.equal(text(a), 'main source'); assert.equal(text(b), 'B source');
  assert.equal(run(c).status, 0);
});

test('unchecked single-file output retains original anchors and self links', t => {
  const c = setup(t); source(c, 'post', 'v');
  fs.writeFileSync(path.join(c.bin, 'rocq'), `#!/bin/sh
printf '<html><head><title>Original</title></head><body><div id="main"><a id="local">body</a><a href="#local">link</a></div></body></html>' > "$8"
`, { mode: 0o755 });
  const r = run(c); assert.equal(r.status, 0, r.stderr);
  const doc = new JSDOM(text(path.join(c.out, 'post.html'))).window.document;
  assert.equal(doc.title, 'Original'); assert.equal(doc.querySelector('a[href="#local"]').textContent, 'link');
  assert.equal(doc.getElementById('local').textContent, 'body');
  assert.deepEqual([...doc.querySelectorAll('.rocq-module-boundary')].map(n => n.textContent), ['(* Module main *)', '(* End main *)']);
  assert.equal(text(path.join(c.blog, 'post.v')), 'post source');
});

test('real unchecked Rocq renders separate source boundaries without modifying files', { skip: spawnSync('rocq', ['--version']).status !== 0 }, t => {
  const c = setup(t), dir = path.join(c.blog, 'proof'); fs.mkdirSync(dir);
  const a = path.join(dir, 'main.v'), b = path.join(dir, 'LambdaCalculus.v');
  fs.writeFileSync(a, 'Check nat.\n'); fs.writeFileSync(b, 'Definition x := 0.\n');
  fs.writeFileSync(path.join(dir, 'metadata.yaml'), meta + 'rocqCheck: false\nrocqFiles: [LambdaCalculus.v, main.v]\n');
  const r = spawnSync(process.execPath, [script, c.root], { encoding: 'utf8', env: process.env });
  assert.equal(r.status, 0, r.stderr);
  const doc = new JSDOM(text(path.join(c.out, 'proof.html'))).window.document;
  assert.deepEqual([...doc.querySelectorAll('#main > section')].map(s => [s.firstElementChild.textContent, s.lastElementChild.textContent]), [
    ['(* Module LambdaCalculus *)', '(* End LambdaCalculus *)'], ['(* Module main *)', '(* End main *)'],
  ]);
  assert.equal(text(a), 'Check nat.\n'); assert.equal(text(b), 'Definition x := 0.\n');
});

test('unchecked paths with the same dotted module name still produce distinct IDs', t => {
  const c = setup(t), dir = path.join(c.blog, 'proof'); fs.mkdirSync(dir); fs.mkdirSync(path.join(dir, 'A'));
  fs.writeFileSync(path.join(dir, 'main.v'), 'main');
  fs.writeFileSync(path.join(dir, 'A.B.v'), 'first'); fs.writeFileSync(path.join(dir, 'A/B.v'), 'second');
  fs.writeFileSync(path.join(dir, 'metadata.yaml'), meta + 'rocqCheck: false\nrocqFiles: [A.B.v, A/B.v]\n');
  fs.writeFileSync(path.join(c.bin, 'rocq'), `#!/bin/sh
printf '<html><body><div id="main"><a id="same">content</a><a href="#same">self</a></div></body></html>' > "$8"
`, { mode: 0o755 });
  const r = run(c); assert.equal(r.status, 0, r.stderr);
  const doc = new JSDOM(text(path.join(c.out, 'proof.html'))).window.document;
  const ids = [...doc.querySelectorAll('[id]')].map(node => node.id);
  assert.equal(ids.length, new Set(ids).size);
  for (const section of doc.querySelectorAll('#main > section')) {
    assert.equal(section.firstElementChild.textContent, '(* Module A.B *)');
    const link = section.querySelector('a[href]');
    assert.ok(section.contains(doc.getElementById(link.getAttribute('href').slice(1))));
  }
});
