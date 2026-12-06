// ====== 2.5D 斜角視角（瀏覽用） ======
// 原理：把房間裡每個點 (x, y, z) 用「等角投影」換算成畫面上的座標，
// 再把每個家具、箱子畫成三個面（頂面、左前面、右前面）的立方體。
// 畫的順序很重要：離鏡頭越遠的先畫，近的後畫，才會正確遮住後面的東西。

const Iso = {
  TILE: 20,        // 一格在畫面上的寬度（再由 SVG 自動縮放）
  WALL_H: 3.4,     // 牆的高度（格）

  render(container, opts) {
    const { rotation, highlightIds, selectedBottomId, viewFurnitureId } = opts;
    const room = Store.data.room;
    const W = rotation % 2 ? room.d : room.w;   // 旋轉後的寬
    const D = rotation % 2 ? room.w : room.d;   // 旋轉後的深
    const T = this.TILE;

    // ----- 座標換算 -----
    // 旋轉：把原本的 (x, y) 換成旋轉後的 (x, y)
    const rotPoint = (x, y) => {
      switch (rotation) {
        case 1: return [room.d - y, x];
        case 2: return [room.w - x, room.d - y];
        case 3: return [y, room.w - x];
        default: return [x, y];
      }
    };
    // 一個矩形旋轉後的新範圍
    const rotRect = (x, y, w, d) => {
      const pts = [rotPoint(x, y), rotPoint(x + w, y), rotPoint(x, y + d), rotPoint(x + w, y + d)];
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      return { x: x0, y: y0, w: Math.max(...xs) - x0, d: Math.max(...ys) - y0 };
    };
    // 投影：立體座標 → 畫面座標
    const P = (x, y, z) => [(x - y) * T, ((x + y) * T) / 2 - z * T];
    const pts = (list) => list.map(([x, y, z]) => P(x, y, z).map((n) => n.toFixed(1)).join(',')).join(' ');

    // ----- 畫圖小工具 -----
    const poly = (list, fill, extra = '') =>
      `<polygon points="${pts(list)}" fill="${fill}" stroke="${COLORS.ink}" stroke-width="1.5" stroke-linejoin="miter" ${extra}></polygon>`;

    // 立方體：只畫看得到的三個面
    const cuboid = (r, z0, h, color, extra = '') => {
      const x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.d, z1 = z0 + h;
      return `<g ${extra}>`
        + poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(color, 0.8))
        + poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shade(color, 0.62))
        + poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color)
        + '</g>';
    };

    // 在立方體左前面的正中間寫字
    const faceLabel = (r, z0, h, text, size = 9) => {
      const [cx, cy] = P(r.x + r.w / 2, r.y + r.d, z0 + h / 2);
      return `<text x="${cx.toFixed(1)}" y="${(cy + size * 0.4).toFixed(1)}" font-size="${size}" text-anchor="middle" fill="${COLORS.ink}" pointer-events="none">${esc(text)}</text>`;
    };

    // 深色小標籤（家具名稱）
    const chip = (x, y, z, text) => {
      const [cx, cy] = P(x, y, z);
      const w = text.length * 12 + 8;
      return `<g pointer-events="none"><rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - 9).toFixed(1)}" width="${w}" height="16" fill="${COLORS.ink}"></rect>`
        + `<text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" font-size="12" text-anchor="middle" fill="${COLORS.text}">${esc(text)}</text></g>`;
    };

    // ----- 1. 牆和地板 -----
    let back = '';
    back += poly([[0, 0, 0], [W, 0, 0], [W, 0, this.WALL_H], [0, 0, this.WALL_H]], COLORS.wallRight);
    back += poly([[0, 0, 0], [0, D, 0], [0, D, this.WALL_H], [0, 0, this.WALL_H]], COLORS.wallLeft);
    back += poly([[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0]], COLORS.floor);
    for (let i = 1; i < W; i++) back += `<polyline points="${pts([[i, 0, 0], [i, D, 0]])}" fill="none" stroke="${COLORS.floorLine}" stroke-width="1.5"></polyline>`;
    for (let j = 1; j < D; j++) back += `<polyline points="${pts([[0, j, 0], [W, j, 0]])}" fill="none" stroke="${COLORS.floorLine}" stroke-width="1.5"></polyline>`;

    // ----- 2. 分組：每個家具一組，箱子跟著它所在的家具 -----
    const groups = new Map();
    for (const f of Store.data.furniture) {
      const r = rotRect(f.x, f.y, f.w, f.d);
      groups.set(f.id, { key: r.x + r.y + (r.w + r.d) / 2, furniture: f, rect: r, under: [], on: [] });
    }
    const freeStacks = [];
    const overlays = [];   // 最後才畫的東西（提示箭頭、驚嘆號），永遠在最上層

    for (const stack of Store.allStacks()) {
      const bottom = stack[0];
      const place = Store.placementOf(bottom);
      const entry = { stack, rect: rotRect(bottom.x + 0.06, bottom.y + 0.06, BOX_SIZE - 0.12, BOX_SIZE - 0.12), baseZ: place.baseZ };
      if (place.furniture) groups.get(place.furniture.id)[place.mode === 'under' ? 'under' : 'on'].push(entry);
      else freeStacks.push({ key: entry.rect.x + entry.rect.y + entry.rect.w, entry });
    }

    // 畫一疊箱子
    const drawStack = ({ stack, rect, baseZ }) => {
      const bottomId = stack[0].id;
      let svg = `<g class="iso-stack" data-action="select-stack" data-id="${bottomId}" role="button" aria-label="${esc(Store.stackTitle(stack))}">`;
      stack.forEach((box, i) => {
        const z = baseZ + i * BOX_HEIGHT;
        svg += cuboid(rect, z, BOX_HEIGHT, box.color);
        svg += faceLabel(rect, z, BOX_HEIGHT, box.code, box.code.length > 2 ? 7 : 9);
      });
      svg += '</g>';

      const topZ = baseZ + stack.length * BOX_HEIGHT;
      const top = [[rect.x, rect.y, topZ], [rect.x + rect.w, rect.y, topZ], [rect.x + rect.w, rect.y + rect.d, topZ], [rect.x, rect.y + rect.d, topZ]];
      const [ax, ay] = P(rect.x + rect.w / 2, rect.y + rect.d / 2, topZ);
      const isHit = stack.some((b) => highlightIds.has(b.id));
      const isSelected = bottomId === selectedBottomId;

      if (isSelected) overlays.push(`<polygon points="${pts(top)}" fill="none" stroke="${COLORS.text}" stroke-width="3" pointer-events="none"></polygon>`);
      if (isHit) {
        overlays.push(`<polygon points="${pts(top)}" fill="none" stroke="${COLORS.hit}" stroke-width="3" pointer-events="none"></polygon>`);
        overlays.push(`<g class="iso-bob" pointer-events="none"><polygon points="${(ax - 8).toFixed(1)},${(ay - 34).toFixed(1)} ${(ax + 8).toFixed(1)},${(ay - 34).toFixed(1)} ${ax.toFixed(1)},${(ay - 20).toFixed(1)}" fill="${COLORS.hit}" stroke="${COLORS.ink}" stroke-width="2"></polygon></g>`);
      } else if (Store.stackHasLow(stack)) {
        overlays.push(`<g pointer-events="none"><rect x="${(ax - 8).toFixed(1)}" y="${(ay - 30).toFixed(1)}" width="16" height="16" fill="${COLORS.alert}" stroke="${COLORS.ink}" stroke-width="2"></rect>`
          + `<text x="${ax.toFixed(1)}" y="${(ay - 17.5).toFixed(1)}" font-size="12" text-anchor="middle" fill="#FFFFFF">!</text></g>`);
      }
      return svg;
    };

    // 畫一個家具（連同放在它上面、底下的箱子）
    const drawFurnitureGroup = (g) => {
      const f = g.furniture;
      const type = FURNITURE_TYPES[f.type] || FURNITURE_TYPES.other;
      const r = g.rect;
      const color = type.color;
      const seeThrough = g.under.length > 0 ? 'opacity="0.55"' : '';  // 底下有箱子時變半透明
      // 家具也可以點：打開家具面板，看直接放在裡面的東西
      const clickable = `class="iso-furniture" data-action="select-furniture" data-id="${f.id}" role="button" aria-label="${esc(f.name)}"`;
      let svg = '';

      if (f.type === 'door') {
        svg += poly([[r.x, r.y, 0.02], [r.x + r.w, r.y, 0.02], [r.x + r.w, r.y + r.d, 0.02], [r.x, r.y + r.d, 0.02]], COLORS.ink);
        return svg;
      }

      if (f.type === 'desk') {
        const leg = 0.25;
        const legH = type.h - 0.2;
        const legs = [[r.x, r.y], [r.x + r.w - leg, r.y], [r.x, r.y + r.d - leg], [r.x + r.w - leg, r.y + r.d - leg]];
        for (const [lx, ly] of legs) svg += cuboid({ x: lx, y: ly, w: leg, d: leg }, 0, legH, shade(color, 0.7), clickable);
        g.under.forEach((s) => { svg += drawStack(s); });
        svg += cuboid(r, legH, 0.2, color, `${seeThrough} ${clickable}`);
      } else {
        g.under.forEach((s) => { svg += drawStack(s); });
        svg += cuboid(r, 0, type.h, color, `${seeThrough} ${clickable}`);
        if (f.type === 'bed') {
          // 枕頭：放在床比較長那一邊的一端
          const pillow = f.d >= f.w
            ? rotRect(f.x + 0.2, f.y + 0.2, f.w - 0.4, 0.9)
            : rotRect(f.x + 0.2, f.y + 0.2, 0.9, f.d - 0.4);
          svg += cuboid(pillow, type.h, 0.22, COLORS.text, `${seeThrough} ${clickable}`);
        }
        const layers = (f.compartments || []).length;
        if (['shelf', 'cabinet', 'shoe', 'wardrobe', 'fridge'].includes(f.type) && layers > 1) {
          // 分層的線條：有幾層就畫幾格
          const step = type.h / layers;
          for (let z = step; z < type.h - 0.01; z += step) {
            svg += `<polyline points="${pts([[r.x, r.y + r.d, z], [r.x + r.w, r.y + r.d, z], [r.x + r.w, r.y, z]])}" fill="none" stroke="${COLORS.ink}" stroke-width="1.5" pointer-events="none"></polyline>`;
          }
        }
      }
      g.on.forEach((s) => { svg += drawStack(s); });

      // 家具的標記：選取中（白框）、搜尋到（黃框＋箭頭）、裡面有東西該補貨（驚嘆號）
      const top = [[r.x, r.y, type.h], [r.x + r.w, r.y, type.h], [r.x + r.w, r.y + r.d, type.h], [r.x, r.y + r.d, type.h]];
      const [fx, fy] = P(r.x + r.w, r.y + r.d / 2, type.h);
      if (f.id === viewFurnitureId) overlays.push(`<polygon points="${pts(top)}" fill="none" stroke="${COLORS.text}" stroke-width="3" pointer-events="none"></polygon>`);
      if (highlightIds.has(f.id)) {
        overlays.push(`<polygon points="${pts(top)}" fill="none" stroke="${COLORS.hit}" stroke-width="3" pointer-events="none"></polygon>`);
        overlays.push(`<g class="iso-bob" pointer-events="none"><polygon points="${(fx - 8).toFixed(1)},${(fy - 30).toFixed(1)} ${(fx + 8).toFixed(1)},${(fy - 30).toFixed(1)} ${fx.toFixed(1)},${(fy - 16).toFixed(1)}" fill="${COLORS.hit}" stroke="${COLORS.ink}" stroke-width="2"></polygon></g>`);
      } else if (Store.furnitureHasLow(f.id)) {
        overlays.push(`<g pointer-events="none"><rect x="${(fx - 8).toFixed(1)}" y="${(fy - 26).toFixed(1)}" width="16" height="16" fill="${COLORS.alert}" stroke="${COLORS.ink}" stroke-width="2"></rect>`
          + `<text x="${fx.toFixed(1)}" y="${(fy - 13.5).toFixed(1)}" font-size="12" text-anchor="middle" fill="#FFFFFF">!</text></g>`);
      }
      return svg;
    };

    // ----- 3. 由遠到近排序後畫出來 -----
    const drawList = [
      ...[...groups.values()].map((g) => ({ key: g.key, draw: () => drawFurnitureGroup(g) })),
      ...freeStacks.map((s) => ({ key: s.key, draw: () => drawStack(s.entry) })),
    ].sort((a, b) => a.key - b.key);

    let body = '';
    for (const d of drawList) body += d.draw();

    // 家具名稱標籤
    let labels = '';
    for (const g of groups.values()) {
      if (g.furniture.type === 'door') continue;
      const type = FURNITURE_TYPES[g.furniture.type] || FURNITURE_TYPES.other;
      const r = g.rect;
      // 標籤貼在家具左前面的中間（不會擋住放在上面的箱子）
      const z = type.under ? type.h - 0.1 : type.h * 0.5;
      labels += chip(r.x + r.w / 2, r.y + r.d, z, g.furniture.name);
    }

    // ----- 4. 組成 SVG -----
    const pad = 12;
    const minX = -D * T - pad;
    const width = (W + D) * T + pad * 2;
    const minY = -this.WALL_H * T - pad - 24;
    const height = ((W + D) * T) / 2 + this.WALL_H * T + pad * 2 + 24;

    container.innerHTML = `
      <svg class="iso-svg" viewBox="${minX} ${minY} ${width} ${height}" role="img"
           aria-label="房間的斜角視角，點箱子可以查看內容" shape-rendering="crispEdges">
        ${back}${body}${labels}${overlays.join('')}
      </svg>`;
  },
};

// 讓顏色變暗（用來畫立方體的側面）
function shade(hex, factor) {
  const h = hex.replace('#', '');
  const ch = (i) => Math.round(parseInt(h.slice(i, i + 2), 16) * factor).toString(16).padStart(2, '0');
  return `#${ch(0)}${ch(2)}${ch(4)}`;
}
