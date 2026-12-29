const $ = (selector) => document.querySelector(selector);
const contactEmail = "xuongfont@gmail.com";
const facebookUrl = "https://www.facebook.com/xuongfont";

function keepSamplerLinkAligned() {
  if (location.hash !== "#sampler" ||
      performance.getEntriesByType("navigation")[0]?.type === "back_forward") return;
  const sampler = $("#sampler");
  if (!sampler?.getClientRects().length) return;

  const listeners = new AbortController();
  const align = () => {
    if (listeners.signal.aborted || location.hash !== "#sampler") return;
    const inset = parseFloat(getComputedStyle(sampler).scrollMarginTop) || 0;
    const top = sampler.getBoundingClientRect().top - (window.visualViewport?.offsetTop || 0);
    if (Math.abs(top - inset) > 2) {
      sampler.scrollIntoView({block: "start", behavior: "instant"});
    }
  };
  // Specimen media and heading fonts above the fragment can resize after the native jump.
  const observer = new ResizeObserver(align);
  for (let section = sampler.closest("section").previousElementSibling;
       section; section = section.previousElementSibling) {
    observer.observe(section);
  }
  const stop = () => {
    observer.disconnect();
    listeners.abort();
  };
  const options = {capture: true, passive: true, signal: listeners.signal};
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "hashchange"]) {
    window.addEventListener(event, stop, options);
  }
  window.addEventListener("load", align, {once: true, signal: listeners.signal});
  document.fonts.ready.then(align);
  requestAnimationFrame(align);
  setTimeout(stop, 5000);
}

async function readMember(url, member, signal) {
  const end = member.offset + member.length - 1;
  const response = await fetch(url, {headers: {Range: "bytes=" + member.offset + "-" + end}, signal});
  if (!response.ok) throw Error("HTTP " + response.status);
  const file = await response.blob();
  const packed = response.status === 206 ? file : file.slice(member.offset, end + 1);
  if (packed.size !== member.length) throw Error("Incomplete ZIP member");
  if (member.method === 0) return packed.arrayBuffer();
  if (member.method !== 8) throw Error("Unsupported ZIP member");
  const stream = packed.stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const bytes = await new Response(stream).arrayBuffer();
  if (bytes.byteLength !== member.size) throw Error("Invalid ZIP member size");
  return bytes;
}

const webPreviews = new Map();
let glyphSupplementFiles;

const originalHeader = document.querySelector("[data-original-product-header]");
if (originalHeader) {
  originalHeader.classList.add("xfvn-header-loading");
  const heading = getComputedStyle(originalHeader.querySelector("h1"));
  const headingFont = heading.fontFamily.split(",")[0];
  Promise.race([
    document.fonts.load(heading.fontWeight + " 1em " + headingFont),
    new Promise(resolve => setTimeout(resolve, 900)),
  ]).catch(() => {}).finally(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      originalHeader.classList.remove("xfvn-header-loading");
    }));
  });
}
if (originalHeader?.hasAttribute("data-stylo-header")) {
  for (const bar of document.querySelectorAll(".product-sampler__openTypeFeatures")) {
    const specimen = bar.closest(".p-card").querySelector(".product-sampler__rendered-text");
    const buttons = [...bar.querySelectorAll("[data-specimen-feature]")];
    for (const button of buttons) {
      button.addEventListener("click", () => {
        const enabled = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(enabled));
        button.classList.toggle("badge--white", enabled);
        button.classList.toggle("badge--gray", !enabled);
        specimen.style.fontFeatureSettings = buttons.map(control =>
          '"' + control.dataset.specimenFeature + '" ' + Number(control.getAttribute("aria-pressed") === "true")
        ).join(", ");
      });
    }
  }
}

const galleryImages = document.querySelectorAll("[data-gallery-appear]");
if (galleryImages.length) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("visible");
      observer.unobserve(entry.target);
    }
  });
  galleryImages.forEach(image => observer.observe(image));
}

async function loadFace(family, face, signal) {
  if (face.src) {
    if (!webPreviews.has(face.src)) {
      const font = new FontFace("XFVN-" + face.id, 'url("' + face.src + '")');
      webPreviews.set(face.src, font.load().catch(error => {
        webPreviews.delete(face.src);
        throw error;
      }));
    }
    const main = webPreviews.get(face.src);
    if (!face.glyphSupplement) return main;
    glyphSupplementFiles ??= fetch("/glyph-preview-supplements.json").then(response => {
      if (!response.ok) throw Error("Could not load additional glyphs");
      return response.json();
    }).catch(error => {
      glyphSupplementFiles = undefined;
      throw error;
    });
    const supplements = await glyphSupplementFiles;
    const asset = face.glyphSupplement;
    if (!supplements[asset]) throw Error("Missing glyph supplement");
    const src = "data:font/woff2;base64," + supplements[asset];
    const [font, fallback] = await Promise.all([main, loadFace(family, {id:"extra-glyphs-" + asset, src}, signal)]);
    document.fonts.add(fallback);
    return font;
  }
  return new FontFace("XFVN-" + face.id, await readMember(family.url, face, signal)).load();
}

function specimenFontFamily(font, face) {
  const main = '"' + font.family + '"';
  return face.glyphSupplement ? main + ', "XFVN-extra-glyphs-' + face.glyphSupplement + '"' : main;
}

const fontSettings = (coordinates = {}) => Object.entries(coordinates)
  .map(([tag, value]) => '"' + tag + '" ' + value).join(", ");

function storedZip(files) {
  const parts = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const {name, data, crc} of files) {
    const label = new TextEncoder().encode(name);
    const local = new Uint8Array(30 + label.length);
    const a = new DataView(local.buffer);
    a.setUint32(0, 0x04034b50, true);
    a.setUint16(4, 20, true);
    a.setUint16(6, 0x800, true);
    a.setUint16(12, 0x21, true);
    a.setUint32(14, crc, true);
    a.setUint32(18, data.byteLength, true);
    a.setUint32(22, data.byteLength, true);
    a.setUint16(26, label.length, true);
    local.set(label, 30);
    parts.push(local, data);
    const entry = new Uint8Array(46 + label.length);
    const b = new DataView(entry.buffer);
    b.setUint32(0, 0x02014b50, true);
    b.setUint16(4, 20, true);
    b.setUint16(6, 20, true);
    b.setUint16(8, 0x800, true);
    b.setUint16(14, 0x21, true);
    b.setUint32(16, crc, true);
    b.setUint32(20, data.byteLength, true);
    b.setUint32(24, data.byteLength, true);
    b.setUint16(28, label.length, true);
    b.setUint32(42, offset, true);
    entry.set(label, 46);
    directory.push(entry);
    directorySize += entry.byteLength;
    offset += local.byteLength + data.byteLength;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], {type: "application/zip"});
}

