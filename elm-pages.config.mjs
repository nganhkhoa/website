import { defineConfig } from "vite";
import adapter from "elm-pages/adapter/netlify.js";
import path from "node:path";

// Generated HTML is fetched by a custom element, not imported by Vite, so Vite's
// normal HTML HMR does not reload the /blog/... route when the file changes.
export function generatedBlogReloadPlugin() {
  return {
    name: "generated-blog-reload",
    apply: "serve",
    configureServer(server) {
      const dir = path.resolve(server.config.root, "public/generated-blog");
      server.watcher.add(dir);
      const reload = (file) => {
        if (path.dirname(path.resolve(file)) === dir && /^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/.test(path.basename(file))) {
          server.ws.send({ type: "full-reload", path: "*" });
        }
      };
      for (const event of ["add", "change", "unlink"]) server.watcher.on(event, reload);
    },
  };
}

export default {
  vite: defineConfig({ plugins: [generatedBlogReloadPlugin()] }),
  adapter,
  headTagsTemplate(context) {
    return `
<link rel="stylesheet" href="/tufte.min.css" />
<meta name="generator" content="elm-pages v${context.cliVersion}" />


<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css" integrity="sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV" crossorigin="anonymous"/>

<!-- The loading of KaTeX is deferred to speed up page rendering -->
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js" integrity="sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8" crossorigin="anonymous"></script>

<!-- To automatically render math in text elements, include the auto-render extension: -->
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/auto-render.min.js" integrity="sha384-+VBxd3r6XgURycqtZ117nYw44OOcIax56Z4dCRWbxyPt0Koah1uHoK0o4+/RRE05" crossorigin="anonymous"
    onload="renderMathInElement(document.body);"></script>

<script defer src="/generated-blog-view.js"></script>
<script defer type="text/javascript">
    const katexRender = () => {
      renderMathInElement(document.body, {
        // customised options
        // • auto-render specific keys, e.g.:
        delimiters: [
            {left: '$$', right: '$$', display: true},
            {left: '$', right: '$', display: false},
            // {left: '\\(', right: '\\)', display: false},
            // {left: '\\[', right: '\\]', display: true}
        ],
        // • rendering keys, e.g.:
        throwOnError : true
      });
    };

    // delay until the whole page is rendered to run Katex
    setTimeout(() => {
      katexRender();
    }, 500);

    // set katex to render everytime the page url changes
    // single-page problem
    var pushState = history.pushState;
    history.pushState = function() {
      console.log("bruh, url changes")
      pushState.apply(history, arguments);
      setTimeout(() => {katexRender();}, 500);
    };
</script>
`;
  },
  preloadTagForFile(file) {
    // add preload directives for JS assets and font assets, etc., skip for CSS files
    // this function will be called with each file that is procesed by Vite, including any files in your headTagsTemplate in your config
    return !file.endsWith(".css");
  },
};
