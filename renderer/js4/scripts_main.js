
(() => {

// Category: main.js lọc A/B/C/D tương ứng iwha/iwhb/iwhc/iwhd.
let categoryLoadSequence = 0;
let categorySelectedValue = '';

async function loadInspectionCategories(rmType, selectedValue = '', inferCategory = true) {
  const select = document.getElementById('category-select');
  if (!select) return;
  const sequence = ++categoryLoadSequence;
  const type = String(rmType || '').trim().toUpperCase();
  categorySelectedValue = String(selectedValue ?? '');
  const wantedValue = categorySelectedValue;
  // Giữ mã đã lưu kể cả khi truy vấn danh mục gặp lỗi.
  select.replaceChildren(new Option('--', ''));
  if (wantedValue) {
    select.add(new Option(wantedValue, wantedValue));
    select.value = wantedValue;
  }
  if (!['A', 'B', 'C', 'D'].includes(type)) {
    select.disabled = false;
    return;
  }
  select.disabled = true;
  select.setAttribute('aria-busy', 'true');
  try {
    if (!window.kbAPI?.getInspectionCategories) {
      throw new Error('Thiếu kbAPI.getInspectionCategories trong preload.js');
    }
    const lang = document.getElementById('lang-select')?.value
      || localStorage.getItem('app_lang') || 'en';
    const rows = await window.kbAPI.getInspectionCategories({ rmType: type, lang });
    if (sequence !== categoryLoadSequence) return;
    if (!Array.isArray(rows)) throw new Error('Dữ liệu category không hợp lệ');
    select.replaceChildren(new Option('--', ''));
    rows.forEach(row => {
      if (row?.value == null || String(row.value).trim() === '') return;
      const option = new Option(row.label || String(row.value), String(row.value));
      // Keep the English label for matching even when the visible label is Vietnamese.
      option.dataset.labelEn = row.labelEn || (/^en(?:-|$)/i.test(lang) ? row.label : '') || '';
      select.add(option);
    });
    if (wantedValue && !Array.from(select.options).some(o => o.value === wantedValue)) {
      select.add(new Option(wantedValue, wantedValue));
    }
    select.value = wantedValue;
    if (inferCategory) autoSelectInspectionCategory();
  } catch (error) {
    if (sequence !== categoryLoadSequence) return;
    console.error('[Category]', error);
    toastError('Không tải được danh mục Category: ' + error.message);
  } finally {
    if (sequence === categoryLoadSequence) {
      select.disabled = false;
      select.removeAttribute('aria-busy');
    }
  }
}

function normalizeCategoryMatchText(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function autoSelectInspectionCategory(materialEnglishName) {
  const select = document.getElementById('category-select');
  const materialName = materialEnglishName ?? document.getElementById('RI_mat_ename')?.value ?? '';
  // Keep a saved or manually selected category unchanged.
  if (!select || select.value || !materialName.trim()) return '';

  const materialTokens = new Set(normalizeCategoryMatchText(materialName).split(/\s+/).filter(Boolean));

  // Business rule: SOFTEE materials map to Suede.
  if (materialTokens.has('SOFTEE')) {
    const suedeOption = Array.from(select.options).find(option => {
      if (!option.value) return false;
      const searchable = normalizeCategoryMatchText(`${option.dataset.labelEn || ''} ${option.value}`);
      return searchable.split(/\s+/).includes('SUEDE');
    });
    if (suedeOption) {
      select.value = suedeOption.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return suedeOption.value;
    }
  }

  const ignoredWords = new Set(['A', 'AN', 'THE', 'FOR', 'OF', 'AND', 'MATERIAL', 'MATERIALS', 'ETC']);
  let bestOption = null;
  let bestScore = 0;
  for (const option of select.options) {
    if (!option.value) continue;
    const englishLabel = option.dataset.labelEn ||
      option.value.replace(/^IWH[A-D]?_/i, '').replace(/_/g, ' ');
    const categoryTokens = normalizeCategoryMatchText(englishLabel)
      .split(/\s+/).filter(token => token && !ignoredWords.has(token));
    if (!categoryTokens.length) continue;
    const matchedCount = categoryTokens.filter(token => materialTokens.has(token)).length;
    if (!matchedCount) continue;
    const score = matchedCount / categoryTokens.length + (matchedCount === categoryTokens.length ? 0.35 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestOption = option;
    }
  }
  if (bestOption && bestScore >= 0.45) {
    select.value = bestOption.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return bestOption.value;
  }
  return '';
}

function initInspectionCategoryDropdown() {
  const typeInput = document.getElementById('rm-type-field');
  const select = document.getElementById('category-select');
  if (!typeInput || !select || select.dataset.categoryBound === '1') return;
  select.dataset.categoryBound = '1';
  select.addEventListener('change', () => { categorySelectedValue = select.value; });
  typeInput.addEventListener('change', () => {
    void loadInspectionCategories(typeInput.value, '');
  });
  document.getElementById('lang-select')?.addEventListener('change', () => {
    void loadInspectionCategories(typeInput.value, categorySelectedValue);
  });
  return loadInspectionCategories(typeInput.value, select.value);
}



   const FACTORY_NAME = {
  GL1: 'LianYing',
  GL2: 'LianShun 1',
  GL3: 'LianShun 2',
  GL4: 'KHRU'
};

const REJECT_REASON_KEYS = [
  "defect_reason.defective_material",
  "defect_reason.color_fading",
  "defect_reason.uneven_color",
  "defect_reason.dirty",
  "defect_reason.torn",
  "defect_reason.deformed",
  "defect_reason.logo_defect",
  "defect_reason.gauge_check",
  "defect_reason.mismatched_pair"
];


function getSelectedRejectReasonKeys() {
  const hidden = document.getElementById(
    "RI_rejectgrading_reason"
  );

  if (!hidden) return [];

  return String(hidden.value || "")
    .split(",")
    .map(x => x.trim())
    .filter(Boolean);
}


function setSelectedRejectReasonKeys(keys) {
  const hidden = document.getElementById(
    "RI_rejectgrading_reason"
  );

  if (!hidden) return;

  hidden.value = [...new Set(keys)].join(",");

  renderRejectReasonDisplay();
}


function renderRejectReasonDisplay() {
  const display = document.getElementById(
    "RI_rejectgrading_reason_display"
  );

  if (!display) return;

  const keys = getSelectedRejectReasonKeys();

  display.value = keys
    .map(key => window.i18n?.t(key) || key)
    .join("; ");

  display.placeholder =
    window.i18n?.t(
      "defect_reason.placeholder"
    ) || "Select defect";
}


function renderRejectReasonModal() {
  const list = document.getElementById(
    "reject-reason-list"
  );

  if (!list) return;

  const selected = new Set(
    getSelectedRejectReasonKeys()
  );

  list.innerHTML = "";

  REJECT_REASON_KEYS.forEach(key => {

    const label = document.createElement("label");

    label.className =
      "flex items-center gap-3 px-4 py-3 " +
      "rounded-xl border border-slate-200 " +
      "bg-white hover:bg-sky-50 " +
      "hover:border-sky-300 cursor-pointer";


    const checkbox =
      document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.className =
      "reject-reason-checkbox w-5 h-5";

    checkbox.value = key;
    checkbox.checked = selected.has(key);


    const text =
      document.createElement("span");

    text.className =
      "text-sm font-medium text-slate-700";

    text.textContent =
      window.i18n?.t(key) || key;


    label.appendChild(checkbox);
    label.appendChild(text);

    list.appendChild(label);
  });
}


function openRejectReasonModal() {
  const modal = document.getElementById(
    "reject-reason-modal"
  );

  if (!modal) return;

  renderRejectReasonModal();

  modal.classList.remove("hidden");
  modal.classList.add("flex");
}


function closeRejectReasonModal() {
  const modal = document.getElementById(
    "reject-reason-modal"
  );

  if (!modal) return;

  modal.classList.add("hidden");
  modal.classList.remove("flex");
}


function applyRejectReasonSelection() {
  const checked = Array.from(
    document.querySelectorAll(
      "#reject-reason-list " +
      ".reject-reason-checkbox:checked"
    )
  );

  const keys = checked.map(
    checkbox => checkbox.value
  );

  setSelectedRejectReasonKeys(keys);

  closeRejectReasonModal();
}


function clearRejectReasonSelection() {
  document
    .querySelectorAll(
      "#reject-reason-list " +
      ".reject-reason-checkbox"
    )
    .forEach(checkbox => {
      checkbox.checked = false;
    });
}


function bindRejectReasonUI() {
  if (window.__REJECT_REASON_INIT__) return;

  window.__REJECT_REASON_INIT__ = true;


  document
    .getElementById(
      "RI_rejectgrading_reason_display"
    )
    ?.addEventListener(
      "click",
      openRejectReasonModal
    );


  document
    .getElementById(
      "btn-apply-reject-reason"
    )
    ?.addEventListener(
      "click",
      applyRejectReasonSelection
    );


  document
    .getElementById(
      "btn-clear-reject-reason"
    )
    ?.addEventListener(
      "click",
      clearRejectReasonSelection
    );


  document
    .getElementById(
      "btn-close-reject-reason"
    )
    ?.addEventListener(
      "click",
      closeRejectReasonModal
    );


  document
    .getElementById(
      "btn-cancel-reject-reason"
    )
    ?.addEventListener(
      "click",
      closeRejectReasonModal
    );


  document
    .getElementById(
      "reject-reason-modal"
    )
    ?.addEventListener(
      "click",
      e => {
        if (
          e.target.id ===
          "reject-reason-modal"
        ) {
          closeRejectReasonModal();
        }
      }
    );


  renderRejectReasonDisplay();
}

function getApiBaseUrlByFactory(factory) {
  const baseUrlMap = {
    GL1: "https://10.30.80.2:8088",
    GL2: "https://10.30.80.2:8088",
    GL3: "https://10.30.201.202:8088",
    GL4: "https://10.50.5.1:8088"
  };

  const baseUrl = baseUrlMap[factory];

  if (!baseUrl) {
    throw new Error(
      `Chưa cấu hình API cho factory: ${factory}`
    );
  }

  return baseUrl.replace(/\/+$/, "");
}

async function buildInspectionImageUrl(pathImg) {
  const value = String(pathImg || "").trim();

  if (!value) {
    return "";
  }

  // Nếu database cũ đã lưu URL đầy đủ thì dùng luôn
  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  const ctx = await window.kbAPI.getAppContext();
  const factory = String(ctx?.factory || "").trim();

  if (!factory) {
    throw new Error("Không xác định được factory hiện tại.");
  }

  const apiBaseUrl =
    getApiBaseUrlByFactory(factory);

  const normalizedPath =
    value.startsWith("/")
      ? value
      : `/${value}`;

  return `${apiBaseUrl}${normalizedPath}`;
}

async function renderInspectionImage(pathImg) {
  const pathInput =
    document.getElementById("path_img");

  const preview =
    document.getElementById("preview-image");

  const savedWrap =
    document.getElementById("saved-image-wrap");

  const savedPath =
    String(pathImg || "").trim();

  if (pathInput) {
    pathInput.value = savedPath;
  }

  if (!savedPath) {
    if (preview) {
      preview.removeAttribute("src");
      preview.style.display = "none";
    }

    if (savedWrap) {
      savedWrap.style.display = "none";
    }

    return;
  }

  try {
    if (
      !window.kbAPI?.loadInspectionImage
    ) {
      throw new Error(
        "kbAPI.loadInspectionImage chưa được expose trong preload.js"
      );
    }

    const result =
      await window.kbAPI.loadInspectionImage({
        path_img: savedPath
      });

    console.log(
      "[IMAGE] Load result:",
      result
    );

    if (!result?.success) {
      throw new Error(
        result?.message ||
        "Không tải được ảnh."
      );
    }

    if (!result?.data_url) {
      throw new Error(
        "Main process không trả data_url."
      );
    }

    if (preview) {
      preview.onload = () => {
        console.log(
          "[IMAGE] Hiển thị ảnh thành công:",
          savedPath
        );
      };

      preview.onerror = event => {
        console.error(
          "[IMAGE] Không render được data URL:",
          event
        );

        preview.removeAttribute("src");
        preview.style.display = "none";

        if (savedWrap) {
          savedWrap.style.display = "none";
        }
      };

      preview.src = result.data_url;
      preview.style.display = "block";
    }

    if (savedWrap) {
      savedWrap.style.display =
        "inline-block";
    }
  } catch (error) {
    console.error(
      "[IMAGE] renderInspectionImage error:",
      error
    );

    if (preview) {
      preview.removeAttribute("src");
      preview.style.display = "none";
    }

    if (savedWrap) {
      savedWrap.style.display = "none";
    }
  }
}


function formatReleaseNotes(notes){
  if(!notes) return "<em>No release notes</em>";

  // electron-updater có thể trả array
  if(Array.isArray(notes)){
    return notes.map(n=>`<div>• ${n.note}</div>`).join("");
  }

  // string markdown thường
  return String(notes)
    .replace(/\r?\n/g, "<br>")
    .replace(/^### (.*)$/gm, "<b>$1</b>")
    .replace(/^- /gm, "• ");
}

function ti(key, params = {}) {
  let s = window.i18n?.t(key) || key;
  Object.keys(params).forEach(k => {
    s = s.replaceAll(`{{${k}}}`, params[k]);
  });
  return s;
}

function fmtYMDSlash(v){
  if(!v) return "";
  const d = new Date(v);
  if(Number.isNaN(d.getTime())) return String(v).split("T")[0]?.replaceAll("-", "/") || "";
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,"0");
  const day = String(d.getDate()).padStart(2,"0");
  return `${y}/${m}/${day}`;
}


async function renderUserFactory() {
  try {
    const ctx = await window.kbAPI.getAppContext(); // { lang, factory }
    const f = ctx?.factory || '';
    const el = document.getElementById('user-factory');
    const el2 = document.getElementById('user-factory2');
    if (!el) return;
    if (!el2) return;
   
    const name = FACTORY_NAME[f] || f || '—';


    el.innerHTML = `<span>Factory ${name}</span>`;
    el2.innerHTML = `<span>${name}</span>`;
  } catch (e) {
    console.error('[renderUserFactory]', e);
  }
}




function lockTC_PO() {
  const tcInput  = document.getElementById('tc-code-input');
  const poInput  = document.getElementById('bill-code-input');
  const poSelect = document.getElementById('bill-code-select');

  [tcInput, poInput].forEach(el => {
    if (!el) return;
    el.readOnly = true;
    el.disabled = true;
    el.classList.add('bg-gray-100','cursor-not-allowed');
  });

  if (poSelect) {
    poSelect.disabled = true;
    poSelect.classList.add('opacity-60','pointer-events-none');
  }
}

let materialData = [];
let lastFetchKey = "";   // ✅ PHẢI CÓ

  if (window.__INSPECTION_MAIN_INIT__) return;
  window.__INSPECTION_MAIN_INIT__ = true;
  // cache serial theo từng phút
let riSerialCache = {
  minute: '',
  serial: 0
};

function pad(n, len = 2) {
  return String(n).padStart(len, '0');
}

function formatNowMinute() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(2);
  const MM = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const HH = pad(d.getHours());
  const mm = pad(d.getMinutes());
  return `${yy}${MM}${dd}${HH}${mm}`; // YYMMDDHHmm
}

function generateRIbillCode() {
  const minute = formatNowMinute();

  // sang phút mới → reset serial
  if (riSerialCache.minute !== minute) {
    riSerialCache.minute = minute;
    riSerialCache.serial = 1;
  } else {
    riSerialCache.serial += 1;
  }

  if (riSerialCache.serial > 99) {
    throw new Error('Đã vượt quá 99 mã trong cùng một phút');
  }

  return `RI${minute}${pad(riSerialCache.serial)}`;
}
function autoUpdateRI() {
  if (DETAIL_MODE) return;

  const riInput = document.getElementById('RI_no');
  if (!riInput ) return; // 🔒 CHỐT

  try {
    riInput.value = generateRIbillCode();
  } catch (e) {
    console.error(e.message);
  }
}

if (window.__RI_AUTO_TIMER__) clearInterval(window.__RI_AUTO_TIMER__);
window.__RI_AUTO_TIMER__ = setInterval(autoUpdateRI, 3000);
  // ========= Helpers =========
window.dragEvent = window.dragEvent || function dragEvent(e) {
  // stub để không crash
  // console.log('dragEvent stub', e?.type);
};
  let DETAIL_MODE = false;


  const $id = (id) => document.getElementById(id);
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function setLoading(on) {
    const loading = $id("modal-loading");
    if (!loading) return;
    loading.classList.toggle("hidden", !on);
  }

  function setVal(root, selector, value) {
  const el = root.querySelector(selector);
  if (el) el.value = value ?? "";
}

  function toastError(msg) {
    // Nếu bạn chưa tích hợp Swal trong Electron thì dùng alert cho chắc
    alert(msg);
  }
const RI_ACTION_BUTTON_IDS = [
  '#btn-history',
  '#btn-qc-tool',
  '#btn-export-excel',
  '#btn-export-deckers'
];

document
  .getElementById('container-qty-display')
  ?.addEventListener('input', function () {
    const hidden = document.getElementById('container-qty');
    if (hidden) hidden.value = this.value;
  });
  // ========= 1) Enter -> next field =========
  function initEnterNextField() {
    const form = $id("item-check-form");
    if (!form) return;

    let backspaceDown = false;
    document.addEventListener("keydown", (e) => { if (e.key === "Backspace") backspaceDown = true; });
    document.addEventListener("keyup", (e) => { if (e.key === "Backspace") backspaceDown = false; });

    const fields = Array.from(form.querySelectorAll("input, select"))
      .filter((el) => {
        if (["hidden", "submit", "button", "reset"].includes(el.type)) return false;
        if (el.readOnly || el.disabled) return false;
        return true;
      });

    fields.forEach((el, idx) => {
      el.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();

        const dir = e.shiftKey ? -1 : 1;
        const next = (idx + dir + fields.length) % fields.length;
        fields[next]?.focus();
        fields[next]?.select?.();
      });
    });
  }

  function renderMaterialGradeTable() {
  const tbody = document.getElementById('grade-tbody');
  if (!tbody) return;

  const coefMap = { A:97, B:93, C:88, D:83, E:78, F:73 };
  const useMap = {
    A: '96~100%',
    B: '91~95%',
    C: '86~90%',
    D: '81~85%',
    E: '76~80%',
    F: '71~75%',
  };
  const labelMap = {
    A: 'A_A1',
    B: 'B_A2',
    C: 'C_B3',
    D: 'D_B4',
    E: 'E_C5',
    F: 'F_D6',
  };

  tbody.innerHTML = Object.keys(coefMap).map(r => `
    <tr class="odd:bg-white even:bg-gray-50 border-b border-gray-200">
      <td class="px-4 py-2 font-medium text-gray-900 text-base">
        ${labelMap[r]}
      </td>
      <td class="px-4 py-2 text-gray-700 text-base" data-row="${r}">
        ${coefMap[r]}%
      </td>
      <td class="px-4 py-2 text-gray-700 text-base">
        ${useMap[r]}
      </td>
      <td class="px-4 py-2 text-base">
        <input
          type="number"
          min="0"
          step="0.01"
          name="RI_${r}_qty"
          data-row="${r}"
          class="qty-input block w-40 h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-right"
          value="0"
        />
      </td>
      <td class="px-4 py-2 text-base">
        <span class="percent-output" data-row="${r}">0%</span>
      </td>
      <td class="px-4 py-2 text-base">
        <span class="weighted-output" data-row="${r}">0</span>
      </td>
    </tr>
  `).join('');
}



