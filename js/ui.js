// ====== 介面：產生各區塊的 HTML ======
// 這裡的函式只負責「把資料變成 HTML 文字」，不修改資料。
// 按鈕上的 data-action 決定按下去要做什麼，實際動作寫在 app.js。

const UI = {

  // ---------- 一個物品（一列） ----------
  itemRow(item, { showLocation = false } = {}) {
    const exp = expiryInfo(item);
    let tags = '';
    if (isLow(item)) tags += '<span class="tag tag-alert">該補貨</span>';
    if (exp.status === 'expired') tags += `<span class="tag tag-expired">過期 ${-exp.days} 天</span>`;
    else if (exp.status === 'soon') tags += `<span class="tag tag-soon">${exp.days === 0 ? '今天到期' : `${exp.days} 天後到期`}</span>`;

    const location = showLocation ? this.placeLink(item) : '';

    return `
      <li class="item">
        <div class="item-main">
          <button class="item-name" data-action="edit-item" data-id="${item.id}" aria-label="編輯 ${esc(item.name)}">${esc(item.name)}</button>
          ${tags ? `<div class="item-tags">${tags}</div>` : ''}
          ${location}
        </div>
        ${this.qtyControl(item)}
      </li>`;
  },

  // 物品位置的連結：點了會打開那個箱子或家具
  placeLink(item) {
    const c = Store.containerOf(item);
    if (!c) return '';
    const action = c.kind === 'box' ? 'open-box' : 'open-furniture';
    return `<button class="item-where" data-action="${action}" data-id="${c.obj.id}">${esc(Store.itemPlaceText(item))}</button>`;
  },

  // 數量控制：可以數的用 ＋／－，不好數的用三段狀態
  qtyControl(item) {
    if (item.countType === 'count') {
      return `
        <div class="qty">
          <button class="px-btn qty-btn" data-action="dec" data-id="${item.id}" aria-label="${esc(item.name)}減一">－</button>
          <span class="qty-value">${item.quantity}<small>${esc(item.unit)}</small></span>
          <button class="px-btn qty-btn is-plus" data-action="inc" data-id="${item.id}" aria-label="${esc(item.name)}加一">＋</button>
        </div>`;
    }
    const seg = Object.entries(LEVEL_LABELS).map(([key, label]) => `
      <button class="seg-btn ${item.level === key ? 'is-on' : ''}" data-action="set-level" data-id="${item.id}" data-level="${key}"
              aria-pressed="${item.level === key}">${key === 'half' ? '一半' : label}</button>`).join('');
    return `<div class="seg" role="group" aria-label="${esc(item.name)}的狀態">${seg}</div>`;
  },

  // ---------- 右邊（或下方）的箱子面板 ----------
  panel(selection) {
    if (!selection) return this.emptyPanel();
    if (selection.furnitureId) return this.furniturePanel(Store.getFurniture(selection.furnitureId));
    const stack = Store.stackFrom(selection.bottomId);
    if (stack.length === 0) return this.emptyPanel();
    if (selection.boxId) return this.boxPanel(Store.getBox(selection.boxId), stack);
    if (stack.length === 1) return this.boxPanel(stack[0], stack);
    return this.stackPanel(stack);
  },

  emptyPanel() {
    const low = Store.lowItems().length;
    const exp = Store.expiringItems().length;
    const notice = low + exp > 0
      ? `<p>目前有 <strong>${low}</strong> 樣該補貨、<strong>${exp}</strong> 樣快過期或已過期。</p>
         <button class="px-btn is-accent" data-action="tab" data-tab="shop">查看「該買了」</button>`
      : '<p>目前沒有需要補貨或快過期的東西。</p>';
    return `
      <div class="panel-empty">
        <h2>點一個箱子或家具看看</h2>
        <p class="muted">在上面的房間裡點箱子或家具（例如衣櫃），就能看到裡面有什麼。</p>
        ${notice}
      </div>`;
  },

  // 家具面板：依照分層（例如衣櫃的上層抽屜、下層抽屜）列出裡面的東西
  furniturePanel(f) {
    if (!f) return this.emptyPanel();
    const type = FURNITURE_TYPES[f.type] || FURNITURE_TYPES.other;
    const items = Store.itemsInFurniture(f.id);
    const comps = f.compartments || [];
    const validIds = new Set(comps.map((c) => c.id));

    const section = (title, compId, list) => `
      <section class="comp">
        <div class="comp-head">
          <h3>${esc(title)}</h3>
          <button class="px-btn sm" data-action="add-item" data-furniture="${f.id}" data-compartment="${compId}"
                  aria-label="在${esc(f.name)}的${esc(title)}新增物品">＋</button>
        </div>
        ${list.length ? `<ul class="item-list">${list.map((i) => this.itemRow(i)).join('')}</ul>` : '<p class="muted comp-empty">空的</p>'}
      </section>`;

    let body = comps.map((c) => section(c.name, c.id, items.filter((i) => i.compartmentId === c.id))).join('');
    const loose = items.filter((i) => !validIds.has(i.compartmentId));
    if (loose.length || comps.length === 0) body += section(comps.length ? '其他位置' : '裡面', '', loose);

    // 放在這個家具上面或底下的箱子
    const stacks = Store.allStacks().filter((s) => Store.placementOf(s[0]).furniture?.id === f.id);
    const stackLinks = stacks.length
      ? `<p class="hint">${type.under ? '底下' : '上面'}的箱子：${stacks.map((s) =>
          `<button class="item-where inline" data-action="select-stack" data-id="${s[0].id}">${esc(Store.stackTitle(s))}</button>`).join('、')}</p>`
      : '';

    return `
      <div class="panel-head">
        <div>
          <h2><span class="box-chip furniture-chip" style="background:${type.color}"></span>${esc(f.name)}</h2>
          <p class="muted">家具・${comps.length} 個分層</p>
        </div>
        <button class="px-btn" data-action="close-panel" aria-label="關閉">✕</button>
      </div>
      ${body}
      ${stackLinks}
      <div class="panel-actions">
        <button class="px-btn" data-action="edit-compartments" data-id="${f.id}">管理分層</button>
      </div>`;
  },

  stackPanel(stack) {
    const rows = [...stack].reverse().map((box) => {
      const count = Store.itemsInBox(box.id).length;
      const low = Store.boxHasLow(box.id) ? '<span class="tag tag-alert">該補貨</span>' : '';
      return `
        <li class="stack-row">
          <span class="box-chip" style="background:${box.color}">${esc(box.code)}</span>
          <span class="stack-row-name">${esc(box.name)}<small>${count} 樣</small></span>
          ${low}
          <button class="px-btn" data-action="open-box" data-id="${box.id}">打開</button>
        </li>`;
    }).join('');
    return `
      <div class="panel-head">
        <div>
          <h2>${esc(Store.stackTitle(stack))}（${stack.length} 箱）</h2>
          <p class="muted">${esc(Store.locationText(stack[0].id).split('・')[0])}・由上往下排</p>
        </div>
        <button class="px-btn" data-action="close-panel" aria-label="關閉">✕</button>
      </div>
      <ul class="stack-list">${rows}</ul>
      <p class="hint">越下面的箱子越難拿，常用的東西建議放上層。</p>`;
  },

  boxPanel(box, stack) {
    const items = Store.itemsInBox(box.id);
    const list = items.length
      ? `<ul class="item-list">${items.map((i) => this.itemRow(i)).join('')}</ul>`
      : '<p class="muted empty-box">這個箱子還是空的。</p>';
    const backBtn = stack.length > 1
      ? `<button class="px-btn" data-action="select-stack" data-id="${stack[0].id}">← 箱堆</button>`
      : '';
    const unstackBtn = stack.length > 1
      ? `<button class="px-btn" data-action="unstack" data-id="${box.id}">從箱堆拿下來</button>`
      : '';
    return `
      <div class="panel-head">
        <div>
          <h2><span class="box-chip" style="background:${box.color}">${esc(box.code)}</span>${esc(box.name)}</h2>
          <p class="muted">${esc(Store.locationText(box.id))}</p>
        </div>
        <div class="panel-head-actions">
          ${backBtn}
          <button class="px-btn" data-action="close-panel" aria-label="關閉">✕</button>
        </div>
      </div>
      ${list}
      <div class="panel-actions">
        <button class="px-btn is-accent" data-action="add-item" data-id="${box.id}">＋ 新增物品</button>
        <button class="px-btn" data-action="edit-box" data-id="${box.id}">編輯箱子</button>
        ${unstackBtn}
      </div>`;
  },

  // ---------- 搜尋結果（房間頁） ----------
  searchResults(query) {
    if (!query.trim()) return '';
    const { items, boxes, furniture } = Store.search(query);
    if (items.length === 0 && boxes.length === 0 && furniture.length === 0) {
      return `<p class="search-none">找不到「${esc(query)}」</p>`;
    }
    const rows = [
      ...items.map((i) => {
        const c = Store.containerOf(i);
        const action = c && c.kind === 'furniture' ? 'open-furniture' : 'open-box';
        return `<li><button data-action="${action}" data-id="${c ? c.obj.id : ''}">
          <strong>${esc(i.name)}</strong> ${esc(formatQty(i))}
          <span>→ ${esc(Store.itemPlaceText(i))}</span>
        </button></li>`;
      }),
      ...furniture.map((f) => `<li><button data-action="open-furniture" data-id="${f.id}">
          <strong>${esc(f.name)}</strong> <span>家具・${Store.itemsInFurniture(f.id).length} 樣東西</span>
        </button></li>`),
      ...boxes.map((b) => `<li><button data-action="open-box" data-id="${b.id}">
          <strong>${esc(boxTitle(b))}</strong> <span>箱子・${esc(Store.locationText(b.id))}</span>
        </button></li>`),
    ];
    return `<ul class="search-list">${rows.join('')}</ul>`;
  },

  // ---------- 全部物品頁 ----------
  itemsTab(query, filter) {
    let items = query.trim() ? Store.search(query).items : [...Store.data.items];
    if (filter === 'low') items = items.filter(isLow);
    if (filter === 'expiry') items = items.filter((i) => expiryInfo(i).status);
    items.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));

    const chip = (key, label) =>
      `<button class="filter-chip ${filter === key ? 'is-on' : ''}" data-action="filter" data-filter="${key}" aria-pressed="${filter === key}">${label}</button>`;

    const list = items.length
      ? `<ul class="item-list card">${items.map((i) => this.itemRow(i, { showLocation: true })).join('')}</ul>`
      : `<p class="muted center">${query.trim() ? `找不到「${esc(query)}」` : '沒有符合的物品'}</p>`;

    return `
      <div class="tab-head">
        <h2>全部物品 <small>${items.length} 樣</small></h2>
        <button class="px-btn is-accent" data-action="add-item">＋ 新增物品</button>
      </div>
      <div class="filters">${chip('all', '全部')}${chip('low', '該補貨')}${chip('expiry', '快過期')}</div>
      ${list}`;
  },

  // ---------- 該買了頁 ----------
  shopTab() {
    const low = Store.lowItems();
    const exp = Store.expiringItems();
    const row = (i, extra) => {
      return `
        <li class="shop-row">
          <div class="item-main">
            <button class="item-name" data-action="edit-item" data-id="${i.id}">${esc(i.name)}</button>
            <span class="muted small">${esc(formatQty(i))}${extra}</span>
            ${this.placeLink(i)}
          </div>
          <button class="px-btn is-accent" data-action="restock" data-id="${i.id}">補貨</button>
        </li>`;
    };
    const expText = (i) => {
      const e = expiryInfo(i);
      return e.status === 'expired' ? `・已過期 ${-e.days} 天（${i.expiry}）` : `・${e.days} 天後到期（${i.expiry}）`;
    };
    return `
      <div class="tab-head"><h2>該買了</h2></div>
      <section class="card shop-section">
        <h3>該補貨 <small>${low.length} 樣</small></h3>
        ${low.length ? `<ul class="shop-list">${low.map((i) => row(i, i.countType === 'count' ? `・低於 ${i.minQty} ${esc(i.unit)}` : '')).join('')}</ul>` : '<p class="muted">都還夠用！</p>'}
      </section>
      <section class="card shop-section">
        <h3>快過期 <small>${EXPIRY_WARN_DAYS} 天內和已過期</small></h3>
        ${exp.length ? `<ul class="shop-list">${exp.map((i) => row(i, expText(i))).join('')}</ul>` : '<p class="muted">沒有快過期的東西。</p>'}
      </section>`;
  },

  // ---------- 表單 ----------

  // place：新增時預設放的位置 { boxId } 或 { furnitureId, compartmentId }
  itemForm(item, place = {}) {
    const v = item || { name: '', ...place, countType: 'count', quantity: 1, unit: '個', minQty: 1, level: 'full', expiry: '' };

    // 「放在哪裡」的選項值：box:箱子編號，或 furniture:家具編號:分層編號
    const current = v.furnitureId ? `furniture:${v.furnitureId}:${v.compartmentId || ''}` : `box:${v.boxId}`;
    const opt = (value, label) => `<option value="${value}" ${value === current ? 'selected' : ''}>${esc(label)}</option>`;
    const boxOptions = Store.data.boxes.map((b) => opt(`box:${b.id}`, `${boxTitle(b)}（${Store.locationText(b.id)}）`)).join('');
    const furnitureOptions = Store.storageFurniture().map((f) =>
      (f.compartments || []).map((c) => opt(`furniture:${f.id}:${c.id}`, `${f.name}・${c.name}`)).join('')
      + opt(`furniture:${f.id}:`, `${f.name}・${(f.compartments || []).length ? '其他位置' : '裡面'}`)).join('');
    const isCount = v.countType !== 'level';
    return `
      <label class="field"><span>名稱</span><input name="name" required maxlength="30" value="${esc(v.name)}" autocomplete="off"></label>
      <label class="field"><span>放在哪裡</span>
        <select name="place" required>
          ${boxOptions ? `<optgroup label="箱子">${boxOptions}</optgroup>` : ''}
          ${furnitureOptions ? `<optgroup label="家具">${furnitureOptions}</optgroup>` : ''}
        </select>
      </label>
      <fieldset class="field">
        <legend>記數方式</legend>
        <label class="radio"><input type="radio" name="countType" value="count" ${isCount ? 'checked' : ''}> 數個數（罐頭、電池）</label>
        <label class="radio"><input type="radio" name="countType" value="level" ${!isCount ? 'checked' : ''}> 看剩多少（洗衣精、米）</label>
      </fieldset>
      <div class="field-row" data-show="count" ${isCount ? '' : 'hidden'}>
        <label class="field"><span>數量</span><input name="quantity" type="number" min="0" step="1" inputmode="numeric" value="${v.quantity ?? 1}"></label>
        <label class="field"><span>單位</span><input name="unit" maxlength="4" value="${esc(v.unit || '個')}"></label>
        <label class="field"><span>少於幾個要補貨</span><input name="minQty" type="number" min="0" step="1" inputmode="numeric" value="${v.minQty ?? 1}"></label>
      </div>
      <label class="field" data-show="level" ${isCount ? 'hidden' : ''}><span>目前狀態</span>
        <select name="level">${Object.entries(LEVEL_LABELS).map(([k, l]) => `<option value="${k}" ${v.level === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </label>
      <label class="field"><span>到期日（沒有可以不填）</span><input name="expiry" type="date" value="${esc(v.expiry || '')}"></label>`;
  },
};