function downloadZip(zip, filename) {
  const href = URL.createObjectURL(zip);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function observeSpecimens(families) {
  const observer = new IntersectionObserver((entries) => {
    for (const {isIntersecting, target} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      const family = families[target.dataset.cardFont];
      const preferred = target.dataset.previewWeight;
      const altera = family.previewStyles?.find((style) => style.id === "altera-collection-preview" && style.name === "Regular");
      const face = altera || (preferred && (family.previewStyles || family.styles)
        .find((style) => style.name.toLowerCase() === preferred))
        || family.styles[family.trial[0]?.index] || family.previewStyles?.[0];
      if (!face) continue;
      loadFace(family, face).then((font) => {
        document.fonts.add(font);
        target.style.setProperty("--rendered-font-family", specimenFontFamily(font, face));
        if (face.coordinates) target.style.setProperty("--rendered-font-variation-settings", fontSettings(face.coordinates));
      }).catch(() => {}).finally(() => target.classList.add("p-custom-font--isLoaded"));
    }
  }, {rootMargin: "180px"});
  document.querySelectorAll("[data-card-font]").forEach((card) => observer.observe(card));
}

function renderHome(families) {
  const products = $("#library-products");
  const cards = [...products.children];
  const sort = $("#library-sort");
  const sortPanel = $("#library-sort-panel");
  const sortOptions = [...sortPanel.querySelectorAll("[data-sort]")];
  const toggle = $("#library-filters-toggle");
  const panel = $("#library-filters-panel");
  const fields = [...panel.querySelectorAll("input[name='filter.p.tag']")];
  const active = $("#library-active");
  const prev = $("#library-prev");
  const next = $("#library-next");
  const pageSize = 16;
  const validTags = new Set(fields.map(input => input.value));
  const validSort = new Set(sortOptions.map(button => button.dataset.sort));
  const tags = new Map(cards.map(card => [card, JSON.parse(card.dataset.filterTags)]));
  let page, selected, order;
  function fromUrl() {
    const params = new URLSearchParams(location.search);
    page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
    selected = new Set(params.getAll("filter.p.tag").filter(tag => validTags.has(tag)));
    order = validSort.has(params.get("sort_by")) ? params.get("sort_by") : "manual";
  }
  function syncFilters() {
    for (const input of fields) input.checked = selected.has(input.value);
  }
  function showActive() {
    active.hidden = !selected.size;
    active.replaceChildren();
    if (!selected.size) return;
    const label = document.createElement("span");
    label.className = "u-small";
    label.textContent = "Filtered by:";
    active.append(label);
    for (const tag of selected) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button button--small button--secondary-outline";
      remove.textContent = tag + " ×";
      remove.setAttribute("aria-label", "Remove " + tag);
      remove.addEventListener("click", () => { selected.delete(tag); page = 1; showPage(true); });
      active.append(remove);
    }
  }
  function showPage(updateUrl = false, scroll = false) {
    const pool = cards.filter(card => !selected.size || tags.get(card).some(tag => selected.has(tag)));
    const items = order === "manual" ? pool : [...pool].sort((a, b) => order === "best-selling"
      ? Number(a.dataset.popularRank) - Number(b.dataset.popularRank)
      : a.dataset.sortName.localeCompare(b.dataset.sortName) * (order === "title-descending" ? -1 : 1));
    const pages = Math.max(1, Math.ceil(items.length / pageSize));
    page = Math.min(page, pages);
    const start = (page - 1) * pageSize;
    const visible = items.slice(start, start + pageSize);
    for (const item of cards) item.hidden = true;
    for (const item of visible) { item.hidden = false; products.append(item); }
    $("#library-count").textContent = "Showing " + visible.length + " of " + cards.length + " fonts";
    $("#library-page").textContent = "Page " + page + " of " + pages;
    prev.hidden = page === 1;
    next.hidden = page === pages;
    const option = sortOptions.find(button => button.dataset.sort === order);
    sort.firstChild.textContent = (order === "manual" ? "Recent first" : option.textContent.trim()) + " ";
    for (const button of sortOptions) button.classList.toggle("collection__filters-option--active", button === option);
    showActive();
    if (updateUrl) {
      const url = new URL(location.href);
      if (page === 1) url.searchParams.delete("page");
      else url.searchParams.set("page", page);
      url.searchParams.delete("filter.p.tag");
      for (const tag of selected) url.searchParams.append("filter.p.tag", tag);
      url.searchParams.delete("sort_by");
      if (order !== "manual") url.searchParams.set("sort_by", order);
      history.replaceState(null, "", url);
    }
    if (scroll) $("#library").scrollIntoView({block: "start"});
  }
  const popovers = [[toggle, panel], [sort, sortPanel]];
  function close(button, content) {
    content.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }
  for (const [button, content] of popovers) {
    button.addEventListener("click", () => {
      if (!content.hidden) { close(button, content); return; }
      for (const [other, section] of popovers) close(other, section);
      if (content === panel) syncFilters();
      content.hidden = false;
      button.setAttribute("aria-expanded", "true");
    });
    document.addEventListener("pointerdown", (event) => {
      if (!content.hidden && !content.contains(event.target) && !button.contains(event.target)) close(button, content);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !content.hidden) { close(button, content); button.focus(); }
    });
  }
  panel.addEventListener("submit", (event) => {
    event.preventDefault();
    selected = new Set(fields.filter(input => input.checked).map(input => input.value));
    page = 1;
    close(toggle, panel);
    toggle.focus();
    showPage(true);
  });
  sortPanel.addEventListener("click", (event) => {
    const option = event.target.closest("[data-sort]");
    if (!option) return;
    order = option.dataset.sort;
    page = 1;
    close(sort, sortPanel);
    sort.focus();
    showPage(true);
  });
  prev.addEventListener("click", () => { page--; showPage(true, true); });
  next.addEventListener("click", () => { page++; showPage(true, true); });
  addEventListener("popstate", () => { fromUrl(); showPage(); });
  const views = [$("#card-view"), $("#list-view")];
  for (const [index, tab] of views.entries()) {
    tab.addEventListener("click", () => {
      products.classList.toggle("xfvn-list-view", index === 1);
      views.forEach((item, i) => {
        item.classList.toggle("selected", i === index);
        item.setAttribute("aria-selected", String(i === index));
        item.tabIndex = i === index ? 0 : -1;
      });
    });
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      views[1 - index].click();
      views[1 - index].focus();
    });
  }
  fromUrl();
  showPage();
}

function setupParallax(banner, target = banner) {
  if (banner && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let queued = false;
    function frame() {
      const box = banner.parentElement.getBoundingClientRect();
      const position = (innerHeight - box.top) / (innerHeight + box.height);
      target.style.setProperty("--parallax-progress", Math.max(0, Math.min(1, position)));
      queued = false;
    }
    function update() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(frame);
    }
    addEventListener("scroll", update, {passive: true});
    addEventListener("resize", update);
    update();
  }
}

setupParallax($("[data-banner-parallax]"));

function setupProductCover(cover, source) {
  const still = cover.querySelector("img, video");
  if (!still) return;
  const poster = still.getAttribute("poster") || still.getAttribute("src");
  if (!poster || (!source && !poster.includes("/preview_images/"))) return;

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const image = document.createElement("img");
  image.src = poster;
  image.alt = still.alt || "";
  cover.replaceChildren(image);
  cover.classList.add("xfvn-motion-cover");
  setupParallax(image, cover);
  if (!reducedMotion.matches) {
    cover.classList.add("xfvn-cover-entering");
    const reveal = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      cover.classList.remove("xfvn-cover-entering");
      reveal.disconnect();
    }, {rootMargin: "-50px"});
    reveal.observe(cover);
  }
  if (!source) return;

  const video = document.createElement("video");
  video.poster = poster;
  video.defaultMuted = true;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.setAttribute("aria-hidden", "true");
  cover.append(video);
  const sync = () => {
    if (reducedMotion.matches || !inView) {
      video.pause();
      if (reducedMotion.matches) cover.classList.remove("is-playing");
      return;
    }
    if (!video.hasAttribute("src")) video.src = source;
    video.play().catch(() => {});
  };
  let inView = false;
  video.addEventListener("playing", () => {
    if (!reducedMotion.matches) cover.classList.add("is-playing");
  });
  video.addEventListener("error", () => cover.classList.remove("is-playing"));
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  });
  observer.observe(cover);
  reducedMotion.addEventListener("change", sync);
}