function updateTotalsAndPercent() {
  const sumQtyEl = document.getElementById('sum-qty');
  const sumWeightedEl = document.getElementById('sum-weighted');
  const totalShipmentEl = document.getElementById('sum-total-shipment');

  if (!sumQtyEl || !sumWeightedEl) return;

  const rows = ['A','B','C','D','E','F'];
  const coefMap = { A:97, B:93, C:88, D:83, E:78, F:73 };

  let usableSum = 0;
  let weightedSum = 0;

  // 1️⃣ Tính tổng usable (A → F)
  rows.forEach(r => {
    const qty =
      parseFloat(document.querySelector(`input[data-row="${r}"]`)?.value) || 0;
    usableSum += qty;
  });

  sumQtyEl.textContent = usableSum.toFixed(2);

  // 2️⃣ Tính % và weighted cho A → F
  rows.forEach(r => {
    const qty =
      parseFloat(document.querySelector(`input[data-row="${r}"]`)?.value) || 0;

    // % theo usableSum
    const percent = usableSum > 0 ? (qty * 100 / usableSum) : 0;
    const percentEl = document.querySelector(`.percent-output[data-row="${r}"]`);
    if (percentEl) {
      percentEl.textContent = percent.toFixed(2) + '%';
    }

    // weighted
    const weighted = qty * (coefMap[r] / 100);
    const weightedEl = document.querySelector(`.weighted-output[data-row="${r}"]`);
    if (weightedEl) {
      weightedEl.textContent = weighted.toFixed(2);
    }

    weightedSum += weighted;
  });

  sumWeightedEl.textContent = weightedSum.toFixed(2);

  // 3️⃣ Reject (R) – KHÔNG tính %, KHÔNG weighted
  const rQty = Number(
    document.querySelector(`input[name="RI_R_qty"]`)?.value || 0
  );

  // 4️⃣ Total shipment = usable + reject
  if (totalShipmentEl) {
    totalShipmentEl.textContent = (usableSum + rQty).toFixed(2);
  }
}





// quan trọng: expose ra global cho inline handler / chỗ khác gọi được
window.updateTotalsAndPercent = updateTotalsAndPercent;



  // ========= 2) Multi-language label =========

  const LABELS = {
    matname: { zh: "材料名稱", vi: "Tên nguyên liệu", km: "ឈ្មោះសម្ភារះ", en: "Material Name" },
    color:   { zh: "顏色", vi: "Màu sắc", km: "ពណ៌", en: "Color" },
    qty:     { zh: "數量", vi: "Số lượng", km: "ចំនួន", en: "Quantity" },
    vendor:  { zh: "廠商", vi: "Nhà cung cấp", km: "រោងចក្រ", en: "Supplier Name" },
    po:      { zh: "采購訂單", vi: "P.Số đặt mua", km: "លេខប័ណកម្មង", en: "Purchasing No" },
    check:   { zh: "要完成試驗貨才放在合格區", vi: "kiểm tra trước khi nhập kho", km: "ពិនិត្យមុនពេលដាក់ចូលឃ្លាំង", en: "check before warehousing" },
    send:    { zh: "送测日期", vi: "Ngày gửi", km: "កាលបរិច្ឆេទផ្ញើ", en: "Send Date" },
    received:{ zh: "收貨日期", vi: "Ngày nhập", km: "ថ្ងៃខែទទួល", en: "Date Received" },
    month:   { zh: "月份", vi: "tem tháng", km: "ខែផលិត", en: "Production Month" },
    qualified:{ zh: "合格", vi: "Đạt", km: "របស់ល្អ", en: "Qualified" },
    unqualified:{ zh: "不合格", vi: "Không đạt", km: "មិនល្អ", en: "Unqualified" },
    lab:     { zh: "試驗結果", vi: "Kết quả thử nghiệm", km: "លទ្ធិផលតេស្ត", en: "Lab test results" },
    visual:  { zh: "目視結果", vi: "Kết quả kiểm", km: "លទ្ធិផលពិនិត្យ", en: "Visual result" },
    dim:     { zh: "尺寸面積", vi: "Quy cách", km: "កម្រិតទំហំ", en: "Dimensional result" },
    defect:  { zh: "不良&等級", vi: "Lỗi & phân cấp", km: "ចំណាត់ថ្នាក់មិនល្អ", en: "Defect & Grading" },
    pack:    { zh: "包裝", vi: "Đóng gói", km: "វេចខ្ចប់", en: "Packing" },
    checker: { zh: "查驗員", vi: "Chữ ký QC", km: "អ្នកពិនិត្យ", en: "Checker / QC Signature" }
  };

  function updateLabels() {
    const langEl = $id("label-lang");
    if (!langEl) return;

    const lang = langEl.value;
    $$("[data-label]").forEach((el) => {
      const key = el.getAttribute("data-label");
      const pack = LABELS[key];
      if (!pack) return;
const oldMatCode = document.querySelector('[name="RI_mat_oldcode"]')?.value.trim() || '';
      const zh = pack.zh;
      const other = pack[lang] ?? pack.vi;

      if (key === "check") {
        el.innerHTML = `<div><span class="zh">${zh}</span><br><span class="vn">${other}</span></div>`;
        return;
      }
        if (key === "color") {
            // Cập nhật phần màu sắc với giá trị oldMatCode vẫn giữ lại
            const colorLabel = document.getElementById('preview-color-label');
            if (colorLabel) {
                colorLabel.textContent = `${(lang === 'vi' ? 'Màu sắc' : (lang === 'km' ? 'ពណ៌' : '顏色'))}: (${oldMatCode})`;
            }
            return;
        }
      if (key === "matname") {
        el.innerHTML = `<div><span class="zhb">${zh}</span><span class="vnb">${other}</span></div>`;
        return;
      }
    if (key === "po") {
        el.innerHTML = `<div><span class="zhbx">${zh}</span><span class="vnbx">${other}</span></div>`;
        return;
      }
      if (key === "qualified" || key === "unqualified") {
        el.innerHTML = `<div><span class="zh">${zh}</span><span class="vn">${other}</span></div>`;
        return;
      }
        if (key === "defect") {
        el.innerHTML = `<div><span class="zh">${zh}</span><span class="vnbx">${other}</span></div>`;
        return;
      }

      el.innerHTML = `<div><span class="zhbs">${zh}</span><span class="vnbs">${other}</span></div>`;
    });
  }

  function initLabelLang() {
    const langEl = $id("label-lang");
    if (!langEl) return;
    langEl.addEventListener("change", updateLabels);
    updateLabels();
  }

  // ========= 3) Enable/disable buttons =========
function setRIButtonsEnabled(enabled) {
  RI_ACTION_BUTTON_IDS.forEach(id => {
    const btn = document.querySelector(id);
    if (!btn) return;

    btn.disabled = !enabled;
    btn.classList.toggle('opacity-50', !enabled);
    btn.classList.toggle('cursor-not-allowed', !enabled);
    btn.classList.toggle('pointer-events-none', !enabled);
  });
}

function getAqlSampleQty(totalPurchaseQty) {
  const qty = Number(totalPurchaseQty || 0);

  if (qty >= 2 && qty <= 8) return 2;
  if (qty <= 15) return 3;
  if (qty <= 25) return 5;
  if (qty <= 50) return 8;
  if (qty <= 90) return 13;
  if (qty <= 150) return 20;
  if (qty <= 280) return 32;
  if (qty <= 500) return 50;
  if (qty <= 1200) return 80;
  if (qty <= 3200) return 125;
  if (qty <= 10000) return 200;
  if (qty <= 35000) return 315;
  if (qty <= 70000) return 500;
  if (qty <= 120000) return 800;
  if (qty <= 170000) return 1250;
  if (qty <= 250000) return 2000;

  return 2000;
}



function convertDateString(dateString) {
  // Tạo đối tượng Date từ chuỗi ngày
  const date = new Date(dateString);
  
  // Kiểm tra nếu ngày không hợp lệ
  if (isNaN(date)) {
    console.error("Invalid date string");
    return "";
  }
  
  // Lấy năm, tháng và ngày với định dạng "yyyy-MM-dd"
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');  // Tháng từ 0 đến 11, phải cộng thêm 1
  const dd = String(date.getDate()).padStart(2, '0');  // Đảm bảo ngày có 2 chữ số
  
  // Trả về giá trị theo định dạng "yyyy-MM-dd"
  return `${yyyy}-${mm}-${dd}`;
}


function sumSizeRows(rows, sizeKey = "size", qtyKey = "purchase_qty") {
  const map = new Map();

  (rows || []).forEach(row => {
    const size = String(row[sizeKey] || "").trim();
    const qty = Number(row[qtyKey] || 0);

    if (!size || !Number.isFinite(qty)) return;

    map.set(size, (map.get(size) || 0) + qty);
  });

  return Array.from(map.entries())
    .map(([size, qty]) => ({ size, qty }))
    .sort((a, b) => Number(a.size) - Number(b.size));
}

let inspectionDetailLoadSequence = 0;

