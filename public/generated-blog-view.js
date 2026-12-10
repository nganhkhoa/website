/* Render compiler output as inert, isolated article content. */
const HTML_NS = 'http://www.w3.org/1999/xhtml';
const MATH_NS = 'http://www.w3.org/1998/Math/MathML';
const SVG_NS = 'http://www.w3.org/2000/svg';
const HTML_TAGS = new Set('a abbr b blockquote br caption cite code col colgroup dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q s samp section small span strong sub summary sup table tbody td tfoot th thead time tr u ul var wbr'.split(' '));
const MATH_TAGS = new Set('math maction maligngroup malignmark menclose merror mfenced mfrac mi mlabeledtr mmultiscripts mn mo mover mpadded mphantom mprescripts mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover semantics annotation'.split(' '));
const SVG_TAGS = new Set('svg g path rect circle ellipse line polyline polygon title desc'.split(' '));
const DROP_TAGS = new Set('script style link meta base iframe object embed form input button textarea select option template noscript audio video source track foreignobject use image animate set'.split(' '));
const COMMON_ATTRS = new Set('id class title lang dir role aria-label aria-hidden aria-describedby aria-labelledby colspan rowspan scope start reversed datetime data-lang'.split(' '));
const MATH_ATTRS = new Set('display mathvariant mathsize mathcolor mathbackground mathstyle mathbackground math-depth math-shift scriptlevel displaystyle accent accentunder stretchy symmetric fence separator form lspace rspace minsize maxsize movablelimits notation linethickness bevelled numalign denomalign columnalign rowalign columnspacing rowspacing columnlines rowlines frame framespacing equalrows equalcolumns width height depth voffset encoding'.split(' '));
const SVG_ATTRS = new Set('viewbox width height x y x1 x2 y1 y2 cx cy r rx ry d points fill stroke stroke-width stroke-linecap stroke-linejoin fill-rule clip-rule opacity transform preserveaspectratio'.split(' '));
const STYLE_PROPS = new Set('color background-color font-family font-size font-style font-weight font-variant font-feature-settings text-align text-decoration text-indent vertical-align white-space line-height letter-spacing word-spacing margin margin-left margin-right margin-top margin-bottom margin-inline padding padding-left padding-right padding-top padding-bottom padding-inline width height max-width min-width max-height display overflow overflow-x overflow-y border border-width border-style border-color border-collapse border-spacing justify-items math-style math-depth math-shift'.split(' '));

function sourceURL(value) {
  const url = new URL(value, document.baseURI);
  if (url.origin !== location.origin || url.username || url.password || url.search || url.hash || !/^\/generated-blog\/[a-z0-9]+(?:-[a-z0-9]+)*\.html$/.test(url.pathname)) throw new Error('Invalid generated blog URL');
  return url;
}

function safeURL(value, base, image = false) {
  // Typst embeds raster images as data URLs. SVG data URLs are not allowed.
  if (image && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(value)) return value;
  try {
    const url = new URL(value, base);
    if (url.username || url.password || !(image ? ['http:', 'https:'] : ['http:', 'https:', 'mailto:']).includes(url.protocol)) return null;
    if (image && url.origin !== location.origin) return null;
    return url.href;
  } catch { return null; }
}

