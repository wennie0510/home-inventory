// ====== 設定：顏色、家具種類、常數 ======
// 想調整配色或新增家具種類，改這個檔案就好。

// 配色 1・黃昏街機（平面圖用的顏色；介面顏色在 css/style.css 的 :root）
const COLORS = {
  ink: '#120B1C',        // 像素邊框
  text: '#FFF4E0',
  hit: '#FFD93D',        // 搜尋到的箱子
  alert: '#E8273B',      // 該補貨
  floor: '#E9B58A',
  floorLine: '#D69A6C',
  wallLeft: '#3B2A52',
  wallRight: '#4A3566',
};

// 家具種類
//   label：預設名稱   color：顏色   h：高度（格）
//   under：true 代表箱子可以放在它「底下」（床、書桌）；否則箱子會放在它「上面」
//   w、d：新增時的預設寬度和深度（格）
const FURNITURE_TYPES = {
  bed:      { label: '床',     color: '#8E7CC3', h: 0.9, under: true, w: 2.6, d: 4.6 },
  wardrobe: { label: '衣櫃',   color: '#9C4A3A', h: 3.2, w: 3.2, d: 1.2 },
  desk:     { label: '書桌',   color: '#C45C66', h: 1.3, under: true, w: 3.6, d: 1.8 },
  shelf:    { label: '層架',   color: '#6A5180', h: 2.4, w: 1.2, d: 1 },
  fridge:   { label: '冰箱',   color: '#7FD1F5', h: 3.0, w: 1.4, d: 1.4 },
  shoe:     { label: '鞋櫃',   color: '#B07E44', h: 1.6, w: 2, d: 0.8 },
  cabinet:  { label: '矮櫃',   color: '#D9A05B', h: 1.2, w: 2, d: 1 },
  door:     { label: '門',     color: '#120B1C', h: 0,   w: 1.6, d: 0.3 },
  other:    { label: '其他家具', color: '#A08CB8', h: 1.0, w: 1.5, d: 1 },
};

// 每種家具預設的分層（新增家具時自動建立，之後可以在家具面板裡修改）
const DEFAULT_COMPARTMENTS = {
  bed: ['床底'],
  wardrobe: ['吊掛區', '上層抽屜', '下層抽屜'],
  desk: ['桌面', '抽屜'],
  shelf: ['上層', '中層', '下層'],
  fridge: ['冷藏', '冷凍'],
  shoe: ['上層', '下層'],
  cabinet: ['上層', '下層'],
  door: [],
  other: [],
};

// 新箱子會依序輪流使用這些顏色
const BOX_COLORS = ['#FFD93D', '#6BCB77', '#FF8FA3', '#FF9F43', '#7FD1F5', '#C9A0FF', '#F2C894'];
const BOX_SIZE = 1;       // 箱子占地 1 × 1 格
const BOX_HEIGHT = 0.7;   // 箱子高度（2.5D 用）

const LEVEL_LABELS = { full: '滿', half: '剩一半', low: '快沒了' };

const EXPIRY_WARN_DAYS = 30;               // 幾天內到期算「快過期」
const STORAGE_KEY = 'home-inventory-v1';   // 存在瀏覽器裡的名稱
const SCHEMA_VERSION = 1;                  // 資料格式版本，之後改格式時用來轉換舊資料
