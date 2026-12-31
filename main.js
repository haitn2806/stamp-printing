const { app, BrowserWindow, ipcMain, dialog, shell   } = require("electron");
const { randomUUID } = require("crypto");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");
const https = require("https");
const axios = require("axios");
const FormData = require("form-data");
const MAX_SIZE = 5 * 1024 * 1024; // 5MB
const { saveSession, loadSession, clearSession } = require('./session');
const {
  sql,
  getLoginPool,
  getMainPool,
  closeAllPools
} = require('./db');
const ALLOWED_INTERNAL_HOSTS = new Set([
  "10.30.80.2",
  "10.30.201.202",
  "10.50.5.1"
]);

app.on(
  "certificate-error",
  (
    event,
    webContents,
    url,
    error,
    certificate,
    callback
  ) => {
    try {
      const parsedUrl = new URL(url);

      const isAllowed =
        parsedUrl.protocol === "https:" &&
        ALLOWED_INTERNAL_HOSTS.has(
          parsedUrl.hostname
        );

      if (isAllowed) {
        console.warn(
          "[certificate-error] Chấp nhận chứng chỉ nội bộ:",
          {
            hostname: parsedUrl.hostname,
            url,
            error
          }
        );

        event.preventDefault();
        callback(true);
        return;
      }
    } catch (parseError) {
      console.error(
        "[certificate-error] URL không hợp lệ:",
        {
          url,
          message: parseError.message
        }
      );
    }

    callback(false);
  }
);
const os = require("os");
const ExcelJS = require('exceljs');



autoUpdater.autoDownload = false;

const agent = new https.Agent({
    rejectUnauthorized: false
});

let rememberedUser = null;
let rememberedEmployeeName = null;
ipcMain.handle('get-app-context', () => global.__APP_CONTEXT__);
function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

function getSoleUploadUrlsByFactory(factory) {
  const uploadUrlMap = {
    GL1: {
      primary:
        "https://10.30.80.2:8088/api/inspection/sole/upload",

      fallback:
        "http://127.0.0.1:8000/api/inspection/sole/upload"
    },

    GL2: {
      primary:
        "https://10.30.80.2:8088/api/inspection/sole/upload",

      fallback:
        "http://127.0.0.1:8000/api/inspection/sole/upload"
    },

    GL3: {
      primary:
        "https://10.30.201.202:8088/api/inspection/sole/upload",

      fallback:
        "http://127.0.0.1:8000/api/inspection/sole/upload"
    },

    GL4: {
      primary:
        "https://10.50.5.1:8088/api/inspection/sole/upload",

      fallback:
        "http://127.0.0.1:8000/api/inspection/sole/upload"
    }
  };

  const config = uploadUrlMap[factory];

  if (!config?.primary) {
    throw new Error(
      `Chưa cấu hình API upload cho factory: ${factory}`
    );
  }

  return config;
}


require("dotenv").config({
  path: app.isPackaged
    ? path.join(process.resourcesPath, ".env")
    : path.join(__dirname, ".env"),
});

function getTemplateDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "./renderer/assets/templates")
    : path.join(__dirname, "./renderer/assets/templates");
}
// Lấy thông tin cấu hình từ biến môi trường
function getMainDbConfigByFactory(factory) {
  const base = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
      encrypt: process.env.DB_ENCRYPT === 'true',
      trustServerCertificate: true,
    },
  };

  switch (factory) {
    case 'GL1':
      return { ...base, server: process.env.DB_GL1_SERVER, database: process.env.DB_GL1_DATABASE };
    case 'GL2':
      return { ...base, server: process.env.DB_GL2_SERVER, database: process.env.DB_GL2_DATABASE };
    case 'GL3':
      return { ...base, server: process.env.DB_GL3_SERVER, database: process.env.DB_GL3_DATABASE };
    case 'GL4':
      return { ...base, server: process.env.DB_GL4_SERVER, database: process.env.DB_GL4_DATABASE };
    default:
      throw new Error('Invalid factory');
  }
}

function mustFactory() {
  const f = global.__APP_CONTEXT__?.factory;
  if (!f) throw new Error('Missing factory (prelogin not done?)');
  return f;
}

async function getMainDb() {
  const factory = mustFactory();
  const cfg = getMainDbConfigByFactory(factory);
  return await getMainPool(factory, cfg); // ✅ theo db.js mới
}

function getCompanyCodeByFactory(factory) {
  switch (factory) {
    case 'GL1': return 'VA1';
    case 'GL2': return 'VB1';
    case 'GL3': return 'VB2'; // nếu có
    case 'GL4': return 'CA1'; // nếu có
    default: throw new Error('Invalid factory');
  }
}

function getCurrentUser() {
  const code = rememberedUser || 'SYSTEM';
  const name = rememberedEmployeeName || rememberedUser || 'SYSTEM';
  return { code, name };
}


function getLoginDbConfigByFactory(factory) {
  const base = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
      encrypt: process.env.DB_ENCRYPT === 'true',
      trustServerCertificate: true,
    },
  };

  switch (factory) {
    case 'GL1':
      return { ...base, server: process.env.DB_GL1_SERVER, database: process.env.DB_DATABASE_LOGIN };
    case 'GL2':
      return { ...base, server: process.env.DB_GL2_SERVER, database: process.env.DB_DATABASE_LOGIN };
    case 'GL3':
      return { ...base, server: process.env.DB_GL3_SERVER, database: process.env.DB_DATABASE_LOGIN };
    case 'GL4':
      return { ...base, server: process.env.DB_GL4_SERVER, database: process.env.DB_DATABASE_LOGIN };
    default:
      throw new Error('Invalid factory');
  }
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

// Nếu bạn muốn lưu SQLite: dùng better-sqlite3 hoặc sqlite3.
// Demo này lưu JSON cho dễ.


function bindInput(req, key, value) {
  if (key === 'send_date') {
    const day = String(value ?? '').trim();
    const date = day ? new Date(day + 'T00:00:00.000Z') : null;
    if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000-') ||
        Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day)) {
      throw new Error('Invalid send_date (YYYY-MM-DD)');
    }
    req.input(key, sql.Date, date);
    return;
  }

  // null / undefined
  if (value === undefined || value === null || value === '') {
    if (key.endsWith('_qty')) {
      req.input(key, sql.Decimal(18, 2), 0);
    } else {
      req.input(key, sql.NVarChar, null);
    }
    return;
  }

  // datetime
  if (key === 'created' || key === 'updated') {
    req.input(key, sql.DateTime, value);
    return;
  }

  // qty fields
  if (key.endsWith('_qty')) {
    const num = Number(value);
    req.input(key, sql.Decimal(18, 2), isNaN(num) ? 0 : num);
    return;
  }

  // checkbox boolean
  if (key === 'RI_ischanged') {
    req.input(key, sql.Bit, value === 1 || value === '1' || value === true);
    return;
  }
   if (key === 'is_aql') {
    req.input(key, sql.Bit, value === 1 || value === '1' || value === true);
    return;
  }

  // default
  req.input(key, sql.NVarChar, value);
}


// Hàm lấy dữ liệu cho sidebar từ SQL Server
async function getSidebarInspections(rmType = 'A', limit = 500) {
  try {
    const pool = await getMainDb();

    if (rmType && typeof rmType !== 'string') {
      throw new Error('Invalid rmType: must be a string');
    }

    const normalizedRmType = String(rmType || '').toUpperCase();

    const shouldSumInspectionDetQty = ['B', 'C' ,'D'].includes(normalizedRmType);
    const shouldSumInspectionMainQty = ['A'].includes(normalizedRmType);

    let totalInspectionQtyExpression = `CAST(0 AS DECIMAL(18,2))`;

    if (shouldSumInspectionMainQty) {
      totalInspectionQtyExpression = `
        (
          ISNULL(m.RI_A_qty, 0) +
          ISNULL(m.RI_B_qty, 0) +
          ISNULL(m.RI_C_qty, 0) +
          ISNULL(m.RI_D_qty, 0) +
          ISNULL(m.RI_E_qty, 0) +
          ISNULL(m.RI_F_qty, 0) +
          ISNULL(m.RI_R_qty, 0)
        )
      `;
    }

    if (shouldSumInspectionDetQty) {
      totalInspectionQtyExpression = `ISNULL(d.total_inspection_qty, 0)`;
    }

    let query = `
      SELECT TOP (@limit)
        m.RI_no,
        m.ERP_po_no,
        m.RI_vend_name,
        m.RI_mat_code,
        m.RI_date,
        m.created,
        ISNULL(m.RM_po_qty, 0) AS RM_po_qty,
        ${totalInspectionQtyExpression} AS total_inspection_qty
      FROM DV_DATA_LAKE.dbo.dv_RM_inspection m
      ${
        shouldSumInspectionDetQty
          ? `
      LEFT JOIN (
    SELECT
        RI_no,
        SUM(ISNULL(RID_qty, 0)) AS total_inspection_qty
    FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
    WHERE isactive = 'Y'
      AND UPPER(LTRIM(RTRIM(ISNULL(RID_remark, '')))) <> 'R'
    GROUP BY RI_no
) d ON d.RI_no = m.RI_no
          `
          : ``
      }
      WHERE m.isactive = 'Y'
    `;

    if (normalizedRmType) {
      query += ` AND UPPER(m.RM_type) = @rmType`;
    }

    query += ` ORDER BY m.created DESC`;

    const request = pool.request()
      .input('limit', sql.Int, Number(limit) || 500);

    if (normalizedRmType) {
      request.input('rmType', sql.NVarChar, normalizedRmType);
    }

    const result = await request.query(query);

    return result.recordset;
  } catch (err) {
    console.error('Error fetching sidebar inspections:', err);
    throw err;
  }
}



let splashWin=null;
let preLoginWin=null;
let loginWin=null;
let mainWin=null;




function createPreLoginWindow() {
  preLoginWin = new BrowserWindow({
    width: 600,
    height: 700,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false
    }
  });

  preLoginWin.loadFile(
    path.join(__dirname, "renderer", "prelogin.html")
  );
}

function createSplashWindow() {
  splashWin = new BrowserWindow({
    width: 400,
    height: 300,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    transparent: true,
     sandbox: false,  
  });

  splashWin.loadFile(path.join(__dirname, "renderer", "splash.html"));
}

function createLoginWindow() {
  loginWin = new BrowserWindow({
    width: 600,
    height: 700,
    resizable: false,
    webPreferences: {
       preload: path.join(__dirname, 'preload.js'), // 🔥 BẮT BUỘC
      contextIsolation: true,
       sandbox: false,  
    },
  });

  loginWin.loadFile(path.join(__dirname, 'renderer', 'login.html'));

  loginWin.on('closed', () => {
    loginWin = null;
  });
}



function createMainWindow(payload) {
  mainWin = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false,
    },
  });

  console.log(payload?.layout,'payload?.layout')

  const layout = payload?.layout || 'leather';

  const map = {
    leather: 'index.html',
    fabric: 'index_fabric.html',
    accessory: 'index_accessory.html',
    sole: 'index_sole.html',
  };

  mainWin.loadFile(
    path.join(__dirname, 'renderer', map[layout] || 'index.html')
  );
}


app.whenReady().then(() => {
  createSplashWindow();

  setTimeout(() => {
    splashWin?.close();
    splashWin = null;

    const session = loadSession();
    console.log(session,'ssssssss');

if (session?.remember && session.factory) {
  global.__APP_CONTEXT__ = {
    lang: session.lang || 'en',   // 🔥 FIX
    factory: session.factory
  };

  rememberedUser = session.user;
  rememberedEmployeeName =
    session.employee_name || session.user;

  createMainWindow(session);
} else {
  createPreLoginWindow();
}
  }, 2000);
});


ipcMain.handle('prelogin:done', (e, data) => {
  console.log('[PRELOGIN]', data); // { lang, factory }
  global.__APP_CONTEXT__ = data; // { lang, factory }

  preLoginWin?.close();
  preLoginWin = null;

  const session = loadSession();

  if (session?.remember) {
    rememberedUser = session.user;
    rememberedEmployeeName =
      session.employee_name || session.user;

    createMainWindow(session);
  } else {
    createLoginWindow();
  }
});




app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});


app.on('before-quit', async () => {
  await closeAllPools();
});

ipcMain.on('kb:login-success', (e, payload) => {
  const { user, factory, remember, employee_name, layout } = payload;

  console.log(payload,'payloadpayload')

  rememberedUser = user;
  rememberedEmployeeName = employee_name;

  if (remember) {
    saveSession({
      user,
      factory,
      layout,           // 🔥 LƯU LUÔN
      employee_name,
      remember: true
    });
  }

  createMainWindow({ user, factory, employee_name, layout });
  loginWin?.close();
});


ipcMain.handle('kb:get-remember', async () => {
  if (!rememberedUser) return null;
  return { user: rememberedUser };
});


function loadI18n(lang = "en") {
  const safeLang = ["en", "vi", "zh", "km"].includes(lang)
    ? lang
    : "en";
   console.log(safeLang,'safeLangsafeLang')
  const filePath = path.join(
    __dirname,
    "renderer",
    "i18n",
    `${safeLang}.json`
  );

  try {
    const content = fs.readFileSync(filePath, "utf8");
    return JSON.parse(content);
  } catch (error) {
    console.error("[i18n] Cannot load file:", filePath, error);
    return {};
  }
}


function translateDefectReasons(value, dictionary = {}) {
  if (!value) return "";

  const uniqueKeys = [
    ...new Set(
      String(value)
        .split(/[,;，；\r\n]+/)
        .map(key => key.trim())
        .filter(Boolean)
    )
  ];

  return uniqueKeys
    .map(key => dictionary[key] || key)
    .join(", ");
}


ipcMain.on('kb:logout', async () => {
  rememberedUser = null;
  clearSession();

  if (mainWin) { mainWin.close(); mainWin = null; }
  if (loginWin) { loginWin.close(); loginWin = null; } // optional

  // reset context nếu muốn user chọn lại
  global.__APP_CONTEXT__ = null;

  createPreLoginWindow(); // ✅ logout quay về prelogin
});


  ipcMain.handle('get-sidebar-inspections', async (event,rmType, limit ) => {

    try {
      const data = await getSidebarInspections(rmType,limit );
      return data;  // Trả dữ liệu cho renderer process
    } catch (error) {
      console.error('Error fetching sidebar inspections:', error);
      return [];
    }
  });