async function loadInspectionDetail(ri_no) {
  const loadSequence = ++inspectionDetailLoadSequence;
  clearInterval(window.__RI_AUTO_TIMER__);
  DETAIL_MODE = true;
  lockTC_PO();
  setLoading(true);

  try {
    if (!window.kbAPI?.getInspectionDetail) {
      throw new Error("kbAPI.getInspectionDetail chưa được expose trong preload.js");
    }

    const detail = await window.kbAPI.getInspectionDetail(ri_no);
    if (loadSequence !== inspectionDetailLoadSequence) return;

    if (!detail?.inspection) {
      toastError("Không tìm thấy dữ liệu");
      return;
    }

    await renderInspectionImage(
  detail.inspection?.path_img
);
    if (loadSequence !== inspectionDetailLoadSequence) return;

    const savedRmType = detail.inspection.RM_type
      || document.getElementById('rm-type-field')?.value;
    const rmTypeField = document.getElementById('rm-type-field');
    if (rmTypeField) rmTypeField.value = savedRmType || '';
    await loadInspectionCategories(savedRmType, detail.inspection.category ?? '', false);
    if (loadSequence !== inspectionDetailLoadSequence) return;


    // 1) set qty ngoài form trước để summary đọc đúng
    const poQty = Number(detail.inspection?.RM_po_qty ?? 0);
    const contQty = Number(detail.inspection?.RM_container_qty ?? 0);

    const poHidden = document.getElementById("po-purchase-qty");
    const poDisplayQty = document.getElementById("po-purchase-qty-display");
    if (poHidden) poHidden.value = poQty;
    if (poDisplayQty) poDisplayQty.value = poQty;

    const cHidden = document.getElementById("container-qty");
    const cDisplay = document.getElementById("container-qty-display");
    if (cHidden) cHidden.value = contQty;
    if (cDisplay) cDisplay.value = contQty;

    // 2) fill các field chung
    const cbFix = document.querySelector('input[type="checkbox"][name="RI_ischanged"]');
    if (cbFix) {
      cbFix.checked = Number(detail.inspection.RI_ischanged) === 1;
    }

    const riDate = convertDateString(detail?.inspection?.RI_date) || "";
    const riDateInput = document.getElementById("RI_date");
    if (riDateInput) riDateInput.value = riDate;

    Object.keys(detail.inspection).forEach((key) => {
      if (key === "ERP_po_no") return; // xử lý riêng
      const input = document.querySelector(`[name="${key}"]`);
      if (!input) return;

      let val = detail.inspection[key] ?? "";

      if (input.type === "date") {
        input.value = key === "send_date" ? (val || "") : convertDateString(val);
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return;
      }

      if (input.tagName === "SELECT") {
        if (val && !Array.from(input.options).some((opt) => opt.value == val)) {
          const opt = document.createElement("option");
          opt.value = val;
          opt.text = val;
          input.appendChild(opt);
        }
        input.value = val;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return;
      }

      input.value = val;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    renderRejectReasonDisplay();

    // 3) fix tên material
    if (detail.inspection?.RI_mat_fullname) {
      const cn = document.getElementById("mat_fullname");
      if (cn) cn.value = detail.inspection.RI_mat_fullname;
    }

    if (detail.inspection?.RI_mat_oldcode) {
      const oldcode1 = document.getElementById("mat_oldcode");
      if (oldcode1) oldcode1.value = detail.inspection.RI_mat_oldcode;
    }

    if (detail.inspection?.RI_mat_fullename) {
      const en = document.getElementById("mat_fullename");
      if (en) en.value = detail.inspection.RI_mat_fullename;
    }
    autoSelectInspectionCategory(detail.inspection.RI_mat_ename || detail.inspection.RI_mat_fullename || '');

    // 4) rebuild lại list PO
    const poStr = String(detail.inspection?.ERP_po_no || "").trim();
    const poCodes = poStr
      .split(",")
      .map(x => x.trim())
      .filter(Boolean);

    const poWrap = document.getElementById("po-input-list");
    const poSelect = document.getElementById("bill-code-select");
    const poDisplay = document.getElementById("po-selected-display");
    const hiddenPO = document.getElementById("bill-code-hidden");

    if (poWrap) {
      poWrap.innerHTML = "";

      if (!poCodes.length) {
        poWrap.appendChild(createPOInputRow(""));
      } else {
        poCodes.forEach((po) => {
          poWrap.appendChild(createPOInputRow(po));
        });
      }
    }

    if (hiddenPO) {
      hiddenPO.value = poCodes.join(",");
    }

    if (poDisplay) {
      poDisplay.textContent = poCodes.join(", ");
    }

    if (poSelect) {
      poSelect.classList.add("hidden");
    }

    syncMainPOValue();

    // 5) restore manufacturer sau cùng để khỏi bị đè
    const vendSelect = document.getElementById("vend_code_select");
    const vendNameInput = document.getElementById("vend_name_input");

    const vendCode = String(detail.inspection?.RI_vend_code || "").trim();
    const vendName = String(detail.inspection?.RI_vend_name || "").trim();

    if (vendSelect && vendCode) {
      let opt = [...vendSelect.options].find(o => String(o.value) === vendCode);

      if (!opt) {
        opt = document.createElement("option");
        opt.value = vendCode;
        opt.textContent = vendName || vendCode;
        opt.setAttribute("data-vend_name", vendName || "");
        vendSelect.appendChild(opt);
      }

      vendSelect.value = vendCode;
      vendSelect.disabled = true;
    }

    if (vendNameInput) {
      vendNameInput.value = vendName || "";
    }

    // 6) sync sign preview
    const signMap = [
      { key: "RI_manager_sign", imgId: "sign-preview-manager", hiddenId: "sign-field-manager" },
      { key: "RI_storekeeper_sign", imgId: "sign-preview-storekeeper", hiddenId: "sign-field-storekeeper" },
      { key: "RI_inspector_sign", imgId: "sign-preview-inspector", hiddenId: "sign-field-inspector" },
    ];

    signMap.forEach(({ key, imgId, hiddenId }) => {
      const base64 = detail.inspection?.[key];
      const hidden = document.getElementById(hiddenId);
      if (hidden) hidden.value = base64 || "";

      const img = document.getElementById(imgId);
      if (!img) return;

      if (base64 && String(base64).startsWith("data:image")) {
        img.src = base64;
        img.style.display = "block";
      } else {
        img.src = "";
        img.style.display = "none";
      }
    });

    const poStrForSizeRun = String(detail.inspection?.ERP_po_no || "").trim();
const matCode = String(detail.inspection?.RI_mat_code || detail.inspection?.RI_mat_codeone || "").trim();

const purchaseRes = await window.kbAPI.getPurchaseSizeRun({
  po_list: poStrForSizeRun,
  mat_code: matCode
});
if (loadSequence !== inspectionDetailLoadSequence) return;
const rejectSizeRes = await window.kbAPI.getSizeRunByRI({
  ri_no,
  remark: "R"
});
if (loadSequence !== inspectionDetailLoadSequence) return;

    // 7) load size run purchase + inspect
const purchaseRunsRaw =
  Array.isArray(purchaseRes?.sizes)
    ? purchaseRes.sizes
    : [];

const inspectSizesRaw =
  Array.isArray(detail?.sizes)
    ? detail.sizes
    : [];

const rejectSizesRaw =
  Array.isArray(rejectSizeRes?.sizes)
    ? rejectSizeRes.sizes
    : [];

const purchaseRuns =
  sumSizeRows(purchaseRunsRaw, "size", "purchase_qty");

const inspectRuns =
  sumSizeRows(inspectSizesRaw, "size", "qty");

const rejectRuns =
  sumSizeRows(rejectSizesRaw, "size", "qty");

const purchaseMap = new Map(
  purchaseRuns.map(x => [x.size, x.qty])
);

const inspectMap = new Map(
  inspectRuns.map(x => [x.size, x.qty])
);

const rejectMap = new Map(
  rejectRuns.map(x => [x.size, x.qty])
);

const allSizes = [...new Set([
  ...purchaseRuns.map(x => x.size),
  ...inspectRuns.map(x => x.size),
  ...rejectRuns.map(x => x.size)
])].sort((a, b) => Number(a) - Number(b));

const merged = allSizes.map(size => ({
  size,
  purchase_qty: purchaseMap.get(size) || 0,
  inspect_qty: inspectMap.get(size) || 0,
  reject_qty: rejectMap.get(size) || 0
}));

const inspectTotal = merged.reduce(
  (sum, x) => sum + Number(x.inspect_qty || 0),
  0
);

// ==================================================
// RESTORE AQL KHI LOAD DETAIL
// ==================================================

const isAqlChecked =
  Number(detail.inspection?.RI_ischanged ?? 0) === 1;

const totalPurchaseBySize = merged.reduce(
  (sum, row) => sum + Number(row.purchase_qty || 0),
  0
);

let finalSizeRuns = merged;

// Nếu DB RI_ischanged = 1 thì tính lại AQL theo size
if (isAqlChecked) {
  const sampleTotal =
    getAqlSampleQty(totalPurchaseBySize);

  finalSizeRuns =
    allocateAqlQtyBySize(
      merged,
      sampleTotal
    );
}

// State phải lưu bản đã có aql_qty
window.__CURRENT_SIZE_RUNS__ =
  finalSizeRuns;

// Render size run
window.renderSizeRuns?.(
  finalSizeRuns,
  {
    total_purchase: poQty,
    total_inspect: inspectTotal,
    show_aql: isAqlChecked
  }
);
    window.__INSPECTION_DETAIL_CACHE__ = detail;
    setRIButtonsEnabled(true);

    setTimeout(() => {
      updateTotalsAndPercent();
    }, 0);

  } catch (err) {
    if (loadSequence !== inspectionDetailLoadSequence) return;
    console.error(err);
    toastError(err.message || "Load detail failed");
  } finally {
    if (loadSequence === inspectionDetailLoadSequence) setLoading(false);
  }
}


  // expose function nếu bạn cần gọi từ nơi khác
  window.loadInspectionDetail = loadInspectionDetail;




// ===== FORCE PO READONLY VIEW =====
const poInput   = document.getElementById('bill-code-input');
const poSelect  = document.getElementById('bill-code-select');
const poDisplay = document.getElementById('po-selected-display');
const tcInput   = document.getElementById('tc-code-input');


if (poSelect) {
  poSelect.classList.add('hidden');
}

if (poInput) {
  poInput.classList.remove('hidden');
  poInput.readOnly = false;   // ✅ LUÔN CHO GÕ KHI MỚI VÀO
  poInput.disabled = false;
}

renderMaterialGradeTable();    // đảm bảo A–F tồn tại
bindMaterialGradeEvents();     // bind lại input
updateTotalsAndPercent();      // tính lại



let sidebarInspectionData = [];

async function loadSidebarInspections(rmType = 'D') {
  const tbody = document.getElementById('sidebar-inspection-table');
  if (!tbody) return;

  const data = await window.kbAPI.getSidebarInspections(rmType, 500);
  sidebarInspectionData = data || [];

  renderSidebarTable(sidebarInspectionData);
}
  

function renderSidebarTable(data) {
  const tbody = document.getElementById('sidebar-inspection-table');
  
  if (!tbody) return;

  

 if (!data.length) {
    tbody.innerHTML = `
    <tr>
        <td colspan="9" class="sidebar-empty-cell">
            <div class="sidebar-empty">
<svg viewBox="0 0 180 145" width="140"
     xmlns="http://www.w3.org/2000/svg">

    <ellipse cx="90" cy="132" rx="59" ry="7"
             fill="#94a3b8" opacity=".15"/>

    <rect x="39" y="13" width="80" height="106"
          rx="9" fill="#edf4ff"
          stroke="#9bbce5" stroke-width="2"/>

    <rect x="51" y="26" width="54" height="8"
          rx="4" fill="#91b5e0"/>

    <path d="M52 48H104 M52 61H104
             M52 74H91 M52 87H77"
          stroke="#c1d4ec" stroke-width="5"
          stroke-linecap="round"/>

    <circle cx="115" cy="88" r="30"
            fill="#f8fbff"
            stroke="#4285d4" stroke-width="5"/>

    <path d="M137 110L155 128"
          stroke="#4285d4" stroke-width="10"
          stroke-linecap="round"/>

    <!-- Dấu X: Không tìm thấy -->
    <path d="M105 78L125 98 M125 78L105 98"
          stroke="#ef5350" stroke-width="5"
          stroke-linecap="round"/>

    <path d="M22 42v10 M17 47h10
             M144 25v12 M138 31h12"
          stroke="#a8c3e8" stroke-width="2"
          stroke-linecap="round"/>
</svg>
            </div>
        </td>
    </tr>`;
    return;
}

  tbody.innerHTML = data.map(row => {

const poQty = Number(row.RM_po_qty || 0);
const checkedQty = Number(row.total_inspection_qty || 0);

const poQtyText = poQty.toLocaleString('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

const checkedQtyText = checkedQty.toLocaleString('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});
const created = fmtYMDSlash(row.created);
    const riDate  = fmtYMDSlash(row.RI_date);
const po = String(row.ERP_po_no || '').toUpperCase();
const esc = s => String(s).replace(/[&<>"']/g, m => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[m]));
    return `
      <tr class="hover:bg-blue-50 cursor-pointer">
        <td class="px-2 py-1">${created}</td>
        <td class="px-2 py-1 font-medium">${String(row.RI_no || '').toUpperCase()}</td>
<td class="px-2 py-1">
  <div class="po-cell max-w-[140px] truncate cursor-pointer"
       data-fullpo="${esc(po)}">
    ${po}
  </div>
</td>
        <td class="px-2 py-1">${row.RI_vend_name || ''}</td>
        <td class="px-2 py-1">${row.RI_mat_code || ''}</td>
        <td class="px-2 py-1">${riDate}</td>
  <td class="sidebar-poqty-cell">
      <span class="sidebar-qty-pill sidebar-poqty-pill">
        ${poQtyText}
      </span>
    </td>

    <td class="sidebar-checkedqty-cell">
      <span class="sidebar-qty-pill sidebar-checkedqty-pill">
        ${checkedQtyText}
      </span>
    </td>
        <!-- ✅ ACTION: DELETE ICON -->
        <td class="px-2 py-1 text-center">
          <button
            type="button"
            class="btn-delete-row"
            data-del="${row.RI_no}"
            title="Xóa biên bản"
          >
            <svg xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="w-4 h-4">
              <path d="M3 6h18"/>
              <path d="M8 6V4h8v2"/>
              <path d="M6 6l1 14h10l1-14"/>
              <path d="M10 11v6"/>
              <path d="M14 11v6"/>
            </svg>
          </button>
        </td>
      </tr>
    `;
  }).join('');

  // 🔥 bind lại delete event (rất quan trọng)
  tbody.querySelectorAll('button[data-del]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation(); // không trigger click row
      const ri = btn.getAttribute('data-del');
      confirmDelete?.(ri);
    });
  });

  const tip = document.getElementById('po-tooltip');

tbody.querySelectorAll('.po-cell').forEach(el => {
  el.addEventListener('click', (e) => {
    e.stopPropagation();             // khỏi ảnh hưởng row
    if (!tip) return;

    const full = el.getAttribute('data-fullpo') || '';
    if (!full) return;

    // toggle same cell
    if (tip.style.display === 'block' && tip.dataset.owner === full) {
      tip.style.display = 'none';
      tip.dataset.owner = '';
      return;
    }

    tip.textContent = full;
    tip.dataset.owner = full;

    const r = el.getBoundingClientRect();
    tip.style.left = r.left + 'px';
    tip.style.top  = (r.bottom + 6) + 'px';
    tip.style.display = 'block';
  });
});
}



function applySidebarFilter() {
  const f = id => document.getElementById(id)?.value.trim().toLowerCase() || '';

  const filters = {
    created:  f('filter-created'),
    ri:       f('filter-ri-no'),
    po:       f('filter-po'),
    vendor:   f('filter-vendor'),
    material: f('filter-material'),
    date:     f('filter-date'),
  };

  const filtered = sidebarInspectionData.filter(row => {
    return (
      (!filters.created ||
  String(row.created || '').toLowerCase().includes(filters.created)) &&
      (!filters.ri       || row.RI_no?.toLowerCase().includes(filters.ri)) &&
      (!filters.po       || row.ERP_po_no?.toLowerCase().includes(filters.po)) &&
      (!filters.vendor   || row.RI_vend_name?.toLowerCase().includes(filters.vendor)) &&
      (!filters.material || row.RI_mat_code?.toLowerCase().includes(filters.material)) &&
      (!filters.date     || row.RI_date?.includes(filters.date))
    );
  });

  renderSidebarTable(filtered);
}


window.loadSidebarInspections = loadSidebarInspections;

// setting
const modalSetting = document.getElementById('settings-modal');
const btn = document.getElementById('settings-btn');
const close = document.getElementById('settings-close');

if (btn && modalSetting) {
  btn.onclick = async () => {
    modalSetting.classList.remove('hidden');

    // 🔥 LOAD PRINTER LIST TẠI ĐÂY
    await loadPrinterList();
  };
}


if (close && modalSetting) {
  close.onclick = () => modalSetting.classList.add('hidden');
}

// click backdrop để đóng
modalSetting?.addEventListener('click', e => {
  if (e.target === modalSetting) {
    modalSetting.classList.add('hidden');
  }
});
window.confirmDelete = async function (ri_no) {
  const ok = await confirmBox({
    title: ti("confirm.delete.title"),
    message: ti("confirm.delete.message", { ri: ri_no }),
    okText: ti("confirm.delete.ok"),
    cancelText:ti("confirm.delete.cancel"),
    danger: true
  });


  if (!ok) return;

  try {
    await window.kbAPI.deleteInspection(ri_no);

    showToastSuccess('Deleted successfully !');

    // reload sidebar@
    await loadSidebarInspections?.();

  } catch (err) {
    console.error(err);
    showToastError(err?.message || 'Delete failed');
  }
};

window.confirmDeleteRID = async function ({ ri_no, rid_no }) {
  const ok = await confirmBox({
    title: ti("confirm.delete_rid.title"),
    message: ti("confirm.delete_rid.message", { rid: rid_no }),
    okText: ti("confirm.delete_rid.ok"),
    cancelText: ti("confirm.delete_rid.cancel"),
    danger: true
  });

  if (!ok) return;

  try {
    if (!window.kbAPI?.deleteRid) {
      throw new Error('deleteRid API not found');
    }

    const result = await window.kbAPI.deleteRid({
      RI_no: ri_no,
      RID_no: rid_no
    });

    if (!result?.success) {
      throw new Error(result?.message || 'Delete failed');
    }

    showToastSuccess('Deleted successfully!');

    // reload list RID
    await loadRIDList?.(ri_no, false);

  } catch (err) {
    console.error(err);
    showToastError(err?.message || 'Delete failed');
  }
};



const sidebar  = document.getElementById('inspection-sidebar');
const toggleBtn = document.getElementById('sidebar-toggle');
const closeBtn  = document.getElementById('sidebar-close');

function openSidebar(rmType = 'D') {
      if (!sidebar) return; // 👈 CHỐT CHẶN
  // reset filter (nếu có)
  const ids = ['filter-ri-no','filter-po','filter-vendor','filter-material','filter-date','filter-created'];
  ids.forEach(id => document.getElementById(id) && (document.getElementById(id).value = ''));

  // hiện sidebar
  sidebar.classList.remove('-translate-x-full');
  sidebar.classList.add('translate-x-0');

  // load data
  loadSidebarInspections?.(rmType);
}

function closeSidebar() {
  // reset filter (nếu có)
    if (!sidebar) return; // 👈 CHỐT CHẶN
  const ids = ['filter-ri-no','filter-po','filter-vendor','filter-material','filter-date','filter-created'];
  ids.forEach(id => document.getElementById(id) && (document.getElementById(id).value = ''));

  // ẩn sidebar
  sidebar.classList.add('-translate-x-full');
  sidebar.classList.remove('translate-x-0');
}

// gắn click
// document.addEventListener('DOMContentLoaded', () => {
//   if (toggleBtn) toggleBtn.addEventListener('click', () => openSidebar('A'));
//   if (closeBtn)  closeBtn.addEventListener('click', closeSidebar);
// });


// bind sau khi DOM đã có
// bind sau khi DOM đã có
function bindSidebarEvents() {
  const toggleBtn = document.getElementById('sidebar-toggle');
  const closeBtn  = document.getElementById('sidebar-close');
  const tbody     = document.getElementById('sidebar-inspection-table');

  if (toggleBtn) toggleBtn.addEventListener('click', () => openSidebar('D'));
  if (closeBtn)  closeBtn.addEventListener('click', closeSidebar);

  if (!tbody) return;

  // Thêm sự kiện dblclick vào tbody
  tbody.addEventListener('dblclick', function(e) {
    const row = e.target.closest('tr');
    if (!row) return;

    const ri_no = row.cells?.[1]?.innerText?.trim();  // Lấy giá trị ri_no từ cột thứ 2
    if (!ri_no) return;

    // Gọi hàm lấy chi tiết bản kiểm tra
    loadInspectionDetail?.(ri_no); 
    closeSidebar();  // Đóng sidebar
  });
[
  'filter-created',
  'filter-ri-no',
  'filter-po',
  'filter-vendor',
  'filter-material',
  'filter-date'
].forEach(id => {
  document.getElementById(id)
    ?.addEventListener('input', applySidebarFilter);
});


  // Touch hold (giữ ngón tay trên thiết bị di động)
  let pressTimer = null;
  tbody.addEventListener('touchstart', function(e) {
    const row = e.target.closest('tr');
    if (!row) return;

    pressTimer = setTimeout(() => {
      const ri_no = row.cells?.[1]?.innerText?.trim(); // Lấy giá trị ri_no từ cột thứ 2
      if (!ri_no) return;

  setRIButtonsEnabled(true); // ✅
      loadInspectionDetail?.(ri_no); // Gọi hàm lấy chi tiết bản kiểm tra
      closeSidebar(); // Đóng sidebar
    }, 500);
  });

  tbody.addEventListener('touchend', () => clearTimeout(pressTimer));
  tbody.addEventListener('touchmove', () => clearTimeout(pressTimer));
}

window.bindSidebarEvents = bindSidebarEvents;


// window.addEventListener('DOMContentLoaded', function() {
//   bindSidebarEvents();
// });





async function submitInspectionForm(e) {
  clearInterval(window.__RI_AUTO_TIMER__);
  e.preventDefault();

  const form = document.getElementById('item-check-form');
  if (!form) return;
   // 🔥 rất quan trọng
  syncMainPOValue();

  const categorySelect = document.getElementById('category-select');
  if (categorySelect?.getAttribute('aria-busy') === 'true') {
    toastError('Danh mục Category đang tải, vui lòng chờ rồi lưu lại.');
    return;
  }
  autoSelectInspectionCategory();

  // 1️⃣ mở khóa select bị disabled
  const lockedIds = ['brand_name_select', 'mat_codeone', 'vend_code_select'];
  lockedIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.disabled) {
      el.dataset.wasDisabled = '1';
      el.disabled = false;
    }
  });

  // 2️⃣ collect payload
  const fd = new FormData(form);
  const payload = Object.fromEntries(fd.entries());
  if (categorySelect) payload.category = categorySelect.value || null;

  // 🔥 FIX RI_ischanged → 0 / 1
  const cb = form.querySelector('input[name="RI_ischanged"]');
  payload.RI_ischanged = cb?.checked ? 1 : 0;

  // 🔥 FORCE RI_no
  payload.RI_no = document.getElementById('RI_no')?.value || null;


  // 3️⃣ khóa lại select
  lockedIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.dataset.wasDisabled === '1') {
      el.disabled = true;
      delete el.dataset.wasDisabled;
    }
  });

  // 4️⃣ disable button
  const btn = form.querySelector('button[type="submit"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Waiting...';
  }

  try {
    console.log('SUBMIT PAYLOAD:', payload);
    // 👉 CHECK Ở ĐÂY:
    // RI_ischanged: 0 | 1

await window.kbAPI.saveInspection(payload);

const rejectRows =
  (window.__CURRENT_SIZE_RUNS__ || [])
    .map(r => ({
      size: String(r.size || "").trim(),
      qty: Number(r.reject_qty || 0)
    }));

await window.kbAPI.saveInspectionRejectSizes({
  ri_no: payload.RI_no,
  rows: rejectRows
});

if (!DETAIL_MODE && window.__CURRENT_SIZE_RUNS__?.length) {

  const rows = window.__CURRENT_SIZE_RUNS__.map(r => ({
    RI_no: payload.RI_no,
    RID_rank: r.size,
    // RID_qty: r.qty,
    RID_qty: r.inspect_qty || 0,
    RID_remark: 1
  }));

  await window.kbAPI.saveInspectionDetail(rows);
}

DETAIL_MODE = true;
setRIButtonsEnabled(true);

showToastSuccess('✅ Saved successfully');

const ri_no = payload.RI_no;



if (ri_no) {
  await loadInspectionDetail(ri_no);
}
  } catch (err) {
    console.error(err);
    showToastError(err?.message || '❌ Save failed');
  } finally {
    applyLanguage?.(localStorage.getItem('app_lang') || 'en');
    if (btn) {
      btn.disabled = false;
   btn.innerHTML = `
  <svg xmlns="http://www.w3.org/2000/svg"
    class="h-4 w-4"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor">
    <path stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
      d="M17 16v5H7v-5M12 12v9M4 7h16l-2-3H6L4 7z" />
  </svg>
  <span data-i18n="btn.save"></span>
`;
    }
  }
}


