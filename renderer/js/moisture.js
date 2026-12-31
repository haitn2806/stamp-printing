// Deckers IMQC: Leather C13:C43 and Component C33:C37 (including merged cells).
function normalizeMoistureLabel(label) {
  return String(label || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Only the four highlighted entries in Component C33:C37 qualify.
function componentMoisture(label, material) {
  const category = normalizeMoistureLabel(label);
  const allowed = /\b(inner ?box(es)?|outer ?cartons?|shoe ?forms?|tissue ?papers?|hop|thung carton|thao mo|giay goi giay)\b/;
  const excluded = /\b(labels?|stickers?|sealing tape|rubber bands?|plastic bags?|pe paper|tem|bang dinh|day thun|tui nhua|giay pe)\b/;
  const group = /\b(pack(ing|aging) materials?|nguyen lieu dong goi)\b/;
  const qualifies = text => allowed.test(text) && !excluded.test(text);
  if (qualifies(category)) return '≤ 6%';
  // For a combined dropdown entry, distinguish the item by its material name.
  if (group.test(category) || (allowed.test(category) && excluded.test(category))) {
    return qualifies(normalizeMoistureLabel(material)) ? '≤ 6%' : '';
  }
  return '';
}

function moistureForCategory(label) {
  const name = normalizeMoistureLabel(label);
  if (/\b(sheep ?skin|fleece lining|ugg ?(pure|plush)|wool|twin ?face|table ?grade|long cuu|long that tren nen vai|nl vai long|lot long|animal (based )?fib(er|re)s?)\b/.test(name)) return '≤ 12%';
  if (/\b(leather|goat ?skin|pig ?skin|full ?grain|nubuck|suede|pu coated split|da (bo|de|lon|heo|tong hop|pu|nubuck|van tu nhien)|gia da)\b/.test(name)) return '≤ 17%';
  if (/\b(pack(ing|aging) materials?|labels?|stickers?|inner box(es)?|outer cartons?|sealing tape|shoe forms?|foot forms?|packing paper|packaging carton boxes|corrugated export cartons?|rubber bands?|tissue paper|plastic bags?|pe paper|nguyen lieu dong goi|tem|hop|thung carton|bang dinh dong thung|thao mo|day thun cao su|giay goi giay|tui nhua|giay pe)\b/.test(name)) return '≤ 6%';
  return '';
}

function syncMoistureStandard() {
  const select = document.getElementById('category-select');
  const field = document.querySelector('[name="RI_moistureStandard"]');
  if (!field || !select) return;
  const option = select.selectedOptions[0];
  const label = select.value ? option?.dataset.labelEn || option?.text : '';
  field.value = document.getElementById('rm-type-field')?.value === 'C'
    ? componentMoisture(label, document.getElementById('RI_mat_ename')?.value)
    : moistureForCategory(label);
}

function restoreInspectionMoisture(record) {
  document.querySelector('[name="RI_moistureActual"]').value =
    record.RI_moistureActual ?? record.RI_MoistureActual ?? '';
  syncMoistureStandard();
  const standard = document.querySelector('[name="RI_moistureStandard"]');
  if (document.getElementById('rm-type-field')?.value === 'C') return;
  if (!standard.value && !document.querySelector('#category-select option:checked')?.dataset.labelEn) {
    standard.value = record.RI_moistureStandard ?? record.RI_moistureStandard ?? '';
  }
}