function buildGlyphDiagram(container, metrics) {
  const namespace = "http://www.w3.org/2000/svg";
  const diagram = document.createElementNS(namespace, "svg");
  diagram.setAttribute("viewBox", "0 0 1000 930");
  diagram.setAttribute("aria-hidden", "true");
  const baseline = 680;
  const em = metrics?.units || 1000;
  const size = 460;
  for (const [label, units] of [
    ["Ascender", metrics?.ascender], ["Cap Height", metrics?.capHeight],
    ["x-height", metrics?.xHeight], ["Baseline", 0], ["Descender", metrics?.descender],
  ]) {
    if (units == null) continue;
    const y = baseline - units * size / em;
    const guide = document.createElementNS(namespace, "line");
    guide.setAttribute("x1", "36");
    guide.setAttribute("x2", "964");
    guide.setAttribute("y1", String(y));
    guide.setAttribute("y2", String(y));
    guide.setAttribute("class", "xfvn-glyph-guide");
    diagram.append(guide);
    for (const [value, x, anchor] of [[label, 36, "start"], [units, 964, "end"]]) {
      const text = document.createElementNS(namespace, "text");
      text.setAttribute("x", String(x));
      text.setAttribute("y", String(y - 10));
      text.setAttribute("text-anchor", anchor);
      text.setAttribute("class", "xfvn-glyph-guide-label");
      text.textContent = value;
      diagram.append(text);
    }
  }
  const glyph = document.createElementNS(namespace, "text");
  glyph.setAttribute("x", "500");
  glyph.setAttribute("y", String(baseline));
  glyph.setAttribute("text-anchor", "middle");
  glyph.setAttribute("font-size", String(size));
  glyph.setAttribute("class", "xfvn-glyph-character");
  diagram.append(glyph);
  container.replaceChildren(diagram);
  return glyph;
}