// document.addEventListener('DOMContentLoaded', () => {
//   document
//     .getElementById('item-check-form')
//     ?.addEventListener('submit', submitInspectionForm);
// });

// window.addEventListener('DOMContentLoaded', async () => {
//   const lastRI = localStorage.getItem('last_ri_no');
//   if (!lastRI) return;

//   localStorage.removeItem('last_ri_no');

//   enableRIButtons?.();
//   await loadSidebarInspections?.();
//   loadInspectionDetail?.(lastRI);
// });

// async function saveHistoryRecords() {
//   const records = [];

//   // lấy ri_no
//   const riNoEl = document.querySelector('[name="RI_no"]');
//   const ri_no = riNoEl ? riNoEl.value : "";

//   const rows = document.querySelectorAll('#history-modal tbody tr');
//   rows.forEach((row, idx) => {
//     const sliceNO = idx + 1;

//     const originEl = row.querySelector('input[name^="history"][name$="[origin]"]');
//     const actualEl = row.querySelector('input[name^="history"][name$="[actual]"]');

//     const origin = originEl ? originEl.value : "";
//     const actual = actualEl ? actualEl.value : "";

//     // bỏ qua nếu cả 2 rỗng
//     if (!origin && !actual) return;

//     let diff = null;
//     if (origin && actual) {
//       diff = (parseFloat(actual) - parseFloat(origin)).toFixed(2);
//     }

//     const neckEl = row.querySelector('input[name^="history"][name$="[neck]"]');
//     const backEl = row.querySelector('input[name^="history"][name$="[back]"]');
//     const hipEl  = row.querySelector('input[name^="history"][name$="[hip]"]');

//     records.push({
//       ri_no,
//       ri_type: 'A',
//       ri_sliceNO: sliceNO,
//       ri_leather_org: origin || null,
//       ri_leather_width: actual || null,
//       ri_leather_diff: diff,
//       ri_thick_neck: neckEl ? (neckEl.value || null) : null,
//       ri_thick_back: backEl ? (backEl.value || null) : null,
//       ri_thick_bottom: hipEl ? (hipEl.value || null) : null,
//     });
//   });

//   if (!records.length) {
//     showToastSuccess("Không có dòng nào để lưu!");
//     return;
//   }

//   try {
//     // IPC (fake)
//     await window.kbAPI.saveHistory(records);
//     showToastSuccess("✅ Saved history (fake)!");
//     closeHistoryModal?.();
//   } catch (err) {
//     console.error(err);
//     showToastError("❌ Lưu thất bại (fake)");
//   }
// }
// window.saveHistoryRecords = saveHistoryRecords;


let remarkSignaturePad = null;

function toggleRemarkInput() {
  const selectedRadio = document.querySelector('input[name="remark_type"]:checked');
  if (!selectedRadio) return;

  const type = selectedRadio.value;
  const textarea = document.getElementById('RI_remark');
  const textareaBlock = document.getElementById('remark-textarea-block');
  const signBlock = document.getElementById('remark-sign-block');

  if (type === 'text') {
    if (textareaBlock) textareaBlock.style.display = 'block';
    if (signBlock) signBlock.style.display = 'none';
    if (textarea) textarea.disabled = false;
  } else {
    if (textareaBlock) textareaBlock.style.display = 'none';
    if (signBlock) signBlock.style.display = 'block';
    if (textarea) textarea.disabled = true;
  }

  const remarkTypeInput = document.querySelector('input[name="remark_type_hidden"]');
  if (remarkTypeInput) remarkTypeInput.value = type;
}
window.toggleRemarkInput = toggleRemarkInput;

function clearRemarkSign() {
  if (remarkSignaturePad) remarkSignaturePad.clear();
  const hidden = document.getElementById('RI_remark_sign');
  if (hidden) hidden.value = '';
}
window.clearRemarkSign = clearRemarkSign;

function bindRemarkSignature() {
  toggleRemarkInput();

  const canvas = document.getElementById('remark-sign-canvas');
  if (!canvas || !window.SignaturePad) return;

  remarkSignaturePad = new SignaturePad(canvas, {
    backgroundColor: 'rgba(255,255,255,0)',
    penColor: 'black'
  });

  const form = document.getElementById('item-check-form');
  if (!form) return;

  form.addEventListener('submit', function () {
    const selectedType = document.querySelector('input[name="remark_type"]:checked')?.value;
    const hidden = document.getElementById('RI_remark_sign');
    if (!hidden) return;

    if (selectedType === 'sign') {
      hidden.value = remarkSignaturePad && !remarkSignaturePad.isEmpty()
        ? remarkSignaturePad.toDataURL()
        : '';
    } else {
      hidden.value = '';
    }
  });
}
window.bindRemarkSignature = bindRemarkSignature;



function resetFullMaterialFields() {
  const poWrap = document.getElementById("po-input-list");
  const poInput = document.getElementById("bill-code-input");
  const poHidden = document.getElementById("bill-code-hidden");
  const poDisplay = document.getElementById("po-selected-display");
 renderSizeRuns([]);
 if (poWrap) {
    poWrap.querySelectorAll(".po-input-row").forEach((row, idx) => {
      if (idx > 0) row.remove();
    });
  }
  if (poInput) {
    poInput.classList.remove('hidden');
    poInput.readOnly = false;
    poInput.value = "";
  }
   if (poHidden) poHidden.value = "";
  if (poDisplay) poDisplay.textContent = "";

  const mat = document.getElementById('mat_codeone');
  if (mat) {
    mat.innerHTML = '<option value="">--</option>';
    mat.value = "";
  }

  const brand = document.getElementById('brand_name_select');
  if (brand) {
    brand.innerHTML = '<option value="">--</option>';
    brand.value = "";
  }

  const matFull = document.getElementById('mat_fullname');
  const matE = document.getElementById('mat_fullename');
  if (matFull) matFull.value = "";
  if (matE) matE.value = "";

  const oldCodeEl = document.getElementById('mat_oldcode');
  if (oldCodeEl) oldCodeEl.value = "";

  const custBrand = document.getElementById('RI_custbrand_id');
  const brandCode = document.getElementById('RI_brand_code');
  if (custBrand) custBrand.value = "";
  if (brandCode) brandCode.value = "";

  const vend = document.getElementById('vend_code_select');
  const vendName = document.getElementById('vend_name_input');
  if (vend) {
    vend.innerHTML = '<option value="">--</option>';
    vend.value = "";
  }
  if (vendName) vendName.value = "";

  const ship = document.getElementById('shippingway_input');
  if (ship) ship.value = "";
}
window.resetFullMaterialFields = resetFullMaterialFields;



function renderMaterialData(data) {
  materialData = Array.isArray(data) ? data : [];

  const brandSelect = document.getElementById('brand_name_select');
  const matSelect   = document.getElementById('mat_codeone');
const vendorSelect = document.getElementById('vend_code_select');

  if (!brandSelect || !matSelect || !vendorSelect) return;

  // ===== BRAND =====
  const brands = [...new Set(
    materialData.map(x => x.brand_name).filter(Boolean)
  )];

  brandSelect.innerHTML =
    '<option value="">-- Brand --</option>' +
    brands.map(b => `<option value="${b}">${b}</option>`).join('');

  // ===== MATERIAL =====
  const materials = [...new Set(
    materialData.map(x => x.mat_codeone).filter(Boolean)
  )];

  matSelect.innerHTML =
    '<option value="">-- Material --</option>' +
    materials.map(m => `<option value="${m}">${m}</option>`).join('');


     const vendors = [...new Set(
    materialData.map(x => x.vend_name).filter(Boolean)
  )];

  vendorSelect.innerHTML =
    '<option value="">-- Manufacturer --</option>' +
    vendors.map(v => `<option value="${v}">${v}</option>`).join('');

  // 👉 AUTO select nếu chỉ có 1 material
 if (materials.length === 1 && brands.length === 1 && vendors.length === 1) {
    matSelect.value = materials[0];
    brandSelect.value = brands[0];
    vendorSelect.value = vendors[0]; // Cập nhật giá trị Manufacturer tự động
    updateMaterialNamesAndVendor(); // gọi tay 1 lần
  } else {
    if (materials.length === 1) matSelect.dispatchEvent(new Event('change'));
    if (brands.length === 1) brandSelect.dispatchEvent(new Event('change'));
    if (vendors.length === 1) vendorSelect.dispatchEvent(new Event('change')); // Nếu chỉ có 1 vendor thì chọn luôn
  }

}

