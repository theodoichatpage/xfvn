const $ = (id) => document.getElementById(id);
const query = $("library-search");
const list = $("pack-list");
const familyChoice = $("family-choice");
const styleChoice = $("style-choice");
const specimen = $("sample");
const status = $("status");
const download = $("pack-download");
let library = [];
let pack;
let family;
let request;
let currentFace;

const normalize = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
const displaySize = (bytes) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(bytes / 1e6) + " MB";

function downloadLink(a, item) {
  a.href = item.url;
  a.download = item.filename;
  a.hidden = false;
  a.setAttribute("aria-label", "Tải ZIP " + item.name);
}

function renderDirectory() {
  const needle = normalize(query.value.trim());
  const filtered = library.filter((item) => normalize([item.name, ...item.families.map((f) => f.name)].join(" ")).includes(needle));
  const rows = filtered.map((item) => {
    const li = document.createElement("li");
    li.className = "product-styles__item p-card pack-row";
    const select = document.createElement("a");
    select.href = "#" + item.id;
    select.textContent = item.name;
    if (item === pack) select.setAttribute("aria-current", "true");
    select.addEventListener("click", () => {
      if (item === pack) $("tester").scrollIntoView({ block: "start" });
      else if (matchMedia("(max-width: 820px)").matches) requestAnimationFrame(() => $("tester").scrollIntoView({ block: "start" }));
    });
    const zip = document.createElement("a");
    zip.className = "button button--small button--secondary-outline";
    zip.textContent = "ZIP";
    downloadLink(zip, item);
    li.append(select, zip);
    return li;
  });
  list.replaceChildren(...rows);
  $("search-count").value = filtered.length + " / " + library.length + " gói";
}

function selectPack() {
  const chosen = library.find((item) => item.id === location.hash.slice(1)) ?? library[0];
  if (!chosen || pack === chosen) return;
  pack = chosen;
  $("pack-name").textContent = pack.name;
  const styles = pack.families.reduce((count, item) => count + item.styles.length, 0);
  $("pack-info").textContent = pack.families.length + " family · " + styles + " kiểu · ZIP " + displaySize(pack.size);
  downloadLink(download, pack);
  familyChoice.replaceChildren(...pack.families.map((item, index) => new Option(item.name, index)));
  familyChoice.disabled = pack.families.length < 2;
  selectFamily();
  renderDirectory();
}

function selectFamily() {
  family = pack.families[Number(familyChoice.value)];
  styleChoice.replaceChildren(...family.styles.map((item, index) => new Option(item.name, index)));
  const normal = family.styles.findIndex((item) => /^(regular|book|normal)$/i.test(item.name));
  if (normal >= 0) styleChoice.selectedIndex = normal;
  styleChoice.disabled = family.styles.length < 2;
  void loadStyle();
}

async function readFont(item, face, signal) {
  const end = face.offset + face.length - 1;
  const response = await fetch(item.url, {
    headers: { Range: "bytes=" + face.offset + "-" + end }, signal,
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  const result = await response.blob();
  const packed = response.status === 206 ? result : result.slice(face.offset, end + 1);
  if (packed.size !== face.length) throw Error("Thiếu dữ liệu font");
  if (face.method === 0) return packed.arrayBuffer();
  if (face.method !== 8 || !globalThis.DecompressionStream) throw Error("Định dạng nén chưa được hỗ trợ");
  const stream = packed.stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const bytes = await new Response(stream).arrayBuffer();
  if (bytes.byteLength !== face.size) throw Error("Dữ liệu font không khớp");
  return bytes;
}

async function loadStyle() {
  request?.abort();
  const active = new AbortController();
  request = active;
  const selectedPack = pack;
  const face = family.styles[Number(styleChoice.value)];
  const label = family.name + " · " + face.name;
  status.textContent = "Đang tải " + label + "…";
  try {
    const bytes = await readFont(selectedPack, face, active.signal);
    const loaded = await new FontFace("XFVN-" + face.id, bytes).load();
    if (active.signal.aborted) return;
    document.fonts.add(loaded);
    specimen.style.fontFamily = '"' + loaded.family + '", Georgia, serif';
    if (currentFace) document.fonts.delete(currentFace);
    currentFace = loaded;
    status.textContent = label;
  } catch (error) {
    if (active.signal.aborted) return;
    if (currentFace) document.fonts.delete(currentFace);
    currentFace = undefined;
    specimen.style.fontFamily = "";
    status.textContent = "Chưa hiển thị được kiểu này. Bạn vẫn có thể tải gói ZIP.";
  }
}

query.addEventListener("input", renderDirectory);
familyChoice.addEventListener("change", selectFamily);
styleChoice.addEventListener("change", loadStyle);
window.addEventListener("hashchange", selectPack);
$("specimen-size").addEventListener("input", (event) => {
  specimen.style.fontSize = event.target.value + "px";
  $("size-value").value = event.target.value + " px";
});
if (matchMedia("(max-width: 480px)").matches) {
  $("specimen-size").value = 48;
  $("specimen-size").dispatchEvent(new Event("input"));
}
try {
  const response = await fetch("/trial-library.json");
  if (!response.ok) throw Error("HTTP " + response.status);
  library = await response.json();
  selectPack();
} catch {
  status.textContent = "Chưa tải được danh mục. Hãy thử tải lại trang.";
}