function setupFamily(key, family) {
  const selector = $("#style-choice");
  const sample = $("#family-sample");
  const specimen = $("#family-specimens");
  const status = $("#sample-status");
  const trialStatus = $("#trial-status");
  const trial = $("#trial-download");
  const styles = family.previewStyles || family.styles;
  let controller, active;
  const glyphButtons = $("#glyph-buttons");
  const glyphPreview = $("#glyph-preview");
  const glyphCode = $("#glyph-code");
  const glyphStyle = document.createElement("select");
  glyphStyle.className = "select--white select--small xfvn-glyph-style";
  glyphStyle.setAttribute("aria-label", "Glyph style");
  glyphStyle.replaceChildren(...[...selector.options].map(option => option.cloneNode(true)));
  glyphCode.before(glyphStyle);
  glyphCode.replaceChildren(document.createTextNode("Glyphs View"));
  const codeLabel = document.createElement("span");
  glyphCode.append(codeLabel);
  let glyphRequest = 0;
  let selectedGlyph;
  async function renderGlyphStyle() {
    const request = ++glyphRequest;
    const face = styles[Number(glyphStyle.value)];
    try {
      const font = await loadFace(family, face);
      if (request !== glyphRequest) return;
      document.fonts.add(font);
      showGlyphs(family.profiles[face.glyphProfile ?? face.profile], specimenFontFamily(font, face), face.coordinates);
    } catch {
      if (request === glyphRequest) codeLabel.textContent = "Could not load this style.";
    }
  }
  glyphStyle.addEventListener("change", renderGlyphStyle);
  const featureSample = $("#feature-sample");
  const tabLinks = [...document.querySelectorAll(".xfvn-header-primary a[href^='#']")];
  const sectionObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const link of tabLinks) {
        if (link.hash === "#" + entry.target.id) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
  }, {rootMargin: "-16% 0px -64% 0px"});
  tabLinks.forEach(link => sectionObserver.observe(document.getElementById(link.hash.slice(1))));
  $("[data-start-trial]").addEventListener("click", () => trial.click());
  document.querySelectorAll("[data-style-index]").forEach(button => {
    button.addEventListener("click", () => {
      selector.value = button.dataset.styleIndex;
      void render();
    });
  });
  const styleObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const button = entry.target;
      styleObserver.unobserve(button);
      const face = styles[Number(button.dataset.styleIndex)];
      loadFace(family, face).then(font => {
        document.fonts.add(font);
        const name = button.querySelector("span");
        name.style.fontFamily = specimenFontFamily(font, face);
        name.style.fontVariationSettings = fontSettings(face.coordinates);
      }).catch(() => {});
    }
  }, {rootMargin: "100px"});
  document.querySelectorAll("[data-style-index]").forEach(button => styleObserver.observe(button));
  function showGlyphs(profile, cssFamily, coordinates) {
    glyphPreview.style.fontFamily = glyphButtons.style.fontFamily = cssFamily;
    glyphPreview.style.fontVariationSettings = glyphButtons.style.fontVariationSettings = fontSettings(coordinates);
    const chars = profile.ranges.flatMap(([start, end]) =>
      Array.from({length: end - start + 1}, (_, i) => start + i));
    const visibleChars = chars.filter(code => !/[\p{Cc}\p{Cf}]/u.test(String.fromCodePoint(code)));
    const groups = new Map(["Uppercase", "Lowercase", "Digits", "Punctuation & Symbols",
      "Latin Extended-A", "Latin Extended", "Arabic", "Cyrillic", "Other characters"].map(name => [name, []]));
    for (const code of visibleChars) {
      const char = String.fromCodePoint(code);
      const group = /[A-Z]/.test(char) ? "Uppercase" : /[a-z]/.test(char) ? "Lowercase"
        : /[0-9]/.test(char) ? "Digits" : /\p{Script=Arabic}/u.test(char) ? "Arabic"
        : /\p{Script=Cyrillic}/u.test(char) ? "Cyrillic"
        : /[\p{P}\p{S}\p{Z}]/u.test(char) ? "Punctuation & Symbols"
        : code >= 0x100 && code <= 0x17f ? "Latin Extended-A"
        : /\p{Script=Latin}/u.test(char) ? "Latin Extended" : "Other characters";
      groups.get(group).push(code);
    }
    let selectedCode = visibleChars.includes(selectedGlyph) ? selectedGlyph
      : visibleChars.includes(65) ? 65 : visibleChars[0];
    let selectedButton;
    const glyph = buildGlyphDiagram(glyphPreview, profile.metrics);
    const showGlyph = (code) => {
      selectedGlyph = code;
      glyph.textContent = String.fromCodePoint(code);
      codeLabel.textContent = "U+" + code.toString(16).toUpperCase().padStart(4, "0");
      glyphPreview.setAttribute("aria-label", glyph.textContent + ", " + codeLabel.textContent);
    };
    $("#glyph-count").textContent = chars.length.toLocaleString();
    const glyphTotal = $("#glyph-total");
    if (glyphTotal) glyphTotal.textContent = profile.glyphCount.toLocaleString();
    glyphButtons.replaceChildren();
    codeLabel.textContent = "";
    if (selectedCode !== undefined) showGlyph(selectedCode);
    function appendGlyphs(group, codes) {
      for (const code of codes) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = String.fromCodePoint(code).trim() || "␣";
        button.title = "U+" + code.toString(16).toUpperCase().padStart(4, "0");
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-pressed", String(code === selectedCode));
        if (code === selectedCode) selectedButton = button;
        button.addEventListener("click", () => {
          selectedButton?.setAttribute("aria-pressed", "false");
          selectedCode = code;
          selectedButton = button;
          button.setAttribute("aria-pressed", "true");
          showGlyph(code);
        });
        group.append(button);
      }
    }
    for (const [name, codes] of groups) {
      if (!codes.length) continue;
      const group = document.createElement("div");
      group.className = "xfvn-glyph-group";
      const heading = document.createElement("h3");
      heading.textContent = name;
      group.append(heading);
      appendGlyphs(group, codes.slice(0, 120));
      if (codes.length > 120) {
        const more = document.createElement("button");
        more.type = "button";
        more.textContent = "See more glyphs";
        more.className = "xfvn-more-glyphs";
        more.addEventListener("click", () => {
          more.remove();
          appendGlyphs(group, codes.slice(120));
        }, {once: true});
        group.append(more);
      }
      glyphButtons.append(group);
    }
  }
  function showProfile(profile, cssFamily, coordinates) {
    if (glyphRequest === 0) {
      glyphStyle.value = selector.value;
      showGlyphs(profile, cssFamily, coordinates);
    }
    featureSample.style.fontFamily = cssFamily;
    featureSample.style.fontVariationSettings = fontSettings(coordinates);
    for (const example of document.querySelectorAll(".xfvn-feature-example")) {
      example.style.fontFamily = cssFamily;
      example.style.fontVariationSettings = fontSettings(coordinates);
    }
    const features = $("#feature-options");
    features.replaceChildren();
    featureSample.style.fontFeatureSettings = "";
    if (!profile.features.length) features.textContent = "This font has no available OpenType options.";
    for (const tag of profile.features) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = tag;
      label.append(input, " " + tag);
      features.append(label);
    }
    features.onchange = () => {
      featureSample.style.fontFeatureSettings = [...features.querySelectorAll("input:checked")]
        .map(input => '"' + input.value + '" 1').join(", ");
    };
    const variable = $("#variable-controls");
    const variablePreview = $("#variable-preview");
    variable.replaceChildren();
    sample.style.fontVariationSettings = specimen.style.fontVariationSettings = fontSettings(coordinates);
    if (variablePreview) {
      variablePreview.style.fontFamily = cssFamily;
      variablePreview.style.fontVariationSettings = fontSettings(coordinates);
    }
    if (!profile.axes.length) variable.textContent = "The selected style uses a static font.";
    for (const [tag, min, value, max] of profile.axes) {
      const label = document.createElement("label");
      const slider = document.createElement("input");
      Object.assign(slider, {type:"range", min, max, value:coordinates?.[tag] ?? value, step:"any", name:tag});
      const valueOutput = document.createElement("output");
      valueOutput.textContent = String(Math.round(Number(slider.value) * 100) / 100);
      label.append(({wght: "Weight", wdth: "Width", slnt:"Slant", ital:"Italic"})[tag] || tag, " ", slider, valueOutput);
      variable.append(label);
    }
    variable.oninput = () => {
      const axes = [...variable.querySelectorAll("input")];
      for (const input of axes) input.nextElementSibling.textContent = String(Math.round(Number(input.value) * 100) / 100);
      const settings = fontSettings(Object.fromEntries(axes.map(input => [input.name, Number(input.value)])));
      if (variablePreview) variablePreview.style.fontVariationSettings = settings;
      else sample.style.fontVariationSettings = specimen.style.fontVariationSettings = settings;
    };
  }
  if (family.glyphDefault) {
    glyphStyle.value = String(styles.findIndex(face => face.name === family.glyphDefault));
    void renderGlyphStyle();
  }
  async function render() {
    controller?.abort();
    const request = new AbortController();
    controller = request;
    const face = styles[Number(selector.value)];
    status.textContent = "Loading " + face.name + "…";
    try {
      const font = await loadFace(family, face, request.signal);
      if (request.signal.aborted) return;
      document.fonts.add(font);
      if (active && !family.previewStyles) document.fonts.delete(active);
      active = font;
      const familyList = specimenFontFamily(font, face);
      const cssFamily = familyList + ", Georgia, serif";
      sample.style.fontFamily = cssFamily;
      specimen.style.fontFamily = cssFamily;
      specimen.style.setProperty("--rendered-font-family", familyList);
      if (!originalHeader) $("#family-title").style.fontFamily = cssFamily;
      showProfile(family.profiles[face.profile], cssFamily, face.coordinates);
      for (const button of document.querySelectorAll("[data-style-index]")) {
        button.setAttribute("aria-pressed", String(button.dataset.styleIndex === selector.value));
      }
      status.textContent = "";
    } catch {
      if (!request.signal.aborted) status.textContent = "Could not load this style.";
    }
  }
  const matchStyle = name => {
    const value = name.trim().toLowerCase();
    if (!value) return -1;
    const exact = styles.findIndex(face => face.name.toLowerCase() === value);
    if (exact >= 0) return exact;
    const suffix = styles.findIndex(face => face.name.toLowerCase().endsWith(" " + value));
    if (suffix >= 0) return suffix;
    if (!value.endsWith(" italic")) return -1;
    const upright = value.slice(0, -" italic".length);
    if (key.startsWith("monument-")) {
      const cut = key.slice("monument-".length);
      return styles.findIndex(face => face.name.toLowerCase() === cut + " italic " + upright);
    }
    if (key.startsWith("nikkei-")) {
      return styles.findIndex(face => face.name.toLowerCase() === upright + " oblique");
    }
    if (value === "regular italic") {
      return styles.findIndex(face => face.name.toLowerCase() === "italic");
    }
    return -1;
  };
  const initialName = selector.dataset.initialStyle || "Regular";
  const initial = family.previewStyles ? matchStyle(initialName) : family.trial[0].index;
  selector.value = String(Math.max(0, initial));
  selector.addEventListener("change", render);
  const specimenObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      specimenObserver.unobserve(entry.target);
      entry.target.dispatchEvent(new Event("change"));
    }
  }, {rootMargin:"180px"});
  for (const control of document.querySelectorAll("[data-specimen-style]")) {
    const card = control.closest(".xfvn-extra-sampler");
    const text = card.querySelector("[data-specimen-text]");
    const preset = matchStyle(control.dataset.specimenStyle);
    control.value = preset >= 0 ? String(preset) : selector.value;
    for (const [name, property, value] of [
      ["size", "--specimen-size", value => String(value)],
      ["leading", "--specimen-leading", value => String(value / 10)],
      ["spacing", "--specimen-spacing", value => value / 100 + "em"],
    ]) {
      const slider = card.querySelector("[data-specimen-" + name + "]");
      slider?.addEventListener("input", () => {
        slider.nextElementSibling.value = slider.value;
        card.style.setProperty(property, value(Number(slider.value)));
        if (name === "size" && text.hasAttribute("data-original-specimen")) {
          text.style.setProperty("--specimen-size-delta", slider.valueAsNumber - Number(slider.defaultValue));
        }
      });
    }
    let request;
    control.addEventListener("change", async () => {
      request?.abort();
      const current = new AbortController();
      request = current;
      const face = styles[Number(control.value)];
      try {
        const font = await loadFace(family, face, current.signal);
        if (current.signal.aborted) return;
        document.fonts.add(font);
        text.style.fontFamily = specimenFontFamily(font, face);
        text.style.fontVariationSettings = fontSettings(face.coordinates);
      } catch {
        if (!current.signal.aborted) text.style.fontFamily = "";
      }
    });
    specimenObserver.observe(control);
  }
  for (const [id, apply] of [
    ["size", (value) => {
      if (sample.hasAttribute("data-original-specimen")) {
        sample.style.setProperty("--specimen-size-delta", value - Number($("#sample-size").defaultValue));
      } else {
        sample.closest(".product-sampler").style.setProperty("--specimen-size", value);
      }
    }],
    ["leading", (value) => { sample.style.lineHeight = value / 10; }],
    ["spacing", (value) => { sample.style.letterSpacing = value / 100 + "em"; }],
  ]) {
    const slider = $("#sample-" + id);
    const field = $("#" + id + "-output");
    const update = (input) => {
      const value = Math.max(Number(slider.min), Math.min(Number(slider.max), Number(input.value)));
      slider.value = field.value = value;
      apply(value);
    };
    slider.addEventListener("input", () => update(slider));
    field.addEventListener("change", () => update(field));
  }
  for (const [id, active] of [
    ["variable", styles.some(face => family.profiles[face.profile].axes.length)],
    ["features", styles.some(face => family.profiles[face.profile].features.length)],
  ]) {
    if (!active) {
      document.getElementById(id).hidden = true;
      document.querySelector('.xfvn-header-primary a[href="#' + id + '"]')?.remove();
    }
  }
  trial.addEventListener("click", async () => {
    trial.disabled = true;
    trialStatus.textContent = "Preparing trial files…";
    try {
      const entries = family.trial.slice(0, 2).map(({index, ...entry}) => ({...family.styles[index], ...entry}));
      const unique = [...new Map([...family.documents, ...entries].map((entry) => [entry.name, entry])).values()];
      const files = await Promise.all(unique.map(async (entry) => ({
        name: entry.name, crc: entry.crc, data: await readMember(family.url, entry),
      })));
      downloadZip(storedZip(files), key + "-free-to-try.zip");
      trialStatus.textContent = "Prepared " + entries.length + " trial files.";
    } catch {
      trialStatus.textContent = "Could not download the trial files. Try again.";
    } finally {
      trial.disabled = false;
    }
  });
  void render();
}