window.renderMaterialData = renderMaterialData;



async function fetchTCInfo() {
    lastFetchKey = "";  
  const tcInput = document.getElementById('tc-code-input');
  const poInput = document.getElementById('bill-code-input');
  const poSelect = document.getElementById('bill-code-select');
  const poDisplay = document.getElementById('po-selected-display');
  const loader = document.querySelector(".loader");

  if (!tcInput) return;
  const tcCode = tcInput.value.trim();

  loader?.classList.remove("hidden");

  // reset PO mỗi lần TC đổi
  if (poSelect) {
    poSelect.innerHTML = "";
    poSelect.classList.add('hidden');
  }
if (poInput) {
  poInput.classList.remove('hidden');
  poInput.readOnly = true;    // ✅ KHÓA PO KHI CÓ TC
  poInput.value = "";
}
  if (poDisplay) poDisplay.textContent = "";

  // TC rỗng
  if (tcCode === "") {
    resetFullMaterialFields();
    loader?.classList.add("hidden");
    poInput?.classList.remove('bg-gray-100', 'cursor-not-allowed');
    return;
  }
  // TC quá ngắn
  if (tcCode.length < 2) {
    renderMaterialData([]);
    resetFullMaterialFields();
    loader?.classList.add("hidden");
    return;
  }

  try {
    // IPC fake search
    const data = await window.kbAPI.searchTC(tcCode);
    renderMaterialData(data);
__poRows = (Array.isArray(data) ? data : []).map(r => ({ ...r, size_runs: buildSizeRunsFromRow(r) }));
    // ===== AUTO FILL QTY AFTER TC SEARCH =====

    

    // khóa PO input nếu bạn muốn
    poInput?.classList.add('bg-gray-100', 'cursor-not-allowed');
  } catch (err) {
    console.error(err);
  } finally {
    loader?.classList.add("hidden");
  }
}
window.fetchTCInfo = fetchTCInfo;

function bindTCEvents() {
  const tcInput = document.getElementById('tc-code-input');
  if (!tcInput) return;

  tcInput.addEventListener('input', function() {
    if (this.value.trim().length === 0) resetFullMaterialFields();
  });

  tcInput.addEventListener('blur', fetchTCInfo);
  tcInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') fetchTCInfo();
  });
}
window.bindTCEvents = bindTCEvents;

// window.addEventListener('DOMContentLoaded', () => {
//   bindRemarkSignature?.();
//   bindTCEvents?.();
// });

async function updateMaterialNamesAndVendor() {
   if (DETAIL_MODE) return; // 🔥 CHỐT CHẶN
  const matSelect = document.getElementById('mat_codeone');
  const brandSelect = document.getElementById('brand_name_select');
  const vendSelect = document.getElementById('vend_code_select');

  if (!matSelect || !brandSelect || !vendSelect) return;

  const mat_codeone = matSelect.value || "";
  const brand_name = brandSelect.value || "";

  // ưu tiên trùng cả mat + brand
  const item =
    materialData.find(x => x.mat_codeone === mat_codeone && x.brand_name === brand_name) ||
    materialData.find(x => x.mat_codeone === mat_codeone) ||
    {};

  // gọi qty (fake IPC)
try {
  await fetchPoQtyForRow(item);
  syncSizeRunByMaterial();   // ✅ render lại size run bằng đúng __poRows
} catch (e) {
  console.warn(e);
}

  // fill material fields
  const matFull = document.getElementById('RI_mat_name');
  const matE = document.getElementById('RI_mat_ename');
  const custBrand = document.getElementById('RI_custbrand_id');
  const brandCode = document.getElementById('RI_brand_code');
  const oldCode = document.getElementById('mat_oldcode');

  if (matFull) matFull.value = item.mat_fullname || '';
  if (matE) matE.value = item.mat_fullename || '';
  autoSelectInspectionCategory();
  if (custBrand) custBrand.value = item.custbrand_id || '';
  if (brandCode) brandCode.value = item.brand_code || '';
  if (oldCode) oldCode.value = item.mat_oldcode || '';

  // ===== FILL PO THEO MATERIAL ĐÚNG =====
  const poSelect = document.getElementById('bill-code-select');
  const poInput  = document.getElementById('bill-code-input');
  const poDisplay = document.getElementById('po-selected-display');

  if (poSelect && poInput && poDisplay) {
    poSelect.classList.add('hidden');
    poInput.classList.remove('hidden');
    poDisplay.textContent = "";
    poSelect.innerHTML = "";

    if (item.polist) {
      const poList = [...new Set(
        String(item.polist).split(',')
          .map(p => p.trim())
          .filter(Boolean)
      )];

      if (poList.length > 1) {
        poInput.classList.add('hidden');
        poSelect.classList.remove('hidden');

        // multiple select: default selected all (giống bạn)
        poSelect.innerHTML = poList.map(p => `<option value="${p}" selected>${p}</option>`).join('');
        poSelect.dispatchEvent(new Event('change'));
      }

      if (poList.length === 1) {
        poInput.value = poList[0];
        poDisplay.textContent = poList[0]; // bạn muốn "Selected:" thì tự thêm
      }
    }
  }

  // ===== render vendor list theo mat + brand =====
  let vendors = materialData.filter(x => x.mat_codeone === mat_codeone && x.brand_name === brand_name);
  if (!brand_name) vendors = materialData.filter(x => x.mat_codeone === mat_codeone);

  const vendorMap = {};
  const distinctVendor = [];
  vendors.forEach(v => {
    if (v.vend_code && !vendorMap[v.vend_code]) {
      vendorMap[v.vend_code] = true;
      distinctVendor.push(v);
    }
  });

  vendSelect.innerHTML =
    '<option value="">-- Manufacturer --</option>' +
    distinctVendor.map(v =>
      `<option value="${v.vend_code}" data-vend_name="${v.vend_name || ''}">${v.vend_name || v.vend_code}</option>`
    ).join('');

  const vendNameInput = document.getElementById('vend_name_input');
  if (distinctVendor.length === 1) {
    vendSelect.value = distinctVendor[0].vend_code;
    if (vendNameInput) vendNameInput.value = distinctVendor[0].vend_name || '';
  } else {
    if (vendNameInput) vendNameInput.value = '';
  }

  // shippingway
  const shipSel = document.getElementById('shippingway_select');
  if (item.shippingway && shipSel) {
    shipSel.value = item.shippingway;
  }
}
window.updateMaterialNamesAndVendor = updateMaterialNamesAndVendor;

// bind event an toàn
document.getElementById('mat_codeone')
  ?.addEventListener('change', () => {
    if (DETAIL_MODE) return;
    updateMaterialNamesAndVendor();
  });
document.getElementById('brand_name_select')?.addEventListener('change', updateMaterialNamesAndVendor);


function fillMaterialFields() {
  const brandSel = document.getElementById('brand_name_select');
  const matSel = document.getElementById('mat_codeone');
  if (!brandSel || !matSel) return;

  let brand_name = brandSel.value || "";
  let mat_codeone = matSel.value || "";

  // lọc vendor theo mat + brand
  let filtered = materialData.filter(x =>
    x.mat_codeone === mat_codeone && (brand_name ? x.brand_name === brand_name : true)
  );

  // nếu chưa chọn brand -> thử auto chọn nếu chỉ có 1 brand
  if (!brand_name) {
    const brands = Array.from(new Set(filtered.map(x => x.brand_name))).filter(Boolean);
    if (brands.length === 1) {
      brandSel.value = brands[0];
      brand_name = brands[0];
      filtered = materialData.filter(x => x.mat_codeone === mat_codeone && x.brand_name === brand_name);
    }
  }

  const item = filtered[0] || {};

  document.getElementById('mat_fullname') && (document.getElementById('mat_fullname').value = item.mat_fullname || '');
  document.getElementById('mat_fullename') && (document.getElementById('mat_fullename').value = item.mat_fullename || '');
  autoSelectInspectionCategory(item.mat_fullename || '');
  document.getElementById('RI_custbrand_id') && (document.getElementById('RI_custbrand_id').value = item.custbrand_id || '');
  document.getElementById('mat_oldcode') && (document.getElementById('mat_oldcode').value = item.mat_oldcode || '');

  const vendSelect = document.getElementById('vend_code_select');
  if (!vendSelect) return;

  const vendorMap = {};
  const distinctVendor = [];
  filtered.forEach(it => {
    if (it.vend_code && !vendorMap[it.vend_code]) {
      vendorMap[it.vend_code] = true;
      distinctVendor.push(it);
    }
  });

  vendSelect.innerHTML =
    '<option value="">-- Manufacturer --</option>' +
    distinctVendor.map(it =>
      `<option value="${it.vend_code}" data-vend_name="${it.vend_name || ''}">${it.vend_name || it.vend_code}</option>`
    ).join('');

  const vendName = document.getElementById('vend_name_input');
  if (distinctVendor.length === 1) {
    vendSelect.value = distinctVendor[0].vend_code;
    if (vendName) vendName.value = distinctVendor[0].vend_name || '';
  } else {
    if (vendName) vendName.value = '';
  }

  const shipInput = document.getElementById('shippingway_input');
  if (item.shippingway && shipInput) shipInput.value = item.shippingway;
}
window.fillMaterialFields = fillMaterialFields;

document.getElementById('mat_codeone')?.addEventListener('change', fillMaterialFields);
document.getElementById('brand_name_select')?.addEventListener('change', fillMaterialFields);

// vendor change -> fill vend_name_input
document.getElementById('vend_code_select')?.addEventListener('change', function () {
  const opt = this.selectedOptions?.[0];
  const vendName = opt?.getAttribute('data-vend_name') || '';
  const input = document.getElementById('vend_name_input');
  if (input) input.value = vendName;
});
function formatAllNumberInputs() {
  document.querySelectorAll('input[type="number"]').forEach(input => {
    if (!input.value) return;
    const val = parseFloat(input.value);
    if (!isNaN(val)) input.value = val.toFixed(2);
  });
}
window.formatAllNumberInputs = formatAllNumberInputs;


function isRID(code) {
  return String(code || "").startsWith("RID");
}
window.isRID = isRID;

async function getPoByRID(ridCode) {
  try {
    // IPC fake
    return await window.kbAPI.getPoByRID(ridCode);
  } catch (e) {
    console.error('getPoByRID error:', e);
    return null;
  }
}
window.getPoByRID = getPoByRID;
async function fetchPOInfo() {

  const poInput = document.getElementById('bill-code-input');
  const tcInput = document.getElementById('tc-code-input');
  if (!poInput || !tcInput) return;

  const poCode = poInput.value.trim();
  const tcVal  = tcInput.value.trim();

  // ❌ KHÔNG chặn PO chỉ vì TC có giá trị
  if (tcVal.length > 0) return;

  // 🔑 key để tránh fetch trùng NGỮ CẢNH
  const fetchKey = `${poCode}|${tcVal}`;
  if (fetchKey === lastFetchKey) return;
  lastFetchKey = fetchKey;

  const loader = document.querySelector(".loader-po");

  // PO quá ngắn → KHÔNG fetch, KHÔNG wipe form
  if (poCode.length < 2) {
    loader?.classList.add("hidden");
    return;
  }

  loader?.classList.remove("hidden");

  try {
    const data = await window.kbAPI.searchPOSole(poCode);
    console.log(data,'data')
    materialData = Array.isArray(data) ? data : [];
    __poRows = materialData.map(r => ({ ...r, size_runs: buildSizeRunsFromRow(r) }));

renderMaterialData(materialData);
    // ===== render BRAND =====
    const selectBrand = document.getElementById('brand_name_select');
    const brands = [...new Set(
      materialData.map(item => item.brand_name).filter(Boolean)
    )];

    if (selectBrand) {
      selectBrand.innerHTML =
        '<option value="">-- Brand --</option>' +
        brands.map(b => `<option value="${b}">${b}</option>`).join('');
    }

    document.getElementById('mat_fullname') && (document.getElementById('mat_fullname').value = '');
    document.getElementById('mat_fullename') && (document.getElementById('mat_fullename').value = '');
    document.getElementById('vend_name_input') && (document.getElementById('vend_name_input').value = '');
    document.getElementById('shippingway_input') && (document.getElementById('shippingway_input').value = '');

    // auto chọn brand nếu chỉ có 1
    if (brands.length === 1 && selectBrand) {
      selectBrand.value = brands[0];
      selectBrand.dispatchEvent(new Event('change'));
      syncSizeRunByMaterial();
    }
    await fetchPoQtyCurrentSelection();

  } catch (err) {
    console.error('fetchPOInfo error:', err);
  } finally {
    loader?.classList.add("hidden");
  }
}

window.fetchPOInfo = fetchPOInfo;



function renderPOList(allPO) {
  if (!poSelect || !poInput || !poDisplay) return;

  poSelect.innerHTML = "";
  poSelect.classList.add('hidden');

  poInput.classList.remove('hidden');
  poInput.readOnly = false;
  poInput.value = "";
  poDisplay.textContent = "";

  if (!allPO || !allPO.length) return;

  poInput.classList.add('hidden');
  poSelect.classList.remove('hidden');
  poSelect.innerHTML = allPO.map(p => `<option value="${p}">${p}</option>`).join('');

  if (allPO.length === 1) {
    poSelect.value = allPO[0];
    poInput.value = allPO[0];
    poDisplay.textContent = allPO[0];
  }
}
window.renderPOList = renderPOList;

function syncTC_PO() {
  const tcInput = document.getElementById('tc-code-input');
  const poInput = document.getElementById('bill-code-input');
  const poSelect = document.getElementById('bill-code-select');

  if (!tcInput || !poInput) return;

  const tcVal = tcInput.value.trim();
  const poVal = getAllPOCodes().join(',').trim();

  if (tcVal.length > 0) {
    poInput.readOnly = true;
    poInput.classList.add('bg-gray-100', 'cursor-not-allowed');
    poSelect?.classList.add('hidden');
    return;
  }

  if (poVal.length > 0) {
    tcInput.readOnly = true;
    tcInput.classList.add('bg-gray-100', 'cursor-not-allowed');
    return;
  }

  poInput.readOnly = false;
  poInput.classList.remove('bg-gray-100', 'cursor-not-allowed');

  tcInput.readOnly = false;
  tcInput.classList.remove('bg-gray-100', 'cursor-not-allowed');
}

window.syncTC_PO = syncTC_PO;

tcInput?.addEventListener('input', syncTC_PO);
// window.addEventListener('DOMContentLoaded', syncTC_PO);

// update hidden input khi select thay đổi
poSelect?.addEventListener('change', function () {
  const arr = [...poSelect.selectedOptions].map(o => o.value);
  if (poInput) poInput.value = arr.join(',');
  if (poDisplay) poDisplay.textContent = arr.length ? arr.join(', ') : "";

  if (poInput) poInput.readOnly = false;
  fetchPoQtyCurrentSelection();
});

// multi-select click như bạn


const poTooltip = document.getElementById('po-tooltip');

poInput?.addEventListener('click', () => {
  const fullPO = poInput.value?.trim();
  if (!fullPO || !poTooltip) return;

  poTooltip.textContent = fullPO;

  const rect = poInput.getBoundingClientRect();
  poTooltip.style.left = rect.left + 'px';
  poTooltip.style.top = (rect.bottom + 4) + 'px';
  poTooltip.style.display = 'block';

  if (DETAIL_MODE) return;
  fetchPoQtyCurrentSelection();
});

