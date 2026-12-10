# My website

## Prepare, run, build

Requires npm.

```
npm install
npm start
```

## Why elm?

¯\_(ツ)_/¯

Writing web application with types. Although it would make you go insane rather than make the job done for you.

## Citing in Markdown

Use HTML tag `<cite>` with attribute `ref` as the content of the citation.

```md
Some paper<cite ref="name of paper, authors, conference and journal"/>
```

## Typst and Rocq blog posts

Create a new draft with one of:

```sh
npm run new:blog -- my-post md
npm run new:blog -- my-post typst
npm run new:blog -- my-post rocq
```

Markdown creates `content/blog/my-post.md`. Typst and Rocq create a directory `content/blog/my-post/` with `metadata.yaml` and an empty `main.typ` or `main.v`. Edit the metadata and set `draft: false` when ready. Existing flat posts (`my-post.typ` or `my-post.v` with `my-post.yaml`) remain supported. Example metadata:

```yaml
title: "My post"
subtitle: ""
summary: "A short description"
published: "2026-07-16"
draft: false
```

For Typst, put additional `.typ` files and assets in the post directory and include them from `main.typ`, e.g. `#include "chapter.typ"`. For a multi-file Rocq post, put the files in the directory and list the files to publish in order in `metadata.yaml`, for example `rocqFiles: [intro.v, proofs/main.v]`. New Rocq drafts include `rocqFiles: [main.v]`; add files to that list in the order you want them rendered. Without `rocqFiles`, only `main.v` is rendered. A `main.v` entry point must still exist, even when a file list is supplied. The rendered article wraps each displayed file in `(* Module ... *)` / `(* End ... *)` comments to show its boundaries; the source files are not changed. By default, **every `.v` file in that folder**, including files not listed for display, is compiled in dependency order in a temporary workspace. `rocqFiles` controls display order; references between displayed modules link to their definitions. References to undisplayed local modules are shown without broken links. Compilation must succeed before new output is published.

The slug must use lowercase letters, digits, and single hyphens. The site generates the post body as HTML and places it beneath the usual title and subtitle. Typst's experimental HTML export is used; not every Typst layout feature is supported. Rocq files are checked with `rocq compile` and rendered with `rocq doc` (literate `(** ... *)` comments work). Generated bodies render inline with the blog’s typography, with syntax styling for Rocq. JavaScript is required for inline rendering; a link to the generated document is provided as a fallback.

Rocq projects use the logical namespace `Blog` by default (`-Q . Blog`); for example, import `parts/Intro.v` with `From Blog.parts Require Import Intro.` Set `rocqNamespace: MyProject` in `metadata.yaml` to choose another namespace. Rocq module file and directory names must use letters, digits and underscores, starting with a letter or underscore. The generator does not read `_CoqProject` or build third-party packages: install dependencies in the Rocq environment first. Compilation can execute Rocq code and plugins; only build trusted projects.

For a draft that intentionally cannot compile yet, set `rocqCheck: false` in its metadata. This explicit fallback renders the selected files without checking or definition links; it is never silently selected on an error. Newly scaffolded Rocq posts have `rocqCheck: true`. Checked compilation accepts admitted statements and axioms according to Rocq’s normal rules; it is not a guarantee that a development is axiom-free.

Install Typst with HTML export support and/or `rocq` (with `rocq doc` support) on your PATH for the formats you use. No compiler is needed when there are no such posts. The Docker build installs both; other build environments, including Netlify, must provide them. `npm start` generates posts and watches their source files, metadata, and folder assets for changes, then regenerates and refreshes the preview automatically. If generation fails while you are editing, fix the reported error and save again; the watcher keeps running. `npm run build` also regenerates posts; run `npm run generate:blog` to generate without building. To also validate and generate before each push, opt in with `git config core.hooksPath .githooks` (this replaces any existing configured hooks path).

Commit the `.typ`/`.v` and `.yaml` sources, **not** the generated `.md` files or `public/generated-blog/`: they are recreated during the build. The generated HTML directory and Rocq auxiliary files are ignored by Git. HTML files inside blog post folders are also ignored as documentation output; if you need to commit an authored HTML asset there, add it explicitly with `git add -f`. Generated Markdown stubs share a directory with handwritten posts and are not automatically ignored, so leave them unstaged. Do not edit generated files or remove their manifest; the generator refuses to overwrite modified or hand-written files and safely cleans up unchanged outputs after a source is removed. See [generator details](script/README-generated-blog.md) for metadata and troubleshooting. Run `npm run test:generated-blog` for generator tests.