function safeStyle(value) {
  // Reject escapes and functions that can fetch resources or hide dangerous tokens.
  if (/[\\@\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) || /(?:url|expression|var|image|attr)\s*\(/i.test(value)) return '';
  const probe = document.createElement('span').style;
  probe.cssText = value;
  const result = [];
  for (let i = 0; i < probe.length; i++) {
    const name = probe[i];
    const val = probe.getPropertyValue(name);
    if (STYLE_PROPS.has(name) && !/url\s*\(/i.test(val)) result.push(`${name}: ${val}`);
  }
  return result.join('; ');
}

function mathStyles(parsed) {
  let output = '';
  for (const style of parsed.head.querySelectorAll('style')) {
    const css = style.textContent.replace(/\/\*[\s\S]*?\*\//g, '');
    // Only simple compiler MathML rules, never at-rules, escapes or resource URLs.
    for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = match[1].trim();
      if (/[\\@]/.test(selectors) || !/^[\w\s.,:>+~*()\[\]="'-]+$/.test(selectors)) continue;
      if (!selectors.split(',').every(s => /^\s*(?:math|m(?:table|td|tr|frac|over|under|underover|row|style|sub|sup|subsup|sqrt|root|i|n|o|text|space|phantom|padded|enclose|fenced|multiscripts|error))\b/i.test(s))) continue;
      const declarations = safeStyle(match[2]);
      if (declarations) output += `${selectors} { ${declarations} }\n`;
    }
  }
  return output;
}

function cleanNode(node, base) {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.data);
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const name = node.localName.toLowerCase();
  if (DROP_TAGS.has(name)) return null;
  const namespace = node.namespaceURI;
  const allowed = namespace === HTML_NS ? HTML_TAGS : namespace === MATH_NS ? MATH_TAGS : namespace === SVG_NS ? SVG_TAGS : null;
  if (!allowed || !allowed.has(name)) return null;
  const el = document.createElementNS(namespace, node.localName);
  for (const attr of node.attributes) {
    const key = attr.name.toLowerCase();
    if (key.startsWith('on') || attr.namespaceURI) continue;
    if (key === 'style') {
      const style = safeStyle(attr.value);
      if (style) el.setAttribute('style', style);
    } else if (name === 'a' && key === 'href') {
      const url = safeURL(attr.value, base);
      if (url) el.setAttribute('href', url);
    } else if (name === 'img' && key === 'src') {
      const url = safeURL(attr.value, base, true);
      if (url) el.setAttribute('src', url);
    } else if ((name === 'img' && ['alt', 'width', 'height'].includes(key)) || COMMON_ATTRS.has(key) || (namespace === MATH_NS && MATH_ATTRS.has(key)) || (namespace === SVG_NS && SVG_ATTRS.has(key) && !/[\\]|url\s*\(/i.test(attr.value))) {
      el.setAttribute(attr.name, attr.value);
    }
  }
  if (name === 'a') el.setAttribute('rel', 'noopener noreferrer');
  for (const child of node.childNodes) {
    const clean = cleanNode(child, base);
    if (clean) el.append(clean);
  }
  return el;
}

function removeRocqFooter(main) {
  // coqdoc normally emits an HR followed by a text node and an attribution link.
  for (const hr of main.querySelectorAll('hr')) {
    let next = hr.nextSibling;
    while (next && next.nodeType === Node.TEXT_NODE && !next.textContent.trim()) next = next.nextSibling;
    if (!next || next.nodeType !== Node.TEXT_NODE || !/^\s*This page has been generated by\b/i.test(next.textContent)) continue;
    // Remove the attribution text and its coqdoc link, not unrelated content.
    const link = next.nextSibling;
    if (link?.nodeType === Node.ELEMENT_NODE && link.localName === 'a') link.remove();
    next.remove();
    hr.remove();
    break;
  }
  for (const footer of main.querySelectorAll('#footer')) {
    if (/This page has been generated by/i.test(footer.textContent)) {
      const previous = footer.previousElementSibling;
      if (previous?.localName === 'hr') previous.remove();
      footer.remove();
    }
  }
}

class GeneratedBlogView extends HTMLElement {
  static get observedAttributes() { return ['src', 'format']; }
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.version = 0;
    this.shadowRoot.addEventListener('click', event => this.navigateFragment(event));
    this.onHashChange = () => this.scrollToHash();
  }
  connectedCallback() { window.addEventListener('hashchange', this.onHashChange); this.load(); }
  disconnectedCallback() { window.removeEventListener('hashchange', this.onHashChange); this.version++; this.controller?.abort(); }
  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue !== newValue && this.isConnected) this.load();
  }
  frame() {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/generated-blog-view.css';
    const content = document.createElement('div');
    content.className = 'generated-blog';
    this.shadowRoot.replaceChildren(link, content);
    return content;
  }
  async load() {
    const version = ++this.version;
    this.currentURL = null;
    this.controller?.abort();
    this.controller = new AbortController();
    const content = this.frame();
    content.setAttribute('role', 'status');
    content.textContent = 'Loading article…';
    let url;
    try {
      const src = this.getAttribute('src');
      if (!src) throw new Error('Missing generated blog URL');
      url = sourceURL(src);
      const format = this.getAttribute('format');
      if (format !== 'rocq' && format !== 'typst') throw new Error('Invalid generated blog format');
      const response = await fetch(url.href, { signal: this.controller.signal, credentials: 'same-origin', redirect: 'error' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (response.url && response.url !== url.href) throw new Error('Unexpected response URL');
      const html = await response.text();
      if (version !== this.version || !this.isConnected) return;
      const parsed = new DOMParser().parseFromString(html, 'text/html');
      const root = format === 'rocq' ? parsed.querySelector('#main') : parsed.body;
      if (!root) throw new Error('Missing article content');
      if (format === 'rocq') removeRocqFooter(root);
      const fragment = document.createDocumentFragment();
      if (format === 'typst') {
        const style = document.createElement('style');
        style.textContent = mathStyles(parsed);
        fragment.append(style);
      }
      for (const child of root.childNodes) {
        const clean = cleanNode(child, url.href);
        if (clean) fragment.append(clean);
      }
      content.removeAttribute('role');
      content.classList.add(format);
      content.replaceChildren(fragment);
      this.currentURL = url;
      this.scrollToHash();
    } catch (error) {
      if (version !== this.version || !this.isConnected || error.name === 'AbortError') return;
      content.textContent = 'The article could not be loaded. ';
      // Offer only a validated URL, never an arbitrary src supplied by the page.
      if (url) {
        const link = document.createElement('a');
        link.href = url.href;
        link.textContent = 'Open the generated article';
        content.append(link);
      }
    }
  }
  scrollToHash() {
    if (!location.hash) return;
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const target = [...this.shadowRoot.querySelectorAll('[id]')].find(el => el.id === id);
    target?.scrollIntoView?.();
  }
  navigateFragment(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.composedPath().find(el => el?.localName === 'a' && el.hasAttribute('href'));
    if (!link || !this.currentURL) return;
    const url = new URL(link.href);
    if (url.origin !== this.currentURL.origin || url.pathname !== this.currentURL.pathname || url.search !== this.currentURL.search || !url.hash) return;
    let id;
    try { id = decodeURIComponent(url.hash.slice(1)); } catch { return; }
    const target = [...this.shadowRoot.querySelectorAll('[id]')].find(el => el.id === id);
    if (!target) return;
    event.preventDefault();
    history.pushState(null, '', `${location.pathname}${location.search}${url.hash}`);
    target.scrollIntoView?.();
  }
}

if (!customElements.get('generated-blog-view')) customElements.define('generated-blog-view', GeneratedBlogView);