document.addEventListener('click', (e) => {
  if (!poTooltip) return;
  if (e.target?.id !== 'bill-code-input') {
    poTooltip.style.display = 'none';
  }
});

function setVh() {
  const vh = window.innerHeight * 0.01;
  document.documentElement.style.setProperty('--vh', `${vh}px`);
}
setVh();
window.addEventListener('resize', setVh);

function saveSelectedPrinter(name) {
  if (!name) {
    localStorage.removeItem("QC_PRINTER_NAME");
    console.log("🖨️ Printer cleared");
    return;
  }

  localStorage.setItem("QC_PRINTER_NAME", name);
  console.log("🖨️ Printer saved:", name);
}

async function loadPrinterList() {
  if (!window.kbAPI?.getPrinters) return;

  const printers = await window.kbAPI.getPrinters();
  const select = document.getElementById("printer-select");
  const badge  = document.getElementById("printer-default-badge");

  if (!select) return;

  const savedPrinter = localStorage.getItem("QC_PRINTER_NAME");

  select.innerHTML = `<option value="">-- Select Printer --</option>`;
  badge?.classList.add("hidden");

  printers.forEach(p => {
    const opt = document.createElement("option");
    opt.value = p.name;
    opt.innerHTML = p.isDefault
  ? `<span class="inline-flex items-center gap-1 text-amber-600 font-medium">
       ⭐ ${p.displayName}
     </span>`
  : p.displayName;

    select.appendChild(opt);
  });

  // 🔥 ƯU TIÊN PRINTER ĐÃ SAVE
  if (savedPrinter && printers.some(p => p.name === savedPrinter)) {
    select.value = savedPrinter;
    console.log("🖨️ Restore saved printer:", savedPrinter);
    return;
  }

  // fallback default system printer
  const def = printers.find(p => p.isDefault);
  if (def) {
    select.value = def.name;
    badge?.classList.remove("hidden");
  }
}
document
  .getElementById("printer-select")
  ?.addEventListener("change", function () {
    saveSelectedPrinter(this.value);
  });


async function fetchPoQtyCurrentSelection() {
  if (DETAIL_MODE) return;

  const poList =
    document.getElementById('bill-code-hidden')?.value?.trim() ||
    getAllPOCodes().join(',').trim() ||
    "";

  const matCode = document.getElementById('mat_codeone')?.value?.trim() || "";
  const tcCode  = document.getElementById('tc-code-input')?.value?.trim() || "";

  if (!poList || !matCode) return;

  try {
    const json = await window.kbAPI.getPoQtyCombined({
      po_list: poList,
      mat_code: matCode,
      tc: tcCode
    });

    const purchaseQty  = Number(json?.original?.purchase_qty ?? 0);
    const containerQty = Number(json?.original?.container_qty ?? 0);

    const pHidden  = document.getElementById('po-purchase-qty');
    const pDisplay = document.getElementById('po-purchase-qty-display');
    if (pHidden)  pHidden.value  = purchaseQty;
    if (pDisplay) pDisplay.value = purchaseQty;

    const cHidden  = document.getElementById('container-qty');
    const cDisplay = document.getElementById('container-qty-display');
    if (cHidden)  cHidden.value  = containerQty;
    if (cDisplay) cDisplay.value = containerQty;

    // ✅ KHÔNG render size run ở đây
  } catch (err) {
    console.error("fetchPoQtyCurrentSelection error:", err);
  }
}
window.fetchPoQtyCurrentSelection = fetchPoQtyCurrentSelection;
async function fetchPoQtyForRow(row) {
  if (DETAIL_MODE) return;

  const poList =
    document.getElementById('bill-code-hidden')?.value?.trim() ||
    getAllPOCodes().join(',').trim() ||
    row?.polist ||
    "";

  const matCode = row?.mat_code || row?.mat_codeone || "";
  const tcCode  = document.getElementById('tc-code-input')?.value?.trim() || "";

  if (!poList || !matCode) return;

  try {
    const json = await window.kbAPI.getPoQtyCombined({
      po_list: poList,
      mat_code: matCode,
      tc: tcCode
    });

    const purchaseQty  = Number(json?.original?.purchase_qty ?? 0);
    const containerQty = Number(json?.original?.container_qty ?? 0);

    const pHidden  = document.getElementById('po-purchase-qty');
    const pDisplay = document.getElementById('po-purchase-qty-display');
    if (pHidden)  pHidden.value  = purchaseQty;
    if (pDisplay) pDisplay.value = purchaseQty;

    const cHidden  = document.getElementById('container-qty');
    const cDisplay = document.getElementById('container-qty-display');
    if (cHidden)  cHidden.value  = containerQty;
    if (cDisplay) cDisplay.value = containerQty;

    // ✅ KHÔNG render size run ở đây
  } catch (e) {
    console.error("fetchPoQtyForRow error:", e);
  }
}
window.fetchPoQtyForRow = fetchPoQtyForRow;




document.getElementById('btn-new')?.addEventListener('click', () => {
  lastFetchKey = "";
  location.reload();
});

async function initUserInfo() {
  console.log('===================')
  try {
    // if (!window.kbAPI?.getRememberedLogin) return;

     const info = await window.kbAPI.getUserInfo();
     console.log(info,'infoooo')
document.querySelector('.user-name').textContent =
  info?.employee_name || info?.user || '';
  } catch (err) {
    console.error('Cannot load user', err);
  }
}



function bindMaterialGradeEvents() {
  document
    .querySelectorAll('#grade-tbody .qty-input, input[name="RI_R_qty"]')
    .forEach(input => {
      input.addEventListener('input', updateTotalsAndPercent);
    });
}


function ensureModalInBody() {
  const modal = document.getElementById('modal-preview');
  if (modal && modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }
}

window.logout = async function logout() {
  const ok = await confirmBox({
    title: ti("confirm.logout.title"),
    message: ti("confirm.logout.message"),
    okText: ti("confirm.logout.ok"),
    cancelText: ti("confirm.logout.cancel"),
    danger: false
  });

  if (!ok) return;

  window.kbAPI.logout();
};

async function applyLanguage(lang) {
  if (!window.i18n) return;

  await window.i18n.loadLang(lang);

  document
    .querySelectorAll("[data-i18n]")
    .forEach(el => {

      const key = el.dataset.i18n;

      el.textContent =
        window.i18n.t(key);
    });


  updateLabels?.();


  // ===== REJECT REASON =====
  renderRejectReasonDisplay?.();

  const rejectModal =
    document.getElementById(
      "reject-reason-modal"
    );

  if (
    rejectModal &&
    !rejectModal.classList.contains("hidden")
  ) {
    renderRejectReasonModal?.();
  }


  console.log(
    "🌐 Language applied:",
    lang
  );
}

function initLanguageSelect() {
  const select = document.getElementById('lang-select');
  if (!select) return;

  // 1️⃣ load từ localStorage
  const savedLang = localStorage.getItem('app_lang') || 'en';
  select.value = savedLang;

  // 2️⃣ apply ngay khi app mở
  applyLanguage(savedLang);

  // 3️⃣ nghe change
  select.addEventListener('change', async () => {
    const lang = select.value;

    localStorage.setItem('app_lang', lang);
    await applyLanguage(lang);
  });
}

const RANK_MAP = {
  A: "A(A/I)",
  B: "B(A/II)",
  C: "C(B/III)",
  D: "D(B/IV)",
  E: "E(C/V)",
  F: "F(D/VI)",
  R: "R",
};

const QC_HOTKEY_STORE = "QC_RANK_HOTKEYS_V1";
const QC_KEYS = ["1","2","3","4","5","6","7"];
const QC_HOTKEY_DEFAULT = { "1":"A","2":"B","3":"C","4":"D","5":"E","6":"F","7":"R" };

function loadQcHotkeys() {
  try {
    const raw = localStorage.getItem(QC_HOTKEY_STORE);
    const obj = raw ? JSON.parse(raw) : null;
    const out = { ...QC_HOTKEY_DEFAULT };
    if (obj && typeof obj === "object") {
      QC_KEYS.forEach(k => {
        const v = String(obj[k] || "").toUpperCase();
        if (["A","B","C","D","E","F","R",""].includes(v)) out[k] = v;
      });
    }
    return out;
  } catch {
    return { ...QC_HOTKEY_DEFAULT };
  }
}
function saveQcHotkeys(map) {
  localStorage.setItem(QC_HOTKEY_STORE, JSON.stringify(map));
}

function openQcHotkeysModal() {
  const m = document.getElementById("qc-hotkeys-modal");
  if (!m) return;

  renderQcHotkeyGrid();

  bindFailtypeUI(); // <-- THÊM
  const sel = document.getElementById("qc-failtype-rank");
  if (sel) renderFailtypeUI(sel.value || "F");

  m.classList.remove("hidden");
  m.classList.add("flex");
}

function closeQcHotkeysModal() {
  const m = document.getElementById("qc-hotkeys-modal");
  if (!m) return;
  m.classList.add("hidden");
  m.classList.remove("flex");
}

function renderQcHotkeyGrid() {
  const grid = document.getElementById("qc-hotkey-grid");
  if (!grid) return;

  const hk = loadQcHotkeys();
  const ranks = ["A","B","C","D","E","F","R"];

  grid.innerHTML = "";
  QC_KEYS.forEach((key) => {
    const card = document.createElement("div");
    card.className = "rounded-xl border border-slate-200 bg-white p-3";

    const title = document.createElement("div");
    title.className = "text-sm font-semibold text-slate-700 mb-2";
    title.textContent = `Key ${key}`;

    const sel = document.createElement("select");
    sel.className = "select-ui w-full";
    sel.dataset.key = key;

    const off = document.createElement("option");
    off.value = "";
   off.textContent = t("qc.hotkeys.off");  
    sel.appendChild(off);

    ranks.forEach(r => {
      const opt = document.createElement("option");
      opt.value = r;
      opt.textContent = RANK_MAP[r] || r;
      sel.appendChild(opt);
    });

    sel.value = hk[key] || "";

    sel.addEventListener("change", () => {
      const cur = loadQcHotkeys();
      cur[key] = (sel.value || "").toUpperCase();
      saveQcHotkeys(cur);
    });

    card.appendChild(title);
    card.appendChild(sel);
    grid.appendChild(card);
  });
}

function bindQcHotkeysModal() {
  if (window.__QC_HOTKEY_MODAL_INIT__) return;
  window.__QC_HOTKEY_MODAL_INIT__ = true;

  document.getElementById("btn-open-qc-hotkeys")
    ?.addEventListener("click", openQcHotkeysModal);

  // document.getElementById("btn-close-qc-hotkeys")
  //   ?.addEventListener("click", closeQcHotkeysModal);

  document.getElementById("qc-hotkeys-close")
    ?.addEventListener("click", closeQcHotkeysModal);

  document.getElementById("btn-reset-qc-hotkeys")
    ?.addEventListener("click", () => {
      saveQcHotkeys({ ...QC_HOTKEY_DEFAULT });
      renderQcHotkeyGrid();
    });

  // click backdrop to close
  // document.getElementById("qc-hotkeys-modal")
  //   ?.addEventListener("click", (e) => {
  //     if (e.target?.id === "qc-hotkeys-modal") closeQcHotkeysModal();
  //   });

  // ESC to close
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const m = document.getElementById("qc-hotkeys-modal");
      if (m && !m.classList.contains("hidden")) closeQcHotkeysModal();
    }
  });
}
function renderQcHotkeySettings() {
  const grid = document.getElementById("qc-hotkey-grid");
  if (!grid) return;

  const hk = loadQcHotkeys();
  grid.innerHTML = "";

  const ranks = ["A","B","C","D","E","F","R"];

  for (let i = 1; i <= 7; i++) {
    const key = String(i);

    const wrap = document.createElement("div");
    wrap.className = "rounded-xl border border-slate-200 bg-white p-3";

    const label = document.createElement("div");
    label.className = "text-sm font-semibold text-slate-700 mb-2";
    label.textContent = `Key ${key}`;

    const sel = document.createElement("select");
    sel.className = "select-ui w-full qc-hotkey-select";
    sel.dataset.key = key;

    const optOff = document.createElement("option");
    optOff.value = "";
    optOff.textContent = "— Off —";
    sel.appendChild(optOff);

    ranks.forEach(r => {
      const opt = document.createElement("option");
      opt.value = r;
      opt.textContent = RANK_MAP[r] || r; // show A(A/I)...
      sel.appendChild(opt);
    });

    sel.value = hk[key] || "";

    sel.addEventListener("change", () => {
      const cur = loadQcHotkeys();
      cur[key] = (sel.value || "").toUpperCase();
      saveQcHotkeys(cur);
    });

    wrap.appendChild(label);
    wrap.appendChild(sel);
    grid.appendChild(wrap);
  }

  const btnReset = document.getElementById("btn-reset-qc-hotkeys");
  btnReset?.addEventListener("click", () => {
    saveQcHotkeys({ ...QC_HOTKEY_DEFAULT });
    renderQcHotkeySettings();
  }, { once: true });
}
const QC_FAILTYPE_STORE = "QC_FAILTYPE_MAP_V1";
const QC_FAILTYPE_DEFAULT = {
  F: { 1:"VET", 2:"VO", 3:"NHIEU", 4:"NHAN", 5:"LD", 6:"log" },
  R: { 1:"VET", 2:"VO", 3:"NHIEU", 4:"NHAN", 5:"LD", 6:"log" },
};

function loadFailtypeMap(){
  try{
    const raw = localStorage.getItem(QC_FAILTYPE_STORE);
    const obj = raw ? JSON.parse(raw) : null;
    return (obj && typeof obj==="object") ? obj : structuredClone(QC_FAILTYPE_DEFAULT);
  }catch{
    return structuredClone(QC_FAILTYPE_DEFAULT);
  }
}
function saveFailtypeMap(map){
  localStorage.setItem(QC_FAILTYPE_STORE, JSON.stringify(map));
}

function renderFailtypeUI(rank){
  const grid = document.getElementById("qc-failtype-grid");
  if(!grid) return;

  const m = loadFailtypeMap();
  const r = (rank||"F").toUpperCase();
  const cur = m[r] || {};

  grid.innerHTML = "";
  for(let k=1;k<=6;k++){
    const wrap = document.createElement("div");
    wrap.style.border = "1px solid rgba(226,232,240,.95)";
    wrap.style.borderRadius = "14px";
    wrap.style.background = "#fff";
    wrap.style.padding = "10px";

    const label = document.createElement("div");
    label.textContent = `Key ${k}`;
    label.style.fontSize = "12px";
    label.style.fontWeight = "800";
    label.style.color = "#0f172a";
    label.style.marginBottom = "6px";

    const inp = document.createElement("input");
    inp.type = "text";
    inp.value = cur[k] || "";
    inp.placeholder = "VD: log";
    inp.className = "input-ui";         // reuse style
    inp.style.height = "44px";
    inp.style.width = "100%";
    inp.style.padding = "0 14px";

    inp.addEventListener("input", () => {
      const all = loadFailtypeMap();
      all[r] = all[r] || {};
      all[r][k] = String(inp.value||"").trim();
      saveFailtypeMap(all);
    });

    wrap.appendChild(label);
    wrap.appendChild(inp);
    grid.appendChild(wrap);
  }
}

function bindFailtypeUI(){
  const sel = document.getElementById("qc-failtype-rank");
  if(!sel) return;

  sel.addEventListener("change", ()=> renderFailtypeUI(sel.value));
  renderFailtypeUI(sel.value || "F");

  document.getElementById("btn-reset-qc-failtype")?.addEventListener("click", ()=>{
    localStorage.setItem(QC_FAILTYPE_STORE, JSON.stringify(QC_FAILTYPE_DEFAULT));
    renderFailtypeUI(sel.value || "F");
  });
}

