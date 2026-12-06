// ====== 2D 俯視平面圖（布置用） ======
// 每個家具、箱子都是一個絕對定位的方塊，位置用「百分比」表示，
// 所以不管螢幕多寬，平面圖都會等比例縮放。
// 布置模式下可以拖曳：
//   - 拖家具：移動；拖右下角的小方塊：改大小
//   - 拖箱子：移動整疊；放到另一疊箱子上面：疊上去

const Plan = {
  drag: null,   // 拖曳中的狀態

  render(container, opts) {
    const { editMode, highlightIds, selectedBottomId, selectedFurnitureId, viewFurnitureId } = opts;
    const { w: W, d: D } = Store.data.room;
    const pct = (v, total) => `${(v / total) * 100}%`;
    const rectStyle = (x, y, w, d) =>
      `left:${pct(x, W)};top:${pct(y, D)};width:${pct(w, W)};height:${pct(d, D)};`;

    let html = `<div class="plan ${editMode ? 'is-editing' : ''}" style="aspect-ratio:${W} / ${D}; --grid-x:${100 / W}%; --grid-y:${100 / D}%;">`;

    // 家具
    for (const f of Store.data.furniture) {
      const type = FURNITURE_TYPES[f.type] || FURNITURE_TYPES.other;
      const classes = [`plan-furniture type-${f.type}`];
      if (editMode && f.id === selectedFurnitureId) classes.push('is-selected');
      if (!editMode && f.id === viewFurnitureId) classes.push('is-viewing');
      if (highlightIds.has(f.id)) classes.push('is-hit');
      // 布置模式：可以拖曳；平常：點了打開家具面板（門除外）
      const attrs = editMode
        ? `data-drag="furniture" data-id="${f.id}"`
        : f.type === 'door' ? '' : `data-action="select-furniture" data-id="${f.id}" role="button" tabindex="0" aria-label="${esc(f.name)}"`;
      html += `<div class="${classes.join(' ')}" ${attrs} style="${rectStyle(f.x, f.y, f.w, f.d)}background:${type.color};">`;
      if (f.type !== 'door' || editMode) html += `<span class="plan-label">${esc(f.name)}</span>`;
      if (editMode && f.id === selectedFurnitureId) html += `<span class="plan-resize" data-drag="resize" data-id="${f.id}" aria-hidden="true"></span>`;
      if (Store.furnitureHasLow(f.id)) html += '<span class="plan-badge" aria-label="有東西該補貨">!</span>';
      html += '</div>';
    }

    // 箱子堆
    for (const stack of Store.allStacks()) {
      const bottom = stack[0];
      const top = stack[stack.length - 1];
      const classes = ['plan-stack'];
      if (stack.some((b) => highlightIds.has(b.id))) classes.push('is-hit');
      if (bottom.id === selectedBottomId) classes.push('is-selected');
      // 標籤：同一系列（D1、D2、D3）顯示「D×3」，混合的顯示「最上面那箱+其他箱數」
      const prefix = commonPrefix(stack.map((b) => b.code));
      const label = stack.length === 1 ? top.code : prefix ? `${prefix}×${stack.length}` : `${top.code}+${stack.length - 1}`;
      const attrs = editMode
        ? `data-drag="stack" data-id="${bottom.id}"`
        : `data-action="select-stack" data-id="${bottom.id}" role="button" tabindex="0"`;
      html += `<div class="${classes.join(' ')}" ${attrs} aria-label="${esc(Store.stackTitle(stack))}" style="${rectStyle(bottom.x, bottom.y, BOX_SIZE, BOX_SIZE)}">`;
      // 疊起來的箱子用後面的錯位方塊表示
      for (let i = Math.min(stack.length, 3) - 1; i >= 1; i--) {
        html += `<span class="plan-stack-layer" style="transform:translate(${i * 4}px, ${-i * 4}px);background:${stack[stack.length - 1 - i].color};"></span>`;
      }
      html += `<span class="plan-stack-top" style="background:${top.color};">${esc(label)}</span>`;
      if (Store.stackHasLow(stack)) html += '<span class="plan-badge" aria-label="有東西該補貨">!</span>';
      html += '</div>';
    }

    html += '</div>';
    container.innerHTML = html;

    if (editMode) this.bindDrag(container.querySelector('.plan'));
  },

  // ---------- 拖曳 ----------

  bindDrag(planEl) {
    planEl.addEventListener('pointerdown', (e) => {
      const target = e.target.closest('[data-drag]');
      if (!target) return;
      e.preventDefault();
      const kind = target.dataset.drag;
      const id = target.dataset.id;
      const el = kind === 'resize' ? target.parentElement : target;
      const obj = kind === 'stack' ? Store.getBox(id) : Store.getFurniture(id);
      if (!obj) return;
      this.drag = {
        kind, id, el,
        startX: e.clientX, startY: e.clientY,
        orig: { x: obj.x, y: obj.y, w: obj.w ?? BOX_SIZE, d: obj.d ?? BOX_SIZE },
        moved: false,
        rect: planEl.getBoundingClientRect(),
      };
      target.setPointerCapture(e.pointerId);
    });

    planEl.addEventListener('pointermove', (e) => {
      const drag = this.drag;
      if (!drag) return;
      const { w: W, d: D } = Store.data.room;
      const dx = ((e.clientX - drag.startX) / drag.rect.width) * W;
      const dy = ((e.clientY - drag.startY) / drag.rect.height) * D;
      if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 4) drag.moved = true;
      if (!drag.moved) return;
      const o = drag.orig;
      if (drag.kind === 'resize') {
        drag.next = { w: Math.max(0.5, snap(o.w + dx)), d: Math.max(0.3, snap(o.d + dy)) };
        drag.next.w = Math.min(drag.next.w, W - o.x);
        drag.next.d = Math.min(drag.next.d, D - o.y);
        drag.el.style.width = `${(drag.next.w / W) * 100}%`;
        drag.el.style.height = `${(drag.next.d / D) * 100}%`;
      } else {
        const x = Math.min(Math.max(0, snap(o.x + dx)), W - o.w);
        const y = Math.min(Math.max(0, snap(o.y + dy)), D - o.d);
        drag.next = { x, y };
        drag.el.style.left = `${(x / W) * 100}%`;
        drag.el.style.top = `${(y / D) * 100}%`;
        drag.el.classList.add('is-dragging');
      }
    });

    const finish = () => {
      const drag = this.drag;
      this.drag = null;
      if (!drag) return;

      // 沒有移動 = 點一下：選取
      if (!drag.moved || !drag.next) {
        if (drag.kind === 'stack') App.selectStack(drag.id);
        else App.selectFurniture(drag.id);
        return;
      }

      if (drag.kind === 'resize') {
        Store.updateFurniture(drag.id, drag.next);
      } else if (drag.kind === 'furniture') {
        Store.updateFurniture(drag.id, drag.next);
      } else if (drag.kind === 'stack') {
        // 放開的位置如果壓在另一疊箱子上，就疊上去
        const cx = drag.next.x + BOX_SIZE / 2;
        const cy = drag.next.y + BOX_SIZE / 2;
        const target = Store.allStacks().find((s) => s[0].id !== drag.id
          && cx > s[0].x && cx < s[0].x + BOX_SIZE && cy > s[0].y && cy < s[0].y + BOX_SIZE);
        if (target) {
          Store.stackOnto(drag.id, target[0].id);
          App.toast(`已經疊到${Store.stackTitle(target)}上面`);
        } else {
          Store.moveStack(drag.id, drag.next.x, drag.next.y);
        }
      }
      App.render();
    };
    planEl.addEventListener('pointerup', finish);
    planEl.addEventListener('pointercancel', () => { this.drag = null; App.render(); });
  },
};
