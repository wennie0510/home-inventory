// ====== 預設套房模板 ======
// 第一次打開、或在設定裡按「重設為範例資料」時，會用這份資料。

function createTemplateData() {
  const now = new Date().toISOString();

  // 從今天往後算 n 天的日期，讓範例資料永遠有「快過期」的東西可以看
  const daysFromToday = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return toDateString(d);
  };

  // compartments：家具的分層，沒有指定就用預設
  const furniture = (id, type, x, y, w, d, compartments = null) =>
    ({ id, type, name: FURNITURE_TYPES[type].label, x, y, w, d,
       compartments: compartments || defaultCompartments(type), updatedAt: now });

  const box = (id, code, name, color, x, y, onTop = null) =>
    ({ id, code, name, color, x, y, onTop, updatedAt: now });

  const countItem = (id, boxId, name, quantity, unit, minQty, expiry = null) =>
    ({ id, boxId, furnitureId: null, compartmentId: null, name, countType: 'count', quantity, unit, minQty, level: null, expiry, updatedAt: now });

  const levelItem = (id, boxId, name, level, expiry = null) =>
    ({ id, boxId, furnitureId: null, compartmentId: null, name, countType: 'level', quantity: null, unit: '', minQty: null, level, expiry, updatedAt: now });

  return {
    schemaVersion: SCHEMA_VERSION,
    room: { w: 10, d: 8 },   // 房間大小：寬 10 格 × 深 8 格
    furniture: [
      furniture('f-bed', 'bed', 0, 2, 2.6, 4.6),
      furniture('f-wardrobe', 'wardrobe', 1, 0, 3.2, 1.2, [
        { id: 'c-w-hang', name: '吊掛區' },
        { id: 'c-w-top', name: '上層抽屜' },
        { id: 'c-w-bottom', name: '下層抽屜' },
      ]),
      furniture('f-shelf', 'shelf', 4.6, 0, 1.2, 1),
      furniture('f-desk', 'desk', 6.2, 0, 3.6, 1.8, [
        { id: 'c-d-top', name: '桌面' },
        { id: 'c-d-drawer', name: '抽屜' },
      ]),
      furniture('f-door', 'door', 4.2, 7.7, 1.6, 0.3),
    ],
    // onTop：這個箱子疊在哪個箱子上面（null 代表放在地上或家具上）
    boxes: [
      box('box-a', 'A', '罐頭', '#FFD93D', 4.7, 0),
      box('box-b', 'B', '日用品', '#6BCB77', 3.1, 1.6),
      box('box-c', 'C', '文具雜物', '#FF8FA3', 7.4, 0.5),
      box('box-d1', 'D1', '備用品', '#F2C894', 3.3, 5.4),
      box('box-d2', 'D2', '乾貨', '#FF9F43', 0, 0, 'box-d1'),
      box('box-d3', 'D3', '泡麵零食', '#7FD1F5', 0, 0, 'box-d2'),
    ],
    items: [
      countItem('i-1', 'box-b', '衛生紙', 1, '串', 2),
      levelItem('i-2', 'box-b', '洗衣精', 'half'),
      countItem('i-3', 'box-b', '三號電池', 4, '顆', 2),
      countItem('i-4', 'box-a', '鮪魚罐頭', 3, '罐', 2, daysFromToday(240)),
      countItem('i-5', 'box-a', '玉米罐頭', 2, '罐', 1, daysFromToday(17)),
      countItem('i-6', 'box-c', '原子筆', 6, '支', 2),
      levelItem('i-7', 'box-c', '膠帶', 'low'),
      countItem('i-8', 'box-d1', '衛生紙', 2, '串', 1),
      levelItem('i-9', 'box-d2', '白米', 'half', daysFromToday(120)),
      countItem('i-10', 'box-d3', '泡麵', 5, '包', 3, daysFromToday(60)),
      // 直接放在家具裡的東西（不在箱子裡）
      { ...countItem('i-11', null, '備用毛巾', 4, '條', 2), furnitureId: 'f-wardrobe', compartmentId: 'c-w-bottom' },
      { ...countItem('i-12', null, '衣架', 3, '個', 5), furnitureId: 'f-wardrobe', compartmentId: 'c-w-hang' },
      { ...levelItem('i-13', null, 'A4 影印紙', 'half'), furnitureId: 'f-desk', compartmentId: 'c-d-drawer' },
    ],
    updatedAt: now,
  };
}

// 日期物件 → '2026-12-03' 這種格式（用本地時間，避免時區造成差一天）
function toDateString(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