function showUpdateToast(){
  document.getElementById("update-toast")?.classList.remove("hidden");
}
function hideUpdateToast(){
  document.getElementById("update-toast")?.classList.add("hidden");
}
function setUpdateProgress(p){
  const v = Math.max(0, Math.min(100, Number(p)||0));
  document.getElementById("ut-bar-fill").style.width = v + "%";
  document.getElementById("ut-percent").textContent = v + "%";
}

let __poRows = []; // cache latest search-po result

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, m => (
    { "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]
  ));

  function syncRejectGradingQtyFromSizeRun() {
  const rows = Array.isArray(window.__CURRENT_SIZE_RUNS__)
    ? window.__CURRENT_SIZE_RUNS__
    : [];

  const totalReject = rows.reduce((sum, row) => {
    const qty = Number(row.reject_qty || 0);

    if (!Number.isFinite(qty) || qty < 0) {
      return sum;
    }

    return sum + qty;
  }, 0);

  const rejectQtyEl =
    document.getElementById("RI_rejectgrading_qty");

  if (rejectQtyEl) {
    rejectQtyEl.value = totalReject.toFixed(0);
  }

  return totalReject;
}

function renderSizeRuns(sizeRuns, summary = {}){
  const sec  = document.querySelector("#size-run-section");
  const grid = sec?.querySelector("#size-run-grid");
  if (!grid) return;

  const totalPurchaseEl = document.getElementById("sr-total-purchase");
  const totalInspectEl  = document.getElementById("sr-total-inspect");

  const totalPurchase =
    Number(summary.total_purchase ?? 0);

  const totalInspect =
    Number(summary.total_inspect ?? 0);

  if (!Array.isArray(sizeRuns) || sizeRuns.length === 0) {
    grid.innerHTML = "";
    if (totalPurchaseEl) totalPurchaseEl.textContent = totalPurchase.toFixed(0);
    if (totalInspectEl) totalInspectEl.textContent = totalInspect.toFixed(0);
    return;
  }

  grid.innerHTML = `
    <div class="sr-table-wrap">
      <table class="sr-table sr-horizontal">
        <tbody>
          <tr class="sr-size-row">
            <th data-i18n="size"></th>
            ${sizeRuns.map(it => `<th>${escapeHtml(it.size)}</th>`).join("")}
          </tr>
          <tr class="sr-purchase-row">
            <th data-i18n="procurement_quantity">採購數量</th>
            ${sizeRuns.map(it => {
              const q = Number(it.purchase_qty || 0);
              return `<td>${Number.isFinite(q) ? q.toFixed(0) : "0"}</td>`;
            }).join("")}
          </tr>
          ${summary.show_aql ? `
  <tr class="sr-aql-row">
    <th data-i18n="fix2">SL AQL</th>
    ${sizeRuns.map(it => {
      const q = Number(it.aql_qty || 0);
      return `<td>${Number.isFinite(q) ? q.toFixed(0) : "0"}</td>`;
    }).join("")}
  </tr>
` : ""}
<tr class="sr-inspect-row">
  <th data-i18n="inspection_quantity">驗貨數量</th>
  ${sizeRuns.map(it => {
    const q = Number(it.inspect_qty || 0);
    return `<td>${Number.isFinite(q) ? q.toFixed(0) : "0"}</td>`;
  }).join("")}
</tr>
<tr class="sr-reject-row">
  <th data-i18n="defect_reason.quantity">
    Số lượng lỗi
  </th>

  ${sizeRuns.map(it => {
    const q = Number(it.reject_qty || 0);

    return `
      <td>
        <input
          class="sr-reject-input"
          data-size="${escapeHtml(it.size)}"
          value="${Number.isFinite(q) ? q : 0}"
        />
      </td>
    `;
  }).join("")}
</tr>
        </tbody>
      </table>
    </div>
  `;
  grid
  .querySelectorAll(".sr-reject-input")
  .forEach(input => {

    input.addEventListener("input", function () {

      const size =
        String(this.dataset.size || "").trim();

      let qty = Number(this.value || 0);

      if (!Number.isFinite(qty) || qty < 0) {
        qty = 0;
      }

      const row =
        window.__CURRENT_SIZE_RUNS__
          ?.find(r =>
            String(r.size) === size
          );

      if (row) {
        row.reject_qty = qty;
      }
      syncRejectGradingQtyFromSizeRun();
    });

  });
 applyLanguage?.(localStorage.getItem("app_lang") || "en");
  if (totalPurchaseEl) totalPurchaseEl.textContent = totalPurchase.toFixed(0);
  if (totalInspectEl) totalInspectEl.textContent = totalInspect.toFixed(0);

  syncRejectGradingQtyFromSizeRun();
}


window.renderSizeRuns = renderSizeRuns;

function allocateAqlQtyBySize(sizeRuns, sampleTotal) {
  const totalPurchase = sizeRuns.reduce(
    (sum, r) => sum + Number(r.purchase_qty || 0),
    0
  );

  const targetTotal = Math.round(Number(sampleTotal || 0));

  if (!totalPurchase || !targetTotal) {
    return sizeRuns.map(r => ({
      ...r,
      aql_qty: 0
    }));
  }

  const rows = sizeRuns.map(r => {
    const purchaseQty = Number(r.purchase_qty || 0);
    const raw = purchaseQty / totalPurchase * targetTotal;
    const base = Math.floor(raw);

    return {
      ...r,
      aql_qty: base,
      __remain: raw - base
    };
  });

  let diff = targetTotal - rows.reduce(
    (sum, r) => sum + Number(r.aql_qty || 0),
    0
  );

  rows
    .sort((a, b) => b.__remain - a.__remain)
    .forEach(r => {
      if (diff > 0) {
        r.aql_qty += 1;
        diff -= 1;
      }
    });

  return rows
    .sort((a, b) => Number(a.size) - Number(b.size))
    .map(({ __remain, ...r }) => r);
}


document
  .querySelector('input[name="RI_ischanged"]')
  ?.addEventListener("change", function () {
    if (!window.__CURRENT_SIZE_RUNS__?.length) {
      showToastWarning?.("Chưa có dữ liệu size.");
      return;
    }

    const totalPurchase = window.__CURRENT_SIZE_RUNS__.reduce(
      (sum, r) => sum + Number(r.purchase_qty || 0),
      0
    );

    const totalInspect = window.__CURRENT_SIZE_RUNS__.reduce(
      (sum, r) => sum + Number(r.inspect_qty || 0),
      0
    );

    if (!this.checked) {
      const resetRows = window.__CURRENT_SIZE_RUNS__.map(r => ({
        ...r,
        aql_qty: 0
      }));

      window.__CURRENT_SIZE_RUNS__ = resetRows;

      renderSizeRuns(resetRows, {
        total_purchase: totalPurchase,
        total_inspect: totalInspect,
        show_aql: false
      });

      return;
    }

    const sampleTotal = getAqlSampleQty(totalPurchase);

    const allocated = allocateAqlQtyBySize(
      window.__CURRENT_SIZE_RUNS__,
      sampleTotal
    );

    window.__CURRENT_SIZE_RUNS__ = allocated;

    renderSizeRuns(allocated, {
      total_purchase: totalPurchase,
      total_inspect: totalInspect,
      show_aql: true
    });
  });

function buildSizeRunsFromRow(row){
  if (!row || typeof row !== "object") return [];

  const idx = [];

  // lấy tất cả index có size_numcode
  for (const k of Object.keys(row)) {
    const m = k.match(/^size_numcode(\d{1,2})$/i);
    if (m) idx.push(m[1]);
  }

  idx.sort((a, b) => Number(a) - Number(b));

  const out = [];

  for (const i of idx) {
    const size = String(row[`size_numcode${i}`] || "").trim();
    if (!size) continue;

    const purchaseQty = Number(row[`size_qty${i}`] ?? 0);

    // ✅ chỉ ẩn khi purchase_qty = 0
    if (!Number.isFinite(purchaseQty) || purchaseQty <= 0) continue;

    out.push({
      size,
      purchase_qty: purchaseQty,
      inspect_qty: 0,
      reject_qty: 0
    });
  }

  return out;
}


function syncSizeRunByMaterial() {
  const mat = String(document.getElementById("mat_codeone")?.value || "").trim();
  if (!mat) {
    renderSizeRuns([], { total_purchase: 0, total_inspect: 0 });
    window.__CURRENT_SIZE_RUNS__ = [];
    return;
  }

  // Lấy tất cả row cùng mat_codeone
  const rows = __poRows.filter(
    r => String(r.mat_codeone || "").trim() === mat
  );

  const sizeMap = new Map();

  rows.forEach(row => {
    for (let i = 1; i <= 40; i++) {
      const idx = String(i).padStart(2, "0");
      const size = String(row[`size_numcode${idx}`] || "").trim();
      const qty = Number(row[`size_qty${idx}`] ?? 0);

      if (!size || !Number.isFinite(qty) || qty <= 0) continue;

      sizeMap.set(size, (sizeMap.get(size) || 0) + qty);
    }
  });

  const merged = Array.from(sizeMap.entries())
    .map(([size, purchase_qty]) => ({
      size,
      purchase_qty,
      inspect_qty: 0,
      reject_qty: 0
    }))
    .sort((a, b) => Number(a.size) - Number(b.size));

  const supplierTotal = merged.reduce((sum, r) => sum + Number(r.purchase_qty || 0), 0);

  renderSizeRuns(merged, {
    total_purchase: supplierTotal,
    total_inspect: 0
  });

  window.__CURRENT_SIZE_RUNS__ = merged;
}
window.addEventListener("app:ready", async() => {
  document.getElementById("mat_codeone")?.addEventListener("change", syncSizeRunByMaterial);
  renderUserFactory();
 bindQcHotkeysModal(); 
  renderQcHotkeySettings();

  // 🚫 Form mới → disable toàn bộ nút phụ
setRIButtonsEnabled(false);

initLanguageSelect();
      const lang = localStorage.getItem('app_lang') || 'en';

  await applyLanguage(lang);
  await initInspectionCategoryDropdown();
  bindRejectReasonUI();

    const form = document.getElementById('item-check-form');
  if (form) {
    form.addEventListener('submit', submitInspectionForm);
  }

const themeToggle = document.getElementById('theme-toggle-input');

function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  localStorage.setItem('theme', theme);
}

const savedTheme = localStorage.getItem('theme') || 'light';
applyTheme(savedTheme);
themeToggle.checked = savedTheme === 'dark';

themeToggle.addEventListener('change', () => {
  applyTheme(themeToggle.checked ? 'dark' : 'light');
});

  document
  .querySelector('input[name="RI_R_qty"]')
  ?.addEventListener('input', updateTotalsAndPercent);
  // ===== INIT 1 LẦN DUY NHẤT =====

  initEnterNextField();
  initLabelLang();
  ensureModalInBody();

  initUserInfo();
  renderMaterialGradeTable();
  bindMaterialGradeEvents();
  updateTotalsAndPercent();

  bindSidebarEvents();
  bindTCEvents?.();
  bindRemarkSignature?.();

  

  autoUpdateRI(); // sinh RI ngay lần đầu

  // session info
  const session = window.kbAPI.getSession?.();
  if (session) {
    const el = document.getElementById('user-info');
    if (el) el.textContent = `${session.user} @ ${session.factory}`;
  }
});


if (poInput) {
  poInput.addEventListener('blur', fetchPOInfoMulti);
  poInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') fetchPOInfoMulti();
  });
}
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('#btn-open-printer-settings');
  if (!btn) return;

  e.preventDefault();
  e.stopPropagation();

  try {
    if (!window.kbAPI?.openPrinterSettings) {
      showToastWarning?.('Printer settings API not found');
      return;
    }
    await window.kbAPI.openPrinterSettings();
  } catch (err) {
    console.error(err);
    showToastError?.('Cannot open printer settings');
  }
});




function showLoading(text = "Loading...", percent = 0, hint = "") {
  const modal = document.getElementById("modal-loading");
  const t = document.getElementById("qc-loading-text");
  const bar = document.getElementById("qc-progress-bar");
  const p = document.getElementById("qc-progress-percent");
  const h = document.getElementById("qc-progress-hint");

  if (!modal) return;
  modal.classList.remove("hidden");

  if (t) t.textContent = text;
  setLoadingProgress(percent, hint);
}

function hideLoading() {
  const modal = document.getElementById("modal-loading");
  if (!modal) return;
  modal.classList.add("hidden");
}

function setLoadingProgress(percent = 0, hint = "") {
  const bar = document.getElementById("qc-progress-bar");
  const p = document.getElementById("qc-progress-percent");
  const h = document.getElementById("qc-progress-hint");

  const v = Math.max(0, Math.min(100, Number(percent) || 0));
  if (bar) bar.style.width = `${v}%`;
  if (p) p.textContent = `${Math.round(v)}%`;
  if (h) h.textContent = hint || "";
}
document.querySelectorAll('.layout-btn').forEach(btn=>{
  btn.onclick = () => {
    const layout = btn.dataset.layout;
    localStorage.setItem('app_layout', layout);

    // gọi main reload layout
    window.kbAPI.changeLayout(layout);
  };
});

const cur = localStorage.getItem('app_layout') || 'leather';
document.querySelector(`[data-layout="${cur}"]`)?.classList.add('btn-primary');

  // ===== UPDATE MODAL =====
// ===== UPDATE MODAL =====
window.openUpdateModal = function(info) {
  if (!info) return;

  const modal = document.getElementById("update-modal");
  if (!modal) return;

  document.getElementById("update-desc").textContent =
    `New version ${info.version}`;

  const notesEl = document.getElementById("update-notes");
  if (notesEl) {
  notesEl.innerHTML = formatReleaseNotes(info.notes);
  }

  modal.classList.remove("hidden");
  modal.classList.add("flex");

  const btnUpdate = document.getElementById("btn-update-now");
  btnUpdate.disabled = false;
  btnUpdate.classList.remove("opacity-60","pointer-events-none");

  btnUpdate.onclick = () => {
    btnUpdate.disabled = true;
    btnUpdate.classList.add("opacity-60","pointer-events-none");
    window.kbAPI.doUpdate();
  };

  document.getElementById("btn-update-skip").onclick = () => {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  };
};


window.kbAPI.onUpdateEvent?.((e)=>{
   if(e.type === "available"){
    openUpdateModal({
      version: e.version,
      notes: e.notes
    });
  }
  if(e.type==="start"){
    showUpdateToast();
    setUpdateProgress(0);
  }
  if(e.type==="progress"){
    setUpdateProgress(e.percent);
  }
  if(e.type==="done"){
    setUpdateProgress(100);
    setTimeout(hideUpdateToast, 800);
  }
  if(e.type==="error"){
    hideUpdateToast();
    alert(e.message);
  }
});




document.getElementById("btn-check-update")
  ?.addEventListener("click", async () => {
    try {
      showLoading("Checking for updates...", 10);

    const btn = document.getElementById("btn-check-update");
btn.disabled = true;
btn.classList.add("opacity-60","pointer-events-none");

const info = await window.kbAPI.checkUpdate();

      hideLoading();
      btn.disabled = false;
btn.classList.remove("opacity-60","pointer-events-none");

      if (!info) {
        showToastSuccess?.(ti("update_new"));
        return;
      }

    } catch (e) {
      hideLoading();
      showToastError?.("Check update failed");
      btn.disabled = false;
btn.classList.remove("opacity-60","pointer-events-none");
    }
  });