function setupFooter(families, catalog) {
  const footer = document.createElement("footer");
  footer.className = "xfvn-footer u-wrapper";
  footer.innerHTML = `<div class="p-card xfvn-footer-panel">
    <a class="xfvn-footer-brand" href="/"><img src="/icon-192.png" width="45" height="45" alt=""> Xưởng Font</a>
    <div class="xfvn-footer-columns">
      <nav aria-label="All fonts"><h2>All Fonts</h2><ul class="xfvn-footer-fonts"></ul></nav>
      <div><h2>Support</h2><a href="mailto:${contactEmail}">${contactEmail}</a>
      <h2>Follow us</h2><a href="${facebookUrl}">Facebook · Xưởng Font</a></div>
      <div><h2>Explore XFVN</h2><a href="/">All fonts</a><a href="/font-in-use">Font in use</a></div>
    </div><p class="xfvn-footer-copyright">© ${new Date().getFullYear()} Xưởng Font. All rights reserved.</p></div>
    <div class="xfvn-footer-bottom"><a class="xfvn-footer-top" href="#MainContent">↑ Back to top</a><a href="/">Xưởng Font</a></div>`;
  const list = footer.querySelector(".xfvn-footer-fonts");
  for (const key of catalog || Object.keys(families)) {
    const family = families[key];
    if (!family) continue;
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = "/fonts/" + key;
    link.textContent = family.sortName;
    item.append(link);
    list.append(item);
  }
  $("main").after(footer);
}

function setupFamilyNavigation(key, families, collections) {
  const parent = collections[key] ? key : Object.keys(collections).find(slug => collections[slug].includes(key));
  if (!parent) return;
  const bar = $(".xfvn-altera-family-bar") || document.createElement("nav");
  bar.className = "xfvn-altera-family-bar";
  bar.dataset.sourceNav = "";
  bar.setAttribute("aria-label", "Font families");
  const row = document.createElement("div");
  row.className = "u-wrapper";
  for (const slug of [parent, ...collections[parent]]) {
    const family = families[slug];
    if (!family) continue;
    const link = document.createElement("a");
    link.href = "/fonts/" + slug;
    if (slug === key) link.setAttribute("aria-current", "page");
    if (slug === parent) link.className = "xfvn-collection-overview-link";
    const preview = document.createElement("span");
    preview.textContent = "Aa";
    preview.dataset.cardFont = slug;
    preview.setAttribute("aria-hidden", "true");
    const label = slug === parent ? family.sortName.replace(/ Collection$/, "") + " Collection" :
      family.sortName.replace(families[parent].sortName.replace(/ Collection$/, "") + " ", "") + " Family";
    link.append(preview, label);
    row.append(link);
  }
  bar.replaceChildren(row);
  $(".page-header").before(bar);
}

function setupFamilyDetails(key, families) {
  setupCommercialLicenses(key, families[key]);
  const info = $("#infos .xfvn-family-info");
  if (info) {
    for (const term of [...info.querySelectorAll("dt")]) {
      const definition = term.nextElementSibling;
      const card = document.createElement("div");
      card.className = "p-card xfvn-info-card";
      term.before(card);
      card.append(term, definition);
    }
    if (key === "altera-text") {
      const designers = document.createElement("div");
      designers.className = "p-card xfvn-info-card xfvn-info-designers";
      designers.innerHTML = "<dt>Designers</dt><dd>Caio Kondo<br>Francesca Bolognini<br>Mat Desjardins</dd>";
      info.prepend(designers);
      info.classList.add("xfvn-family-info--four");
    }
  }
  if (key === "altera-text") {
    const features = $("#features");
    const heading = features.querySelector("h2");
    heading.textContent = "Altera Text’s Features";
    for (const node of [$("#feature-options"), $("#feature-sample")]) node.hidden = true;
    const cards = document.createElement("div");
    cards.className = "xfvn-feature-cards";
    for (const [label, tag, text] of [
      ["Flat Terminal", "ss01", "Cc G J Ss 23569"],
      ["Case sensitive forms", "case", "{[(OH-@11:11!)]}"],
      ["Standard ligatures", "liga", "fi ffi ffl fl"],
      ["Small Registered", "ss02", "®"],
    ]) {
      const card = document.createElement("div");
      card.className = "p-card xfvn-feature-card";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "badge badge--red";
      toggle.textContent = label;
      toggle.setAttribute("aria-pressed", "true");
      const example = document.createElement("p");
      example.className = "xfvn-feature-example";
      example.textContent = text;
      const update = enabled => {
        toggle.setAttribute("aria-pressed", String(enabled));
        example.style.fontFeatureSettings = '"' + tag + '" ' + Number(enabled);
      };
      toggle.addEventListener("click", () => update(toggle.getAttribute("aria-pressed") !== "true"));
      update(true);
      card.append(toggle, example);
      cards.append(card);
    }
    features.append(cards);
    features.hidden = false;
    const infoLink = $('.xfvn-header-primary a[href="#infos"]');
    if (infoLink) {
      const link = infoLink.cloneNode();
      link.href = "#features";
      link.textContent = "Features";
      infoLink.before(link);
    }
  }
  const links = [...document.querySelectorAll('.xfvn-altera-family-bar a[href^="/fonts/"]:not(.xfvn-collection-overview-link)')];
  if (links.length < 2) return;
  const section = document.createElement("section");
  section.id = "sub-families";
  section.className = "section-margin u-wrapper xfvn-family-section";
  section.innerHTML = `<div class="xfvn-section-heading"><h2>Explore the sub-families</h2>
    <span>${links.length} Sub-Families</span></div><div class="xfvn-project-grid"></div>`;
  const cards = section.querySelector(".xfvn-project-grid");
  for (const link of links) {
    const slug = link.pathname.split("/").at(-1);
    const family = families[slug];
    if (!family) continue;
    const card = document.createElement("a");
    card.href = link.pathname;
    card.className = "p-card xfvn-subfamily-card";
    if (slug === key) card.setAttribute("aria-current", "page");
    const heading = document.createElement("h3");
    heading.textContent = family.sortName;
    const count = document.createElement("p");
    const styles = family.previewStyles || family.styles;
    count.textContent = styles.length + " styles" + (family.profiles.some(profile => profile.axes.length) ? " + Variable Cut" : "");
    const preview = document.createElement("span");
    preview.dataset.cardFont = slug;
    preview.textContent = "Aa";
    preview.setAttribute("aria-hidden", "true");
    card.append(heading, count, preview);
    cards.append(card);
  }
  $("#pairings").before(section);
}

