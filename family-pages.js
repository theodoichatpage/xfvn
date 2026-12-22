const $ = (selector) => document.querySelector(selector);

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

async function loadFace(family, face, signal) {
  return new FontFace("XFVN-" + face.id, await readMember(family.url, face, signal)).load();
}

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

function renderHome(families) {
  const observer = new IntersectionObserver((entries) => {
    for (const {isIntersecting, target} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      const family = families[target.dataset.cardFont];
      const preferred = target.dataset.previewWeight;
      const face = (preferred && family.styles.find((style) => style.name.toLowerCase() === preferred))
        || family.styles[family.trial[0].index];
      loadFace(family, face).then((font) => {
        document.fonts.add(font);
        target.style.setProperty("--rendered-font-family", '"' + font.family + '"');
      }).catch(() => {}).finally(() => target.classList.add("p-custom-font--isLoaded"));
    }
  }, {rootMargin: "180px"});
  document.querySelectorAll("[data-card-font]").forEach((card) => observer.observe(card));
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
  const banner = $("[data-banner-parallax]");
  if (banner && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let queued = false;
    function frame() {
      const box = banner.parentElement.getBoundingClientRect();
      const position = (innerHeight - box.top) / (innerHeight + box.height);
      banner.style.setProperty("--parallax-progress", Math.max(0, Math.min(1, position)));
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

function setupFamily(key, family) {
  const selector = $("#style-choice");
  const sample = $("#family-sample");
  const specimen = $("#family-specimens");
  const status = $("#sample-status");
  const trialStatus = $("#trial-status");
  const trial = $("#trial-download");
  let controller, active;
  async function render() {
    controller?.abort();
    const request = new AbortController();
    controller = request;
    const face = family.styles[Number(selector.value)];
    status.textContent = "Đang tải " + face.name + "…";
    try {
      const font = await loadFace(family, face, request.signal);
      if (request.signal.aborted) return;
      document.fonts.add(font);
      if (active) document.fonts.delete(active);
      active = font;
      const cssFamily = '"' + font.family + '", Georgia, serif';
      sample.style.fontFamily = cssFamily;
      specimen.style.fontFamily = cssFamily;
      specimen.style.setProperty("--rendered-font-family", '"' + font.family + '"');
      $("#family-title").style.fontFamily = cssFamily;
      status.textContent = face.name;
    } catch {
      if (!request.signal.aborted) status.textContent = "Chưa mở được kiểu chữ này.";
    }
  }
  selector.value = String(family.trial[0].index);
  selector.addEventListener("change", render);
  for (const [id, apply] of [
    ["size", (value) => { sample.style.fontSize = value + "px"; }],
    ["leading", (value) => { sample.style.lineHeight = value / 10; }],
    ["spacing", (value) => { sample.style.letterSpacing = value / 1000 + "em"; }],
  ]) {
    const slider = $("#sample-" + id);
    const field = $("#" + id + "-output");
    if (id === "size" && matchMedia("(max-width: 640px)").matches) slider.value = field.value = 46;
    const update = (input) => {
      const value = Math.max(Number(slider.min), Math.min(Number(slider.max), Number(input.value)));
      slider.value = field.value = value;
      apply(value);
    };
    slider.addEventListener("input", () => update(slider));
    field.addEventListener("change", () => update(field));
  }
  trial.addEventListener("click", async () => {
    trial.disabled = true;
    trialStatus.textContent = "Đang chuẩn bị file mẫu…";
    try {
      const entries = family.trial.map(({index, ...entry}) => ({...family.styles[index], ...entry}));
      const unique = [...new Map([...family.documents, ...entries].map((entry) => [entry.name, entry])).values()];
      const files = await Promise.all(unique.map(async (entry) => ({
        name: entry.name, crc: entry.crc, data: await readMember(family.url, entry),
      })));
      downloadZip(storedZip(files), key + "-free-to-try.zip");
      trialStatus.textContent = "Đã chuẩn bị " + entries.length + " file mẫu.";
    } catch {
      trialStatus.textContent = "Chưa tải được file mẫu. Vui lòng thử lại.";
    } finally {
      trial.disabled = false;
    }
  });
  void render();
}

try {
  const response = await fetch("/family-pages.json");
  if (!response.ok) throw Error("HTTP " + response.status);
  const families = await response.json();
  const family = $("[data-family-key]");
  if (!family) renderHome(families);
  else setupFamily(family.dataset.familyKey, families[family.dataset.familyKey]);
} catch {
  const status = $("#sample-status");
  if (status) status.textContent = "Chưa mở được mẫu chữ. Vui lòng tải lại trang.";
}
