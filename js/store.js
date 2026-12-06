// ====== 資料層：讀取、儲存、查詢、修改 ======
// 畫面上的所有變動都透過這裡修改資料，改完一定呼叫 save()，資料才會存進瀏覽器。

const Store = {
  data: null,

  // ---------- 讀取與儲存 ----------

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidData(parsed)) {
          this.data = migrate(parsed);
          return;
        }
        console.warn('儲存的資料格式不對，改用範例資料');
      }
    } catch (err) {
      console.warn('讀取資料失敗，改用範例資料', err);
    }
    this.data = createTemplateData();
    this.save();
  },

  // 存檔：存進這台裝置的瀏覽器，有登入雲端的話也排隊上傳
  save() {
    this.data.updatedAt = nowIso();
    this.persistLocal();
    if (typeof Cloud !== 'undefined') Cloud.schedulePush();
  },

  persistLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (err) {
      console.error('儲存失敗', err);
    }
  },

  // 收到雲端的資料（其他裝置改的）：直接換掉，不用再上傳回去
  applyRemote(data) {
    if (!isValidData(data)) return;
    this.data = migrate(data);
    this.persistLocal();
  },

  replaceAll(newData) {
    this.data = migrate(newData);
    this.save();
  },

  resetToTemplate() {
    this.data = createTemplateData();
    this.save();
  },

  // ---------- 查詢：單筆 ----------

  getBox(id) { return this.data.boxes.find((b) => b.id === id) || null; },
  getItem(id) { return this.data.items.find((i) => i.id === id) || null; },
  getFurniture(id) { return this.data.furniture.find((f) => f.id === id) || null; },
  itemsInBox(boxId) { return this.data.items.filter((i) => i.boxId === boxId && !i.furnitureId); },
  itemsInFurniture(fid) { return this.data.items.filter((i) => i.furnitureId === fid); },

  // 可以放東西的家具（門不算）
  storageFurniture() { return this.data.furniture.filter((f) => f.type !== 'door'); },

  // 物品放在哪裡：箱子或家具
  containerOf(item) {
    if (item.furnitureId) {
      const f = this.getFurniture(item.furnitureId);
      return f ? { kind: 'furniture', obj: f } : null;
    }
    const b = this.getBox(item.boxId);
    return b ? { kind: 'box', obj: b } : null;
  },

  // 給人看的物品位置，例如「A・罐頭・層架上」「衣櫃・下層抽屜」
  itemPlaceText(item) {
    const c = this.containerOf(item);
    if (!c) return '位置不見了';
    if (c.kind === 'box') return `${boxTitle(c.obj)}・${this.locationText(c.obj.id)}`;
    const comp = this.getCompartment(c.obj, item.compartmentId);
    return comp ? `${c.obj.name}・${comp.name}` : c.obj.name;
  },

  getCompartment(furniture, compartmentId) {
    return (furniture.compartments || []).find((c) => c.id === compartmentId) || null;
  },

  // 修改家具的分層：names 是新的分層名稱清單（依照順序）
  //   同位置的分層保留原本的編號（等於改名）；多的新增；少掉的分層，裡面的東西改成「其他位置」
  setCompartments(fid, names) {
    const f = this.getFurniture(fid);
    if (!f) return;
    const old = f.compartments || [];
    f.compartments = names.map((name, i) => ({ id: old[i] ? old[i].id : newId('c'), name }));
    const keep = new Set(f.compartments.map((c) => c.id));
    for (const item of this.itemsInFurniture(fid)) {
      if (item.compartmentId && !keep.has(item.compartmentId)) item.compartmentId = null;
    }
    f.updatedAt = nowIso();
    this.save();
  },

  // ---------- 查詢：箱子堆 ----------
  // 箱子用 onTop 記「疊在哪個箱子上」，一疊箱子由下往上串成一條鏈。

  // 找到某個箱子所在那一疊的「最底下」那箱
  bottomOf(boxId) {
    let box = this.getBox(boxId);
    const seen = new Set();
    while (box && box.onTop && !seen.has(box.id)) {
      seen.add(box.id);
      const below = this.getBox(box.onTop);
      if (!below) break;
      box = below;
    }
    return box;
  },

  // 從最底下那箱開始，回傳整疊箱子（由下往上排）
  stackFrom(bottomId) {
    const stack = [];
    let current = this.getBox(bottomId);
    const seen = new Set();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      stack.push(current);
      current = this.data.boxes.find((b) => b.onTop === current.id) || null;
    }
    return stack;
  },

  stackOf(boxId) {
    const bottom = this.bottomOf(boxId);
    return bottom ? this.stackFrom(bottom.id) : [];
  },

  // 所有的箱子堆（單獨一箱也算一堆）
  allStacks() {
    return this.data.boxes
      .filter((b) => !b.onTop || !this.getBox(b.onTop))
      .map((b) => this.stackFrom(b.id));
  },

  // 一疊箱子的名稱，例如「D 箱堆」或單箱「A・罐頭」
  stackTitle(stack) {
    if (stack.length === 1) return boxTitle(stack[0]);
    const codes = stack.map((b) => b.code);
    const prefix = commonPrefix(codes);
    return prefix ? `${prefix} 箱堆` : `${codes.join('、')} 箱堆`;
  },

  // ---------- 查詢：位置 ----------

  // 一疊箱子放在哪裡：在某個家具的「上面」、「底下」，或是地上
  placementOf(bottomBox) {
    const cx = bottomBox.x + BOX_SIZE / 2;
    const cy = bottomBox.y + BOX_SIZE / 2;
    let best = null;
    for (const f of this.data.furniture) {
      if (f.type === 'door') continue;
      const inside = cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.d;
      if (!inside) continue;
      const type = FURNITURE_TYPES[f.type] || FURNITURE_TYPES.other;
      const candidate = type.under
        ? { furniture: f, mode: 'under', baseZ: 0 }
        : { furniture: f, mode: 'on', baseZ: type.h };
      if (!best || candidate.baseZ > best.baseZ) best = candidate;
    }
    return best || { furniture: null, mode: 'floor', baseZ: 0 };
  },

  // 給人看的位置文字，例如「層架上」「床底下」「床邊」
  locationText(boxId) {
    const stack = this.stackOf(boxId);
    if (stack.length === 0) return '';
    const bottom = stack[0];
    const place = this.placementOf(bottom);
    let text;
    if (place.mode === 'on') text = `${place.furniture.name}上`;
    else if (place.mode === 'under') text = `${place.furniture.name}底下`;
    else {
      const near = this.nearestFurniture(bottom);
      text = near ? `${near.name}旁` : '地上';
    }
    if (stack.length > 1) {
      const level = stack.findIndex((b) => b.id === boxId) + 1;
      const pos = level === stack.length ? '最上層' : level === 1 ? '最下層' : `第 ${level} 層`;
      text += `・箱堆${pos}`;
    }
    return text;
  },

  nearestFurniture(box) {
    const cx = box.x + BOX_SIZE / 2;
    const cy = box.y + BOX_SIZE / 2;
    let best = null;
    let bestDist = 1.6; // 超過這個距離就不算「旁邊」
    for (const f of this.data.furniture) {
      if (f.type === 'door') continue;
      const dx = Math.max(f.x - cx, 0, cx - (f.x + f.w));
      const dy = Math.max(f.y - cy, 0, cy - (f.y + f.d));
      const dist = Math.hypot(dx, dy);
      if (dist < bestDist) { best = f; bestDist = dist; }
    }
    return best;
  },

  // ---------- 查詢：庫存狀態 ----------

  boxHasLow(boxId) { return this.itemsInBox(boxId).some(isLow); },
  furnitureHasLow(fid) { return this.itemsInFurniture(fid).some(isLow); },
  stackHasLow(stack) { return stack.some((b) => this.boxHasLow(b.id)); },

  lowItems() { return this.data.items.filter(isLow); },

  expiringItems() {
    return this.data.items
      .filter((i) => expiryInfo(i).status)
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  },

  // 搜尋：名稱包含關鍵字的物品，以及名稱或代號符合的箱子
  search(query) {
    const q = query.trim().toLowerCase();
    if (!q) return { items: [], boxes: [], furniture: [] };
    const items = this.data.items.filter((i) => i.name.toLowerCase().includes(q));
    const boxes = this.data.boxes.filter((b) =>
      b.name.toLowerCase().includes(q) || b.code.toLowerCase() === q);
    const furniture = this.storageFurniture().filter((f) => f.name.toLowerCase().includes(q));
    return { items, boxes, furniture };
  },

  // ---------- 修改：物品 ----------

  addItem(fields) {
    const item = normalizeItem({ ...fields, id: newId('i') });
    this.data.items.push(item);
    this.save();
    return item;
  },

  updateItem(id, fields) {
    const item = this.getItem(id);
    if (!item) return;
    Object.assign(item, normalizeItem({ ...item, ...fields }));
    this.save();
  },

  deleteItem(id) {
    this.data.items = this.data.items.filter((i) => i.id !== id);
    this.save();
  },

  changeQty(id, delta) {
    const item = this.getItem(id);
    if (!item || item.countType !== 'count') return;
    item.quantity = Math.max(0, (item.quantity || 0) + delta);
    item.updatedAt = nowIso();
    this.save();
  },

  setLevel(id, level) {
    const item = this.getItem(id);
    if (!item || !LEVEL_LABELS[level]) return;
    item.level = level;
    item.updatedAt = nowIso();
    this.save();
  },

  // ---------- 修改：箱子 ----------

  addBox(name) {
    const spot = this.findFreeSpot(BOX_SIZE, BOX_SIZE);
    const box = {
      id: newId('box'),
      code: this.nextBoxCode(),
      name,
      color: BOX_COLORS[this.data.boxes.length % BOX_COLORS.length],
      x: spot.x,
      y: spot.y,
      onTop: null,
      updatedAt: nowIso(),
    };
    this.data.boxes.push(box);
    this.save();
    return box;
  },

  updateBox(id, fields) {
    const box = this.getBox(id);
    if (!box) return;
    Object.assign(box, fields, { updatedAt: nowIso() });
    this.save();
  },

  // 下一個可用的代號：A、B、C…Z，用完再用 AA、AB…
  nextBoxCode() {
    const codes = this.data.boxes.map((b) => b.code);
    // 已經有 D1、D2 的話，D 也算用過，避免搞混
    const used = { has: (c) => codes.some((x) => x === c || x.startsWith(c)) };
    for (let n = 0; n < 702; n++) {
      const code = n < 26
        ? String.fromCharCode(65 + n)
        : String.fromCharCode(64 + Math.floor(n / 26)) + String.fromCharCode(65 + (n % 26));
      if (!used.has(code)) return code;
    }
    return String(this.data.boxes.length + 1);
  },

  // 刪除箱子（裡面要先清空）。如果在箱堆中間，上面的箱子會往下補位。
  deleteBox(id) {
    if (this.itemsInBox(id).length > 0) return false;
    this.detachFromStack(id);
    this.data.boxes = this.data.boxes.filter((b) => b.id !== id);
    this.save();
    return true;
  },

  // 把一個箱子從箱堆裡抽出來，上面的箱子往下補位
  detachFromStack(id) {
    const box = this.getBox(id);
    if (!box) return;
    const above = this.data.boxes.find((b) => b.onTop === id);
    if (above) {
      above.onTop = box.onTop;
      if (!box.onTop) { above.x = box.x; above.y = box.y; } // 抽走的是最底下那箱：上面那箱接手位置
      above.updatedAt = nowIso();
    }
    box.onTop = null;
  },

  // 把箱子從箱堆拿下來，放到旁邊的空位
  unstackBox(id) {
    const stack = this.stackOf(id);
    if (stack.length < 2) return;
    this.detachFromStack(id);
    const box = this.getBox(id);
    const spot = this.findFreeSpot(BOX_SIZE, BOX_SIZE, stack[0].x, stack[0].y);
    box.x = spot.x;
    box.y = spot.y;
    box.updatedAt = nowIso();
    this.save();
  },

  // 移動一整疊箱子（只要改最底下那箱的位置）
  moveStack(bottomId, x, y) {
    const box = this.getBox(bottomId);
    if (!box) return;
    box.x = x;
    box.y = y;
    box.updatedAt = nowIso();
    this.save();
  },

  // 把一疊箱子整疊放到另一疊的最上面
  stackOnto(movingBottomId, targetBottomId) {
    const target = this.stackFrom(targetBottomId);
    const moving = this.getBox(movingBottomId);
    if (!moving || target.length === 0 || target.some((b) => b.id === movingBottomId)) return;
    moving.onTop = target[target.length - 1].id;
    moving.updatedAt = nowIso();
    this.save();
  },

  // ---------- 修改：家具 ----------

  addFurniture(type) {
    const t = FURNITURE_TYPES[type] || FURNITURE_TYPES.other;
    const spot = this.findFreeSpot(t.w, t.d);
    const f = {
      id: newId('f'), type, name: t.label, x: spot.x, y: spot.y, w: t.w, d: t.d,
      compartments: defaultCompartments(type),
      updatedAt: nowIso(),
    };
    this.data.furniture.push(f);
    this.save();
    return f;
  },

  updateFurniture(id, fields) {
    const f = this.getFurniture(id);
    if (!f) return;
    Object.assign(f, fields, { updatedAt: nowIso() });
    this.clampToRoom(f, f.w, f.d);
    this.save();
  },

  rotateFurniture(id) {
    const f = this.getFurniture(id);
    if (!f) return;
    // 以中心點旋轉 90 度：寬和深互換
    const cx = f.x + f.w / 2;
    const cy = f.y + f.d / 2;
    [f.w, f.d] = [f.d, f.w];
    f.x = snap(cx - f.w / 2);
    f.y = snap(cy - f.d / 2);
    this.clampToRoom(f, f.w, f.d);
    f.updatedAt = nowIso();
    this.save();
  },

  // 刪除家具（裡面要先清空）
  deleteFurniture(id) {
    if (this.itemsInFurniture(id).length > 0) return false;
    this.data.furniture = this.data.furniture.filter((f) => f.id !== id);
    this.save();
    return true;
  },

  setRoomSize(w, d) {
    this.data.room = { w, d };
    for (const f of this.data.furniture) this.clampToRoom(f, f.w, f.d);
    for (const stack of this.allStacks()) this.clampToRoom(stack[0], BOX_SIZE, BOX_SIZE);
    this.save();
  },

  // ---------- 小工具 ----------

  clampToRoom(obj, w, d) {
    const { w: W, d: D } = this.data.room;
    obj.x = Math.min(Math.max(0, obj.x), Math.max(0, W - w));
    obj.y = Math.min(Math.max(0, obj.y), Math.max(0, D - d));
  },

  // 找一塊沒有被家具或箱子佔住的空地（從 nearX, nearY 附近開始找）
  findFreeSpot(w, d, nearX = null, nearY = null) {
    const { w: W, d: D } = this.data.room;
    const occupied = [
      ...this.data.furniture.filter((f) => f.type !== 'door'),
      ...this.allStacks().map((s) => ({ x: s[0].x, y: s[0].y, w: BOX_SIZE, d: BOX_SIZE })),
    ];
    const free = (x, y) => occupied.every((o) =>
      x + w <= o.x || x >= o.x + o.w || y + d <= o.y || y >= o.y + o.d);
    const spots = [];
    for (let y = 0; y + d <= D; y += 0.5) {
      for (let x = 0; x + w <= W; x += 0.5) {
        if (free(x, y)) spots.push({ x, y });
      }
    }
    if (spots.length === 0) return { x: 0, y: 0 };
    const cx = nearX ?? W / 2;
    const cy = nearY ?? D / 2;
    spots.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    return spots[0];
  },
};