// lấy màu sắc
ipcMain.handle('kb:getColor', async (e, { ri_no, mat_code }) => {
  console.log(ri_no,'ri_no');
  console.log(mat_code,'mat_code');
  try {
    if (!ri_no || !mat_code) {
      throw new Error('Missing ri_no or mat_code');
    }

    const pool = await getMainDb();

    const query = `
      SELECT TOP 1
        b.mat_color + ' / ' + b.mat_ecolor AS color_name
      FROM DV_DATA_LAKE.dbo.dv_RM_inspection a
      LEFT JOIN DV_SERVER_ERP.wuerp_vnrd.dbo.ta_materialmast b
        ON b.isactive = 'Y'
       AND b.mat_codeone = a.RI_mat_code
      WHERE a.RI_no = @ri_no
        AND a.RI_mat_code = @mat_code
    `;

    const result = await pool.request()
      .input('ri_no', sql.NVarChar, ri_no)
      .input('mat_code', sql.NVarChar, mat_code)
      .query(query);

    return {
      color_name: result.recordset?.[0]?.color_name ?? null
    };

  } catch (err) {
    console.error('[kb:getColor] error:', err);
    throw err;
  }
});

ipcMain.handle('kb:login', async (e, { user, password }) => {

  try {
    if (!user || !password) {
      return { success: false, code: 'VALIDATION', message: 'Thiếu user/password' };
    }

const factory = mustFactory();
const pool = await getLoginPool(getLoginDbConfigByFactory(factory));


    const rs = await pool.request()
      .input('user', sql.NVarChar, user)
      .input('password', sql.NVarChar, password)
      .query(`
        SELECT
          ts_user.user_code,
          e.employee_name,
          d.dept_code,
          d.dept_name,
          f.factory_code,
          f.factory_extcode
        FROM ts_user
        INNER JOIN ts_employee e ON ts_user.employee_code = e.employee_code
        INNER JOIN ts_employeedept ed ON e.employee_code = ed.employee_code
        INNER JOIN ts_dept d ON ed.dept_code = d.dept_code
        INNER JOIN ts_factory f ON d.company_code = f.factory_code
        WHERE ts_user.user_code = @user
          AND ts_user.user_password = @password
          AND f.factory_extcode IN ('GL1','GL2','GL3','GL4')
        ORDER BY f.factory_extcode ASC
      `);
    if (!rs.recordset.length) return { success: false };

    const { user_code, employee_name, dept_code, dept_name } = rs.recordset[0];

    const factories = [
      ...new Map(
        rs.recordset.map(r => [
          r.factory_extcode,
          { factory_code: r.factory_code, factory_extcode: r.factory_extcode }
        ])
      ).values()
    ];

    const factoriCheck = [
  ...new Set(rs.recordset.map(r => r.factory_extcode))
];

    
    console.log(factory,'factoryfactoryfactory')
    console.log(factoriCheck,'factoriesfactories')

    
    if (!factoriCheck.includes(factory)) {
  return {
    success: false,
    code: 'NO_PERMISSION',
    message: 'Bạn không có quyền truy cập nhà máy này'
  };
}

    return {
      success: true,
      user: user_code,
      employee_name,
      dept: { dept_code, dept_name },
      factories
    };

  } catch (err) {
    console.error('[LOGIN ERROR]', err);
    return { success: false, code: err?.code || 'DB_ERROR', message: err?.message };
  }
});


ipcMain.handle('kb:getInspectionCategories', async (e, { rmType, lang } = {}) => {
  const type = String(rmType || '').trim().toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(type)) return [];

  const sharedCategories = type === 'A' || type === 'B';
  const fieldCode = sharedCategories ? 'iwha' : 'iwh' + type.toLowerCase();

  const language = String(lang || global.__APP_CONTEXT__?.lang || 'en').toLowerCase();
  const nameColumn = ['vi', 'vn'].includes(language) ? 'field_name_VN' : 'field_name_EN';

  const pool = await getMainDb();
  const result = await pool.request()
    .input('fieldCode', sql.NVarChar, fieldCode)
    .input('sharedFieldCode', sql.NVarChar, sharedCategories ? 'iwhb' : null)
    .query(`
      SELECT
        reference_code AS value,
        ${nameColumn} AS label,
        field_name_EN AS labelEn
      FROM DV_DATA_LAKE.dbo.dv_fieldreference
      WHERE LOWER(LTRIM(RTRIM(field_code))) IN (@fieldCode, @sharedFieldCode)
        AND ISNULL(reference_code, '') <> ''
      ORDER BY ${nameColumn}, reference_code
    `);

  return result.recordset;
});

ipcMain.handle('kb:saveInspection', async (e, input) => {
  try {
    const pool = await getMainDb();

    // 1) remark type
    if (input.remark_type === 'sign') delete input.RI_remark;
    else delete input.RI_remark_sign;

    // 2) allowlist
    const allowedFields = [
      'isactive','RM_po_qty','RM_container_qty',
      'created','user_code_created','user_name_created',
      'updated','user_code_updated','user_name_updated','RI_ischanged',
      'RI_no','RI_shippingway','RI_note',
      'RI_mat_code','RI_mat_name','RI_mat_ename',
      'RI_vend_code','RI_vend_name','RI_custbrand_id','RI_brand_name','RI_date','send_date',
      'RI_thickness_spec','RI_thickness_actual','RI_hardness_spec','RI_hardness_actual',
      'RI_A_qty','RI_B_qty','RI_C_qty','RI_D_qty','RI_E_qty','RI_F_qty','RI_R_qty',
      'RI_rejectcolor_qty','RI_rejectcolor_reason','RI_rejectgrading_reason','RI_rejectgrading_qty',
      'RI_rejectcharacter_qty','RI_rejectcharacter_reason',
      'RI_rejectother_qty','RI_rejectother_reason','RI_mat_oldcode',
      'ERP_po_no','ERP_tc_code',
      'RI_remark','RI_remark_sign','is_aql',
      'RI_manager_sign','RI_storekeeper_sign','RI_inspector_sign',
      'RI_brand_code', 'RM_type', 'category',
      'RI_moistureStandard', 'RI_moistureActual'
    ];

    const data = {};
    allowedFields.forEach(k => { if (k in input) data[k] = input[k]; });

    // Normalize purchase order numbers before INSERT / UPDATE
    if (typeof data.ERP_po_no === 'string') {
      data.ERP_po_no = data.ERP_po_no.toUpperCase();
    }
    // Tự động viết hoa mã container TC
if (typeof data.ERP_tc_code === 'string') {
    data.ERP_tc_code = data.ERP_tc_code.toUpperCase();
}

    // force boolean
    if ('RI_ischanged' in data) data.RI_ischanged = data.RI_ischanged ? 1 : 0;
    if ('is_aql' in data) data.is_aql = data.is_aql ? 1 : 0;

    if (!data.RI_no) throw new Error('Missing RI_no');

    // current user
    const { code: userCode, name: userName } = getCurrentUser();

    // 3) exists?
    const exists = await pool.request()
      .input('RI_no', sql.NVarChar, data.RI_no)
      .query(`
        SELECT keyid
        FROM DV_DATA_LAKE.dbo.dv_RM_inspection
        WHERE RI_no = @RI_no
      `);

    // NEVER allow client to set audit timestamps/users
    delete data.created;
    delete data.updated;
    delete data.user_code_created;
    delete data.user_name_created;
    delete data.user_code_updated;
    delete data.user_name_updated;

    if (exists.recordset.length) {
      // UPDATE
      const excluded = new Set(['RI_no']);
      const keys = Object.keys(data).filter(k => !excluded.has(k));

      const sets = keys.map(k => `${k}=@${k}`).join(',');

      const req = pool.request();
      req.input('RI_no', sql.NVarChar, data.RI_no);
      keys.forEach(k => bindInput(req, k, data[k]));

      req.input('user_code_updated', sql.NVarChar, userCode);
      req.input('user_name_updated', sql.NVarChar, userName);

      await req.query(`
        UPDATE DV_DATA_LAKE.dbo.dv_RM_inspection
        SET ${sets ? sets + ',' : ''}
            updated = GETDATE(),
            user_code_updated = @user_code_updated,
            user_name_updated = @user_name_updated
        WHERE RI_no = @RI_no
      `);

      return { keyid: exists.recordset[0].keyid, updated: true };
    }

    // INSERT
    data.isactive = 'Y';
    data.RM_type = data.RM_type || 'A';

    const cols = Object.keys(data).join(',');
    const vals = Object.keys(data).map(k => `@${k}`).join(',');

    const req = pool.request();
    Object.entries(data).forEach(([k, v]) => bindInput(req, k, v));

    req.input('user_code_created', sql.NVarChar, userCode);
    req.input('user_name_created', sql.NVarChar, userName);

    const rs = await req.query(`
      INSERT INTO DV_DATA_LAKE.dbo.dv_RM_inspection
        (${cols}, created, user_code_created, user_name_created)
      OUTPUT INSERTED.keyid
      VALUES
        (${vals}, GETDATE(), @user_code_created, @user_name_created)
    `);

    return { keyid: rs.recordset[0].keyid, inserted: true };

  } catch (err) {
    console.error('[kb:saveInspection]', err);
    throw err;
  }
});



ipcMain.handle('kb:getRidList', async (e, { ri_no }) => {
  try {
    if (!ri_no) {
      throw new Error('Missing ri_no');
    }

    const pool = await getMainDb();

const query = `
    SELECT
        RID_no,
        MAX(user_name_created) AS RID_created_by,
        MAX(RID_remark) AS RID_remark
    FROM dv_RM_inspectiondet
    WHERE RI_no = @ri_no
      AND isactive = 'Y'
      AND UPPER(LTRIM(RTRIM(ISNULL(RID_remark, '')))) <> 'R'
    GROUP BY RID_no
    ORDER BY
        CASE
            WHEN TRY_CONVERT(INT, MAX(RID_remark)) IS NULL THEN 1
            ELSE 0
        END,
        TRY_CONVERT(INT, MAX(RID_remark)),
        MAX(RID_remark)
`;

    const result = await pool.request()
      .input('ri_no', sql.NVarChar, ri_no)
      .query(query);

    return {
      success: true,
      records: result.recordset
    };

  } catch (err) {
    console.error('[kb:getRidList] error:', err);
    return {
      success: false,
      records: []
    };
  }
});



// lấy data detail theo RI_no
// lấy data detail theo RI_no
ipcMain.handle('get-inspection-detail', async (event, riNo) => {
    try {
        if (!riNo || typeof riNo !== 'string') {
            throw new Error('Invalid RI_no');
        }

        const pool = await getMainDb();

        // ===== 1. MASTER =====
        const inspectionResult = await pool.request()
            .input('riNo', sql.NVarChar, riNo)
            .query(`
                SELECT *
                FROM dv_RM_inspection
                WHERE RI_no = @riNo
                  AND isactive = 'Y'
            `);

        const inspection = inspectionResult.recordset[0];
        // Send a calendar date to all warehouse forms without local time conversion.
        if (inspection?.send_date instanceof Date) {
            inspection.send_date = inspection.send_date.toISOString().slice(0, 10);
        }

        // ===== 2. HISTORY RECORD =====
        const recordsResult = await pool.request()
            .input('riNo', sql.NVarChar, riNo)
            .query(`
                SELECT *
                FROM dv_RM_InspectionRecord
                WHERE ri_no = @riNo
                ORDER BY ri_sliceNO
            `);

        const records = recordsResult.recordset;

        // ===== 3. SIZE SUMMARY =====
        // Không tính những dòng có RID_remark = R
        const sizeResult = await pool.request()
            .input('riNo', sql.NVarChar, riNo)
            .query(`
                SELECT
                    RID_rank AS size,
                    SUM(ISNULL(RID_qty, 0)) AS qty
                FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
                WHERE RI_no = @riNo
                  AND isactive = 'Y'
                  AND UPPER(LTRIM(RTRIM(ISNULL(RID_remark, '')))) <> 'R'
                GROUP BY RID_rank
                ORDER BY RID_rank
            `);

        const sizes = sizeResult.recordset;

        return {
            inspection,
            records,
            sizes
        };
    } catch (err) {
        console.error('Error fetching inspection detail:', err);
        throw err;
    }
});

ipcMain.handle(
  "kb:save-inspection-reject-sizes",
  async (e, { ri_no, rows }) => {

    const pool = await getMainDb();
    const tx = new sql.Transaction(pool);

    const { name: userName } =
      getCurrentUser();

    try {

      await tx.begin();

      // Xóa mềm dữ liệu R cũ
      await new sql.Request(tx)
        .input(
          "RI_no",
          sql.NVarChar,
          ri_no
        )
        .input(
          "user",
          sql.NVarChar,
          userName
        )
        .query(`
          UPDATE DV_DATA_LAKE.dbo.dv_RM_inspectiondet
          SET
            isactive = 'N',
            updated = GETDATE(),
            user_name_updated = @user
          WHERE RI_no = @RI_no
            AND RID_remark = 'R'
            AND isactive = 'Y'
        `);

      const validRows =
        (rows || []).filter(r => {
          const qty = Number(r.qty || 0);

          return (
            String(r.size || "").trim() &&
            Number.isFinite(qty) &&
            qty > 0
          );
        });

      const RID_no = genRid();

      for (
        let i = 0;
        i < validRows.length;
        i++
      ) {

        const r = validRows[i];

        await new sql.Request(tx)
          .input(
            "RI_no",
            sql.NVarChar,
            ri_no
          )
          .input(
            "RID_no",
            sql.NVarChar,
            RID_no
          )
          .input(
            "RID_seqno",
            sql.Int,
            i + 1
          )
          .input(
            "RID_rank",
            sql.NVarChar,
            r.size
          )
          .input(
            "RID_qty",
            sql.Decimal(18, 2),
            Number(r.qty)
          )
          .input(
            "user",
            sql.NVarChar,
            userName
          )
          .query(`
            INSERT INTO
              DV_DATA_LAKE.dbo.dv_RM_inspectiondet
            (
              RI_no,
              RID_no,
              RID_seqno,
              RID_rank,
              RID_qty,
              RID_remark,
              isactive,
              created,
              user_name_created
            )
            VALUES
            (
              @RI_no,
              @RID_no,
              @RID_seqno,
              @RID_rank,
              @RID_qty,
              'R',
              'Y',
              GETDATE(),
              @user
            )
          `);
      }

      await tx.commit();

      return {
        success: true,
        RID_no
      };

    } catch (err) {

      await tx.rollback();
      throw err;
    }
  }
);



// ===== IPC: Export Excel (gợi ý dùng exceljs) =====