function arrangeFamily(key, families, layout, sourceFeatures = {}) {
  const main = $("main");
  const overview = $("[data-sampler-branches]");
  const siblings = $("#sub-families");
  if (overview) {
    main.dataset.familyOverview = "true";
    for (const id of ["styles", "glyphs", "features"]) {
      document.getElementById(id).hidden = true;
      $(`.xfvn-header-primary a[href="#${id}"]`)?.remove();
    }
    const cover = $(".product-top-image") || $(".page-header");
    cover.after(overview);
    $("#pairings").after($("#in-use"));
    overview.querySelector("h2").textContent = "Explore the sub-families";
    siblings?.remove();
    overview.querySelector("ul").style.setProperty("--xfvn-subfamily-columns",
      Math.min(3, overview.querySelectorAll("li").length));
    const samplerLinks = document.createElement("nav");
    samplerLinks.className = "p-cluster";
    samplerLinks.setAttribute("aria-label", "Branch Samplers");
    for (const link of overview.querySelectorAll("a[href$='#sampler']")) {
      const sampler = document.createElement("a");
      sampler.className = "button button--small button--secondary-outline xfvn-branch-sampler";
      sampler.href = link.href;
      sampler.textContent = link.querySelector("h2").textContent + " Sampler";
      samplerLinks.append(sampler);
      link.href = link.pathname;
      const action = link.querySelector(".card-product__check");
      if (action) action.textContent = "Check it out";
    }
    overview.querySelector("ul").after(samplerLinks);
  } else if (siblings) {
    $("#checkout").after(siblings);
  }
  if (!layout) {
    const variable = $("#variable");
    if (!$("#variable-preview") && families[key].profiles.some(profile => profile.axes.length)) {
      variable.classList.add("xfvn-source-variable");
      const specimen = document.createElement("p");
      specimen.id = "variable-preview";
      specimen.textContent = families[key].sortName + (overview ? " Collection" : "");
      $("#variable-controls").before(specimen);
    }
    return;
  }
  const included = new Set(layout.order);
  const title = families[key].sortName;
  const heading = $("#family-title");
  if (heading) heading.textContent = title;
  const intro = $(".page-header__description");
  if (intro && layout.intro) intro.textContent = layout.intro;
  let cover = $(".product-top-image");
  if (layout.poster) {
    if (!cover) {
      cover = document.createElement("section");
      cover.className = "product-top-image xfvn-source-cover";
    }
    const poster = new Image();
    poster.src = layout.poster;
    poster.alt = title + " specimen";
    if (key === "valve" || key.startsWith("valve-")) {
      poster.width = 1600;
      poster.height = 1200;
    }
    cover.replaceChildren(poster);
    cover.classList.add("xfvn-source-cover");
    $(".page-header").after(cover);
  }
  if (layout.galleries.length) main.querySelectorAll(":scope > .product-gallery-images").forEach(node => node.remove());

  const variable = $("#variable");
  if (layout.variable) {
    variable.classList.add("xfvn-source-variable");
    const specimen = document.createElement("p");
    specimen.id = "variable-preview";
    specimen.textContent = layout.variableText || (overview ? title + " Collection" : title + " Family");
    variable.querySelector("h2").textContent = title + " is variable";
    $("#variable-controls").before(specimen);
  } else {
    variable.hidden = true;
    $('.xfvn-header-primary a[href="#variable"]')?.remove();
  }

  const info = $("#infos");
  const article = document.createElement("div");
  article.className = "p-card xfvn-source-intro";
  const displayTitle = document.createElement("h2");
  displayTitle.textContent = layout.title;
  const paragraphs = document.createElement("div");
  for (const text of layout.description) {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    paragraphs.append(paragraph);
  }
  article.append(displayTitle, paragraphs);
  if (layout.title || layout.description.length) info.prepend(article);
  const infoGrid = document.createElement("div");
  infoGrid.className = "xfvn-source-info";
  const infoValues = new Map(layout.info);
  for (const names of [["Designer", "Designers", "Collaborators"], ["Categories"], ["Styles", "Version"], ["Available formats", "Language Support"]]) {
    if (!names.some(name => infoValues.has(name))) continue;
    const column = document.createElement("div");
    const cardFor = name => {
      const section = document.createElement("section");
      const label = document.createElement("h3");
      label.textContent = name;
      const text = document.createElement("p");
      text.textContent = infoValues.get(name);
      section.append(label, text);
      return section;
    };
    if (names[0] === "Designer") {
      for (const name of names.filter(name => infoValues.has(name))) {
        const card = cardFor(name);
        card.className = "p-card xfvn-credit-card";
        column.append(card);
      }
    } else {
      column.className = "p-card";
      column.append(...names.filter(name => infoValues.has(name)).map(cardFor));
    }
    infoGrid.append(column);
  }
  if (infoGrid.children.length) {
    info.append(infoGrid);
    const existingInfo = $(".xfvn-family-info");
    if (families[key].glyphDefault) {
      for (const card of existingInfo.children) {
        card.hidden = !card.querySelector("#glyph-count, #glyph-total");
      }
    } else existingInfo.hidden = true;
  }

  const features = $("#features");
  if (layout.features.length) {
    features.querySelector(".xfvn-feature-cards")?.remove();
    features.querySelector("h2").textContent = title + "’s Features";
    features.querySelector("h2").classList.add("product-features__header");
    const cards = document.createElement("div");
    cards.className = "xfvn-source-features product-features__container";
    const valveComparisons = new Set(["ss05", "ss06", "ss07"]);
    for (const [label, sample, tag, span, alternate] of layout.features) {
      const [sourceMode, sourceSpan] = sourceFeatures[label] || [];
      const compare = sourceMode ? sourceMode === "compare" :
        sample !== alternate || (key.startsWith("valve-") && valveComparisons.has(tag));
      const card = document.createElement("div");
      card.className = "p-card product-features__feature";
      card.style.setProperty("--feature-col-span", sourceSpan ?? span);
      const badgeWrapper = document.createElement("div");
      badgeWrapper.className = "product-features__feature-badge";
      const badge = document.createElement("span");
      badge.className = "badge badge--small badge--red";
      badge.textContent = label;
      badgeWrapper.append(badge);
      const content = document.createElement("div");
      content.className = "u-font product-features__feature-content";
      content.dataset.cardFont = key;
      content.dataset.previewWeight = "regular";
      const off = document.createElement("div");
      const on = document.createElement("div");
      const mode = compare ? "product-features__feature-comp" : "product-features__onoff";
      off.className = mode + " " + mode + "--off";
      on.className = mode + " " + mode + "--on";
      off.textContent = sample;
      on.textContent = alternate;
      if (tag) on.style.fontFeatureSettings = '"' + tag + '" on';
      content.append(off);
      if (compare) {
        const arrow = document.createElement("div");
        arrow.className = "product-features__feature-comp-arrow";
        arrow.textContent = "→";
        arrow.setAttribute("aria-hidden", "true");
        content.append(arrow);
      } else {
        off.setAttribute("aria-hidden", "true");
      }
      content.append(on);
      card.append(badgeWrapper, content);
      cards.append(card);
    }
    features.append(cards);
    features.hidden = false;
    $("#feature-options").hidden = $("#feature-sample").hidden = true;
    const infoLink = $('.xfvn-header-primary a[href="#infos"]');
    if (infoLink && !$('.xfvn-header-primary a[href="#features"]')) {
      const link = infoLink.cloneNode();
      link.href = "#features";
      link.textContent = "Features";
      infoLink.before(link);
    }
  }
  const pairings = $("#pairings ul");
  const cards = [];
  for (const slug of layout.pairings) {
    const family = families[slug];
    if (!family) continue;
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = "/fonts/" + slug;
    link.className = "p-card xfvn-subfamily-card";
    const heading = document.createElement("h3");
    heading.textContent = family.sortName;
    const preview = document.createElement("span");
    preview.dataset.cardFont = slug;
    preview.textContent = "Aa";
    link.append(heading, preview);
    item.append(link);
    cards.push(item);
  }
  if (cards.length) pairings.replaceChildren(...cards);
  const projects = $("#in-use .xfvn-project-grid");
  if (layout.projects.length) {
    projects.className = "xfvn-project-grid xfvn-source-projects";
    projects.replaceChildren(...layout.projects.map(([slug, label, url]) => {
    const item = document.createElement("a");
    item.href = slug ? "/font-in-use#" + slug : "/font-in-use";
    item.className = "p-card";
    const image = new Image();
    image.src = url;
    image.alt = "";
    image.loading = "lazy";
    const caption = document.createElement("span");
    caption.textContent = label;
    item.append(image, caption);
    return item;
    }));
  }
  for (const [type, selector, available] of [
    ["product-inuse","#in-use", layout.projects.length],
    ["product-pairings","#pairings",cards.length],
  ]) {
    if (!included.has(type) || !available) {
      $(selector).hidden = true;
      $(`.xfvn-header-primary a[href="${selector}"]`)?.remove();
    }
  }
  const nodes = {
    "page-header":$(".page-header"), "product-top-image":cover,
    "product-subfamilies":overview || siblings, "product-styles":$("#styles"),
    "product-sampler":$("#sampler").closest("section"), "product-variable-tester":variable,
    "product-glyphs":$("#glyphs"), "product-features":features, "product-infos":info,
    "product-buy":$("#checkout"), "product-pairings":$("#pairings"), "product-inuse":$("#in-use"),
  };
  layout.galleries.forEach((images, index) => {
    const section = document.createElement("section");
    section.className = "section-margin u-wrapper xfvn-source-gallery";
    for (const [url, width, height] of images) {
      const image = new Image();
      image.src = url;
      image.alt = "";
      if (width) image.width = Number(width);
      if (height) image.height = Number(height);
      image.loading = "lazy";
      section.append(image);
    }
    nodes["gallery-" + index] = section;
  });
  const first = nodes["page-header"];
  const marker = document.createComment("Product sections");
  first.before(marker);
  const ordered = [...new Set(layout.order.map(type => nodes[type]).filter(Boolean))];
  marker.after(...ordered);
  marker.remove();
  if (["#styles", "#variable", "#glyphs", "#features", "#infos", "#checkout"].includes(location.hash)) {
    requestAnimationFrame(() => $(location.hash)?.scrollIntoView({block:"start",behavior:"instant"}));
  }
}