// ====== 不屬於 Store 的共用小函式 ======

function isLow(item) {
  if (item.countType === 'count') return item.quantity < item.minQty;
  return item.level === 'low';
}

function formatQty(item) {
  return item.countType === 'count' ? `${item.quantity} ${item.unit}` : LEVEL_LABELS[item.level];
}

// 到期狀態：{ status: 'expired' | 'soon' | null, days: 剩幾天 }
function expiryInfo(item) {
  if (!item.expiry) return { status: null, days: null };
  const today = new Date(toDateString(new Date()));
  const exp = new Date(item.expiry);
  const days = Math.round((exp - today) / 86400000);
  if (Number.isNaN(days)) return { status: null, days: null };
  if (days < 0) return { status: 'expired', days };
  if (days <= EXPIRY_WARN_DAYS) return { status: 'soon', days };
  return { status: null, days };
}

function boxTitle(box) { return `${box.code}・${box.name}`; }

// 把表單資料整理成一致的格式（數字轉成數字、不需要的欄位清空）
function normalizeItem(raw) {
  const isCount = raw.countType !== 'level';
  return {
    id: raw.id,
    // 物品放在箱子（boxId）或家具（furnitureId）裡，兩者只會有一個
    boxId: raw.furnitureId ? null : raw.boxId,
    furnitureId: raw.furnitureId || null,
    compartmentId: raw.furnitureId ? raw.compartmentId || null : null,   // 家具的哪一層，例如衣櫃的上層抽屜
    name: String(raw.name || '').trim() || '未命名物品',
    countType: isCount ? 'count' : 'level',
    quantity: isCount ? Math.max(0, Math.round(Number(raw.quantity) || 0)) : null,
    unit: isCount ? String(raw.unit || '').trim() || '個' : '',
    minQty: isCount ? Math.max(0, Math.round(Number(raw.minQty) || 0)) : null,
    level: isCount ? null : (LEVEL_LABELS[raw.level] ? raw.level : 'full'),
    expiry: raw.expiry || null,
    updatedAt: nowIso(),
  };
}