function createPOInputRow(value = "") {
  const row = document.createElement("div");
  row.className = "po-input-row flex gap-2";

  row.innerHTML = `
    <div class="input-wrap relative flex-1 mt-2">
      <input
        type="text"
        placeholder="_"
        autocomplete="off"
        value="${String(value).replace(/"/g, '&quot;')}"
        class="po-code-input block w-full h-11 md:h-12 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-base uppercase shadow-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
      />
    </div>

    <button
      type="button"
      class="btn-remove-po inline-flex h-11 md:h-12 w-11 items-center justify-center rounded-xl border border-red-300 bg-white hover:bg-red-50 text-red-600 text-lg font-bold shadow-sm px-2 mt-2"
    >−</button>
  `;

  const input = row.querySelector(".po-code-input");

  input.addEventListener("blur", fetchPOInfoMulti);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") fetchPOInfoMulti();
  });

  row.querySelector(".btn-remove-po")?.addEventListener("click", () => {
    const rows = document.querySelectorAll(".po-input-row");
    if (rows.length === 1) {
      input.value = "";
    } else {
      row.remove();
    }
    syncMainPOValue();
    fetchPOInfoMulti();
  });

  return row;
}

function getAllPOCodes() {
  return Array.from(document.querySelectorAll(".po-code-input"))
    .map(el => el.value.trim())
    .filter(Boolean);
}

function syncMainPOValue() {
  const allPO = getAllPOCodes();
  const hidden = document.getElementById("bill-code-hidden");
  if (hidden) {
    hidden.value = allPO.join(",");
  }
}



    const api = window.kbAPI;

    const btnUploadImage =
        document.getElementById("btn-upload-image");

    const imagePreviewModal =
        document.getElementById("image-preview-modal");

    const imageModalPreview =
        document.getElementById("image-modal-preview");

    const imagePreviewName =
        document.getElementById("image-preview-name");

    const btnSaveImagePreview =
        document.getElementById("btn-save-image-preview");

    const btnDeleteImagePreview =
        document.getElementById("btn-delete-image-preview");

    const btnCloseImageModal =
        document.getElementById("btn-close-image-modal");

    const pathImageInput =
        document.getElementById("path_img");

    const savedImageWrap =
        document.getElementById("saved-image-wrap");

    const savedImagePreview =
        document.getElementById("preview-image");

    const btnRemoveSavedImage =
        document.getElementById("btn-remove-saved-image");

    let pendingImagePath = "";
    let pendingImageName = "";
    let isUploadingImage = false;

    console.log("Image upload init:", {
        apiExists: Boolean(api),
        selectImage: typeof api?.selectImage,
        uploadImage: typeof api?.uploadImage,
        btnUploadImage: Boolean(btnUploadImage),
        imagePreviewModal: Boolean(imagePreviewModal)
    });

    if (!btnUploadImage) {
        console.error("Không tìm thấy #btn-upload-image");
        return;
    }

    if (!api) {
        console.error("Không tìm thấy window.kbAPI");
        btnUploadImage.disabled = true;
        return;
    }

    if (typeof api.selectImage !== "function") {
        console.error(
            "window.kbAPI.selectImage chưa được expose trong preload"
        );

        btnUploadImage.disabled = true;
        return;
    }

    if (typeof api.uploadImage !== "function") {
        console.error(
            "window.kbAPI.uploadImage chưa được expose trong preload"
        );

        btnUploadImage.disabled = true;
        return;
    }

    function localPathToFileUrl(filePath) {
        if (!filePath) return "";

        if (filePath.startsWith("file://")) {
            return filePath;
        }

        const normalizedPath =
            filePath.replace(/\\/g, "/");

        const encodedPath = normalizedPath
            .split("/")
            .map((part, index) => {
                if (
                    index === 0 &&
                    /^[a-zA-Z]:$/.test(part)
                ) {
                    return part;
                }

                return encodeURIComponent(part);
            })
            .join("/");

        return `file:///${encodedPath}`;
    }

    function openImageModal() {
        if (!imagePreviewModal) {
            console.error(
                "Không tìm thấy #image-preview-modal"
            );
            return;
        }

        imagePreviewModal.classList.remove("hidden");
        imagePreviewModal.classList.add("flex");
        document.body.style.overflow = "hidden";
    }

    function closeImageModal() {
        if (!imagePreviewModal) return;

        imagePreviewModal.classList.add("hidden");
        imagePreviewModal.classList.remove("flex");
        document.body.style.overflow = "";
    }

    function clearPendingImage() {
        pendingImagePath = "";
        pendingImageName = "";

        if (imageModalPreview) {
            imageModalPreview.onload = null;
            imageModalPreview.onerror = null;
            imageModalPreview.removeAttribute("src");
        }

        if (imagePreviewName) {
            imagePreviewName.textContent = "";
        }
    }

    function cancelPendingImage() {
        if (isUploadingImage) return;

        clearPendingImage();
        closeImageModal();
    }

    function showSavedImage(imageUrl) {
        if (!imageUrl) return;

        if (savedImagePreview) {
            savedImagePreview.src = imageUrl;
            savedImagePreview.style.display = "block";
        }

        if (savedImageWrap) {
            savedImageWrap.style.display = "block";
        }
    }

    function clearSavedImage() {
        if (pathImageInput) {
            pathImageInput.value = "";
        }

        if (savedImagePreview) {
            savedImagePreview.removeAttribute("src");
            savedImagePreview.style.display = "none";
        }

        if (savedImageWrap) {
            savedImageWrap.style.display = "none";
        }
    }

    function setUploadingState(uploading) {
        isUploadingImage = uploading;

        if (btnSaveImagePreview) {
            btnSaveImagePreview.disabled = uploading;
            btnSaveImagePreview.textContent =
                uploading ? "Đang upload..." : "Save";
        }

        if (btnDeleteImagePreview) {
            btnDeleteImagePreview.disabled = uploading;
        }

        if (btnCloseImageModal) {
            btnCloseImageModal.disabled = uploading;
        }

        btnUploadImage.disabled = uploading;
    }

    function getUploadedImageUrl(result) {
        return (
            result?.url ||
            result?.path ||
            result?.image_url ||
            result?.imageUrl ||
            result?.data?.url ||
            result?.data?.path ||
            result?.data?.image_url ||
            result?.data?.imageUrl ||
            ""
        );
    }

    // Chọn ảnh
    btnUploadImage.addEventListener("click", async () => {
        if (isUploadingImage) return;

        console.log("Đã click Upload Image");

        try {
            // Bắt buộc phải await
            const result = await api.selectImage();

            console.log("selectImage result:", result);

            if (!result) {
                alert("Main process không trả về kết quả.");
                return;
            }

            if (result.canceled) {
                console.log("Người dùng đã hủy chọn ảnh.");
                return;
            }

            if (!result.success) {
                alert(
                    result.message ||
                    "Không thể chọn ảnh."
                );
                return;
            }

            const selectedFilePath =
                result.filePath ||
                result.path ||
                result.filePaths?.[0] ||
                "";

            if (!selectedFilePath) {
                alert("Không nhận được đường dẫn ảnh.");
                return;
            }

            clearPendingImage();

            pendingImagePath = selectedFilePath;

            pendingImageName =
                result.fileName ||
                selectedFilePath
                    .replace(/\\/g, "/")
                    .split("/")
                    .pop() ||
                "Image";

            const previewUrl =
                result.previewUrl ||
                localPathToFileUrl(selectedFilePath);

            console.log("Preview URL:", previewUrl);

            if (!imageModalPreview) {
                alert(
                    "Không tìm thấy thẻ #image-modal-preview"
                );
                return;
            }

            imageModalPreview.onload = () => {
                console.log("Preview ảnh thành công.");
            };

            imageModalPreview.onerror = event => {
                console.error(
                    "Không preview được ảnh:",
                    previewUrl,
                    event
                );

                alert(
                    "Đã chọn ảnh nhưng không thể hiển thị preview."
                );
            };

            imageModalPreview.src = previewUrl;

            if (imagePreviewName) {
                imagePreviewName.textContent =
                    pendingImageName;
            }

            openImageModal();
        } catch (error) {
            console.error("Select image error:", error);

            alert(
                "Không thể mở hộp chọn ảnh.\n\n" +
                (error?.message || String(error))
            );
        }
    });


    function getRelativeImagePath(imageUrl) {
  const value = String(imageUrl || "").trim();

  if (!value) return "";

  if (value.startsWith("/")) {
    return value;
  }

  try {
    return new URL(value).pathname;
  } catch {
    return value;
  }
}
    // Save mới upload
btnSaveImagePreview?.addEventListener(
  "click",
  async event => {
    event.preventDefault();
    event.stopPropagation();

    if (isUploadingImage) return;

    if (!pendingImagePath) {
      alert("Chưa chọn ảnh.");
      return;
    }

    const riNo = String(
      document.getElementById("RI_no")?.value || ""
    ).trim();

    if (!riNo) {
      alert("Chưa có RI_no.");
      return;
    }

    // Lưu lại path ảnh cũ trước khi thay ảnh
    const oldPathImg = String(
      pathImageInput?.value || ""
    ).trim();

    setUploadingState(true);

    try {
      // 1. Upload ảnh mới
      const uploadResult =
        await window.kbAPI.uploadImage(
          pendingImagePath
        );

      if (!uploadResult?.success) {
        throw new Error(
          uploadResult?.message ||
          "Upload ảnh mới thất bại."
        );
      }

      const uploadedUrl =
        getUploadedImageUrl(uploadResult);

      if (!uploadedUrl) {
        throw new Error(
          "Server không trả về đường dẫn ảnh mới."
        );
      }

      const newPathImg =
        getRelativeImagePath(uploadedUrl);

      if (!newPathImg) {
        throw new Error(
          "Không xác định được path ảnh mới."
        );
      }

      // 2. Cập nhật DB sang ảnh mới
      const updateResult =
        await window.kbAPI.updateInspectionImage({
          RI_no: riNo,
          path_img: newPathImg
        });

      if (!updateResult?.success) {
        throw new Error(
          updateResult?.message ||
          "Không cập nhật được ảnh mới vào phiếu."
        );
      }

      /*
       * 3. Chỉ xóa FILE ảnh cũ.
       * Không được đặt path_img = NULL vì DB vừa lưu path mới.
       */
      if (
        oldPathImg &&
        oldPathImg !== newPathImg
      ) {
        const deleteOldResult =
          await window.kbAPI.deleteInspectionImageFile({
            path_img: oldPathImg
          });

        if (!deleteOldResult?.success) {
          // Không làm thất bại toàn bộ vì DB đã chuyển sang ảnh mới
          console.warn(
  "[IMAGE] Không xóa được file cũ:",
  {
    oldPathImg,
    newPathImg,
    result: deleteOldResult,
    message: deleteOldResult?.message,
    status: deleteOldResult?.status
  }
);
        }
      }

      // 4. Cập nhật giao diện
      if (pathImageInput) {
        pathImageInput.value =
          updateResult.path_img || newPathImg;
      }

      await renderInspectionImage(
        updateResult.path_img || newPathImg
      );

      if (
        window.__INSPECTION_DETAIL_CACHE__?.inspection
      ) {
        window.__INSPECTION_DETAIL_CACHE__
          .inspection.path_img =
            updateResult.path_img || newPathImg;
      }

      clearPendingImage();
      closeImageModal();

      alert("Đã thay ảnh thành công.");
    } catch (error) {
      console.error(
        "[IMAGE] Replace image error:",
        error
      );

      alert(
        "Không thể thay ảnh.\n\n" +
        (
          error?.message ||
          "Không xác định được lỗi."
        )
      );
    } finally {
      setUploadingState(false);
    }
  }
);

    btnDeleteImagePreview?.addEventListener(
        "click",
        cancelPendingImage
    );

    btnCloseImageModal?.addEventListener(
        "click",
        cancelPendingImage
    );

    imagePreviewModal?.addEventListener(
        "click",
        event => {
            if (event.target === imagePreviewModal) {
                cancelPendingImage();
            }
        }
    );

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            imagePreviewModal &&
            !imagePreviewModal.classList.contains("hidden")
        ) {
            cancelPendingImage();
        }
    });

btnRemoveSavedImage?.addEventListener(
  "click",
  async event => {
    event.preventDefault();
    event.stopPropagation();

    const confirmed = window.confirm(
      "Bạn có chắc muốn xóa hẳn ảnh này?"
    );

    if (!confirmed) return;

    const riNo = String(
      document
        .getElementById("RI_no")
        ?.value || ""
    ).trim();

    const pathImg = String(
      pathImageInput?.value || ""
    ).trim();

    if (!riNo) {
      alert("Không xác định được RI_no.");
      return;
    }

    if (!pathImg) {
      alert("Phiếu không có ảnh để xóa.");
      return;
    }

    try {
      btnRemoveSavedImage.disabled = true;

      const result =
        await window.kbAPI
          .deleteInspectionImage({
            RI_no: riNo,
            path_img: pathImg
          });

      console.log(
        "[IMAGE] delete result:",
        result
      );

      if (!result?.success) {
        throw new Error(
          result?.message ||
          "Không thể xóa ảnh."
        );
      }

      clearSavedImage();

      // Cập nhật dữ liệu cache hiện tại
      if (
        window
          .__INSPECTION_DETAIL_CACHE__
          ?.inspection
      ) {
        window
          .__INSPECTION_DETAIL_CACHE__
          .inspection
          .path_img = null;
      }

      alert("Đã xóa ảnh thành công.");
    } catch (error) {
      console.error(
        "[IMAGE] delete error:",
        error
      );

      alert(
        "Không thể xóa ảnh.\n\n" +
        (
          error?.message ||
          "Lỗi không xác định."
        )
      );
    } finally {
      btnRemoveSavedImage.disabled = false;
    }
  }
);

    const existingImageUrl =
        pathImageInput?.value?.trim();

    if (existingImageUrl) {
        showSavedImage(existingImageUrl);
    }


async function fetchPOInfoMulti() {
  const tcInput = document.getElementById("tc-code-input");
  const tcVal = tcInput?.value?.trim() || "";
  if (tcVal.length > 0) return;

  const poCodes = getAllPOCodes();

  syncMainPOValue();

  if (!poCodes.length) {
    lastFetchKey = "";
    resetFullMaterialFields();
    return;
  }

  const poCode = poCodes.join(",");
  const fetchKey = `${poCode}|${tcVal}`;
  if (fetchKey === lastFetchKey) return;
  lastFetchKey = fetchKey;

  const loader = document.querySelector(".loader-po");
  loader?.classList.remove("hidden");

  try {
    const data = await window.kbAPI.searchPOSole(poCode);

    materialData = Array.isArray(data) ? data : [];
    __poRows = materialData.map(r => ({ ...r, size_runs: buildSizeRunsFromRow(r) }));

    renderMaterialData(materialData);

    

    const selectBrand = document.getElementById("brand_name_select");
    const brands = [...new Set(materialData.map(item => item.brand_name).filter(Boolean))];

    if (selectBrand) {
      selectBrand.innerHTML =
        '<option value="">-- Brand --</option>' +
        brands.map(b => `<option value="${b}">${b}</option>`).join('');
    }

    if (brands.length === 1 && selectBrand) {
      selectBrand.value = brands[0];
      selectBrand.dispatchEvent(new Event("change"));
      syncSizeRunByMaterial();
    }
  } catch (err) {
    console.error("fetchPOInfoMulti error:", err);
  } finally {
    loader?.classList.add("hidden");
  }
}

const btnAddPO = document.getElementById("btn-add-po");
const poList = document.getElementById("po-input-list");

btnAddPO?.addEventListener("click", () => {
  if (!poList) return;
  poList.appendChild(createPOInputRow());
});


})();
