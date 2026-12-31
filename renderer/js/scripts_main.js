
(() => {

function ti(key, params = {}) {
  let s = window.i18n?.t(key) || key;
  Object.keys(params).forEach(k => {
    s = s.replaceAll(`{{${k}}}`, params[k]);
  });
  return s;
}
   const FACTORY_NAME = {
  GL1: 'LianYing',
  GL2: 'LianShun 1',
  GL3: 'LianShun 2',
  GL4: 'KHRU'
};

const DEFECT_ROWS = [
  {
    qtyId: "colorQty",
    rateId: "colorRate"
  },
  {
    qtyId: "gradingqty",
    rateId: "gradingRate"
  },
  {
    qtyId: "characterQty",
    rateId: "characterRate"
  },
  {
    qtyId: "otherQty",
    rateId: "otherRate"
  }
];

const CATEGORY_FIELD_BY_RM_TYPE = {
  A: 'iwha',
  B: 'iwhb',
  C: 'iwhc',
  D: 'iwhd'
};

async function loadInspectionCategories(rmType, selectedValue = '') {
  const select = document.getElementById('category-select');
  if (!select) return;

  const type = String(rmType || '').toUpperCase();
  if (!CATEGORY_FIELD_BY_RM_TYPE[type]) return;

  const ctx = await window.kbAPI.getAppContext?.();
  const lang = localStorage.getItem('app_lang') || ctx?.lang || 'en';
  const rows = await window.kbAPI.getInspectionCategories({ rmType: type, lang });

  select.replaceChildren(new Option('--', ''));
  (rows || []).forEach(row => {
    const option = new Option(row.label, row.value);
    option.dataset.labelEn = row.labelEn || row.label || '';
    select.add(option);
  });

  select.value = selectedValue || '';
  syncMoistureStandard();
}

function normalizeCategoryMatchText(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function autoSelectInspectionCategory() {
  const select = document.getElementById('category-select');
  const materialName = document.getElementById('RI_mat_ename')?.value || '';
  if (!select || select.value || !materialName.trim()) return '';

  const normalizedMaterialName = normalizeCategoryMatchText(materialName);
  const materialTokens = new Set(normalizedMaterialName.split(/\s+/).filter(Boolean));

  // Explicit business rule: material names containing SOFTEE are categorized as Suede.
  if (materialTokens.has('SOFTEE')) {
    const suedeOption = Array.from(select.options).find(option => {
      if (!option.value) return false;
      const searchable = normalizeCategoryMatchText(
        `${option.dataset.labelEn || ''} ${option.value}`
      );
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

    // Use English DB label for matching, even if the visible option is Vietnamese.
    // Fall back to the reference code if an English label is unavailable.
    const englishLabel = option.dataset.labelEn ||
      option.value.replace(/^IWH[A-D]?_/i, '').replace(/_/g, ' ');
    const categoryTokens = normalizeCategoryMatchText(englishLabel)
      .split(/\s+/)
      .filter(token => token && !ignoredWords.has(token));
    if (!categoryTokens.length) continue;

    const matchedCount = categoryTokens.filter(token => materialTokens.has(token)).length;
    if (!matchedCount) continue;

    // Prefer categories whose English name shares more distinctive words with the material name.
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
  const rmTypeInput = document.getElementById('rm-type-field');
  const categorySelect = document.getElementById('category-select');
  if (!rmTypeInput || !categorySelect || rmTypeInput.dataset.categoryBound === '1') return;

  rmTypeInput.dataset.categoryBound = '1';
  categorySelect.addEventListener('change', syncMoistureStandard);
  rmTypeInput.addEventListener('change', async () => {
    await loadInspectionCategories(rmTypeInput.value, '');
    autoSelectInspectionCategory();
  });

  // Load the default list when the form opens; this does not overwrite a manually selected category.
  return loadInspectionCategories(rmTypeInput.value || 'A').then(() => {
    autoSelectInspectionCategory();
  });
}

function getPositiveNumber(value) {
  const number = Number.parseFloat(value);

  return Number.isFinite(number) && number >= 0
    ? number
    : 0;
}

function getTotalInspectedQuantity() {
  const grades = ["A", "B", "C", "D", "E", "F"];

  const usableQty = grades.reduce((total, grade) => {
    const input = document.querySelector(
      `input[name="RI_${grade}_qty"]`
    );

    return total + getPositiveNumber(input?.value);
  }, 0);

  const rejectQty = getPositiveNumber(
    document.querySelector(
      'input[name="RI_R_qty"]'
    )?.value
  );

  return usableQty + rejectQty;
}

function updateDefectTable() {
  const rejectQty = getPositiveNumber(
    document.querySelector('input[name="RI_R_qty"]')?.value
  );

  let allocatedQty = 0;
  let totalRate = 0;

  DEFECT_ROWS.forEach(row => {
    const qty = getPositiveNumber(
      document.getElementById(row.qtyId)?.value
    );

    allocatedQty += qty;

    const rate = rejectQty > 0
      ? qty * 100 / rejectQty
      : 0;

    totalRate += rate;

    const rateElement =
      document.getElementById(row.rateId);

    if (rateElement) {
      rateElement.textContent =
        `${rate.toFixed(2)}%`;
    }
  });

  const totalDefectElement =
    document.getElementById("totalDefect");

  if (totalDefectElement) {
    totalDefectElement.textContent =
      rejectQty.toFixed(2);
  }

  // Tá»•ng % cá»§a 4 dĂ²ng
  const totalRateElement =
    document.getElementById("totalDefectRate");

  if (totalRateElement) {
    totalRateElement.textContent =
      `${totalRate.toFixed(2)}%`;
  }

  const difference =
    rejectQty - allocatedQty;

  const isValid =
    Math.abs(difference) < 0.005;

  const statusElement =
    document.getElementById(
      "defectAllocationStatus"
    );

  if (statusElement) {
    statusElement.classList.remove(
      "text-emerald-700",
      "text-amber-700",
      "text-red-700"
    );

    if (rejectQty === 0 && allocatedQty === 0) {
      statusElement.textContent = "";
    } else if (isValid) {
      statusElement.textContent = ""
        // `OK ${allocatedQty.toFixed(2)}`;

      statusElement.classList.add(
        "text-emerald-700"
      );
    } else if (difference > 0) {
      statusElement.textContent =
        `R_reject: ${difference.toFixed(2)}`;

      statusElement.classList.add(
        "text-amber-700"
      );
    } else {
      statusElement.textContent =
        `R_reject: ${Math.abs(difference).toFixed(2)}`;

      statusElement.classList.add(
        "text-red-700"
      );
    }
  }

  return {
    rejectQty,
    allocatedQty,
    totalRate,
    difference,
    isValid
  };
}

function bindDefectTableEvents() {
  [
    "colorQty",
    "gradingqty",
    "characterQty",
    "otherQty"
  ].forEach(id => {
    document
      .getElementById(id)
      ?.addEventListener(
        "input",
        updateDefectTable
      );
  });

  document
    .querySelector('input[name="RI_R_qty"]')
    ?.addEventListener(
      "input",
      updateDefectTable
    );

  document
    .querySelectorAll(
      '#grade-tbody input[name^="RI_"][name$="_qty"]'
    )
    .forEach(input => {
      input.addEventListener(
        "input",
        updateDefectTable
      );
    });

  updateDefectTable();
}

window.updateDefectTable =
  updateDefectTable;

function formatReleaseNotes(notes){
  if(!notes) return "<em>No release notes</em>";

  // electron-updater cĂ³ thá»ƒ tráº£ array
  if(Array.isArray(notes)){
    return notes.map(n=>`<div>â€¢ ${n.note}</div>`).join("");
  }

  // string markdown thÆ°á»ng
  return String(notes)
    .replace(/\r?\n/g, "<br>")
    .replace(/^### (.*)$/gm, "<b>$1</b>")
    .replace(/^- /gm, "â€¢ ");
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

    const name = FACTORY_NAME[f] || f || 'â€”';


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
let lastFetchKey = "";   // âœ… PHáº¢I CĂ“

  if (window.__INSPECTION_MAIN_INIT__) return;
  window.__INSPECTION_MAIN_INIT__ = true;
  // cache serial theo tá»«ng phĂºt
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

  // sang phĂºt má»›i â†’ reset serial
  if (riSerialCache.minute !== minute) {
    riSerialCache.minute = minute;
    riSerialCache.serial = 1;
  } else {
    riSerialCache.serial += 1;
  }

  if (riSerialCache.serial > 99) {
    throw new Error('ÄĂ£ vÆ°á»£t quĂ¡ 99 mĂ£ trong cĂ¹ng má»™t phĂºt');
  }

  return `RI${minute}${pad(riSerialCache.serial)}`;
}
function autoUpdateRI() {
  if (DETAIL_MODE) return;

  const riInput = document.getElementById('RI_no');
  if (!riInput ) return; // đŸ”’ CHá»T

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
  // stub Ä‘á»ƒ khĂ´ng crash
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
    // Náº¿u báº¡n chÆ°a tĂ­ch há»£p Swal trong Electron thĂ¬ dĂ¹ng alert cho cháº¯c
    alert(msg);
  }
const RI_ACTION_BUTTON_IDS = [
  '#btn-history',
  '#btn-qc-tool',
  '#btn-export-excel',
  '#btn-export-deckers',
   '#btn-export-qc-summary',
    '#btn-check-tem',
    '#btn-export-excel-main'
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

  // 1ï¸âƒ£ TĂ­nh tá»•ng usable (A â†’ F)
  rows.forEach(r => {
    const qty =
      parseFloat(document.querySelector(`input[data-row="${r}"]`)?.value) || 0;
    usableSum += qty;
  });

  sumQtyEl.textContent = usableSum.toFixed(2);

  // 2ï¸âƒ£ TĂ­nh % vĂ  weighted cho A â†’ F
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

  // 3ï¸âƒ£ Reject (R) â€“ KHĂ”NG tĂ­nh %, KHĂ”NG weighted
  const rQty = Number(
    document.querySelector(`input[name="RI_R_qty"]`)?.value || 0
  );

  // 4ï¸âƒ£ Total shipment = usable + reject
  if (totalShipmentEl) {
    totalShipmentEl.textContent = (usableSum + rQty).toFixed(2);
  }
  updateDefectTable?.();
}





// quan trá»ng: expose ra global cho inline handler / chá»— khĂ¡c gá»i Ä‘Æ°á»£c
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
            // Cáº­p nháº­t pháº§n mĂ u sáº¯c vá»›i giĂ¡ trá»‹ oldMatCode váº«n giá»¯ láº¡i
            const colorLabel = document.getElementById('preview-color-label');
            if (colorLabel) {
                colorLabel.textContent = `${(lang === 'vi' ? 'MĂ u sáº¯c' : (lang === 'km' ? 'á–ááŸŒ' : 'é¡è‰²'))}: (${oldMatCode})`;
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



function convertDateString(dateString) {
  // Táº¡o Ä‘á»‘i tÆ°á»£ng Date tá»« chuá»—i ngĂ y
  const date = new Date(dateString);
  
  // Kiá»ƒm tra náº¿u ngĂ y khĂ´ng há»£p lá»‡
  if (isNaN(date)) {
    console.error("Invalid date string");
    return "";
  }
  
  // Láº¥y nÄƒm, thĂ¡ng vĂ  ngĂ y vá»›i Ä‘á»‹nh dáº¡ng "yyyy-MM-dd"
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');  // ThĂ¡ng tá»« 0 Ä‘áº¿n 11, pháº£i cá»™ng thĂªm 1
  const dd = String(date.getDate()).padStart(2, '0');  // Äáº£m báº£o ngĂ y cĂ³ 2 chá»¯ sá»‘
  
  // Tráº£ vá» giĂ¡ trá»‹ theo Ä‘á»‹nh dáº¡ng "yyyy-MM-dd"
  return `${yyyy}-${mm}-${dd}`;
}


async function loadInspectionDetail(ri_no) {
  clearInterval(window.__RI_AUTO_TIMER__);
  DETAIL_MODE = true;
  lockTC_PO();
  setLoading(true);

  try {
    if (!window.kbAPI?.getInspectionDetail) {
      throw new Error("kbAPI.getInspectionDetail chÆ°a Ä‘Æ°á»£c expose trong preload.js");
    }

    const data = await window.kbAPI.getInspectionDetail(ri_no);
    window.__INSPECTION_DETAIL_CACHE__ = data;
    DETAIL_MODE = true;
setRIButtonsEnabled(true);
    setLoading(false);
const cbFix = document.querySelector('input[type="checkbox"][name="RI_ischanged"]');
if (cbFix) {
  cbFix.checked = Number(data.inspection.RI_ischanged) === 1;
}
    if (!data?.inspection) {
      toastError("KhĂ´ng tĂ¬m tháº¥y dá»¯ liá»‡u");
      return;
    }

    // Náº¡p Ä‘Ăºng nhĂ³m category trÆ°á»›c, rá»“i má»›i gĂ¡n category Ä‘Ă£ lÆ°u vĂ o dropdown.
    const savedRmType = data.inspection.RM_type || 'A';
    const rmTypeField = document.getElementById('rm-type-field');
    if (rmTypeField) rmTypeField.value = savedRmType;
    await loadInspectionCategories(savedRmType, data.inspection.category || '');

  const riDate = convertDateString(data?.inspection?.RI_date) || '';
  const riii = document.getElementById("RI_date");
  if (riii) riii.value = riDate;

    // Fill inputs theo name=""
    Object.keys(data.inspection).forEach((key) => {
      const input = document.querySelector(`[name="${key}"]`);
      if (!input) return;

      let val = data.inspection[key] ?? "";

      // âœ… 1) Checkbox: chá»‰ xá»­ lĂ½ náº¿u input hiá»‡n táº¡i lĂ  checkbox

      if (input.classList.contains("defect-reason-input")) {
  const selectedValues = [
    ...new Set(
      String(val || "")
        .split(/[,;ï¼Œï¼›\r\n]+/)
        .map(value => value.trim())
        .filter(Boolean)
        .map(value => {
          // Há»— trá»£ dá»¯ liá»‡u cÅ© chá»‰ lÆ°u sparse_fur
          if (!value.startsWith("defect_reason.")) {
            return `defect_reason.${value}`;
          }

          return value;
        })
    )
  ];

  input.dataset.selectedReasons =
    JSON.stringify(selectedValues);

  input.value = selectedValues
    .map(value => {
      const option = DEFECT_REASON_OPTIONS.find(
        item => item.value === value
      );

      return option
        ? ti(option.titleKey)
        : value;
    })
    .join(", ");

  updateDefectInputAppearance(input);

  return;
}
      // âœ… 2) Date input: convert format DB -> YYYY-MM-DD
      if (input.type === "date") {
        input.value = key === "send_date" ? (val || "") : convertDateString(val);
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return;
      }

      // âœ… 3) Select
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

      // âœ… 4) Default input/textarea
      input.value = val;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

   // đŸ”§ FIX RI material name
if (data.inspection?.RI_mat_fullname) {
  const cn = document.getElementById("mat_fullname");
  if (cn) cn.value = data.inspection.RI_mat_fullname;
}

if (data.inspection?.RI_mat_oldcode) {
  const oldcode1 = document.getElementById("mat_oldcode");
  if (oldcode1) oldcode1.value = data.inspection.RI_mat_oldcode;
}

if (data.inspection?.RI_mat_fullename) {
  const en = document.getElementById("mat_fullename");
  if (en) en.value = data.inspection.RI_mat_fullename;
}

autoSelectInspectionCategory();
    restoreInspectionMoisture(data.inspection);

const vendSelect = document.getElementById('vend_code_select');
const vendNameInput = document.getElementById('vend_name_input');

const vendCode = data.inspection.RI_vend_code;
const vendName = data.inspection.RI_vend_name;

if (vendSelect && vendCode) {
  let opt = [...vendSelect.options].find(o => o.value === vendCode);
  if (!opt) {
    opt = document.createElement('option');
    opt.value = vendCode;
    opt.text = vendName || vendCode;
    opt.setAttribute('data-vend_name', vendName || '');
    vendSelect.appendChild(opt);
  }
  vendSelect.value = vendCode;
  if (vendNameInput) vendNameInput.value = vendName || '';
}




    // âœ… SYNC SIGNATURE PREVIEW
    const signMap = [
      { key: 'RI_manager_sign',     imgId: 'sign-preview-manager',     hiddenId: 'sign-field-manager' },
      { key: 'RI_storekeeper_sign', imgId: 'sign-preview-storekeeper', hiddenId: 'sign-field-storekeeper' },
      { key: 'RI_inspector_sign',   imgId: 'sign-preview-inspector',   hiddenId: 'sign-field-inspector' },
    ];

    signMap.forEach(({ key, imgId, hiddenId }) => {
      const base64 = data.inspection?.[key];

      // hidden
      const hidden = document.getElementById(hiddenId);
      if (hidden) hidden.value = base64 || '';

      // preview
      const img = document.getElementById(imgId);
      if (!img) return;

      if (base64 && String(base64).startsWith('data:image')) {
        img.src = base64;
        img.style.display = 'block';
      } else {
        img.src = '';
        img.style.display = 'none';
      }
    });

    // âœ… SYNC QTY FROM BACKEND
    const poQty = Number(data.inspection?.RM_po_qty ?? 0);
    const contQty = Number(data.inspection?.RM_container_qty ?? 0);

    const poHidden  = document.getElementById('po-purchase-qty');
    const poDisplay = document.getElementById('po-purchase-qty-display');
    if (poHidden)  poHidden.value  = poQty;
    if (poDisplay) poDisplay.value = poQty;

    const cHidden  = document.getElementById('container-qty');
    const cDisplay = document.getElementById('container-qty-display');
    if (cHidden)  cHidden.value  = contQty;
    if (cDisplay) cDisplay.value = contQty;

    setTimeout(() => {
      updateTotalsAndPercent();
    }, 0);

  } catch (err) {
    console.error(err);
    setLoading(false);
    toastError(err.message || "Load detail failed");
  }
}


  // expose function náº¿u báº¡n cáº§n gá»i tá»« nÆ¡i khĂ¡c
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
  poInput.readOnly = false;   // âœ… LUĂ”N CHO GĂ• KHI Má»I VĂ€O
  poInput.disabled = false;
}

// renderMaterialGradeTable();    // Ä‘áº£m báº£o Aâ€“F tá»“n táº¡i
// bindMaterialGradeEvents();     // bind láº¡i input
// updateTotalsAndPercent();      // tĂ­nh láº¡i



let sidebarInspectionData = [];

async function loadSidebarInspections(rmType = 'A') {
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
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const checkedQtyText = checkedQty.toLocaleString('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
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
        <!-- âœ… ACTION: DELETE ICON -->
        <td class="px-2 py-1 text-center">
          <button
            type="button"
            class="btn-delete-row"
            data-del="${row.RI_no}"
            title="XĂ³a biĂªn báº£n"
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

  // đŸ”¥ bind láº¡i delete event (ráº¥t quan trá»ng)
  tbody.querySelectorAll('button[data-del]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation(); // khĂ´ng trigger click row
      const ri = btn.getAttribute('data-del');
      confirmDelete?.(ri);
    });
  });

  const tip = document.getElementById('po-tooltip');

tbody.querySelectorAll('.po-cell').forEach(el => {
  el.addEventListener('click', (e) => {
    e.stopPropagation();             // khá»i áº£nh hÆ°á»Ÿng row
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


function getPositiveNumber(value) {
  const number = Number.parseFloat(value);

  if (!Number.isFinite(number) || number < 0) {
    return 0;
  }

  return number;
}


function getPositiveNumber(value) {
  const number = Number.parseFloat(value);

  if (!Number.isFinite(number) || number < 0) {
    return 0;
  }

  return number;
}

function updateDefectTable() {
  const rejectInput = document.querySelector(
    'input[name="RI_R_qty"]'
  );

  const totalDefectElement =
    document.getElementById("totalDefect");

  const totalRateElement =
    document.getElementById("totalDefectRate");

  const statusElement =
    document.getElementById("defectAllocationStatus");

  const totalRow =
    document.getElementById("defectTotalRow");

  const rejectQty = getPositiveNumber(
    rejectInput?.value
  );

  let allocatedQty = 0;

  DEFECT_ROWS.forEach(row => {
    const qtyInput =
      document.getElementById(row.qtyId);

    const rateElement =
      document.getElementById(row.rateId);

    const qty = getPositiveNumber(
      qtyInput?.value
    );

    allocatedQty += qty;

    // Rate tá»«ng loáº¡i lá»—i
    const rate = rejectQty > 0
      ? qty / rejectQty * 100
      : 0;

    if (rateElement) {
      rateElement.textContent =
        `${rate.toFixed(2)}%`;
    }
  });

  // Defective Total = R_Reject
  if (totalDefectElement) {
    totalDefectElement.textContent =
      rejectQty.toFixed(2);
  }

  // Tá»•ng tá»· lá»‡ Ä‘Ă£ phĂ¢n loáº¡i
  const totalRate = rejectQty > 0
    ? allocatedQty / rejectQty * 100
    : 0;

  if (totalRateElement) {
    totalRateElement.textContent =
      `${totalRate.toFixed(2)}%`;
  }

  const difference =
    rejectQty - allocatedQty;

  const isValid =
    Math.abs(difference) < 0.005;

  if (statusElement) {
    statusElement.classList.remove(
      "text-emerald-700",
      "text-amber-700",
      "text-red-700"
    );

    if (rejectQty === 0 && allocatedQty === 0) {
      statusElement.textContent = "";
    } else if (isValid) {
      statusElement.textContent =
        `ÄĂ£ phĂ¢n loáº¡i Ä‘á»§ ${allocatedQty.toFixed(2)}`;

      statusElement.classList.add(
        "text-emerald-700"
      );
    } else if (difference > 0) {
      statusElement.textContent =
        `CĂ²n láº¡i ${difference.toFixed(2)}`;

      statusElement.classList.add(
        "text-amber-700"
      );
    } else {
      statusElement.textContent =
        `VÆ°á»£t ${Math.abs(difference).toFixed(2)}`;

      statusElement.classList.add(
        "text-red-700"
      );
    }
  }

  if (totalRow) {
    const isOver = allocatedQty > rejectQty;

    totalRow.classList.toggle(
      "bg-red-100",
      isOver
    );

    totalRow.classList.toggle(
      "bg-amber-100",
      !isOver
    );
  }

  return {
    rejectQty,
    allocatedQty,
    totalRate,
    difference,
    isValid
  };
}


function bindDefectTableEvents() {
  const inputIds = [
    "colorQty",
    "gradingqty",
    "characterQty",
    "otherQty"
  ];

  inputIds.forEach(id => {
    document
      .getElementById(id)
      ?.addEventListener(
        "input",
        updateDefectTable
      );
  });

  document
    .querySelector('input[name="RI_R_qty"]')
    ?.addEventListener(
      "input",
      updateDefectTable
    );

  updateDefectTable();
}

window.updateDefectTable =
  updateDefectTable;

function updateDefectTable() {
  const rejectInput = document.querySelector(
    'input[name="RI_R_qty"]'
  );

  const totalDefectElement =
    document.getElementById("totalDefect");

  const statusElement =
    document.getElementById("defectAllocationStatus");

  const totalRow =
    document.getElementById("defectTotalRow");

  const rejectQty = getPositiveNumber(
    rejectInput?.value
  );

  let allocatedQty = 0;

  DEFECT_ROWS.forEach(row => {
    const qtyInput =
      document.getElementById(row.qtyId);

    const rateElement =
      document.getElementById(row.rateId);

    const qty = getPositiveNumber(
      qtyInput?.value
    );

    allocatedQty += qty;

    const rate = rejectQty > 0
      ? qty * 100 / rejectQty
      : 0;

    if (rateElement) {
      rateElement.textContent =
        `${rate.toFixed(2)}%`;
    }
  });

  // Defective Total luĂ´n láº¥y tá»« R_Reject
  if (totalDefectElement) {
    totalDefectElement.textContent =
      rejectQty.toFixed(2);
  }

  const difference = rejectQty - allocatedQty;

  // Cho phĂ©p sai sá»‘ nhá» do sá»‘ tháº­p phĂ¢n
  const isValid =
    Math.abs(difference) < 0.005;

  if (statusElement) {
    statusElement.classList.remove(
      "text-emerald-700",
      "text-amber-700",
      "text-red-700"
    );

    if (rejectQty === 0 && allocatedQty === 0) {
      statusElement.textContent = "";
    } else if (isValid) {
      statusElement.textContent =""
        // `OK ${allocatedQty.toFixed(2)}`;

      statusElement.classList.add(
        "text-emerald-700"
      );
    } else if (difference > 0) {
      statusElement.textContent =
        `R_Reject: ${difference.toFixed(2)}`;

      statusElement.classList.add(
        "text-amber-700"
      );
    } else {
      statusElement.textContent =
        `R_Reject: ${Math.abs(difference).toFixed(2)}`;

      statusElement.classList.add(
        "text-red-700"
      );
    }
  }

  if (totalRow) {
    totalRow.classList.toggle(
      "bg-red-100",
      !isValid && allocatedQty > rejectQty
    );

    totalRow.classList.toggle(
      "bg-amber-100",
      isValid || allocatedQty <= rejectQty
    );
  }

  return {
    rejectQty,
    allocatedQty,
    difference,
    isValid
  };
}

window.updateDefectTable = updateDefectTable;

function bindDefectTableEvents() {
  const inputIds = [
    "colorQty",
    "gradingqty",
    "characterQty",
    "otherQty"
  ];

  inputIds.forEach(id => {
    document
      .getElementById(id)
      ?.addEventListener(
        "input",
        updateDefectTable
      );
  });

  document
    .querySelector('input[name="RI_R_qty"]')
    ?.addEventListener(
      "input",
      updateDefectTable
    );

  updateDefectTable();
}

window.bindDefectTableEvents =
  bindDefectTableEvents;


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

    // đŸ”¥ LOAD PRINTER LIST Táº I ÄĂ‚Y
    await loadPrinterList();
  };
}


if (close && modalSetting) {
  close.onclick = () => modalSetting.classList.add('hidden');
}

// click backdrop Ä‘á»ƒ Ä‘Ă³ng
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

  // xá»­ lĂ½ delete tháº­t á»Ÿ Ä‘Ă¢y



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
function openCheckTemModal(res){
  document.getElementById("ct-ri").textContent = res?.ri_no || "â€”";
  document.getElementById("ct-total").textContent = res?.total_tem ?? 0;

  const tbody = document.getElementById("ct-tbody");
  if (!tbody) return;

  const rows = Array.isArray(res?.rows) ? res.rows : [];
  const toNum = v => Number(v ?? 0) || 0;

  const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[m]));

  const mkDefect = (x) => {
    const a = String(x?.RID_rank || "").trim();
    const b = String(x?.RID_color || "").trim();
    const c = String(x?.RID_Failtype || "").trim();
    return [a,b,c].filter(Boolean).join(" / ");
  };

  const countGt0 = (lines) => (lines||[]).reduce((a, x) => a + (toNum(x.RID_qty) > 0 ? 1 : 0), 0);
  const sumGt0   = (lines) => (lines||[]).reduce((a, x) => a + (toNum(x.RID_qty) > 0 ? toNum(x.RID_qty) : 0), 0);

  const isLineLevel = rows.some(r => r && ("RID_seqno" in r) && ("RID_qty" in r));

  let groups = [];

  if (isLineLevel) {
    const mp = new Map();
    rows.forEach(l => {
      const rid = l.RID_no ?? l.RID ?? "";
      if (!mp.has(rid)) mp.set(rid, { RID_no: rid, lines: [] });
      mp.get(rid).lines.push(l);
    });

    groups = [...mp.values()].map(g => {
      const posLines = g.lines.filter(x => toNum(x.RID_qty) > 0);

      const defects = [...new Set(
        posLines.map(mkDefect).filter(Boolean)
      )].join(", ");

      return {
        RID_no: g.RID_no,
        totalRow: countGt0(g.lines),
        qtySum: sumGt0(g.lines),
        defect: defects || "â€”",
      };
    });
  } else {
    groups = rows.map(r => {
      const lines =
        Array.isArray(r.lines) ? r.lines :
        Array.isArray(r.items) ? r.items :
        Array.isArray(r.details) ? r.details : [];

      const totalRow = r.lines_qty_gt0 != null ? toNum(r.lines_qty_gt0) : countGt0(lines);

      const qtySum =
        r.qty_sum_gt0 != null ? toNum(r.qty_sum_gt0) :
        (lines.length ? sumGt0(lines) : toNum(r.qty_sum));

      // defect: Æ°u tiĂªn ngay trĂªn row, fallback tá»« lines (RID_qty>0)
      let defect = mkDefect(r);
      if (!defect && lines.length){
        const posLines = lines.filter(x => toNum(x.RID_qty) > 0);
        defect = [...new Set(posLines.map(mkDefect).filter(Boolean))].join(", ");
      }

      return {
        RID_no: r.RID_no ?? r.RID ?? "",
        totalRow,
        qtySum,
        defect: defect || "â€”",
      };
    });
  }

  const totalRowAll = groups.reduce((s, g) => s + toNum(g.totalRow), 0);
  document.getElementById("ct-total-row").textContent = totalRowAll;

  if (!groups.length){
    tbody.innerHTML = `<tr><td colspan="5" class="empty">KhĂ´ng cĂ³ dá»¯ liá»‡u</td></tr>`;
    return;
  }

 tbody.innerHTML = res.rows.map((r, i) => `
  <tr>
    <td class="right">${i + 1}</td>
    <td><span class="code-pill">${r.RID_no}</span></td>
    <td class="fail"><span class="pill">${r.defect || 'â€”'}</span></td>
    <td class="right">${r.lines_qty_gt0}</td>
    <td class="right">${Number(r.qty_sum || 0).toFixed(2)}</td>
  </tr>
`).join("");

}





const sidebar  = document.getElementById('inspection-sidebar');
const toggleBtn = document.getElementById('sidebar-toggle');
const closeBtn  = document.getElementById('sidebar-close');

function openSidebar(rmType = 'A') {
      if (!sidebar) return; // đŸ‘ˆ CHá»T CHáº¶N
  // reset filter (náº¿u cĂ³)
  const ids = ['filter-ri-no','filter-po','filter-vendor','filter-material','filter-date','filter-created'];
  ids.forEach(id => document.getElementById(id) && (document.getElementById(id).value = ''));

  // hiá»‡n sidebar
  sidebar.classList.remove('-translate-x-full');
  sidebar.classList.add('translate-x-0');

  // load data
  loadSidebarInspections?.(rmType);
}

function closeSidebar() {
  // reset filter (náº¿u cĂ³)
    if (!sidebar) return; // đŸ‘ˆ CHá»T CHáº¶N
  const ids = ['filter-ri-no','filter-po','filter-vendor','filter-material','filter-date','filter-created'];
  ids.forEach(id => document.getElementById(id) && (document.getElementById(id).value = ''));

  // áº©n sidebar
  sidebar.classList.add('-translate-x-full');
  sidebar.classList.remove('translate-x-0');
}

// gáº¯n click
// document.addEventListener('DOMContentLoaded', () => {
//   if (toggleBtn) toggleBtn.addEventListener('click', () => openSidebar('A'));
//   if (closeBtn)  closeBtn.addEventListener('click', closeSidebar);
// });
function closeCheckTemModal(){
  const m = document.getElementById("check-tem-modal");
  if (!m) return;
  m.classList.add("hidden");
  m.classList.remove("flex");
}

// bind sau khi DOM Ä‘Ă£ cĂ³
// bind sau khi DOM Ä‘Ă£ cĂ³
function bindSidebarEvents() {
  const toggleBtn = document.getElementById('sidebar-toggle');
  const closeBtn  = document.getElementById('sidebar-close');
  const tbody     = document.getElementById('sidebar-inspection-table');

  if (toggleBtn) toggleBtn.addEventListener('click', () => openSidebar('A'));
  if (closeBtn)  closeBtn.addEventListener('click', closeSidebar);

  if (!tbody) return;

  // ThĂªm sá»± kiá»‡n dblclick vĂ o tbody
  tbody.addEventListener('dblclick', function(e) {
    const row = e.target.closest('tr');
    if (!row) return;

    const ri_no = row.cells?.[1]?.innerText?.trim();  // Láº¥y giĂ¡ trá»‹ ri_no tá»« cá»™t thá»© 2
    if (!ri_no) return;

    // Gá»i hĂ m láº¥y chi tiáº¿t báº£n kiá»ƒm tra
    loadInspectionDetail?.(ri_no); 
    closeSidebar();  // ÄĂ³ng sidebar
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


  // Touch hold (giá»¯ ngĂ³n tay trĂªn thiáº¿t bá»‹ di Ä‘á»™ng)
  let pressTimer = null;
  tbody.addEventListener('touchstart', function(e) {
    const row = e.target.closest('tr');
    if (!row) return;

    pressTimer = setTimeout(() => {
      const ri_no = row.cells?.[1]?.innerText?.trim(); // Láº¥y giĂ¡ trá»‹ ri_no tá»« cá»™t thá»© 2
      if (!ri_no) return;

  setRIButtonsEnabled(true); // âœ…
      loadInspectionDetail?.(ri_no); // Gá»i hĂ m láº¥y chi tiáº¿t báº£n kiá»ƒm tra
      closeSidebar(); // ÄĂ³ng sidebar
    }, 500);
  });

  tbody.addEventListener('touchend', () => clearTimeout(pressTimer));
  tbody.addEventListener('touchmove', () => clearTimeout(pressTimer));
}

window.bindSidebarEvents = bindSidebarEvents;


// window.addEventListener('DOMContentLoaded', function() {
//   bindSidebarEvents();
// });

document.addEventListener("change", (e) => {
  if (e.target?.id === "RI_allow_over_qty" && e.target.checked) {
    showToastWarning("â ï¸ ÄĂ£ báº­t cháº¿ Ä‘á»™ cho phĂ©p lÆ°u vÆ°á»£t RM_po_qty + 1%");
  }
});



async function submitInspectionForm(e) {
  clearInterval(window.__RI_AUTO_TIMER__);
  e.preventDefault();

  const form = document.getElementById('item-check-form');
  if (!form) return;

  // 1ï¸âƒ£ má»Ÿ khĂ³a select bá»‹ disabled
  const lockedIds = ['brand_name_select', 'mat_codeone', 'vend_code_select'];
  lockedIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.disabled) {
      el.dataset.wasDisabled = '1';
      el.disabled = false;
    }
  });
  

  // Infer category from the English material name only when the user has not selected one.
  autoSelectInspectionCategory();

  // 2ï¸âƒ£ collect payload
  const fd = new FormData(form);
  const payload = Object.fromEntries(fd.entries());

  // Defect reason: gá»­i key, khĂ´ng gá»­i text Ä‘ang hiá»ƒn thá»‹
form.querySelectorAll(".defect-reason-input[name]")
  .forEach(input => {
    let selectedValues = [];

    try {
      selectedValues = JSON.parse(
        input.dataset.selectedReasons || "[]"
      );
    } catch (error) {
      console.warn(
        "[Defect reason] Invalid selectedReasons:",
        error
      );

      selectedValues = [];
    }

    const uniqueValues = [
      ...new Set(
        selectedValues
          .map(value => String(value || "").trim())
          .filter(Boolean)
      )
    ];

    payload[input.name] = uniqueValues.join(", ");
  });

  // đŸ”¥ FIX RI_ischanged â†’ 0 / 1
  const cb = form.querySelector('input[name="RI_ischanged"]');
  payload.RI_ischanged = cb?.checked ? 1 : 0;

  // đŸ”¥ FORCE RI_no
  payload.RI_no = document.getElementById('RI_no')?.value || null;


  // 3ï¸âƒ£ khĂ³a láº¡i select
  lockedIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.dataset.wasDisabled === '1') {
      el.disabled = true;
      delete el.dataset.wasDisabled;
    }
  });

  // 4ï¸âƒ£ disable button
  const btn = form.querySelector('button[type="submit"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Waiting...';
  }

  try {
    console.log('SUBMIT PAYLOAD:', payload);
    // đŸ‘‰ CHECK á» ÄĂ‚Y:
    // RI_ischanged: 0 | 1

await window.kbAPI.saveInspection(payload);

DETAIL_MODE = true;
setRIButtonsEnabled(true);

showToastSuccess('âœ… Saved successfully');


const ri_no = payload.RI_no;

 console.log('SUBMIT PAYLOAD:!@@@@', payload);

if (ri_no) {
  await loadInspectionDetail(ri_no);
}
  } catch (err) {
    console.error(err);
    showToastError(err?.message || 'âŒ Save failed');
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

//   // láº¥y ri_no
//   const riNoEl = document.querySelector('[name="RI_no"]');
//   const ri_no = riNoEl ? riNoEl.value : "";

//   const rows = document.querySelectorAll('#history-modal tbody tr');
//   rows.forEach((row, idx) => {
//     const sliceNO = idx + 1;

//     const originEl = row.querySelector('input[name^="history"][name$="[origin]"]');
//     const actualEl = row.querySelector('input[name^="history"][name$="[actual]"]');

//     const origin = originEl ? originEl.value : "";
//     const actual = actualEl ? actualEl.value : "";

//     // bá» qua náº¿u cáº£ 2 rá»—ng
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
//     showToastSuccess("KhĂ´ng cĂ³ dĂ²ng nĂ o Ä‘á»ƒ lÆ°u!");
//     return;
//   }

//   try {
//     // IPC (fake)
//     await window.kbAPI.saveHistory(records);
//     showToastSuccess("âœ… Saved history (fake)!");
//     closeHistoryModal?.();
//   } catch (err) {
//     console.error(err);
//     showToastError("âŒ LÆ°u tháº¥t báº¡i (fake)");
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
  const poSelect  = document.getElementById('bill-code-select');
  const poInput   = document.getElementById('bill-code-input');
  const poDisplay = document.getElementById('po-selected-display');

  if (poSelect) {
    poSelect.innerHTML = "";
    poSelect.classList.add('hidden');
  }
  if (poInput) {
    poInput.classList.remove('hidden');
    poInput.readOnly = false;
    poInput.value = "";
  }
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

  // đŸ‘‰ AUTO select náº¿u chá»‰ cĂ³ 1 material
 if (materials.length === 1 && brands.length === 1 && vendors.length === 1) {
    matSelect.value = materials[0];
    brandSelect.value = brands[0];
    vendorSelect.value = vendors[0]; // Cáº­p nháº­t giĂ¡ trá»‹ Manufacturer tá»± Ä‘á»™ng
    updateMaterialNamesAndVendor(); // gá»i tay 1 láº§n
  } else {
    if (materials.length === 1) matSelect.dispatchEvent(new Event('change'));
    if (brands.length === 1) brandSelect.dispatchEvent(new Event('change'));
    if (vendors.length === 1) vendorSelect.dispatchEvent(new Event('change')); // Náº¿u chá»‰ cĂ³ 1 vendor thĂ¬ chá»n luĂ´n
  }

}

window.renderMaterialData = renderMaterialData;

poSelect.addEventListener('mousedown', function (e) {
  if (e.target.tagName !== 'OPTION') return;

  e.preventDefault();
  e.target.selected = !e.target.selected;

  // đŸ”¥ FORCE REPAINT
  poSelect.blur();
  poSelect.focus();

  poSelect.dispatchEvent(new Event('change'));
});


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

  // reset PO má»—i láº§n TC Ä‘á»•i
  if (poSelect) {
    poSelect.innerHTML = "";
    poSelect.classList.add('hidden');
  }
if (poInput) {
  poInput.classList.remove('hidden');
  poInput.readOnly = true;    // âœ… KHĂ“A PO KHI CĂ“ TC
  poInput.value = "";
}
  if (poDisplay) poDisplay.textContent = "";

  // TC rá»—ng
  if (tcCode === "") {
    resetFullMaterialFields();
    loader?.classList.add("hidden");
    poInput?.classList.remove('bg-gray-100', 'cursor-not-allowed');
    return;
  }
  // TC quĂ¡ ngáº¯n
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

    // ===== AUTO FILL QTY AFTER TC SEARCH =====

    

    // khĂ³a PO input náº¿u báº¡n muá»‘n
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
   if (DETAIL_MODE) return; // đŸ”¥ CHá»T CHáº¶N
  const matSelect = document.getElementById('mat_codeone');
  const brandSelect = document.getElementById('brand_name_select');
  const vendSelect = document.getElementById('vend_code_select');

  if (!matSelect || !brandSelect || !vendSelect) return;

  const mat_codeone = matSelect.value || "";
  const brand_name = brandSelect.value || "";

  // Æ°u tiĂªn trĂ¹ng cáº£ mat + brand
  const item =
    materialData.find(x => x.mat_codeone === mat_codeone && x.brand_name === brand_name) ||
    materialData.find(x => x.mat_codeone === mat_codeone) ||
    {};

  // gá»i qty (fake IPC)
  try { await fetchPoQtyForRow(item); } catch (e) { console.warn(e); }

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

  // ===== FILL PO THEO MATERIAL ÄĂNG =====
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

        // multiple select: default selected all (giá»‘ng báº¡n)
        poSelect.innerHTML = poList.map(p => `<option value="${p}" selected>${p}</option>`).join('');
        poSelect.dispatchEvent(new Event('change'));
      }

      if (poList.length === 1) {
        poInput.value = poList[0];
        poDisplay.textContent = poList[0]; // báº¡n muá»‘n "Selected:" thĂ¬ tá»± thĂªm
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

// bind event an toĂ n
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

  // lá»c vendor theo mat + brand
  let filtered = materialData.filter(x =>
    x.mat_codeone === mat_codeone && (brand_name ? x.brand_name === brand_name : true)
  );

  // náº¿u chÆ°a chá»n brand -> thá»­ auto chá»n náº¿u chá»‰ cĂ³ 1 brand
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

  // âŒ KHĂ”NG cháº·n PO chá»‰ vĂ¬ TC cĂ³ giĂ¡ trá»‹
  if (tcVal.length > 0) return;

  // đŸ”‘ key Ä‘á»ƒ trĂ¡nh fetch trĂ¹ng NGá»® Cáº¢NH
  const fetchKey = `${poCode}|${tcVal}`;
  if (fetchKey === lastFetchKey) return;
  lastFetchKey = fetchKey;

  const loader = document.querySelector(".loader-po");

  // PO quĂ¡ ngáº¯n â†’ KHĂ”NG fetch, KHĂ”NG wipe form
  if (poCode.length < 2) {
    loader?.classList.add("hidden");
    return;
  }

  loader?.classList.remove("hidden");

  try {
    const data = await window.kbAPI.searchPO(poCode);
    materialData = Array.isArray(data) ? data : [];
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

    // auto chá»n brand náº¿u chá»‰ cĂ³ 1
    if (brands.length === 1 && selectBrand) {
      selectBrand.value = brands[0];
      selectBrand.dispatchEvent(new Event('change'));
    }

  } catch (err) {
    console.error('fetchPOInfo error:', err);
  } finally {
    loader?.classList.add("hidden");
  }
}

window.fetchPOInfo = fetchPOInfo;

// (function () {
//   const sfKeywords = ['sf', 'ri_sf', 'sf_qty', 'ri_sf_qty'];
//   const candidates = Array.from(document.querySelectorAll('input.qty-input, input[name^="RI_"][name$="_qty"]'));

//   const gradeInputs = candidates.filter(input => {
//     const name = (input.name || '').toLowerCase().trim();
//     return /^ri_[a-f]_qty$/i.test(name);
//   });

//   gradeInputs.forEach(input => {
//     const name = (input.name || '').toLowerCase();
//     const isSF = sfKeywords.some(k => k && name.includes(k.toLowerCase()));
//     if (isSF) {
//       input.readOnly = false;
//       input.classList.remove('qty-readonly', 'bg-gray-50', 'text-gray-600', 'cursor-not-allowed');
//       return;
//     }
//     input.readOnly = true;
//     input.classList.add('qty-readonly', 'bg-gray-50', 'text-gray-600', 'cursor-not-allowed');
//   });
// })();
// document.getElementById('RID_LabDate')?.addEventListener('change', function () {
//   if (!this.value) return;
//   const parts = this.value.split('-');
//   this.setAttribute('data-display', `${parts[0]}/${parts[1]}/${parts[2]}`);
// });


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
  const poVal = poInput.value.trim();

  // ===== CASE 1: cĂ³ TC â†’ khĂ³a PO =====
  if (tcVal.length > 0) {
    poInput.readOnly = true;
    poInput.classList.add('bg-gray-100', 'cursor-not-allowed');
    poSelect?.classList.add('hidden');
    return;
  }

  // ===== CASE 2: cĂ³ PO â†’ khĂ³a TC =====
  if (poVal.length > 0) {
    tcInput.readOnly = true;
    tcInput.classList.add('bg-gray-100', 'cursor-not-allowed');
    return;
  }

  // ===== CASE 3: cáº£ 2 rá»—ng â†’ má»Ÿ cáº£ 2 =====
  poInput.readOnly = false;
  poInput.classList.remove('bg-gray-100', 'cursor-not-allowed');

  tcInput.readOnly = false;
  tcInput.classList.remove('bg-gray-100', 'cursor-not-allowed');
}

window.syncTC_PO = syncTC_PO;

tcInput?.addEventListener('input', syncTC_PO);
// window.addEventListener('DOMContentLoaded', syncTC_PO);

// update hidden input khi select thay Ä‘á»•i
poSelect?.addEventListener('change', function () {
  const arr = [...poSelect.selectedOptions].map(o => o.value);
  if (poInput) poInput.value = arr.join(',');
  if (poDisplay) poDisplay.textContent = arr.length ? arr.join(', ') : "";

  if (poInput) poInput.readOnly = false;
  fetchPoQtyCurrentSelection();
});

// multi-select click nhÆ° báº¡n


const poTooltip = document.getElementById('po-tooltip');

poInput.addEventListener('click', (e)=>{
  const val = poInput.value?.trim();
  if(!val) return;

  const r = poInput.getBoundingClientRect();
  poTooltip.textContent = val;

  poTooltip.style.left = r.left + 'px';
  poTooltip.style.top  = (r.bottom + 8) + 'px';

  poTooltip.style.display = 'block';
  requestAnimationFrame(()=> poTooltip.classList.add('show'));

  e.stopPropagation();
});

document.addEventListener('click', ()=>{
  poTooltip.classList.remove('show');
  setTimeout(()=> poTooltip.style.display='none', 140);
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
    console.log("đŸ–¨ï¸ Printer cleared");
    return;
  }

  localStorage.setItem("QC_PRINTER_NAME", name);
  console.log("đŸ–¨ï¸ Printer saved:", name);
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
       â­ ${p.displayName}
     </span>`
  : p.displayName;

    select.appendChild(opt);
  });

  // đŸ”¥ Æ¯U TIĂN PRINTER ÄĂƒ SAVE
  if (savedPrinter && printers.some(p => p.name === savedPrinter)) {
    select.value = savedPrinter;
    console.log("đŸ–¨ï¸ Restore saved printer:", savedPrinter);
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

  const poList = document.getElementById('bill-code-input')?.value?.trim() || "";
  const matCode = document.getElementById('mat_codeone')?.value?.trim() || "";
  const tcCode  = document.getElementById('tc-code-input')?.value?.trim() || "";

  if (!poList || !matCode) return;

  try {
    const json = await window.kbAPI.getPoQtyCombined({ po_list: poList, mat_code: matCode, tc: tcCode });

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
  } catch (err) {
    console.error("fetchPoQtyCurrentSelection error:", err);
  }
}
window.fetchPoQtyCurrentSelection = fetchPoQtyCurrentSelection;
async function fetchPoQtyForRow(row) {
  if (DETAIL_MODE) return;

  const poList = row?.polist || document.getElementById('bill-code-input')?.value?.trim() || "";
  const matCode = row?.mat_code || row?.mat_codeone || "";
  const tcCode  = document.getElementById('tc-code-input')?.value?.trim() || "";

  if (!poList || !matCode) return;

  try {
    const json = await window.kbAPI.getPoQtyCombined({ po_list: poList, mat_code: matCode, tc: tcCode });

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

  // Ná»™i dung text thĂ´ng thÆ°á»ng
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.dataset.i18n;
    el.textContent = ti(key);
  });

  // Placeholder input
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    const key = el.dataset.i18nPlaceholder;
    el.placeholder = ti(key);
  });

  // aria-label
  document.querySelectorAll("[data-i18n-aria-label]").forEach(el => {
    const key = el.dataset.i18nAriaLabel;
    el.setAttribute("aria-label", ti(key));
  });

  updateLabels?.();

  // Cáº­p nháº­t láº¡i giĂ¡ trá»‹ hiá»ƒn thá»‹ cá»§a lĂ½ do lá»—i
  refreshDefectReasonLanguage?.();

  console.log("đŸŒ Language applied:", lang);
}
function initLanguageSelect() {
  const select = document.getElementById('lang-select');
  if (!select) return;

  // 1ï¸âƒ£ load tá»« localStorage
  const savedLang = localStorage.getItem('app_lang') || 'en';
  select.value = savedLang;

  // 2ï¸âƒ£ apply ngay khi app má»Ÿ
  applyLanguage(savedLang);

  // 3ï¸âƒ£ nghe change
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

  bindFailtypeUI(); // <-- THĂM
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
    optOff.textContent = "â€” Off â€”";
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


/* =========================================================
   DEFECT REASON MODAL
========================================================= */

const DEFECT_REASON_OPTIONS = [
  {
    id: "defect-a",
    code: "A",
    value: "defect_reason.long_fur_around_wound_opening",
    titleKey: "defect_reason.long_fur_around_wound_opening"
  },
  {
    id: "defect-b",
    code: "B",
    value: "defect_reason.vascular_pattern",
    titleKey: "defect_reason.vascular_pattern"
  },
  {
    id: "defect-c",
    code: "C",
    value: "defect_reason.color_ng",
    titleKey: "defect_reason.color_ng"
  },
  {
    id: "defect-d",
    code: "D",
    value: "defect_reason.scar",
    titleKey: "defect_reason.scar"
  },
  {
    id: "defect-e",
    code: "E",
    value: "defect_reason.loose_skin",
    titleKey: "defect_reason.loose_skin"
  },
  {
    id: "defect-f",
    code: "F",
    value: "defect_reason.broken_skin",
    titleKey: "defect_reason.broken_skin"
  },
  {
    id: "defect-g",
    code: "G",
    value: "defect_reason.long_fur",
    titleKey: "defect_reason.long_fur"
  },
  {
    id: "defect-h",
    code: "H",
    value: "defect_reason.white_spot",
    titleKey: "defect_reason.white_spot"
  },
  {
    id: "defect-i",
    code: "I",
    value: "defect_reason.missing_fur",
    titleKey: "defect_reason.missing_fur"
  },
  {
    id: "defect-j",
    code: "J",
    value: "defect_reason.sparse_fur",
    titleKey: "defect_reason.sparse_fur"
  }
];

const defectReasonState = {
  activeInput: null,
  selected: new Set()
};

function escapeDefectHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

function parseDefectReasonsFromInput(input) {
  if (!input) return [];

  const savedJSON = input.dataset.selectedReasons;

  if (savedJSON) {
    try {
      const parsed = JSON.parse(savedJSON);

      if (Array.isArray(parsed)) {
        return parsed
          .map(value => String(value || "").trim())
          .filter(Boolean);
      }
    } catch (error) {
      console.warn("[Defect reason] Invalid selectedReasons JSON:", error);
    }
  }

  /*
   * DĂ¹ng khi dá»¯ liá»‡u Ä‘Æ°á»£c load tá»« database.
   * VĂ­ dá»¥ database tráº£ vá»: "Lá»—i A, Lá»—i C"
   */
  return String(input.value || "")
    .split(/\s*(?:,|;|\||â€¢)\s*/)
    .map(value => value.trim())
    .filter(Boolean);
}

function updateDefectInputAppearance(input) {
  if (!input) return;

  const hasValue = Boolean(String(input.value || "").trim());

  input.classList.toggle("has-value", hasValue);
  input.title = hasValue
    ? String(input.value).replaceAll(", ", "\n")
    : "Nháº¥n Ä‘á»ƒ chá»n lĂ½ do lá»—i";
}

function renderDefectReasonOptions() {
  const list = document.getElementById("defect-reason-list");
  const empty = document.getElementById("defect-empty-result");
  const search = document.getElementById("defect-reason-search");
  const searchCount = document.getElementById("defect-search-count");
  const selectedCount = document.getElementById("defect-selected-count");
  const selectedText = document.getElementById("defect-selected-text");

  if (!list) return;

  const keyword = String(search?.value || "")
    .trim()
    .toLocaleLowerCase("vi");

  const filteredOptions = DEFECT_REASON_OPTIONS.filter(option => {
const translatedTitle = ti(option.titleKey);

const searchableText = [
  option.code,
  option.value,
  translatedTitle
]
  .join(" ")
  .toLocaleLowerCase();

    return !keyword || searchableText.includes(keyword);
  });

  if (searchCount) {
    searchCount.textContent =""
      // `${filteredOptions.length}`;
  }

  if (selectedCount) {
    selectedCount.textContent =
      String(defectReasonState.selected.size);
  }

  if (selectedText) {
  const selectedLabels = Array
  .from(defectReasonState.selected)
  .map(value => {
    const option = DEFECT_REASON_OPTIONS.find(
      item => item.value === value
    );

    return option
      ? ti(option.titleKey)
      : value;
  });

selectedText.textContent = selectedLabels.length
  ? selectedLabels.join(" â€¢ ")
  : ti("defect_reason.no_selection");
  }

  if (!filteredOptions.length) {
    list.innerHTML = "";
    list.classList.add("hidden");
    empty?.classList.remove("hidden");
    return;
  }

  list.classList.remove("hidden");
  empty?.classList.add("hidden");

  list.innerHTML = filteredOptions.map(option => {
    const selected = defectReasonState.selected.has(option.value);

    return `
      <button
        type="button"
        class="defect-reason-option ${selected ? "is-selected" : ""}"
        data-defect-id="${escapeDefectHTML(option.id)}"
        aria-pressed="${selected ? "true" : "false"}"
      >
        <span class="defect-option-code">
          ${escapeDefectHTML(option.code)}
        </span>

        <span class="defect-option-content">
<strong>
  ${escapeDefectHTML(ti(option.titleKey))}
</strong>
        </span>

        <span class="defect-option-check">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5 12 4 4L19 6"></path>
          </svg>
        </span>
      </button>
    `;
  }).join("");
}

function openDefectReasonModal(input) {
  const modal = document.getElementById("defect-reason-modal");
  const search = document.getElementById("defect-reason-search");

  if (!modal || !input) return;

  defectReasonState.activeInput = input;

  defectReasonState.selected = new Set(
    parseDefectReasonsFromInput(input)
  );

  if (search) {
    search.value = "";
  }

  renderDefectReasonOptions();

  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  requestAnimationFrame(() => {
    search?.focus();
  });
}

function closeDefectReasonModal() {
  const modal = document.getElementById("defect-reason-modal");

  if (!modal) return;

  modal.classList.add("hidden");
  document.body.style.overflow = "";

  const currentInput = defectReasonState.activeInput;

  defectReasonState.activeInput = null;
  defectReasonState.selected = new Set();

  currentInput?.focus();
}


function syncDefectReasonsToActiveInput() {
  const input = defectReasonState.activeInput;
  if (!input) return;

  const selectedValues = DEFECT_REASON_OPTIONS
    .filter(option =>
      defectReasonState.selected.has(option.value)
    )
    .map(option => option.value);

  const selectedLabels = DEFECT_REASON_OPTIONS
    .filter(option =>
      defectReasonState.selected.has(option.value)
    )
    .map(option => ti(option.titleKey));

  // Hiá»ƒn thá»‹ theo ngĂ´n ngá»¯
  input.value = selectedLabels.join(", ");

  // LÆ°u mĂ£ cá»‘ Ä‘á»‹nh
  input.dataset.selectedReasons =
    JSON.stringify(selectedValues);

  updateDefectInputAppearance(input);

  input.dispatchEvent(
    new Event("change", { bubbles: true })
  );
}

function refreshDefectReasonLanguage() {
  document
    .querySelectorAll(".defect-reason-input")
    .forEach(input => {
      let selectedValues = [];

      try {
        selectedValues = JSON.parse(
          input.dataset.selectedReasons || "[]"
        );
      } catch {
        selectedValues = [];
      }

      input.value = selectedValues
        .map(value => {
          const option = DEFECT_REASON_OPTIONS.find(
            item => item.value === value
          );

          return option
            ? ti(option.titleKey)
            : value;
        })
        .join(", ");

      updateDefectInputAppearance(input);
    });

  const modal =
    document.getElementById("defect-reason-modal");

  if (modal && !modal.classList.contains("hidden")) {
    renderDefectReasonOptions();
  }
}
function toggleDefectReason(optionId) {
  const option = DEFECT_REASON_OPTIONS.find(
    item => item.id === optionId
  );

  if (!option) return;

  if (defectReasonState.selected.has(option.value)) {
    defectReasonState.selected.delete(option.value);
  } else {
    defectReasonState.selected.add(option.value);
  }

  renderDefectReasonOptions();

  // Quan trá»ng: chá»n lĂ  ghi ngay vĂ o input tháº­t
  syncDefectReasonsToActiveInput();
}

function confirmDefectReasons() {
  syncDefectReasonsToActiveInput();
  closeDefectReasonModal();
}

function clearDefectReasonSelection() {
  defectReasonState.selected.clear();
  renderDefectReasonOptions();
}

function initDefectReasonPicker() {
  if (window.__DEFECT_REASON_PICKER_INITIALIZED__) return;
  window.__DEFECT_REASON_PICKER_INITIALIZED__ = true;

  const modal = document.getElementById("defect-reason-modal");
  const list = document.getElementById("defect-reason-list");
  const search = document.getElementById("defect-reason-search");

  if (!modal) {
    console.warn("[Defect reason] Modal HTML not found");
    return;
  }

  document.querySelectorAll(".defect-reason-input")
    .forEach(input => {
      input.readOnly = true;

      /*
       * Äá»“ng bá»™ dá»¯ liá»‡u khi load chi tiáº¿t tá»« database.
       * loadInspectionDetail() cá»§a báº¡n cĂ³ dispatch input event,
       * nĂªn Ä‘oáº¡n nĂ y sáº½ tá»± cháº¡y sau khi dá»¯ liá»‡u Ä‘Æ°á»£c Ä‘á»• vĂ o.
       */
      input.addEventListener("input", () => {
        const values = parseDefectReasonsFromInput(input);

        input.dataset.selectedReasons =
          JSON.stringify(values);

        updateDefectInputAppearance(input);
      });

      input.addEventListener("click", () => {
        openDefectReasonModal(input);
      });

      input.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;

        event.preventDefault();
        openDefectReasonModal(input);
      });

      updateDefectInputAppearance(input);
    });

  /*
   * Nháº¥n vĂ o nĂºt mÅ©i tĂªn bĂªn cáº¡nh input.
   */
  document.querySelectorAll(".defect-picker-shell")
    .forEach(shell => {
      shell.addEventListener("click", event => {
        const input = shell.querySelector(".defect-reason-input");

        if (!input) return;

        /*
         * Input Ä‘Ă£ cĂ³ click riĂªng nĂªn trĂ¡nh má»Ÿ hai láº§n.
         */
        if (event.target === input) return;

        openDefectReasonModal(input);
      });
    });

  list?.addEventListener("click", event => {
    const optionButton = event.target.closest(
      "[data-defect-id]"
    );

    if (!optionButton) return;

    toggleDefectReason(
      optionButton.dataset.defectId
    );
  });

  search?.addEventListener("input", () => {
    renderDefectReasonOptions();
  });

  document.getElementById("defect-reason-confirm")
    ?.addEventListener("click", confirmDefectReasons);

  document.getElementById("defect-reason-clear")
    ?.addEventListener("click", clearDefectReasonSelection);

  document.getElementById("defect-reason-cancel")
    ?.addEventListener("click", closeDefectReasonModal);

  document.getElementById("defect-modal-close")
    ?.addEventListener("click", closeDefectReasonModal);

  modal.querySelectorAll("[data-defect-modal-close]")
    .forEach(element => {
      element.addEventListener(
        "click",
        closeDefectReasonModal
      );
    });

  document.addEventListener("keydown", event => {
    if (
      event.key === "Escape" &&
      !modal.classList.contains("hidden")
    ) {
      closeDefectReasonModal();
    }

    /*
     * Ctrl + Enter Ä‘á»ƒ xĂ¡c nháº­n nhanh.
     */
    if (
      event.key === "Enter" &&
      event.ctrlKey &&
      !modal.classList.contains("hidden")
    ) {
      event.preventDefault();
      confirmDefectReasons();
    }
  });
}

window.openDefectReasonModal = openDefectReasonModal;
window.closeDefectReasonModal = closeDefectReasonModal;
window.initDefectReasonPicker = initDefectReasonPicker;

window.addEventListener("app:ready", async() => {
  const excelMain = document.getElementById("btn-export-excel-main");
const excelMenu = document.querySelector("#excel-dropdown .toolbar-dropdown-menu");
initDefectReasonPicker();
excelMain?.addEventListener("click", (e)=>{
  e.stopPropagation();
  excelMenu?.classList.toggle("hidden");
});

document.addEventListener("click", ()=>{
  excelMenu?.classList.add("hidden");
});
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("#btn-check-tem");
  if (!btn) return;

  if (!DETAIL_MODE) {
    alert("ChÆ°a má»Ÿ / lÆ°u RI");
    return;
  }

  const riNo = document.getElementById("RI_no")?.value?.trim();
  if (!riNo) return;

  try {
    showLoading("Checking tem...", 20, riNo);

    const res = await window.kbAPI.checkTem(riNo);

    hideLoading();

    if (!res?.success) throw new Error(res?.message || "Check tem fail");

    // đŸ”¥ Má» MODAL + Äá»” DATA
    const modal = document.getElementById("check-tem-modal");
    modal?.classList.remove("hidden");
    modal?.classList.add("flex");

    openCheckTemModal(res);

  } catch (err) {
    hideLoading();
    alert(err.message || err);
  }
});

  renderUserFactory();
 bindQcHotkeysModal(); 
  renderQcHotkeySettings();

  // đŸ« Form má»›i â†’ disable toĂ n bá»™ nĂºt phá»¥
setRIButtonsEnabled(false);

initLanguageSelect();
      const lang = localStorage.getItem('app_lang') || 'en';

  await applyLanguage(lang);
  await initInspectionCategoryDropdown();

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
  // ===== INIT 1 Láº¦N DUY NHáº¤T =====

  initEnterNextField();
  initLabelLang();
  ensureModalInBody();

  initUserInfo();
renderMaterialGradeTable();
bindMaterialGradeEvents();
updateTotalsAndPercent();
bindDefectTableEvents();
  bindSidebarEvents();
  bindTCEvents?.();
  bindRemarkSignature?.();

  

  autoUpdateRI(); // sinh RI ngay láº§n Ä‘áº§u

  // session info
  const session = window.kbAPI.getSession?.();
  if (session) {
    const el = document.getElementById('user-info');
    if (el) el.textContent = `${session.user} @ ${session.factory}`;
  }
});


if (poInput) {
  poInput.addEventListener('blur', fetchPOInfo);
  poInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') fetchPOInfo();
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

    // gá»i main reload layout
    window.kbAPI.changeLayout(layout);
  };
});

const cur = localStorage.getItem('app_layout') || 'leather';
document.querySelector(`[data-layout="${cur}"]`)?.classList.add('btn-primary');

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("#btn-export-qc-summary");
  if (!btn) return;

  // âœ… giá»‘ng 2 nĂºt excel cÅ©: chÆ°a má»Ÿ/lÆ°u RI thĂ¬ khĂ³a
  if (!DETAIL_MODE) {
    (window.showToastWarning ? showToastWarning("Vui lĂ²ng lÆ°u/má»Ÿ RI trÆ°á»›c khi xuáº¥t Excel") : alert("Vui lĂ²ng lÆ°u/má»Ÿ RI trÆ°á»›c khi xuáº¥t Excel"));
    return;
  }

  const riNo = document.querySelector("#RI_no")?.value?.trim();
  if (!riNo) {
    (window.showToastWarning ? showToastWarning("ChÆ°a cĂ³ RI_no") : alert("ChÆ°a cĂ³ RI_no"));
    return;
  }

  // náº¿u Ä‘ang disabled bá»Ÿi setRIButtonsEnabled hoáº·c Ä‘ang cháº¡y export -> bá» qua
  if (btn.disabled) return;

  const oldHtml = btn.innerHTML;

  // âœ… disable khi Ä‘ang export
  btn.disabled = true;
  btn.classList.add("opacity-60", "cursor-not-allowed", "pointer-events-none");

  try {
    showLoading?.("Äang xuáº¥t QC Summary...", 15, `RI: ${riNo}`);

    const res = await window.kbAPI.exportQcSummaryExcel(riNo);
    hideLoading?.();

    if (res?.canceled) {
      showToastWarning ? showToastWarning("ÄĂ£ há»§y xuáº¥t Excel") : alert("ÄĂ£ há»§y xuáº¥t Excel");
      return;
    }

    if (res?.success) {
      showToastSuccess ? showToastSuccess(res?.message || "Xuáº¥t Excel thĂ nh cĂ´ng") : alert(res?.message || "Xuáº¥t Excel thĂ nh cĂ´ng");
    } else {
      showToastError ? showToastError(res?.message || "Xuáº¥t Excel tháº¥t báº¡i") : alert(res?.message || "Xuáº¥t Excel tháº¥t báº¡i");
    }
  } catch (err) {
    hideLoading?.();
    const msg = err?.message || String(err);
    showToastError ? showToastError(`Xuáº¥t Excel lá»—i: ${msg}`) : alert(`Xuáº¥t Excel lá»—i: ${msg}`);
  } finally {
    // âœ… tráº£ nĂºt vá» Ä‘Ăºng tráº¡ng thĂ¡i disable chung (giá»‘ng 2 nĂºt excel cÅ©)
    btn.innerHTML = oldHtml;
    btn.disabled = false;
  btn.classList.remove(
    "opacity-60",
    "cursor-not-allowed",
    "pointer-events-none"
  );
    setRIButtonsEnabled(DETAIL_MODE);
  }
});
document.getElementById("check-tem-close")
  ?.addEventListener("click", closeCheckTemModal);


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




})();