ipcMain.handle("kb:exportExcel", async (event, payload) => {
  const templateType = String(payload?.template || "default").toLowerCase();
  const data = payload?.inspection || {};
  const records = Array.isArray(payload?.records) ? payload.records : [];
const lang = String(
  payload?.lang || "en"
).toLowerCase();

const dictionary = loadI18n(lang);
  try {
    // =============================
    // 1) CHỌN FILE SAVE
    // =============================
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: "Export Inspection Excel",
      defaultPath: `Inspection_${data.RI_no || Date.now()}_${templateType}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }],
    });

    if (canceled || !filePath) return { success: false, canceled: true };

    // =============================
    // 2) LOAD TEMPLATE
    // =============================
    const templatePath =
      templateType === "deckers"
        ? path.join(__dirname, "./renderer/assets/templates/Deckers_Template.xlsx")
        : path.join(__dirname, "./renderer/assets/templates/excel-export.xlsx");

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(templatePath);

    const sheet = workbook.getWorksheet(1);
    if (!sheet) throw new Error("Worksheet(1) not found");

    // helpers
    const pick = (...vals) => vals.find(v => v !== undefined && v !== null && String(v).trim() !== "") ?? "";
    const numOrBlank = (v) => {
      if (v === undefined || v === null) return "";
      const s = String(v).trim();
      if (s === "") return "";
      const n = Number(s);
      return Number.isFinite(n) ? n : s;
    };

    // =============================
    // 3) FILL DATA
    // =============================
    if (templateType === "deckers") {
      // ===== DECKERS TEMPLATE (1:1 PHP InspectionTemplateExport) =====
      sheet.getCell("C10").value = pick(data.RI_vend_name);
      sheet.getCell("K9").value  = pick(data.ERP_po_no_hidden, data.ERP_po_no);
      sheet.getCell("F11").value = pick(data.RI_brand_name);
      sheet.getCell("L13").value = pick(data.RI_date);
      sheet.getCell("G12").value = pick(data.RI_mat_ename);

      sheet.getCell("D18").value = numOrBlank(data.RI_A_qty ?? 0);
      sheet.getCell("D19").value = numOrBlank(data.RI_B_qty ?? 0);
      sheet.getCell("D20").value = numOrBlank(data.RI_C_qty ?? 0);
      sheet.getCell("D21").value = numOrBlank(data.RI_D_qty ?? 0);
      sheet.getCell("D22").value = numOrBlank(data.RI_E_qty ?? 0);
      sheet.getCell("D23").value = numOrBlank(data.RI_F_qty ?? 0);
      sheet.getCell("D25").value = numOrBlank(data.RI_R_qty ?? 0);

      // K11 = D26 (nếu D26 là formula cell thì lấy result)
      const d26 = sheet.getCell("D26").value;
      sheet.getCell("K11").value =
        d26 && typeof d26 === "object" && "result" in d26 ? d26.result : d26;

      sheet.getCell("D31").value = numOrBlank(data.RI_rejectcolor_qty ?? 0);

      sheet.getCell("D32").value = numOrBlank(data.RI_rejectgrading_qty ?? 0);

      sheet.getCell("D33").value = numOrBlank(data.RI_rejectcharacter_qty ?? 0);

      sheet.getCell("D34").value = numOrBlank(data.RI_rejectother_qty ?? 0);

sheet.getCell("H31").value =
  translateDefectReasons(
    data.RI_rejectcolor_reason,
    dictionary
  );

sheet.getCell("H32").value =
  translateDefectReasons(
    data.RI_rejectgrading_reason,
    dictionary
  );

sheet.getCell("H33").value =
  translateDefectReasons(
    data.RI_rejectcharacter_reason,
    dictionary
  );

sheet.getCell("H34").value =
  translateDefectReasons(
    data.RI_rejectother_reason,
    dictionary
  );
      // sau khi read template
workbook.calcProperties.fullCalcOnLoad = true;


const rejectTotal = Number(data.RI_R_qty || 0);
/// ===== Rejects summary (Deckers) =====
const color = Number(data.RI_rejectcolor_qty || 0);
const grading = Number(data.RI_rejectgrading_qty || 0);
const character = Number(data.RI_rejectcharacter_qty || 0);
const other = Number(data.RI_rejectother_qty || 0);

// Footage
sheet.getCell("F31").value = color;
sheet.getCell("F32").value = grading;
sheet.getCell("F33").value = character;
sheet.getCell("F34").value = other;

// Percentage
sheet.getCell("G31").value =
  rejectTotal > 0 ? color / rejectTotal : 0;

sheet.getCell("G32").value =
  rejectTotal > 0 ? grading / rejectTotal : 0;

sheet.getCell("G33").value =
  rejectTotal > 0 ? character / rejectTotal : 0;

sheet.getCell("G34").value =
  rejectTotal > 0 ? other / rejectTotal : 0;

// Format %
["G31", "G32", "G33", "G34"].forEach(cell => {
  sheet.getCell(cell).numFmt = "0.00%";
});



// Nếu template có ô G35 cho total % (tuỳ file), có thể set luôn:


    } else {
      // ===== TEMPLATE CŨ (excel-export.xlsx) =====
      sheet.getCell("C2").value = pick(data.RI_mat_name);
      sheet.getCell("C3").value = pick(data.RI_mat_ename);
      sheet.getCell("K3").value = pick(data.ERP_po_no_hidden, data.ERP_po_no);
      sheet.getCell("K2").value = pick(data.RI_mat_code);

      const containerQty = Number(data.RM_container_qty);
      sheet.getCell("K4").value =
        Number.isFinite(containerQty) && containerQty > 0
          ? containerQty
          : numOrBlank(data.RM_po_qty);

      sheet.getCell("C4").value = pick(data.RI_brand_name);
      sheet.getCell("C5").value = pick(data.RI_vend_name);
      sheet.getCell("F5").value = pick(data.ERP_tc_code_hidden, data.ERP_tc_code);
      sheet.getCell("K5").value = pick(data.RI_thickness_spec);
      sheet.getCell("M5").value = pick(data.RI_thickness_actual);
      sheet.getCell("K6").value = pick(data.RI_hardness_spec);
      sheet.getCell("M6").value = pick(data.RI_hardness_actual);

      sheet.getCell("F4").value = `${pick(data.RI_shippingway)}入${pick(data.RI_date)}`;

      // Grade
      sheet.getCell("E8").value  = numOrBlank(data.RI_A_qty ?? 0);
      sheet.getCell("E9").value  = numOrBlank(data.RI_B_qty ?? 0);
      sheet.getCell("E10").value = numOrBlank(data.RI_C_qty ?? 0);
      sheet.getCell("E11").value = numOrBlank(data.RI_D_qty ?? 0);
      sheet.getCell("E12").value = numOrBlank(data.RI_E_qty ?? 0);
      sheet.getCell("E13").value = numOrBlank(data.RI_F_qty ?? 0);
      sheet.getCell("E14").value = numOrBlank(data.RI_R_qty ?? 0);

      sheet.getCell("H23").value = pick(data.RI_remark);
      sheet.getCell("H23").alignment = { wrapText: true };

      // G6 = E15
      sheet.getCell("G6").value = sheet.getCell("E15").value;

      // ===== HISTORY TABLE: ĐỔ THEO ri_sliceNO (đúng UI) =====
// ✅ bắt Excel recalc khi mở file (nếu template có formula)
workbook.calcProperties.fullCalcOnLoad = true;

// ===== HISTORY TABLE: tính diff + percent =====
const START_ROW = 18;
const MAX_SLICE = 10;
const TOTAL_ROW = START_ROW + MAX_SLICE; // 28

// gom records theo sliceNo
const sliceMap = new Map();
for (const r of records) {
  const raw = r?.ri_sliceNO;
  if (raw === undefined || raw === null) continue;

  const m = String(raw).match(/\d+/);
  if (!m) continue;

  const sliceNo = parseInt(m[0], 10);
  if (!Number.isFinite(sliceNo)) continue;

  sliceMap.set(sliceNo, r);
}

// helper parse number (blank => 0)
const toNum = (v) => {
  if (v === undefined || v === null) return 0;
  const s = String(v).trim();
  if (!s) return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

let sumOrigin = 0;
let sumActual = 0;
let sumDiff = 0;

for (let sliceNo = 1; sliceNo <= MAX_SLICE; sliceNo++) {
  const row = START_ROW + sliceNo - 1;
  const rec = sliceMap.get(sliceNo);
  if (!rec) continue;

  // origin / actual
  const origin = toNum(rec.origin ?? rec.ri_leather_org);
  const actual = toNum(rec.actual ?? rec.ri_leather_width);

  // ✅ diff = actual - origin (giống UI của bạn)
  const diff = actual - origin;

  // thickness
  const neck = toNum(rec.neck ?? rec.ri_thick_neck);
  const back = toNum(rec.back ?? rec.ri_thick_back);
  const hip  = toNum(rec.hip  ?? rec.ri_thick_bottom);

  // B..G giống PHP
  sheet.getCell(`B${row}`).value = origin || ""; // nếu muốn blank khi =0
  sheet.getCell(`C${row}`).value = actual || "";
  sheet.getCell(`D${row}`).value = diff || "";   // ✅ tính ra luôn
  sheet.getCell(`E${row}`).value = neck || "";
  sheet.getCell(`F${row}`).value = back || "";
  sheet.getCell(`G${row}`).value = hip  || "";

  sumOrigin += origin;
  sumActual += actual;
  sumDiff += diff;
}

// ✅ Totals row (thường là row 28)
sheet.getCell(`B${TOTAL_ROW}`).value = sumOrigin;
sheet.getCell(`C${TOTAL_ROW}`).value = sumActual;
sheet.getCell(`D${TOTAL_ROW}`).value = sumDiff;

// ✅ % thiếu hụt: totalDiff / totalOrigin  (1/12 = 0.08333 => 8.33%)
const shortageRate = sumOrigin ? (sumDiff / sumOrigin) : 0;

// Template của bạn đang hiển thị % ở ô F28 (theo ảnh).
// Set trực tiếp để không phụ thuộc formula:
const percentCell = sheet.getCell(`F${TOTAL_ROW}`);
percentCell.value = shortageRate;
percentCell.numFmt = "0.00%";
    }

    // =============================
    // 4) INSERT SIGNATURE
    // =============================
    const insertSignature = (base64, cell, opts = {}) => {
      if (!base64) return;

      const buffer = Buffer.from(
        String(base64).replace(/^data:image\/\w+;base64,/, ""),
        "base64"
      );

      const imageId = workbook.addImage({ buffer, extension: "png" });
      const c = sheet.getCell(cell);

      sheet.addImage(imageId, {
        tl: {
          col: c.col - 1 + (opts.offsetCol || 0),
          row: c.row - 1 + (opts.offsetRow || 0),
        },
        ext: { width: opts.width || 120, height: opts.height || 60 },
      });
    };

    if (templateType === "deckers") {
      // PHP deckers: Inspector → F41
      insertSignature(data.RI_inspector_sign, "F41", { width: 120, height: 60 });
    } else {
      // PHP excel-export: 3 người
      insertSignature(data.RI_manager_sign, "F30", { width: 120, height: 60 });
      insertSignature(data.RI_storekeeper_sign, "I30", { width: 120, height: 60 });
      insertSignature(data.RI_inspector_sign, "L30", { width: 120, height: 60 });
    }

    // =============================
    // 5) SAVE FILE
    // =============================
    await workbook.xlsx.writeFile(filePath);
    return { success: true, filePath };

  } catch (err) {
    console.error("❌ [EXPORT EXCEL ERROR]", err);
    return { success: false, message: err?.message || "Unknown error", stack: err?.stack || null };
  }
});




ipcMain.handle('kb:searchTC', async (e, tcCode) => {
  try {
    if (!tcCode || typeof tcCode !== 'string') {
      return [];
    }

  const factory = mustFactory();
const companyCode = getCompanyCodeByFactory(factory);
console.log(companyCode,'companyCodecompanyCode');

const pool = await getMainDb();
    // ⚠️ OPENQUERY không bind param được → phải escape
    const tc = tcCode.replace(/'/g, "''");
    const cc = companyCode.replace(/'/g, "''");

    const query = `
SELECT *
FROM OPENQUERY([DV_SERVER_ERP], '
    SELECT
        e.mat_codeone,
        e.mat_fullname,
        e.mat_fullename,
        f.custbrand_id,
        g.brand_code,
        g.brand_name,
        i.vend_code,
        ISNULL(j.vend_simplename, '''') AS vend_name,
        REPLACE(k.referdetails_name, ''by '', '''') AS shippingway,
        MAX(m.mat_oldcode) AS mat_oldcode,
        STRING_AGG(hp.po_no, '','') AS polist
    FROM wuerp_vnrd.dbo.ta_transctnrmst d
    INNER JOIN wuerp_vnrd.dbo.ta_transpkmst b
        ON b.tc_no = d.tc_no AND b.isactive = ''Y''
    INNER JOIN wuerp_vnrd.dbo.ta_transpkdet a
        ON a.tp_no = b.tp_no AND a.isactive = ''Y''
    LEFT JOIN wuerp_vnrd.dbo.ta_materialmast e
        ON e.mat_code = a.mat_code AND e.isactive = ''Y''
    LEFT JOIN wuerp_vnrd.dbo.ta_materialbrand f
        ON f.mat_code = e.mat_code AND f.isactive = ''Y''
LEFT JOIN wuerp_vnrd.dbo.ta_brand g
        ON g.custbrand_id = f.custbrand_id AND g.isactive = ''Y''
    INNER JOIN wuerp_vnrd.dbo.ta_vendacceptdet h
        ON h.ved_templink = a.ved_templink AND h.isactive = ''Y''
    INNER JOIN wuerp_vnrd.dbo.ta_purchasedet hp
        ON hp.pod_templink = h.pod_templink AND hp.isactive = ''Y''
    INNER JOIN wuerp_vnrd.dbo.ta_vendacceptmst i
        ON h.ve_no = i.ve_no AND i.isactive = ''Y''
    INNER JOIN wuerp_vnrd.dbo.ta_vendmast j
        ON i.vend_code = j.vend_code AND j.isactive = ''Y''
    INNER JOIN wuerp_vnrd.dbo.ta_fieldreference k
        ON k.referdetails_code = b.type_transport
       AND k.field_code = ''type_transport''
       AND k.language_code = ''EN''
       AND k.software_code = ''''
    LEFT JOIN wuerp_vnrd.dbo.ta_materialoldcode m
        ON m.isactive = ''Y''
       AND m.cofactory_code = ''${cc}''
       AND RIGHT(m.mat_code, LEN(m.mat_code) - 1) = e.mat_codeone
    WHERE d.isactive = ''Y''
      AND (d.tc_no = ''${tc}'' OR d.tc_code = ''${tc}'')
      AND LEFT(d.tc_delivery_code, 3) = ''${cc}''
    GROUP BY
        e.mat_codeone,
        e.mat_fullname,
        e.mat_fullename,
        f.custbrand_id,
        g.brand_code,
        g.brand_name,
        i.vend_code,
        j.vend_simplename,
        k.referdetails_name
')
`;

    const result = await pool.request().query(query);
    return result.recordset;

  } catch (err) {
    console.error('[kb:searchTC] error:', err);
    return [];
  }
});

ipcMain.handle('kb:deleteRid', async (e, { RI_no, RID_no }) => {
  if (!RI_no || !RID_no) {
    return {
      success: false,
      message: 'Missing RI_no or RID_no'
    };
  }

  const pool = await getMainDb();
  const tx = new sql.Transaction(pool);

  try {
    await tx.begin();

    const userName =
      rememberedUser ||
      e.sender?.session?.user ||
      'SYSTEM';

    // =========================
    // 1️⃣ SOFT DELETE RID DETAIL
    // =========================
    await new sql.Request(tx)
      .input('RI_no', sql.NVarChar, RI_no)
      .input('RID_no', sql.NVarChar, RID_no)
      .input('user', sql.NVarChar, userName)
      .query(`
        UPDATE DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        SET
          isactive = 'N',
          updated = GETDATE(),
          user_name_updated = @user
        WHERE RI_no = @RI_no
          AND RID_no = @RID_no
          AND isactive = 'Y'
      `);

    // =========================
    // 2️⃣ RECALC TOTAL BY RANK
    // =========================
    const rows = await new sql.Request(tx)
      .input('RI_no', sql.NVarChar, RI_no)
      .query(`
        SELECT RID_rank, SUM(RID_qty) AS qty
        FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        WHERE RI_no = @RI_no
          AND isactive = 'Y'
        GROUP BY RID_rank
      `);

    const totals = {
      RI_A_qty: 0,
      RI_B_qty: 0,
      RI_C_qty: 0,
      RI_D_qty: 0,
      RI_E_qty: 0,
      RI_F_qty: 0,
      RI_R_qty: 0,
    };

    rows.recordset.forEach(r => {
      if (!r.RID_rank) return;
      const prefix = String(r.RID_rank).charAt(0).toUpperCase();
      const col = `RI_${prefix}_qty`;
      if (col in totals) totals[col] = Number(r.qty) || 0;
    });

    // =========================
    // 3️⃣ UPDATE MASTER
    // =========================
    const upd = new sql.Request(tx)
      .input('RI_no', sql.NVarChar, RI_no)
      .input('user', sql.NVarChar, userName);

    Object.entries(totals).forEach(([k, v]) => {
      upd.input(k, sql.Decimal(18, 2), v);
    });

    await upd.query(`
      UPDATE DV_DATA_LAKE.dbo.dv_RM_inspection
      SET
        RI_A_qty = @RI_A_qty,
        RI_B_qty = @RI_B_qty,
        RI_C_qty = @RI_C_qty,
        RI_D_qty = @RI_D_qty,
        RI_E_qty = @RI_E_qty,
        RI_F_qty = @RI_F_qty,
        RI_R_qty = @RI_R_qty,
        updated = GETDATE(),
        user_name_updated = @user
      WHERE RI_no = @RI_no
        AND isactive = 'Y'
    `);

    await tx.commit();

    return {
      success: true,
      message: 'Deleted successfully',
      ri_no: RI_no,
      rid_no: RID_no,
      totals
    };

  } catch (err) {
    await tx.rollback();
    console.error('[kb:deleteRid]', err);

    return {
      success: false,
      message: 'Delete RID failed',
      error: err.message || String(err)
    };
  }
});



ipcMain.handle('kb:saveRid', async (e, { records }) => {
  if (!Array.isArray(records) || !records.length) {
    return { success: true };
  }

  const pool = await getMainDb();
  const tx = new sql.Transaction(pool);

  try {
    await tx.begin();

    const riNo = records[0].RI_no;
    const ridNo = records[0].RID_no;

    const { code: userCode, name: userName } = getCurrentUser();

    // ===============================
    // 0) CHECK RID ĐÃ TỒN TẠI CHƯA
    // ===============================
    const ridExistRs = await new sql.Request(tx)
      .input('RI_no', sql.NVarChar, riNo)
      .input('RID_no', sql.NVarChar, ridNo)
      .query(`
        SELECT TOP 1 RID_no, RID_remark
        FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        WHERE RI_no = @RI_no
          AND RID_no = @RID_no
          AND isactive = 'Y'
      `);

    const isUpdateRID = ridExistRs.recordset.length > 0;
    const isNewRID = !isUpdateRID;

    // ===============================
    // 1) LẤY RID_remark
    // ===============================
    let ridRemark = null;

    if (isUpdateRID) {
      // RID cũ => giữ nguyên remark cũ
      ridRemark = String(ridExistRs.recordset[0].RID_remark || '');
    } else {
      // RID mới => lấy max remark + 1
      const remarkRs = await new sql.Request(tx)
        .input('RI_no', sql.NVarChar, riNo)
        .query(`
          SELECT ISNULL(MAX(CAST(RID_remark AS INT)), 0) AS max_remark
          FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
          WHERE RI_no = @RI_no
            AND isactive = 'Y'
        `);

      ridRemark = String(Number(remarkRs.recordset[0].max_remark || 0) + 1);
    }

    // ===============================
    // 2) NẾU LÀ UPDATE => XÓA MỀM TOÀN BỘ DETAIL CŨ CỦA RID
    // ===============================
    if (isUpdateRID) {
      await new sql.Request(tx)
        .input('RI_no', sql.NVarChar, riNo)
        .input('RID_no', sql.NVarChar, ridNo)
        .input('user_name', sql.NVarChar, userName)
        .query(`
          UPDATE DV_DATA_LAKE.dbo.dv_RM_inspectiondet
          SET
            isactive = 'N',
            updated = GETDATE(),
            user_name_updated = @user_name
          WHERE RI_no = @RI_no
            AND RID_no = @RID_no
            AND isactive = 'Y'
        `);
    }

    // ===============================
    // 3) INSERT LẠI TOÀN BỘ RECORDS MỚI
    // ===============================
    for (const r of records) {
      const qty = Number(r.RID_qty || 0);

      // nếu muốn an toàn hơn thì bỏ qua dòng <= 0
      if (!Number.isFinite(qty) || qty <= 0) continue;

      const req = new sql.Request(tx);
      req
        .input('RI_no', sql.NVarChar, r.RI_no)
        .input('RID_no', sql.NVarChar, r.RID_no)
        .input('RID_seqno', sql.Int, r.RID_seqno)
        .input('RID_qty', sql.Decimal(18, 2), qty)
        .input('RID_rank', sql.NVarChar, r.RID_rank || null)
        .input('RID_color', sql.NVarChar, r.RID_color || null)
        .input('RID_Failtype', sql.NVarChar, r.RID_Failtype || null)
        .input('RID_LabDate', sql.Date, r.RID_LabDate || null)
        .input('RID_remark', sql.NVarChar, ridRemark)
        .input('user_name', sql.NVarChar, userName);

      await req.query(`
        INSERT INTO DV_DATA_LAKE.dbo.dv_RM_inspectiondet (
          RI_no, RID_no, RID_seqno,
          RID_qty, RID_rank, RID_color, RID_Failtype, RID_LabDate, RID_remark,
          isactive, created, user_name_created
        )
        VALUES (
          @RI_no, @RID_no, @RID_seqno,
          @RID_qty, @RID_rank, @RID_color, @RID_Failtype, @RID_LabDate, @RID_remark,
          'Y', GETDATE(), @user_name
        )
      `);
    }

    // ===============================
    // 4) TÍNH TỔNG THEO RANK
    // ===============================
    const sumReq = new sql.Request(tx);
    sumReq.input('RI_no', sql.NVarChar, riNo);

    const rows = await sumReq.query(`
      SELECT RID_rank, SUM(RID_qty) AS qty
      FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
      WHERE RI_no=@RI_no
        AND isactive='Y'
      GROUP BY RID_rank
    `);

    const totals = {
      RI_A_qty: 0,
      RI_B_qty: 0,
      RI_C_qty: 0,
      RI_D_qty: 0,
      RI_E_qty: 0,
      RI_F_qty: 0,
      RI_R_qty: 0,
    };

    rows.recordset.forEach(r => {
      if (!r.RID_rank) return;
      const p = String(r.RID_rank).charAt(0).toUpperCase();
      const col = `RI_${p}_qty`;
      if (col in totals) totals[col] = Number(r.qty) || 0;
    });

    // ===============================
    // 5) UPDATE MASTER + AUDIT
    // ===============================
    const updReq = new sql.Request(tx);
    updReq
      .input('RI_no', sql.NVarChar, riNo)
      .input('user_code', sql.NVarChar, userCode)
      .input('user_name', sql.NVarChar, userName);

    Object.entries(totals).forEach(([k, v]) => {
      updReq.input(k, sql.Decimal(18, 2), v);
    });

    await updReq.query(`
      UPDATE DV_DATA_LAKE.dbo.dv_RM_inspection
      SET
        RI_A_qty=@RI_A_qty,
        RI_B_qty=@RI_B_qty,
        RI_C_qty=@RI_C_qty,
        RI_D_qty=@RI_D_qty,
        RI_E_qty=@RI_E_qty,
        RI_F_qty=@RI_F_qty,
        RI_R_qty=@RI_R_qty,
        updated=GETDATE(),
        user_code_updated=@user_code,
        user_name_updated=@user_name
      WHERE RI_no=@RI_no
        AND isactive='Y'
    `);

    await tx.commit();

    return {
      success: true,
      totals,
      isNewRID,
      reloadRidList: isNewRID
    };

  } catch (err) {
    await tx.rollback();
    console.error('[kb:saveRid]', err);
    return { success: false, error: err.message || String(err) };
  }
});

ipcMain.handle('kb:saveRidSole', async (e, { records }) => {

  if (!Array.isArray(records) || !records.length) {
    return { success: true };
  }

  const pool = await getMainDb();
  const tx = new sql.Transaction(pool);

  try {

    await tx.begin();

    const { name: userName } = getCurrentUser();

    for (const r of records) {

      const check = new sql.Request(tx);
      check
        .input('RI_no', sql.NVarChar, r.RI_no)
        .input('RID_no', sql.NVarChar, r.RID_no)
        .input('RID_seqno', sql.Int, r.RID_seqno);

      const exist = await check.query(`
        SELECT 1
        FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        WHERE RI_no=@RI_no
          AND RID_no=@RID_no
          AND RID_seqno=@RID_seqno
          AND isactive='Y'
      `);

      const req = new sql.Request(tx);
      req
        .input('RI_no', sql.NVarChar, r.RI_no)
        .input('RID_no', sql.NVarChar, r.RID_no)
        .input('RID_seqno', sql.Int, r.RID_seqno)
        .input('RID_qty', sql.Decimal(18,2), r.RID_qty || 0)
        .input('RID_rank', sql.NVarChar, r.RID_rank || null)
        .input('RID_color', sql.NVarChar, r.RID_color || null)
        .input('RID_Failtype', sql.NVarChar, r.RID_Failtype || null)
        .input('RID_LabDate', sql.Date, r.RID_LabDate || null)
        .input('RID_remark', sql.NVarChar, r.RID_remark || null)
        .input('user_name', sql.NVarChar, userName);

      if (exist.recordset.length) {

        await req.query(`
          UPDATE DV_DATA_LAKE.dbo.dv_RM_inspectiondet
          SET
            RID_qty=@RID_qty,
            RID_rank=@RID_rank,
            RID_color=@RID_color,
            RID_Failtype=@RID_Failtype,
            RID_LabDate=@RID_LabDate,
            RID_remark=@RID_remark,
            updated=GETDATE(),
            user_name_updated=@user_name
          WHERE RI_no=@RI_no
            AND RID_no=@RID_no
            AND RID_seqno=@RID_seqno
            AND isactive='Y'
        `);

      } else {

        await req.query(`
          INSERT INTO DV_DATA_LAKE.dbo.dv_RM_inspectiondet (
            RI_no,
            RID_no,
            RID_seqno,
            RID_qty,
            RID_rank,
            RID_color,
            RID_Failtype,
            RID_LabDate,
            RID_remark,
            isactive,
            created,
            user_name_created
          )
          VALUES (
            @RI_no,
            @RID_no,
            @RID_seqno,
            @RID_qty,
            @RID_rank,
            @RID_color,
            @RID_Failtype,
            @RID_LabDate,
            @RID_remark,
            'Y',
            GETDATE(),
            @user_name
          )
        `);

      }

    }

    await tx.commit();

    return { success: true };

  } catch (err) {

    await tx.rollback();
    console.error('[kb:saveRidSole]', err);

    return {
      success: false,
      error: err.message || String(err)
    };

  }

});



// ipcMain.handle('kb:generateRid', async (e, { ri_no }) => {
//   return { rid_no: 'RID' + Date.now() }; // fake
// });


ipcMain.handle('kb:getRidDetail', async (e, { rid_no, ri_no }) => {
  try {
const pool = await getMainDb();
    const query = `
      SELECT *
      FROM dv_RM_inspectiondet
      WHERE RID_no = @rid_no AND RI_no = @ri_no AND isactive = 'Y'
      ORDER BY RID_seqno
    `;

    const result = await pool.request()
      .input('rid_no', sql.NVarChar, rid_no)
      .input('ri_no', sql.NVarChar, ri_no)
      .query(query);

    return {
      success: true,
      records: result.recordset,
      RID_rank: result.recordset[0]?.RID_rank || '',
      RID_color: result.recordset[0]?.RID_color || '',
      RID_LabDate: result.recordset[0]?.RID_LabDate || '',
      RID_Failtype: result.recordset[0]?.RID_Failtype || ''
    };

  } catch (err) {
    console.error('[kb:getRidDetail] error:', err);
    return { success: false, records: [] };
  }
});


ipcMain.handle("print-html", async (event, payload) => {
  const { html, silent = false, deviceName = null } = payload || {};

  const win = new BrowserWindow({
    show: !silent,
    width: 900,
    height: 800,
    webPreferences: { sandbox: false },
  });

  const url = "data:text/html;charset=utf-8," + encodeURIComponent(html);
  await win.loadURL(url);

  await new Promise(r => setTimeout(r, 300));

  const printOptions = {
    silent: !!silent,
    printBackground: true,
     margins: {
    marginType: "none"   // 🔥 QUAN TRỌNG
  },
pageSize: {
 width: 101000,
height: 101000
},
  scaleFactor: 100,  // Đảm bảo không thu nhỏ kích thước khi in
  dpi: { horizontal: 300, vertical: 300 },  // DPI của máy in (thường là 203 cho máy in tem)s
  };

  if (silent && deviceName) {
    printOptions.deviceName = deviceName;
  }

  if (!silent) {
    win.show();
    win.focus();
  }

  return new Promise((resolve, reject) => {
    win.webContents.print(printOptions, (success, errorType) => {
      win.close();

      if (!success) {
        reject(new Error(errorType || "Print failed"));
      } else {
        resolve({ success: true });
      }
    });
  });
});


ipcMain.handle("kb:get-printers", async () => {
  // ⚠️ Phải có BrowserWindow tồn tại
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return [];

  const printers = await win.webContents.getPrintersAsync();

  return printers.map(p => ({
    name: p.name,
    displayName: p.displayName || p.name,
    isDefault: p.isDefault,
    status: p.status
  }));
});




ipcMain.handle('kb:open-printer-settings', async () => {
  // Windows 10/11
  if (process.platform === 'win32') {
    await shell.openExternal('ms-settings:printers');
    return { success: true };
  }

  // macOS
  if (process.platform === 'darwin') {
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.printers');
    return { success: true };
  }

  // Linux (best effort)
  // có thể mở settings URL hoặc thông báo không hỗ trợ
  return { success: false, message: 'Not supported on this OS' };
});

 ipcMain.handle('kb:saveHistory', async (e, { ri_no, records, hardness }) => {  
    if (!ri_no || !Array.isArray(records)) {
      throw new Error('Invalid history payload');
    }

    const pool = await getMainDb();
    const tx = new sql.Transaction(pool);

    try {
      await tx.begin();

      const userName = rememberedUser || 'SYSTEM';

      for (const r of records) {
        if (!r.ri_sliceNO) continue;

        const check = await new sql.Request(tx)
          .input('ri_no', sql.NVarChar, ri_no)
          .input('ri_sliceNO', sql.Int, r.ri_sliceNO)
          .query(`
            SELECT 1
            FROM DV_DATA_LAKE.dbo.dv_RM_InspectionRecord
            WHERE ri_no=@ri_no
              AND ri_sliceNO=@ri_sliceNO
              AND isactive='Y'
          `);

        const req = new sql.Request(tx)
          .input('ri_no', sql.NVarChar, ri_no)
          .input('ri_sliceNO', sql.Int, r.ri_sliceNO)
          .input('ri_type', sql.NVarChar, r.ri_type || 'A')
          .input('ri_leather_org', sql.Decimal(18,2), r.ri_leather_org || null)
          .input('ri_leather_width', sql.Decimal(18,2), r.ri_leather_width || null)
          .input('ri_leather_diff', sql.Decimal(18,2), r.ri_leather_diff || null)
          .input('ri_thick_neck', sql.Decimal(18,2), r.ri_thick_neck || null)
          .input('ri_thick_back', sql.Decimal(18,2), r.ri_thick_back || null)
          .input('ri_thick_bottom', sql.Decimal(18,2), r.ri_thick_bottom || null)
          .input('ri_hardness', sql.Decimal(18,2), hardness || null)
          .input('user', sql.NVarChar, userName);
          

        if (check.recordset.length) {
          // UPDATE
          await req.query(`
            UPDATE DV_DATA_LAKE.dbo.dv_RM_InspectionRecord
            SET
              ri_type=@ri_type,
              ri_leather_org=@ri_leather_org,
              ri_leather_width=@ri_leather_width,
              ri_leather_diff=@ri_leather_diff,
              ri_thick_neck=@ri_thick_neck,
              ri_thick_back=@ri_thick_back,
              ri_thick_bottom=@ri_thick_bottom,
               ri_hardness=@ri_hardness,
              updated=GETDATE()
            WHERE ri_no=@ri_no
              AND ri_sliceNO=@ri_sliceNO
              AND isactive='Y'
          `);
        } else {
          // INSERT
          await req.query(`
            INSERT INTO DV_DATA_LAKE.dbo.dv_RM_InspectionRecord (
              ri_no, ri_sliceNO, ri_type,
              ri_leather_org, ri_leather_width, ri_leather_diff,
              ri_thick_neck, ri_thick_back, ri_thick_bottom,ri_hardness,
              isactive, created, user_name_created
            )
            VALUES (
              @ri_no, @ri_sliceNO, @ri_type,
              @ri_leather_org, @ri_leather_width, @ri_leather_diff,
              @ri_thick_neck, @ri_thick_back, @ri_thick_bottom,@ri_hardness,
              'Y', GETDATE(), @user
            )
          `);
        }
      }

      await tx.commit();
      return { success: true };

    } catch (err) {
      await tx.rollback();
      console.error('[kb:saveHistory]', err);
      throw err;
    }
  });
ipcMain.handle('kb:search-po', async (event, poNo) => {
  if (!poNo) return [];
  const pool = await getMainDb();
  const factory = mustFactory();
const companyCode = getCompanyCodeByFactory(factory);
  const cc = companyCode.replace(/'/g, "''");
  const po = poNo.replace(/'/g, "''");

  const poFormatted = po
    .split(',')
    .map(x => x.trim())
    .join("'',''");


  const query  = `
SELECT *
FROM OPENQUERY([DV_SERVER_ERP], '
    SELECT 
        a.po_no,
        e.mat_codeone,
        e.mat_fullname,
        e.mat_fullename,
        CASE WHEN g.brand_name IS NULL THEN hg.custbrand_id ELSE g.custbrand_id END AS custbrand_id,
        CASE WHEN g.brand_name IS NULL THEN hg.brand_code ELSE g.brand_code END AS brand_code,
        ISNULL(g.brand_name, hg.brand_name) AS brand_name,
        j.vend_code,
        ISNULL(j.vend_simplename, '''') AS vend_name,
        REPLACE(k.referdetails_name, ''by '', '''') AS shippingway,
        MAX(m.mat_oldcode) AS mat_oldcode
    FROM wuerp_vnrd.dbo.ta_purchasedet a
    INNER JOIN wuerp_vnrd.dbo.ta_purchasemst b
        ON b.po_no = a.po_no AND b.isactive = ''Y''
    LEFT JOIN wuerp_vnrd.dbo.ta_materialmast e
        ON e.mat_code = a.mat_code AND e.isactive = ''Y''
    LEFT JOIN wuerp_vnrd.dbo.ta_brand g
      ON g.custbrand_id = a.custbrand_id AND g.isactive = ''Y''
    LEFT JOIN wuerp_vnrd.dbo.ta_manufacturmst h
      ON h.mo_no = a.mo_no AND h.isactive = ''Y''
    LEFT JOIN wuerp_vnrd.dbo.ta_brand hg
      ON hg.custbrand_id = h.custbrand_id AND hg.isactive = ''Y''
    INNER JOIN wuerp_vnrd.dbo.ta_vendmast j
        ON b.vend_code = j.vend_code AND j.isactive = ''Y''
    LEFT JOIN wuerp_vnrd.dbo.ta_fieldreference k
        ON k.referdetails_code = b.po_transport_type
       AND k.field_code = ''transport_type''
       AND k.language_code = ''EN''
       AND k.software_code = ''''
    LEFT JOIN wuerp_vnrd.dbo.ta_materialoldcode m
        ON m.isactive = ''Y''
       AND m.cofactory_code = ''${cc}''
       AND RIGHT(m.mat_code, LEN(m.mat_code) - 1) = e.mat_codeone
    WHERE a.isactive = ''Y''
      AND a.po_no IN (''${poFormatted}'')
    GROUP BY
        a.po_no,
        e.mat_codeone,
        e.mat_fullname,
        e.mat_fullename,
        CASE WHEN g.brand_name IS NULL THEN hg.custbrand_id ELSE g.custbrand_id END,
        CASE WHEN g.brand_name IS NULL THEN hg.brand_code ELSE g.brand_code END,
        ISNULL(g.brand_name, hg.brand_name),
        j.vend_code,
        j.vend_simplename,
        k.referdetails_name
')
`;

  const result = await pool.request().query(query);
  console.log(result)
    return result.recordset;
});


const buildSizeRuns = (row) => {
  const out = [];
  for (let i = 1; i <= 40; i++) {
    const idx = String(i).padStart(2, "0");
    const code = row[`size_numcode${idx}`];
    const qtyRaw = row[`size_qty${idx}`];

    const qty = Number(qtyRaw);
    if (code && Number.isFinite(qty) && qty > 0) {
      out.push({ size: String(code).trim(), qty });
    }
  }
  return out;
};


async function getSearchPoSoleRows(poNo) {
  if (!poNo) return [];

  const pool = await getMainDb();
  const factory = mustFactory();
  const companyCode = getCompanyCodeByFactory(factory);

  const poList = String(poNo)
    .split(',')
    .map(x => x.trim())
    .filter(Boolean);

  if (!poList.length) return [];

  const poIn = poList
    .map(p => `''${p.replace(/'/g, "''")}''`)
    .join(',');

  const cc = companyCode.replace(/'/g, "''");

  const query = `
SELECT *
FROM OPENQUERY([DV_SERVER_ERP], '
  SELECT 
    a.po_no,
    a.pod_templink,
    e.mat_codeone,
    e.mat_fullname,
    e.mat_fullename,
    CASE WHEN g.brand_name IS NULL THEN hg.custbrand_id ELSE g.custbrand_id END AS custbrand_id,
    CASE WHEN g.brand_name IS NULL THEN hg.brand_code ELSE g.brand_code END AS brand_code,
    ISNULL(g.brand_name, hg.brand_name) AS brand_name,
    j.vend_code,
    ISNULL(j.vend_simplename, '''') AS vend_name,
    REPLACE(k.referdetails_name, ''by '', '''') AS shippingway,
    MAX(m.mat_oldcode) AS mat_oldcode,

    asize.size_numcode01, asize.size_qty01,
    asize.size_numcode02, asize.size_qty02,
    asize.size_numcode03, asize.size_qty03,
    asize.size_numcode04, asize.size_qty04,
    asize.size_numcode05, asize.size_qty05,
    asize.size_numcode06, asize.size_qty06,
    asize.size_numcode07, asize.size_qty07,
    asize.size_numcode08, asize.size_qty08,
    asize.size_numcode09, asize.size_qty09,
    asize.size_numcode10, asize.size_qty10,
    asize.size_numcode11, asize.size_qty11,
    asize.size_numcode12, asize.size_qty12,
    asize.size_numcode13, asize.size_qty13,
    asize.size_numcode14, asize.size_qty14,
    asize.size_numcode15, asize.size_qty15,
    asize.size_numcode16, asize.size_qty16,
    asize.size_numcode17, asize.size_qty17,
    asize.size_numcode18, asize.size_qty18,
    asize.size_numcode19, asize.size_qty19,
    asize.size_numcode20, asize.size_qty20,
    asize.size_numcode21, asize.size_qty21,
    asize.size_numcode22, asize.size_qty22,
    asize.size_numcode23, asize.size_qty23,
    asize.size_numcode24, asize.size_qty24,
    asize.size_numcode25, asize.size_qty25,
    asize.size_numcode26, asize.size_qty26,
    asize.size_numcode27, asize.size_qty27,
    asize.size_numcode28, asize.size_qty28,
    asize.size_numcode29, asize.size_qty29,
    asize.size_numcode30, asize.size_qty30,
    asize.size_numcode31, asize.size_qty31,
    asize.size_numcode32, asize.size_qty32,
    asize.size_numcode33, asize.size_qty33,
    asize.size_numcode34, asize.size_qty34,
    asize.size_numcode35, asize.size_qty35,
    asize.size_numcode36, asize.size_qty36,
    asize.size_numcode37, asize.size_qty37,
    asize.size_numcode38, asize.size_qty38,
    asize.size_numcode39, asize.size_qty39,
    asize.size_numcode40, asize.size_qty40

  FROM wuerp_vnrd.dbo.ta_purchasedet a
  LEFT JOIN wuerp_vnrd.dbo.ta_purchasesizerun asize
    ON asize.pod_templink = a.pod_templink
   AND asize.isactive = ''Y''
  INNER JOIN wuerp_vnrd.dbo.ta_purchasemst b
    ON b.po_no = a.po_no AND b.isactive = ''Y''
  LEFT JOIN wuerp_vnrd.dbo.ta_materialmast e
    ON e.mat_code = a.mat_code AND e.isactive = ''Y''
  LEFT JOIN wuerp_vnrd.dbo.ta_brand g
    ON g.custbrand_id = a.custbrand_id AND g.isactive = ''Y''
  LEFT JOIN wuerp_vnrd.dbo.ta_manufacturmst h
    ON h.mo_no = a.mo_no AND h.isactive = ''Y''
  LEFT JOIN wuerp_vnrd.dbo.ta_brand hg
    ON hg.custbrand_id = h.custbrand_id AND hg.isactive = ''Y''
  INNER JOIN wuerp_vnrd.dbo.ta_vendmast j
    ON b.vend_code = j.vend_code AND j.isactive = ''Y''
  LEFT JOIN wuerp_vnrd.dbo.ta_fieldreference k
    ON k.referdetails_code = b.po_transport_type
   AND k.field_code = ''transport_type''
   AND k.language_code = ''EN''
   AND k.software_code = ''''
  LEFT JOIN wuerp_vnrd.dbo.ta_materialoldcode m
    ON m.isactive = ''Y''
   AND m.cofactory_code = ''${cc}''
   AND RIGHT(m.mat_code, LEN(m.mat_code) - 1) = e.mat_codeone
  WHERE a.isactive = ''Y''
    AND a.po_no IN (${poIn})
  GROUP BY
    a.po_no,
    a.pod_templink, e.mat_codeone, e.mat_fullname, e.mat_fullename,
    CASE WHEN g.brand_name IS NULL THEN hg.custbrand_id ELSE g.custbrand_id END,
    CASE WHEN g.brand_name IS NULL THEN hg.brand_code ELSE g.brand_code END,
    ISNULL(g.brand_name, hg.brand_name),
    j.vend_code, j.vend_simplename, k.referdetails_name,
    asize.size_numcode01, asize.size_qty01,
    asize.size_numcode02, asize.size_qty02,
    asize.size_numcode03, asize.size_qty03,
    asize.size_numcode04, asize.size_qty04,
    asize.size_numcode05, asize.size_qty05,
    asize.size_numcode06, asize.size_qty06,
    asize.size_numcode07, asize.size_qty07,
    asize.size_numcode08, asize.size_qty08,
    asize.size_numcode09, asize.size_qty09,
    asize.size_numcode10, asize.size_qty10,
    asize.size_numcode11, asize.size_qty11,
    asize.size_numcode12, asize.size_qty12,
    asize.size_numcode13, asize.size_qty13,
    asize.size_numcode14, asize.size_qty14,
    asize.size_numcode15, asize.size_qty15,
    asize.size_numcode16, asize.size_qty16,
    asize.size_numcode17, asize.size_qty17,
    asize.size_numcode18, asize.size_qty18,
    asize.size_numcode19, asize.size_qty19,
    asize.size_numcode20, asize.size_qty20,
    asize.size_numcode21, asize.size_qty21,
    asize.size_numcode22, asize.size_qty22,
    asize.size_numcode23, asize.size_qty23,
    asize.size_numcode24, asize.size_qty24,
    asize.size_numcode25, asize.size_qty25,
    asize.size_numcode26, asize.size_qty26,
    asize.size_numcode27, asize.size_qty27,
    asize.size_numcode28, asize.size_qty28,
    asize.size_numcode29, asize.size_qty29,
    asize.size_numcode30, asize.size_qty30,
    asize.size_numcode31, asize.size_qty31,
    asize.size_numcode32, asize.size_qty32,
    asize.size_numcode33, asize.size_qty33,
    asize.size_numcode34, asize.size_qty34,
    asize.size_numcode35, asize.size_qty35,
    asize.size_numcode36, asize.size_qty36,
    asize.size_numcode37, asize.size_qty37,
    asize.size_numcode38, asize.size_qty38,
    asize.size_numcode39, asize.size_qty39,
    asize.size_numcode40, asize.size_qty40
')
`;

  const result = await pool.request().query(query);
  return result.recordset || [];
}
ipcMain.handle('kb:search-po-sole', async (event, poNo) => {
  const rows = await getSearchPoSoleRows(poNo);
  console.log(rows,'rows')
  return rows.map(r => ({
    ...r,
    size_runs: buildSizeRuns(r),
  }));
});


// lưu cái size và value vào
ipcMain.handle("kb:save-inspection-detail", async (e, rows) => {

  const pool = await getMainDb();
  const { name: userName } = getCurrentUser();

  const RID_no = genRid();   // 🔥 tạo RID 1 lần

  for (let i = 0; i < rows.length; i++) {

    const r = rows[i];

    await pool.request()
      .input("RI_no", sql.NVarChar, r.RI_no)
      .input("RID_no", sql.NVarChar, RID_no)
      .input("RID_seqno", sql.Int, i + 1)
      .input("RID_rank", sql.NVarChar, r.RID_rank)
      .input("RID_qty", sql.Decimal(18,2), r.RID_qty)
      .input("RID_remark", sql.Int, r.RID_remark)
      .input("user_name", sql.NVarChar, userName)
      .query(`
        INSERT INTO DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        (
          RI_no,
          RID_no,
          RID_seqno,
          RID_rank,
          RID_qty,
          RID_remark,
          isactive,
          created,
          user_name_created
        )
        VALUES
        (
          @RI_no,
          @RID_no,
          @RID_seqno,
          @RID_rank,
          @RID_qty,
          @RID_remark,
          'Y',
          GETDATE(),
          @user_name
        )
      `);

  }

  return {
    success: true,
    RID_no
  };

});

async function deactivateInspection(ri_no, userName) {
  const pool = await getMainDb();
  const tx = new sql.Transaction(pool);

  try {
    await tx.begin();

    // 🔒 0️⃣ CHECK QC SIGNATURE
    const check = await new sql.Request(tx)
      .input('RI_no', sql.NVarChar, ri_no)
      .query(`
        SELECT RI_inspector_sign
        FROM DV_DATA_LAKE.dbo.dv_RM_inspection
        WHERE RI_no = @RI_no
          AND isactive = 'Y'
      `);

    if (!check.recordset.length) {
      throw new Error(`RI not found: ${ri_no}`);
    }

    // if (check.recordset[0].RI_inspector_sign) {
    //   throw new Error('Đã ký QC – không được phép xóa');
    // }

    // 1️⃣ SOFT DELETE DETAIL
    await new sql.Request(tx)
      .input('RI_no', sql.NVarChar, ri_no)
      .input('user', sql.NVarChar, userName)
      .query(`
        UPDATE DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        SET
          isactive = 'N',
          updated = GETDATE()
        WHERE RI_no = @RI_no
          AND isactive = 'Y'
      `);

    // 2️⃣ SOFT DELETE RECORD
    await new sql.Request(tx)
      .input('RI_no', sql.NVarChar, ri_no)
      .input('user', sql.NVarChar, userName)
      .query(`
        UPDATE DV_DATA_LAKE.dbo.dv_RM_InspectionRecord
        SET
          isactive = 'N',
          updated = GETDATE()
        WHERE RI_no = @RI_no
          AND isactive = 'Y'
      `);

    // 3️⃣ DEACTIVATE MASTER
    const result = await new sql.Request(tx)
      .input('RI_no', sql.NVarChar, ri_no)
      .input('user', sql.NVarChar, userName)
      .query(`
        UPDATE DV_DATA_LAKE.dbo.dv_RM_inspection
        SET
          isactive = 'N',
          updated = GETDATE(),
          user_name_updated = @user
        WHERE RI_no = @RI_no
          AND isactive = 'Y'
      `);

    if (result.rowsAffected[0] === 0) {
      throw new Error(`RI not found: ${ri_no}`);
    }

    await tx.commit();

    return { success: true, ri_no };

  } catch (err) {
    await tx.rollback();
    console.error('[deactivateInspection]', err);
    throw err;
  }
}


ipcMain.handle('kb:getSizeRunByRI', async (e, { ri_no, remark }) => {
  try {

    ri_no = String(ri_no || "").trim();
    remark = String(remark || "").trim();

    if (!ri_no) {
      return { success: false, sizes: [] };
    }

    const pool = await getMainDb();

    const result = await pool.request()
      .input('ri_no', sql.NVarChar, ri_no)
      .input('remark', sql.NVarChar, remark)
      .query(`
        SELECT
            RID_rank AS size,
            SUM(RID_qty) AS qty
        FROM dv_RM_inspectiondet
        WHERE RI_no = @ri_no
        AND RID_remark = @remark
        AND isactive = 'Y'
        GROUP BY RID_rank
        ORDER BY RID_rank
      `);

    return {
      success: true,
      sizes: result.recordset
    };

  } catch (err) {
    console.error('[kb:getSizeRunByRI]', err);
    return { success: false, sizes: [] };
  }
});


ipcMain.handle('inspection:delete', async (e, ri_no) => {
  const user = rememberedUser || 'SYSTEM';
  return await deactivateInspection(ri_no, user);
});

ipcMain.on('kb:change-layout', (e, layout) => {
  const session = loadSession() || {};
  saveSession({
    ...session,
    layout,
    remember: true
  });

  if (mainWin) {
    mainWin.close();
    mainWin = null;
  }

  createMainWindow({ ...session, layout });
});

ipcMain.handle('get-po-qty-combined', async (event, params) => {
  const { po_list, mat_code, tc } = params || {};

  if (!po_list || !mat_code) {
    return {
      original: {
        purchase_qty: 0,
        container_qty: 0,
      },
    };
  }

  // ===== TÁCH PO =====
  const pos = po_list
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);

  if (!pos.length) {
    return {
      original: {
        purchase_qty: 0,
        container_qty: 0,
      },
    };
  }

  // ===== BUILD PO IN =====
  const poIn = pos
    .map(po => `''${po.replace(/'/g, "''")}''`)
    .join(',');

  // ===== BUILD MAT LIKE =====
  let pattern = `_${mat_code}`.replace(/'/g, "''");
  pattern = `''${pattern}''`;

const pool = await getMainDb();
  // ======================
  // 1) PURCHASE QTY
  // ======================
  const sqlPurchase = `
    SELECT *
    FROM OPENQUERY([DV_SERVER_ERP], '
      SELECT 
        SUM(a.PO_purchase_qty) AS qty
      FROM wuerp_vnrd.dbo.ta_purchasedet a
      WHERE a.isactive = ''Y''
        AND a.PO_no IN (${poIn})
        AND a.mat_code LIKE ${pattern}
    ')
  `;

  const pResult = await pool.request().query(sqlPurchase);
  const purchaseQty = pResult.recordset?.[0]?.qty || 0;

  // ======================
  // 2) CONTAINER QTY
  // ======================
  if (!tc) {
    return {
      original: {
        purchase_qty: Number(purchaseQty),
        container_qty: 0,
      },
    };
  }

  const tcEsc = tc.replace(/'/g, "''");

  // ⚠️ companyCode giống Laravel
const factory = mustFactory();
const companyCode = getCompanyCodeByFactory(factory);

  const sqlContainer = `
    SELECT *
    FROM OPENQUERY([DV_SERVER_ERP], '
      SELECT 
        SUM(a.tp_qty) AS qty
      FROM wuerp_vnrd.dbo.ta_transctnrmst d
      INNER JOIN wuerp_vnrd.dbo.ta_transpkmst b
        ON b.tc_no = d.tc_no AND b.isactive = ''Y''
      INNER JOIN wuerp_vnrd.dbo.ta_transpkdet a
        ON a.tp_no = b.tp_no AND a.isactive = ''Y''
      INNER JOIN wuerp_vnrd.dbo.ta_vendacceptdet h
        ON h.ved_templink = a.ved_templink AND h.isactive = ''Y''
      INNER JOIN wuerp_vnrd.dbo.ta_purchasedet hp
        ON hp.pod_templink = h.pod_templink AND hp.isactive = ''Y''
      WHERE d.isactive = ''Y''
        AND (d.tc_no = ''${tcEsc}'' OR d.tc_code = ''${tcEsc}'')
        AND LEFT(d.tc_delivery_code, 3) = ''${companyCode}''
        AND a.mat_code LIKE ${pattern}
        AND hp.po_no IN (${poIn})
    ')
  `;

  const cResult = await pool.request().query(sqlContainer);
  const containerQty = cResult.recordset?.[0]?.qty || 0;

  return {
    original: {
      purchase_qty: Number(purchaseQty),
      container_qty: Number(containerQty),
    },
  };
});

ipcMain.handle('kb:get-user-info', async () => {
  return {
    user: rememberedUser,
    employee_name: rememberedEmployeeName
  };
});

ipcMain.handle("kb:exportQcSummaryExcel", async (event, { ri_no }) => {
  try {
    if (!ri_no) throw new Error("Missing RI_no");

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: "Export QC Summary Excel",
      defaultPath: `QC_Summary_${ri_no}_${Date.now()}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }],
    });

    if (canceled || !filePath) {
      return { success: false, canceled: true };
    }

    const pool = await getMainDb();

    // ===== header info =====
    const infoRs = await pool.request()
      .input("ri_no", sql.NVarChar, ri_no)
      .query(`
        SELECT TOP 1
          ISNULL(RI_mat_code,'') AS RI_mat_code,
          ISNULL(RI_mat_oldcode,'') AS RI_mat_oldcode,
          ISNULL(RI_shippingway,'') AS RI_shippingway,
          ISNULL(CONVERT(varchar(10), RI_date, 23),'') AS RI_date
        FROM DV_DATA_LAKE.dbo.dv_RM_inspection
        WHERE RI_no = @ri_no
          AND isactive = 'Y'
      `);

    const info = infoRs.recordset?.[0] || {};

    const matCode = String(info.RI_mat_code || "").trim();
    const oldCode = String(info.RI_mat_oldcode || "").trim();
    const method = String(info.RI_shippingway || "").trim();
    const delDate = String(info.RI_date || "").trim();

    // ===== detail rows =====
    const rs = await pool.request()
      .input("ri_no", sql.NVarChar, ri_no)
      .query(`
        SELECT
          RID_no,
          ISNULL(RID_rank,'')     AS RID_rank,
          ISNULL(RID_color,'')    AS RID_color,
          ISNULL(RID_Failtype,'') AS RID_Failtype,
          MAX(RID_remark)         AS RID_remark,
          SUM(ISNULL(RID_qty,0))  AS qty
        FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        WHERE RI_no = @ri_no
          AND isactive = 'Y'
        GROUP BY
          RID_no,
          RID_rank,
          RID_color,
          RID_Failtype
        ORDER BY
          TRY_CAST(MAX(RID_remark) AS INT),
          RID_no,
          RID_rank,
          RID_color,
          RID_Failtype
      `);

    const rows = rs.recordset || [];

    const RANK_MAP = {
      A: "A(A/I)",
      B: "B(A/II)",
      C: "C(B/III)",
      D: "D(B/IV)",
      E: "E(C/V)",
      F: "F(D/VI)",
      R: "R",
    };

    const keyLabel = (r) => {
      const rank = String(r.RID_rank || "").trim().toUpperCase();
      const ft = String(r.RID_Failtype || "").trim();
      const col = String(r.RID_color || "").trim();

      const base = RANK_MAP[rank] || (rank || "EMPTY");

      let s = base;
      if (ft) s += ft;
      if (col) s += ` ${col}`;

      return s;
    };

    // ===== build columns + RID order =====
    const colSet = new Set();
    const ridOrder = new Map();

    for (const r of rows) {
      if (r.RID_no && !ridOrder.has(r.RID_no)) {
        ridOrder.set(r.RID_no, true);
      }

      colSet.add(keyLabel(r));
    }

    const cols = Array.from(colSet).sort((a, b) => a.localeCompare(b));
    const ridList = Array.from(ridOrder.keys());

    // ===== data map =====
    const dataMap = new Map();

    for (const r of rows) {
      const rid = r.RID_no;
      const col = keyLabel(r);
      const qty = Number(r.qty) || 0;

      if (!dataMap.has(rid)) {
        dataMap.set(rid, new Map());
      }

      dataMap.get(rid).set(
        col,
        (dataMap.get(rid).get(col) || 0) + qty
      );
    }

    // ===== workbook =====
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("QC Summary");

    const colToLetter = (n) => {
      let s = "";
      while (n > 0) {
        const m = (n - 1) % 26;
        s = String.fromCharCode(65 + m) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };

    const PAL = {
      navy: "FF0F172A",
      blue: "FF2563EB",
      skyLite: "FFDBEAFE",
      slateLite: "FFF1F5F9",
      zebra: "FFF8FAFC",
      border: "FFCBD5E1",
      text: "FF0F172A",
      white: "FFFFFFFF",
      total: "FFFEF3C7",
    };

    const setBorderAll = (cell, color = PAL.border) => {
      cell.border = {
        top: { style: "thin", color: { argb: color } },
        left: { style: "thin", color: { argb: color } },
        bottom: { style: "thin", color: { argb: color } },
        right: { style: "thin", color: { argb: color } },
      };
    };

    const totalCols = 2 + cols.length;
    const lastCol = colToLetter(totalCols);

    // ===== title =====
    ws.mergeCells(`A1:${lastCol}1`);
    ws.getCell("A1").value = "QC TEM SUMMARY";
    ws.getRow(1).height = 28;
    Object.assign(ws.getCell("A1"), {
      font: {
        name: "Calibri",
        size: 16,
        bold: true,
        color: { argb: PAL.white },
      },
      alignment: {
        vertical: "middle",
        horizontal: "center",
      },
      fill: {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: PAL.navy },
      },
    });

    ws.mergeCells(`A2:${lastCol}2`);
    ws.getCell("A2").value =
      `Material: ${matCode || "-"}  -  Material Old Code: ${oldCode || "-"}`;

    ws.getRow(2).height = 20;
    Object.assign(ws.getCell("A2"), {
      font: { name: "Calibri", size: 11, bold: true },
      alignment: { vertical: "middle", horizontal: "center" },
      fill: {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: PAL.slateLite },
      },
    });

    ws.mergeCells(`A3:${lastCol}3`);
    ws.getCell("A3").value =
      `Method: ${method || "-"}  -  Delivery Date: ${delDate || "-"}`;

    ws.getRow(3).height = 20;
    Object.assign(ws.getCell("A3"), {
      font: { name: "Calibri", size: 11, bold: true },
      alignment: { vertical: "middle", horizontal: "center" },
      fill: {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: PAL.skyLite },
      },
    });

    ws.mergeCells(`A4:${lastCol}4`);
    ws.getRow(4).height = 6;

    for (let r = 1; r <= 3; r++) {
      for (let c = 1; c <= totalCols; c++) {
        setBorderAll(ws.getCell(r, c));
      }
    }

    // ===== header =====
    const HEADER_ROW = 5;
    const DATA_START = 6;

    ws.getRow(HEADER_ROW).values = ["STT", "RID_no", ...cols];
    ws.getRow(HEADER_ROW).height = 20;

    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(HEADER_ROW, c);

      cell.font = {
        name: "Calibri",
        size: 11,
        bold: true,
        color: { argb: PAL.white },
      };

      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      };

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: PAL.blue },
      };

      setBorderAll(cell);
    }

    ws.views = [{
      state: "frozen",
      xSplit: 2,
      ySplit: HEADER_ROW,
    }];

    ws.autoFilter = {
      from: `A${HEADER_ROW}`,
      to: `${lastCol}${HEADER_ROW}`,
    };

    ws.getColumn(1).width = 6;
    ws.getColumn(2).width = 18;

    for (let i = 0; i < cols.length; i++) {
      const idx = 3 + i;
      ws.getColumn(idx).width = 14;
      ws.getColumn(idx).numFmt = "0.00";
    }

    // ===== data rows =====
    let currentRow = DATA_START;
    let stt = 1;

    for (const rid of ridList) {
      const m = dataMap.get(rid) || new Map();

      ws.getCell(currentRow, 1).value = stt++;
      ws.getCell(currentRow, 2).value = rid;

      for (let i = 0; i < cols.length; i++) {
        const v = m.get(cols[i]);
        ws.getCell(currentRow, 3 + i).value =
          v == null || v === 0 ? null : v;
      }

      const zebra = (currentRow - DATA_START) % 2 === 1;

      for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(currentRow, c);

        cell.font = {
          name: "Calibri",
          size: 11,
          color: { argb: PAL.text },
        };

        cell.alignment = {
          vertical: "middle",
          horizontal:
            c === 1 ? "center" :
            c === 2 ? "left" : "right",
        };

        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: {
            argb: zebra ? PAL.zebra : PAL.white,
          },
        };

        setBorderAll(cell);
      }

      currentRow++;
    }

    const lastDataRow = currentRow - 1;

    // ===== total =====
    const totalRow = currentRow;

    ws.getCell(`B${totalRow}`).value = "TOTAL";

    for (let i = 0; i < cols.length; i++) {
      let sum = 0;

      for (let r = DATA_START; r <= lastDataRow; r++) {
        sum += Number(ws.getCell(r, 3 + i).value || 0);
      }

      ws.getCell(totalRow, 3 + i).value = sum;
    }

    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(totalRow, c);

      cell.font = {
        name: "Calibri",
        size: 11,
        bold: true,
      };

      cell.alignment = {
        vertical: "middle",
        horizontal:
          c === 1 ? "center" :
          c === 2 ? "left" : "right",
      };

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: PAL.total },
      };

      setBorderAll(cell);
    }

    ws.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };

    await wb.xlsx.writeFile(filePath);

    return {
      success: true,
      filePath,
      message: `Xuất QC Summary Excel thành công!\n${filePath}`,
    };

  } catch (err) {
    console.error("[kb:exportQcSummaryExcel]", err);

    return {
      success: false,
      message: `Xuất QC Summary Excel thất bại!\n${err?.message || "Export fail"}`,
    };
  }
});


// ===== QC TEM CHECK =====
ipcMain.handle("kb:checkTem", async (e, { ri_no }) => {
  try {
    if (!ri_no) {
      return {
        success: false,
        message: "Missing RI_no",
      };
    }

    const pool = await getMainDb();

    const rs = await pool.request()
      .input("ri_no", sql.NVarChar, ri_no)
      .query(`
        ;WITH base AS (
          SELECT
            RID_no,
            MAX(RID_remark) AS RID_remark,
            COUNT(*) AS lines_total,
            SUM(
              CASE
                WHEN ISNULL(RID_qty, 0) > 0 THEN 1
                ELSE 0
              END
            ) AS lines_qty_gt0,
            SUM(
              CASE
                WHEN ISNULL(RID_qty, 0) > 0 THEN ISNULL(RID_qty, 0)
                ELSE 0
              END
            ) AS qty_sum
          FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
          WHERE RI_no = @ri_no
            AND isactive = 'Y'
          GROUP BY RID_no
        ),
        defect AS (
          SELECT
            RID_no,
            STRING_AGG(defect, ', ') AS defect
          FROM (
            SELECT DISTINCT
              RID_no,
              CONCAT_WS(
                ' / ',
                NULLIF(LTRIM(RTRIM(RID_rank)), ''),
                NULLIF(LTRIM(RTRIM(RID_color)), ''),
                NULLIF(LTRIM(RTRIM(RID_Failtype)), '')
              ) AS defect
            FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
            WHERE RI_no = @ri_no
              AND isactive = 'Y'
              AND ISNULL(RID_qty, 0) > 0
          ) x
          WHERE defect IS NOT NULL
          GROUP BY RID_no
        )
        SELECT
          b.RID_no,
          b.RID_remark,
          b.lines_total,
          b.lines_qty_gt0,
          b.qty_sum,
          ISNULL(d.defect, '—') AS defect
        FROM base b
        LEFT JOIN defect d
          ON d.RID_no = b.RID_no
        ORDER BY
          TRY_CAST(b.RID_remark AS INT),
          b.RID_no
      `);

    const rows = rs.recordset || [];
    const total_tem = rows.length;

    const totals = rows.reduce((acc, r) => {
      acc.lines_total += Number(r.lines_total || 0);
      acc.lines_qty_gt0 += Number(r.lines_qty_gt0 || 0);
      acc.qty_sum += Number(r.qty_sum || 0);
      return acc;
    }, {
      lines_total: 0,
      lines_qty_gt0: 0,
      qty_sum: 0,
    });

    return {
      success: true,
      ri_no,
      total_tem,
      totals,
      rows,
    };

  } catch (err) {
    console.error("[kb:checkTem]", err);

    return {
      success: false,
      message: err?.message || "Check tem failed",
      rows: [],
      total_tem: 0,
      totals: {
        lines_total: 0,
        lines_qty_gt0: 0,
        qty_sum: 0,
      },
    };
  }
});

ipcMain.handle("app:check-update", async () => {
  const r = await autoUpdater.checkForUpdates();

  if (!r?.updateInfo?.version) return null;

  // 🔥 QUAN TRỌNG
  if (r.updateInfo.version === app.getVersion()) {
    return null; // đã là bản mới nhất
  }

  return r.updateInfo;
});


autoUpdater.on("update-available", (info) => {
  mainWin.webContents.send("app:update-event", {
    type: "available",
    version: info.version,
    notes: info.releaseNotes || ""
  });
});

function sendUpdate(event, data) {
  mainWin?.webContents.send("app:update-event", data);
}

ipcMain.handle("app:do-update", () => {
  autoUpdater.downloadUpdate();
  sendUpdate(null, { type: "start" });
});

autoUpdater.on("download-progress", (p) => {
  sendUpdate(null, {
    type: "progress",
    percent: Math.round(p.percent),
    speed: p.bytesPerSecond,
    transferred: p.transferred,
    total: p.total
  });
});

autoUpdater.on("update-downloaded", () => {
  sendUpdate(null, { type: "done" });
  autoUpdater.quitAndInstall();
});

autoUpdater.on("error", (err) => {
  sendUpdate(null, {
    type: "error",
    message: err.message || String(err)
  });
});


autoUpdater.on("error", (err) => {
  console.error("[UPDATER] error", err);
});


ipcMain.handle("app:get-version", () => {
  return app.getVersion();
});

function genRid() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const u10 = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `RID${yy}${mm}${dd}${u10}`;
}

ipcMain.handle("kb:generateRid", async () => {
  return { rid_no: genRid() };
});

ipcMain.handle("excel:open-sole-template", async (e, payload) => {
  try {
    const ri_no = String(payload?.ri_no || "").trim();
    if (!ri_no) {
      throw new Error("Missing RI_no");
    }

    const templatePath = path.join(getTemplateDir(), "sole_template.xlsx");
    if (!fs.existsSync(templatePath)) {
      throw new Error(`Template not found: ${templatePath}`);
    }

    const pool = await getMainDb();

    // 1) lấy dữ liệu master từ DB
    const rs = await pool.request()
      .input("ri_no", sql.NVarChar, ri_no)
      .query(`
        SELECT TOP 1
          RI_no,
          created,
          ISNULL(ERP_po_no, '') AS ERP_po_no,
          ISNULL(RM_po_qty, 0) AS RM_po_qty,
          ISNULL(RI_thickness_spec, '') AS RI_thickness_spec,
          ISNULL(RI_hardness_spec, '') AS RI_hardness_spec,
          ISNULL(RI_vend_name, '') AS RI_vend_name,
          ISNULL(RI_mat_code, '') AS RI_mat_code,
          ISNULL(RI_mat_name, '') AS RI_mat_name,
          ISNULL(RI_mat_ename, '') AS RI_mat_ename,
          ISNULL(RI_brand_name, '') AS RI_brand_name,
          ISNULL(RI_inspector_sign, '') AS RI_inspector_sign,
          ISNULL(CONVERT(varchar(10), RI_date, 23), '') AS RI_date
        FROM DV_DATA_LAKE.dbo.dv_RM_inspection
        WHERE RI_no = @ri_no
          AND isactive = 'Y'
      `);

    if (!rs.recordset.length) {
      throw new Error(`Không tìm thấy RI_no: ${ri_no}`);
    }

    const info = rs.recordset[0];

    const qtyRs = await pool.request()
  .input("ri_no", sql.NVarChar, ri_no)
  .query(`
    SELECT ISNULL(SUM(RID_qty), 0) AS total_qty
    FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
    WHERE RI_no = @ri_no
      AND isactive = 'Y'
  `);

const totalQty = qtyRs.recordset[0]?.total_qty || 0;

    // 2) tách PO list
    const poList = String(info.ERP_po_no || "")
      .split(",")
      .map(x => x.trim().toUpperCase())
      .filter(Boolean);

    // 3) lấy mo_no theo từng PO
    const moRows = [];

   const matCode = String(info.RI_mat_code || "").trim().toUpperCase();

for (const po of poList) {
  const poEsc = po.replace(/'/g, "''");
  const matCodeEsc = matCode.replace(/'/g, "''");

  const moRs = await pool.request().query(`
    SELECT *
    FROM OPENQUERY([DV_SERVER_ERP], '
      SELECT
        STRING_AGG(po_source_no, '','') AS mo_no
      FROM wuerp_vnrd.dbo.ta_purchasedet
      WHERE isactive = ''Y''
        AND po_no = ''${poEsc}''
        AND RIGHT(mat_code, 8) = ''${matCodeEsc}''
    ')
  `);

  moRows.push({
    po_no: po,
    mat_code: matCode,
    mo_no: moRs.recordset?.[0]?.mo_no || ""
  });
}

    // 4) gom tất cả mono thành list phẳng
 const monoSet = new Set();

for (const row of moRows) {
  const arr = String(row.mo_no || "")
    .split(",")
    .map(x => x.trim().toUpperCase())
    .filter(Boolean);

  arr.forEach(mono => monoSet.add(mono));
}

const monoList = Array.from(monoSet);

    // 5) tạo file temp
    const tempDir = path.join(os.tmpdir(), "qc-excel");
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const workingFilePath = path.join(
      tempDir,
      `sole_template_${ri_no}_${Date.now()}.xlsx`
    );

    // 6) load template
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(templatePath);

    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new Error("No worksheet found in template");
    }

    // format data
    const formatted = new Date(info.created)
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, "/");

    const val = String(info.RI_mat_name || "")
      .trim()
      .split(/\s+/)[0];

    const raw = String(info.RI_mat_name || "");
    const afterSpace = raw.split(" ").slice(1).join(" ");
    const match = afterSpace.match(/.*?色/);
    const result = match ? match[0] : afterSpace;


const signBase64 = String(info.RI_inspector_sign || "").trim();

if (signBase64) {
  const cleanBase64 = signBase64.replace(/^data:image\/\w+;base64,/, "");
  const imageBuffer = Buffer.from(cleanBase64, "base64");

  const imageId = workbook.addImage({
    buffer: imageBuffer,
    extension: "png",
  });

  sheet.addImage(imageId, "V28:X31");
}
    // 7) fill dữ liệu
    sheet.getCell("B4").value = formatted;
    sheet.getCell("C4").value = info.RI_vend_name;
    sheet.getCell("D4").value = val;
    sheet.getCell("E4").value = result;
    sheet.getCell("F4").value = Number(info.RM_po_qty) || 0;
    sheet.getCell("H4").value = info.RI_hardness_spec;
    sheet.getCell("I4").value = info.RI_thickness_spec;
    sheet.getCell("G4").value = Number(totalQty) || 0;
    // đổ mono từ C4 xuống
    monoList.forEach((mono, index) => {
      const r = 5 + index;
      sheet.getCell(`C${r}`).value = mono.toUpperCase();
    });

    await workbook.xlsx.writeFile(workingFilePath);

    // 8) mở file
    await shell.openPath(workingFilePath);

    return {
      success: true,
      filePath: workingFilePath
    };

  } catch (err) {
    console.error("[excel:open-sole-template]", err);
    return {
      success: false,
      message: err.message || "Open Excel failed"
    };
  }
});

ipcMain.handle("excel:save-as", async (e, sourcePath) => {
  try {
    if (!sourcePath || !fs.existsSync(sourcePath)) {
      throw new Error("Edited Excel file not found");
    }

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: "Save Excel File",
      defaultPath: `QC_Sole_${Date.now()}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }]
    });

    if (canceled || !filePath) {
      return { success: false, canceled: true };
    }

    fs.copyFileSync(sourcePath, filePath);

    return {
      success: true,
      filePath
    };
  } catch (err) {
    console.error("[excel:save-as]", err);
    return {
      success: false,
      message: err.message || "Save As failed"
    };
  }
});


ipcMain.handle('kb:getPurchaseSizeRun', async (event, { po_list, mat_code }) => {
  if (!po_list || !mat_code) {
    return { success: true, sizes: [] };
  }

  const rows = await getSearchPoSoleRows(po_list);

  const matchedRows = rows.filter(
    r => String(r.mat_codeone || '').trim() === String(mat_code || '').trim()
  );

  if (!matchedRows.length) {
    return { success: true, sizes: [] };
  }

  const sizeMap = new Map();

  for (const row of matchedRows) {
    const runs = buildSizeRuns(row); // [{ size, qty }]

    for (const item of runs) {
      const size = String(item.size || '').trim();
      const qty = Number(item.qty || 0);

      if (!size || !Number.isFinite(qty) || qty <= 0) continue;

      sizeMap.set(size, (sizeMap.get(size) || 0) + qty);
    }
  }

  const sizes = Array.from(sizeMap.entries())
    .map(([size, purchase_qty]) => ({
      size,
      purchase_qty
    }))
    .sort((a, b) => Number(a.size) - Number(b.size));

  return {
    success: true,
    sizes
  };
});

ipcMain.handle('kb:getRidTotalQtyByRiNo', async (e, { ri_no }) => {
  try {
    if (!ri_no) throw new Error('Missing ri_no');

    const pool = await getMainDb();

    const rs = await pool.request()
      .input('ri_no', sql.NVarChar, ri_no)
      .query(`
        SELECT ISNULL(SUM(RID_qty), 0) AS total_qty
        FROM DV_DATA_LAKE.dbo.dv_RM_inspectiondet
        WHERE RI_no = @ri_no
          AND isactive = 'Y'
      `);

    return {
      success: true,
      total_qty: Number(rs.recordset?.[0]?.total_qty || 0)
    };
  } catch (err) {
    console.error('[kb:getRidTotalQtyByRiNo]', err);
    return { success: false, total_qty: 0, message: err.message };
  }
});



ipcMain.handle("kb:select-image", async () => {
    try {
        const result = await dialog.showOpenDialog({
            title: "Chọn ảnh",
            properties: ["openFile"],
            filters: [
                {
                    name: "Image files",
                    extensions: [
                        "jpg",
                        "jpeg",
                        "png",
                        "webp",
                        "gif",
                        "bmp"
                    ]
                }
            ]
        });

        if (
            result.canceled ||
            !result.filePaths?.length
        ) {
            return {
                success: false,
                canceled: true
            };
        }

        const filePath = result.filePaths[0];

        if (!fs.existsSync(filePath)) {
            return {
                success: false,
                message: "File không tồn tại."
            };
        }

        return {
            success: true,
            filePath,
            fileName: path.basename(filePath)
        };
    } catch (error) {
        console.error("kb:select-image error:", error);

        return {
            success: false,
            message: error.message
        };
    }
});

// Chỉ được gọi khi người dùng bấm Save
ipcMain.handle(
  "kb:upload-image",
  async (event, filePath) => {
    try {
      filePath = String(filePath || "").trim();

      // =========================
      // 1. VALIDATE FILE
      // =========================

      if (!filePath) {
        return {
          success: false,
          message: "Không có đường dẫn ảnh."
        };
      }

      if (!fs.existsSync(filePath)) {
        return {
          success: false,
          message: "Ảnh không còn tồn tại."
        };
      }

      const stat = fs.statSync(filePath);

      if (!stat.isFile()) {
        return {
          success: false,
          message: "Đường dẫn không phải là file."
        };
      }

      const maxSize = 10 * 1024 * 1024;

      if (stat.size > maxSize) {
        return {
          success: false,
          message: "Ảnh không được vượt quá 10 MB."
        };
      }

      const allowedExtensions = [
        ".jpg",
        ".jpeg",
        ".png",
        ".webp",
        ".gif",
        ".bmp"
      ];

      const extension =
        path.extname(filePath).toLowerCase();

      if (!allowedExtensions.includes(extension)) {
        return {
          success: false,
          message: "Định dạng ảnh không được hỗ trợ."
        };
      }

      // =========================
      // 2. LẤY FACTORY VÀ URL
      // =========================

      const factory = mustFactory();

      const {
        primary,
        fallback
      } = getSoleUploadUrlsByFactory(factory);

      /**
       * Hàm thực hiện upload.
       *
       * Mỗi lần gọi phải tạo FormData và ReadStream mới,
       * vì stream cũ không thể dùng lại khi fallback.
       */
      async function uploadToUrl(uploadUrl) {
        const form = new FormData();

        form.append(
          "image",
          fs.createReadStream(filePath),
          {
            filename: path.basename(filePath),
            knownLength: stat.size
          }
        );

        console.log("[kb:upload-image] Upload request:", {
          factory,
          uploadUrl,
          filePath
        });

        return await axios.post(
          uploadUrl,
          form,
          {
            httpsAgent: agent,

            headers: {
              ...form.getHeaders()
            },

            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            timeout: 30000
          }
        );
      }

      // =========================
      // 3. THỬ URL CHÍNH
      // =========================

      let response;
      let usedUploadUrl = primary;
      let fallbackUsed = false;

      try {
        response = await uploadToUrl(primary);
      } catch (primaryError) {
        const status =
          primaryError.response?.status;

        console.error(
          "[kb:upload-image] Primary upload failed:",
          {
            factory,
            uploadUrl: primary,
            status,
            message:
              primaryError.response?.data ||
              primaryError.message
          }
        );

        /**
         * Chỉ fallback nếu:
         * - API chính trả HTTP 404.
         * - Có cấu hình fallback.
         *
         * Các lỗi 400, 401, 403, 500, timeout,
         * certificate, ECONNREFUSED... đều không fallback.
         */
        if (status !== 404 || !fallback) {
          throw primaryError;
        }

        console.warn(
          "[kb:upload-image] Primary returned 404. Fallback:",
          fallback
        );

        // =========================
        // 4. FALLBACK 127.0.0.1
        // =========================

        usedUploadUrl = fallback;
        fallbackUsed = true;

        response = await uploadToUrl(fallback);
      }

      // =========================
      // 5. TRẢ KẾT QUẢ
      // =========================

      console.log("[kb:upload-image] Upload success:", {
        factory,
        usedUploadUrl,
        fallbackUsed,
        response: response.data
      });

      return {
        ...response.data,

        factory,
        upload_url: usedUploadUrl,
        fallback_used: fallbackUsed
      };
    } catch (error) {
      const status =
        error.response?.status || null;

      const serverData =
        error.response?.data;

      console.error(
        "[kb:upload-image] Final error:",
        {
          status,
          data: serverData,
          message: error.message
        }
      );

      let message =
        serverData?.message ||
        serverData?.error ||
        error.message ||
        "Upload ảnh thất bại.";

      // Trường hợp nginx trả HTML
      if (
        typeof serverData === "string" &&
        serverData.includes("<html")
      ) {
        message =
          `Upload thất bại, server trả HTTP ${status || ""}.`;
      }

      return {
        success: false,
        status,
        message
      };
    }
  }
);

ipcMain.handle(
  "kb:update-inspection-image",
  async (event, payload) => {
    try {
      const riNo = String(
        payload?.RI_no || ""
      ).trim();

      const pathImg = String(
        payload?.path_img || ""
      ).trim();

      if (!riNo) {
        return {
          success: false,
          message: "Thiếu RI_no."
        };
      }

      if (!pathImg) {
        return {
          success: false,
          message: "Thiếu path_img."
        };
      }

      // Tự động kết nối đúng database theo factory hiện tại
      const pool = await getMainDb();

      const {
        code: userCode,
        name: userName
      } = getCurrentUser();

      const result = await pool
        .request()
        .input(
          "RI_no",
          sql.NVarChar,
          riNo
        )
        .input(
          "path_img",
          sql.NVarChar,
          pathImg
        )
        .input(
          "user_code_updated",
          sql.NVarChar,
          userCode
        )
        .input(
          "user_name_updated",
          sql.NVarChar,
          userName
        )
        .query(`
          UPDATE DV_DATA_LAKE.dbo.dv_RM_inspection
          SET
            path_img = @path_img,
            updated = GETDATE(),
            user_code_updated = @user_code_updated,
            user_name_updated = @user_name_updated
          WHERE RI_no = @RI_no
            AND isactive = 'Y'
        `);

      if (!result.rowsAffected?.[0]) {
        return {
          success: false,
          message:
            `Không tìm thấy phiếu ${riNo}.`
        };
      }

      return {
        success: true,
        RI_no: riNo,
        path_img: pathImg
      };
    } catch (error) {
      console.error(
        "[kb:update-inspection-image]",
        error
      );

      return {
        success: false,
        message:
          error?.message ||
          "Không thể lưu ảnh."
      };
    }
  }
);


ipcMain.handle(
  "kb:delete-inspection-image",
  async (_event, payload) => {
    try {
      const riNo = String(
        payload?.RI_no || ""
      ).trim();

      const pathImg = String(
        payload?.path_img || ""
      ).trim();

      if (!riNo) {
        return {
          success: false,
          message: "Thiếu RI_no."
        };
      }

      if (!pathImg) {
        return {
          success: false,
          message: "Phiếu không có ảnh để xóa."
        };
      }
const factory = mustFactory();
    
const apiBaseUrl =
  getApiBaseUrlByFactory(factory);

      const deleteUrl =
        `${apiBaseUrl}/api/inspection/sole/image`;

      console.log(
        "[kb:delete-inspection-image]",
        {
          riNo,
          pathImg,
          deleteUrl
        }
      );

      /*
       * Bước 1: xóa file trên Laravel.
       *
       * Axios DELETE gửi body thông qua thuộc tính data.
       */
const deleteResponse = await axios.delete(deleteUrl, {
  data: {
    path_img: pathImg
  },

  httpsAgent: agent,

  headers: {
    Accept: "application/json",
    "Content-Type": "application/json"
  },

  timeout: 30000
});

      if (
        deleteResponse.data?.success === false
      ) {
        return {
          success: false,
          message:
            deleteResponse.data?.message ||
            "Không thể xóa file ảnh."
        };
      }

      /*
       * Bước 2: xóa path_img trong SQL Server.
       */
      const pool = await getMainDb();

      const {
        code: userCode,
        name: userName
      } = getCurrentUser();

      const result = await pool.request()
        .input(
          "RI_no",
          sql.NVarChar,
          riNo
        )
        .input(
          "user_code_updated",
          sql.NVarChar,
          userCode
        )
        .input(
          "user_name_updated",
          sql.NVarChar,
          userName
        )
        .query(`
          UPDATE dbo.dv_RM_inspection
          SET
            path_img = NULL,
            updated = GETDATE(),
            user_code_updated = @user_code_updated,
            user_name_updated = @user_name_updated
          WHERE RI_no = @RI_no
            AND isactive = 'Y'
        `);

      const affected =
        result.rowsAffected?.[0] || 0;

      if (!affected) {
        return {
          success: false,
          message:
            `Không tìm thấy phiếu ${riNo}.`
        };
      }

      return {
        success: true,
        RI_no: riNo,
        path_img: null
      };
    } catch (error) {
      console.error(
        "[kb:delete-inspection-image]",
        error.response?.data ||
        error.message
      );

      return {
        success: false,
        status:
          error.response?.status || null,
        message:
          error.response?.data?.message ||
          error.response?.data?.error ||
          error.message ||
          "Không thể xóa ảnh."
      };
    }
  }
);


ipcMain.handle(
  "kb:delete-inspection-image-file",
  async (_event, payload) => {
    try {
      const pathImg = String(
        payload?.path_img || ""
      ).trim();

      if (!pathImg) {
        return {
          success: true,
          message: "Không có file cũ cần xóa."
        };
      }

      const factory = mustFactory();

      const apiBaseUrl =
        getApiBaseUrlByFactory(factory);

      const deleteUrl =
        `${apiBaseUrl}/api/inspection/sole/image`;

      console.log(
        "[kb:delete-inspection-image-file]",
        {
          factory,
          pathImg,
          deleteUrl
        }
      );

      const deleteResponse =
        await axios.delete(deleteUrl, {
          data: {
            path_img: pathImg
          },

          httpsAgent: agent,

          headers: {
            Accept: "application/json",
            "Content-Type": "application/json"
          },

          timeout: 30000
        });

      if (
        deleteResponse.data?.success === false
      ) {
        return {
          success: false,
          message:
            deleteResponse.data?.message ||
            "Không thể xóa file ảnh cũ."
        };
      }

      return {
        success: true,
        path_img: pathImg
      };
    } catch (error) {
      console.error(
        "[kb:delete-inspection-image-file]",
        {
          code: error.code,
          status: error.response?.status,
          data: error.response?.data,
          message: error.message
        }
      );

      return {
        success: false,
        status:
          error.response?.status || null,
        message:
          error.response?.data?.message ||
          error.response?.data?.error ||
          error.message ||
          "Không thể xóa file ảnh cũ."
      };
    }
  }
);

ipcMain.handle(
  "kb:load-inspection-image",
  async (_event, payload) => {
    try {
      const pathImg = String(
        payload?.path_img || ""
      ).trim();

      if (!pathImg) {
        return {
          success: false,
          message: "Không có đường dẫn ảnh."
        };
      }

      const factory = mustFactory();
      const apiBaseUrl =
        getApiBaseUrlByFactory(factory);

      const imageUrl = /^https?:\/\//i.test(pathImg)
        ? pathImg
        : `${apiBaseUrl}${
            pathImg.startsWith("/")
              ? pathImg
              : `/${pathImg}`
          }`;

      console.log(
        "[kb:load-inspection-image]",
        {
          factory,
          pathImg,
          imageUrl
        }
      );

      const response = await axios.get(
        imageUrl,
        {
          responseType: "arraybuffer",
          httpsAgent: agent,
          timeout: 30000,

          headers: {
            Accept: "image/*"
          }
        }
      );

      const contentType =
        response.headers["content-type"] ||
        "image/jpeg";

      const base64 = Buffer
        .from(response.data)
        .toString("base64");

      return {
        success: true,
        path_img: pathImg,
        image_url: imageUrl,
        data_url:
          `data:${contentType};base64,${base64}`
      };
    } catch (error) {
      console.error(
        "[kb:load-inspection-image]",
        {
          code: error.code,
          status: error.response?.status,
          contentType:
            error.response?.headers?.["content-type"],
          message: error.message
        }
      );

      return {
        success: false,
        status:
          error.response?.status || null,
        message:
          error.response?.data?.message ||
          error.message ||
          "Không tải được ảnh."
      };
    }
  }
);