async function setupCommercialLicenses(key, family) {
  const checkout = $("#checkout");
  const styles = family.previewStyles || family.styles;
  const hasVariable = family.profiles.some(profile => profile.axes.length);
  checkout.hidden = false;
  checkout.innerHTML = `<div class="p-card xfvn-license-panel">
    <h2>Commercial Licenses</h2>
    <p class="xfvn-license-intro">Explore font packages and license types.</p>
    <div class="xfvn-license-grid">
      <div>
        <h3><span>1</span><label for="xfvn-license-package">Choose your font package</label></h3>
        <select id="xfvn-license-package" disabled><option>Loading font packages…</option></select>
        <h3><span>2</span>Choose Licenses and Usage</h3>
        <div class="xfvn-license-types"></div>
      </div>
      <div class="xfvn-license-summary">
        <div><output aria-label="Subtotal"></output><p>Subtotal in USD</p></div>
        <button type="button" disabled>Add to cart <span aria-hidden="true">→</span></button>
      </div>
    </div></div>
    <div class="p-card xfvn-license-help"><p><strong>Need help choosing a license?</strong></p>
      <a class="button button--secondary-outline" href="mailto:${contactEmail}">Contact us</a></div>`;
  const packageSelect = checkout.querySelector("#xfvn-license-package");
  const rows = checkout.querySelector(".xfvn-license-types");
  const subtotal = checkout.querySelector("output");
  const dollars = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const exact = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD"});
  const money = cents => (cents % 100 ? exact : dollars).format(cents / 100);
  subtotal.textContent = "—";
  const listing = await fetch("/license-prices.json").then(response => {
    if (!response.ok) return null;
    return response.json();
  }).then(data => {
    const familyData = data?.families?.[key];
    if (!familyData) return null;
    return {
      source: familyData.source,
      packages: familyData.packages.map(([name, rate]) => ({name, licenses: data.rates[rate]})),
    };
  }).catch(() => null);
  const packages = listing?.packages?.length ? listing.packages : [{
    name: "Full Family (" + styles.length + " " + (styles.length === 1 ? "Style" : "Styles") +
      (hasVariable ? " with Variable Cut" : "") + ")",
    ...(key === "altera-text" ? {licenses: {Print: [["1 workstation", 26000]]}} : {}),
  }];
  packageSelect.replaceChildren(...packages.map((entry, index) => new Option(entry.name, String(index))));
  packageSelect.disabled = packages.length < 2;
  if (listing?.source) {
    const reference = document.createElement("a");
    reference.className = "xfvn-license-reference";
    reference.href = "https://pangrampangram.com/products/" + encodeURIComponent(listing.source);
    reference.textContent = "Pangram reference pricing";
    subtotal.parentElement.append(reference);
  }
  const controls = [];
  const updateSubtotal = () => {
    const selected = controls.filter(control => control.checkbox.checked && control.usage.value !== "");
    subtotal.textContent = selected.length
      ? money(selected.reduce((sum, control) => sum + Number(control.usage.value), 0)) : "—";
  };
  for (const type of ["Print", "Web", "App", "Social Media", "Broadcast", "Logo"]) {
    const row = document.createElement("div");
    row.className = "xfvn-license-row";
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    label.append(checkbox, " " + type + " License");
    const usage = document.createElement("select");
    usage.setAttribute("aria-label", type + " license usage");
    checkbox.addEventListener("change", () => {
      usage.disabled = !checkbox.checked;
      if (checkbox.checked && !usage.value) usage.selectedIndex = 1;
      if (!checkbox.checked) usage.selectedIndex = 0;
      updateSubtotal();
    });
    usage.addEventListener("change", updateSubtotal);
    controls.push({type, checkbox, usage});
    row.append(label, usage);
    rows.append(row);
  }
  const showPackage = () => {
    const entry = packages[Number(packageSelect.value)];
    for (const {type, checkbox, usage} of controls) {
      const tiers = entry.licenses?.[type] || [];
      checkbox.disabled = tiers.length === 0;
      checkbox.checked = type === "Print" && tiers.length > 0;
      usage.replaceChildren(new Option(tiers.length ? "Not Selected" : "Pricing unavailable", ""),
        ...tiers.map(([label, cents]) => new Option(label + " +" + money(cents), String(cents))));
      usage.disabled = !checkbox.checked;
      if (checkbox.checked) usage.selectedIndex = 1;
    }
    updateSubtotal();
  };
  packageSelect.addEventListener("change", showPackage);
  showPackage();
}

