# Generated blog posts

Run `node script/generate-blog.mjs` from any directory (optionally pass the site root as the only argument). Install the site's npm dependencies first; the generator uses the currently locked `js-yaml` 3.x dependency. It also runs automatically before `npm start` and `npm run build`. During `npm start`, a watcher regenerates on source, metadata, and post-directory asset changes; the development page reloads when generated HTML changes. Generation errors are reported without stopping the watcher.

Run `npm run new:blog -- my-post typst` or `npm run new:blog -- my-post rocq` to create `content/blog/my-post/` containing `metadata.yaml` and `main.typ` or `main.v`. `npm run new:blog -- my-post md` creates a normal Markdown draft. Flat `content/blog/my-post.typ` or `my-post.v` alongside `my-post.yaml` is also supported. Slugs must be lowercase ASCII letters/digits separated by single hyphens. Example sidecar:

```yaml
title: A post
subtitle: ""
summary: A short summary
published: "2026-07-16"
draft: false
featured: false
tags: [example]
categories: []
```

`title`, `subtitle`, `summary`, and an ISO calendar date `published` are required strings; `title` must not be empty. Optional `draft`/`featured` are booleans, `tags`/`categories` lists of strings. Other YAML metadata is preserved. `generatedBy`, `generatedHtml`, and `generatedFormat` are reserved. A source requires Typst with HTML support (`typst compile --features html`) or Rocq's `rocq` executable on PATH, respectively. No compiler or YAML dependency is needed when no sources exist.

In a Typst directory, `main.typ` is the entry point and may include other files or assets relative to the post directory. In a Rocq directory, `main.v` is required and is the default rendered source. Set `rocqFiles: [intro.v, proofs/main.v]` in metadata to render several relative `.v` paths in that order in one article; paths must remain inside the post directory. By default all `.v` files in the post directory are checked in dependency order in a fresh temporary workspace using `rocq dep` and `rocq compile`, then the selected files are rendered with definition links. The flat format checks and renders its single file. `rocqFiles` controls rendering order, not the set of files checked. A failed check stops generation and retains the previous output; the development watcher stays running. Add `rocqCheck: false` for an explicit unchecked, unlinked documentation-only fallback.

The default load path is `-Q . Blog`; set `rocqNamespace` to a valid dotted Rocq namespace to change it. Imports must use that mapping. `_CoqProject` and custom build commands are not read; install external dependencies separately. Every `.v` file is built, but links to local modules omitted from `rocqFiles` are deliberately left as plain text. Symlinks are rejected, and Rocq module paths use letters, digits, and underscores with a non-digit initial character. Only build trusted sources and plugins; the temporary workspace is not a security sandbox. Rocq may accept admitted proofs or axioms.

The script writes an empty-body Markdown stub with frontmatter in `content/blog/` and compiler HTML in `public/generated-blog/`. It records content hashes in `public/generated-blog/.generated-blog-manifest.json`; do not edit or remove the manifest while generated outputs exist. It refuses to overwrite untracked or edited output, including manually created HTML. When a source is removed, only stale files whose hashes still match the manifest are deleted; edited files are retained with a warning. A missing or corrupt manifest cannot authorize deletion or overwriting. Remove an unwanted retained file manually before regenerating that slug. Do not edit generated files; edit the source or sidecar instead.

Run tests with `npm run test:generated-blog`. Tests use temporary directories; real-Rocq tests are skipped if Rocq is unavailable.
