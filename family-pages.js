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
      const face = family.styles[family.trial[0].index];
      loadFace(family, face).then((font) => {
        document.fonts.add(font);
        target.style.setProperty("--rendered-font-family", '"' + font.family + '"');
      }).catch(() => {});
    }
  }, {rootMargin: "180px"});
  document.querySelectorAll("[data-card-font]").forEach((card) => observer.observe(card));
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
  $("#sample-size").addEventListener("input", (event) => {
    sample.style.fontSize = event.target.value + "px";
    $("#size-output").value = event.target.value + " px";
  });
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