function setupHeader(families) {
  const dialog = $(".xfvn-header-dialog");
  const title = $("#xfvn-header-dialog-title");
  const content = $("#xfvn-header-dialog-content");
  const familyHeader = document.body.dataset.view === "family" && $(".page-header");
  if (familyHeader) {
    const header = $(".xfvn-library-header");
    const brand = header.querySelector(".xfvn-header-brand");
    const wordmark = document.createElement("span");
    wordmark.className = "xfvn-header-wordmark";
    wordmark.textContent = "Xưởng Font";
    brand.querySelector("a")?.append(wordmark);
    const catalog = document.createElement("nav");
    catalog.className = "xfvn-header-primary xfvn-header-catalog";
    catalog.setAttribute("aria-label", "Navigation");
    catalog.innerHTML = '<a href="/">All fonts</a><button type="button" class="link" data-header-section="Font starter pack">Font starter pack</button><a href="/font-in-use">Font in use</a><button type="button" class="link" data-header-section="Academy">Academy</button><button type="button" class="link" data-header-section="Support">Support</button>';
    header.querySelector(".xfvn-header-primary").after(catalog);
    const setHeader = () => {
      header.classList.toggle("xfvn-header-at-top", familyHeader.getBoundingClientRect().bottom > header.offsetHeight);
    };
    new IntersectionObserver(setHeader, {rootMargin: "-57px 0px 0px"}).observe(familyHeader);
    setHeader();
  }
  const purchase = [...document.querySelectorAll(".page-header button[disabled]")]
    .find(button => button.textContent.trim() === "Buy Now");
  if (purchase) {
    const stickyPurchase = purchase.cloneNode(true);
    stickyPurchase.classList.remove("button--large");
    stickyPurchase.classList.add("button--small", "xfvn-sticky-buy");
    $(".xfvn-header-actions")?.append(stickyPurchase);
  }
  function openSection(section) {
    title.textContent = section;
    content.replaceChildren();
    if (section === "Menu") {
      const fromCatalog = $(".xfvn-header-at-top .xfvn-header-catalog");
      const nav = (fromCatalog || $(".xfvn-header-primary")).cloneNode(true);
      nav.classList.remove("xfvn-header-primary", "xfvn-header-catalog");
      if (document.body.dataset.view === "family" && !fromCatalog) {
        const all = document.createElement("a");
        all.href = "/";
        all.textContent = "All fonts";
        nav.prepend(all);
      }
      nav.addEventListener("click", event => {
        if (event.target.closest("a")) dialog.close();
      });
      content.append(nav);
    } else if (section === "Search") {
      const search = document.createElement("input");
      search.type = "search";
      search.placeholder = "Find a font family";
      search.setAttribute("aria-label", "Find a font family");
      const list = document.createElement("nav");
      function showResults() {
        const query = search.value.trim().toLocaleLowerCase();
        list.replaceChildren();
        for (const [key, family] of Object.entries(families).filter(([, font]) =>
          (font.name + " " + font.sortName).toLocaleLowerCase().includes(query)).slice(0, 12)) {
          const link = document.createElement("a");
          link.href = "/fonts/" + key;
          link.textContent = family.name;
          list.append(link);
        }
        if (!list.children.length) list.textContent = "No matching families.";
      }
      search.addEventListener("input", showResults);
      content.append(search, list);
      showResults();
      if (!dialog.open) dialog.showModal();
      search.focus();
      return;
    } else if (section === "Support") {
      const email = document.createElement("a");
      email.href = "mailto:" + contactEmail;
      email.textContent = contactEmail;
      const facebook = document.createElement("a");
      facebook.href = facebookUrl;
      facebook.textContent = "Facebook · Xưởng Font";
      content.append(email, facebook);
    } else {
      const panel = document.querySelector("template[data-header-panel='" + section + "']");
      if (panel) content.append(panel.content.cloneNode(true));
    }
    if (!dialog.open) dialog.showModal();
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-header-section]");
    if (button) openSection(button.dataset.headerSection);
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  for (const link of document.querySelectorAll("[data-project-image]")) {
    link.addEventListener("click", event => {
      event.preventDefault();
      title.textContent = link.querySelector("h3").textContent;
      const photo = document.createElement("img");
      photo.src = link.dataset.projectImage;
      photo.alt = title.textContent;
      content.replaceChildren(photo, link.querySelector("p").cloneNode(true));
      dialog.showModal();
    });
  }
  const projectFont = $("#project-font");
  const projectCategory = $("#project-category");
  if (projectFont) {
    const cards = [...document.querySelectorAll("[data-project-tags]")];
    const filter = () => {
      const selected = [projectFont.value, projectCategory.value].filter(Boolean);
      for (const card of cards) {
        const tags = JSON.parse(card.dataset.projectTags);
        card.hidden = !selected.every(tag => tags.includes(tag));
      }
      $("#project-count").textContent = cards.filter(card => !card.hidden).length + " projects";
    };
    projectFont.addEventListener("change", filter);
    projectCategory.addEventListener("change", filter);
  }
}

try {
  const response = await fetch("/family-pages.json");
  if (!response.ok) throw Error("HTTP " + response.status);
  const families = await response.json();
  const family = $("[data-family-key]");
  const layouts = await fetch("/product-layouts.json").then(result => result.ok ? result.json() : {}).catch(() => ({}));
  setupFooter(families, layouts.catalog);
  setupHeader(families);
  if (family) {
    const key = family.dataset.familyKey;
    const slot = key.charCodeAt(0) % 8;
    const sourceLayouts = layouts[key] ? {} : await fetch("/family-layouts-" + slot + ".json")
      .then(result => result.ok ? result.json() : {}).catch(() => ({}));
    setupFamilyNavigation(family.dataset.familyKey, families, layouts.collections || {});
    setupFamilyDetails(family.dataset.familyKey, families);
    const layout = layouts[key] || sourceLayouts[key];
    const featureModes = layout?.features.length ? await fetch("/feature-modes.json")
      .then(result => result.ok ? result.json() : {}).catch(() => ({})) : {};
    arrangeFamily(key, families, layout, featureModes[key]);
    const cover = $(".product-top-image");
    if (cover?.querySelector('video, img[src*="/preview_images/"]')) {
      const motion = await fetch("/cover-motion.json")
        .then(result => result.ok ? result.json() : {}).catch(() => ({}));
      setupProductCover(cover, motion[key]);
    }
    keepSamplerLinkAligned();
  }
  observeSpecimens(families);
  if (family) setupFamily(family.dataset.familyKey, families[family.dataset.familyKey]);
  else if ($("#library-products")) renderHome(families);
} catch {
  const status = $("#sample-status");
  if (status) status.textContent = "Could not load the specimen. Reload the page.";
}