// 檢查匯入或讀取的資料是不是正確的格式
function isValidData(d) {
  return d && typeof d === 'object'
    && d.room && Number(d.room.w) > 0 && Number(d.room.d) > 0
    && Array.isArray(d.furniture) && Array.isArray(d.boxes) && Array.isArray(d.items);
}

// 舊版資料沒有的欄位補上預設值（資料格式更新時用）
function migrate(d) {
  for (const f of d.furniture) {
    if (!Array.isArray(f.compartments)) f.compartments = defaultCompartments(f.type);
  }
  for (const i of d.items) {
    if (i.furnitureId === undefined) i.furnitureId = null;
    if (i.compartmentId === undefined) i.compartmentId = null;
  }
  return d;
}

function defaultCompartments(type) {
  return (DEFAULT_COMPARTMENTS[type] || []).map((name) => ({ id: newId('c'), name }));
}

function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function nowIso() { return new Date().toISOString(); }

function snap(v) { return Math.round(v * 4) / 4; } // 對齊到 0.25 格

function commonPrefix(list) {
  if (list.length === 0) return '';
  let p = list[0];
  for (const s of list) while (!s.startsWith(p)) p = p.slice(0, -1);
  return p;
}

// 把文字裡的特殊符號轉換掉，避免使用者輸入的文字被當成 HTML 執行
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
