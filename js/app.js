// ====== 主程式：畫面狀態、按鈕動作、對話框 ======

const App = {
  // 目前畫面的狀態（不會存檔，重新整理就回到預設）
  tab: 'room',              // 'room' 房間 / 'items' 全部物品 / 'shop' 該買了
  view: 'iso',              // 'iso' 2.5D / 'plan' 2D
  editMode: false,          // 布置模式
  rotation: 0,              // 2.5D 的旋轉方向 0~3
  selection: null,          // 選到的箱子 { bottomId, boxId }
  selectedFurnitureId: null,
  query: '',
  itemFilter: 'all',

  init() {
    Store.load();

    // 所有按鈕都透過 data-action 統一處理（事件委派）
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (el) this.handleAction(el.dataset.action, el.dataset, el);
    });
    // 用鍵盤按 Enter 也能選箱子
    document.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-action]')) {
        e.preventDefault();
        this.handleAction(e.target.dataset.action, e.target.dataset, e.target);
      }
    });

    const search = document.getElementById('search');
    search.addEventListener('input', () => {
      this.query = search.value;
      this.render();
    });

    // 匯入備份的檔案選擇框在設定對話框裡，用委派方式監聽
    // 登入表單
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'auth-form') { e.preventDefault(); this.submitAuth(e); }
    });

    document.addEventListener('change', (e) => {
      if (e.target.id === 'import-file') this.importFile(e.target);
    });

    this.render();
    Cloud.init().then(() => this.render());
  },

  // 其他裝置改了資料：重畫畫面
  onRemoteChange() {
    if (document.getElementById('dialog').open) return;   // 正在編輯就先不打斷，關掉後下一次更新會補上
    this.render();
    this.toast('已同步其他裝置的變更');
  },

  // ---------- 畫面更新 ----------

  render() {
    // 有設定雲端但還沒登入：顯示登入畫面
    const needLogin = Cloud.status === 'signed-out';
    document.querySelector('.app').hidden = needLogin;
    document.getElementById('auth-screen').hidden = !needLogin;
    if (needLogin) {
      if (!document.getElementById('auth-form')) document.getElementById('auth-screen').innerHTML = this.authScreen();
      return;
    }
    this.renderSyncStatus();

    const { boxes, items } = Store.data;
    document.getElementById('subtitle').textContent = `收納 ${boxes.length} 箱・物品 ${items.length} 種`;

    const alerts = Store.lowItems().length + Store.expiringItems().length;
    document.querySelectorAll('[data-action="tab"]').forEach((btn) => {
      const on = btn.dataset.tab === this.tab;
      btn.classList.toggle('is-on', on);
      if (btn.closest('nav')) btn.setAttribute('aria-current', on ? 'page' : 'false');
    });
    const badge = document.getElementById('shop-badge');
    badge.textContent = alerts;
    badge.hidden = alerts === 0;

    for (const tab of ['room', 'items', 'shop']) {
      document.getElementById(`tab-${tab}`).hidden = tab !== this.tab;
    }
    document.getElementById('search-results').innerHTML =
      this.tab === 'room' ? UI.searchResults(this.query) : '';

    if (this.tab === 'room') this.renderRoom();
    if (this.tab === 'items') document.getElementById('tab-items').innerHTML = UI.itemsTab(this.query, this.itemFilter);
    if (this.tab === 'shop') document.getElementById('tab-shop').innerHTML = UI.shopTab();
  },

  renderRoom() {
    // 搜尋到的箱子要在平面圖上標出來
    const highlightIds = new Set();
    if (this.query.trim()) {
      const r = Store.search(this.query);
      r.items.forEach((i) => highlightIds.add(i.boxId));
      r.boxes.forEach((b) => highlightIds.add(b.id));
    }

    // 搜尋到的家具（或東西放在家具裡）也要標出來
    if (this.query.trim()) {
      const r = Store.search(this.query);
      r.items.forEach((i) => { if (i.furnitureId) highlightIds.add(i.furnitureId); });
      r.furniture.forEach((f) => highlightIds.add(f.id));
    }

    // 選到的箱子或家具如果被刪掉了，就取消選取
    if (this.selection && this.selection.furnitureId) {
      if (!Store.getFurniture(this.selection.furnitureId)) this.selection = null;
    } else if (this.selection && !Store.getBox(this.selection.bottomId)) {
      this.selection = null;
    } else if (this.selection) {
      const bottom = Store.bottomOf(this.selection.boxId || this.selection.bottomId);
      this.selection.bottomId = bottom ? bottom.id : null;
      if (!bottom) this.selection = null;
    }

    const opts = {
      rotation: this.rotation,
      editMode: this.editMode,
      highlightIds,
      selectedBottomId: this.selection?.bottomId,
      viewFurnitureId: this.selection?.furnitureId,
      selectedFurnitureId: this.selectedFurnitureId,
    };
    const map = document.getElementById('map');
    if (this.view === 'iso') Iso.render(map, opts);
    else Plan.render(map, opts);

    document.getElementById('map-toolbar').innerHTML = this.mapToolbar();
    document.getElementById('plan-tools').innerHTML = this.furnitureToolbar();
    document.getElementById('panel').innerHTML = UI.panel(this.selection);
  },

  mapToolbar() {
    if (this.editMode) {
      return `
        <p class="edit-hint">布置模式：拖曳家具和箱子；把箱子拖到另一個箱子上就會疊起來。</p>
        <div class="toolbar-row">
          <button class="px-btn" data-action="add-box">＋ 箱子</button>
          <button class="px-btn" data-action="add-furniture">＋ 家具</button>
          <button class="px-btn is-accent" data-action="end-edit">完成布置</button>
        </div>`;
    }
    const viewBtn = (v, label) =>
      `<button class="seg-btn ${this.view === v ? 'is-on' : ''}" data-action="view" data-view="${v}" aria-pressed="${this.view === v}">${label}</button>`;
    return `
      <div class="toolbar-row">
        <div class="seg dark" role="group" aria-label="視角">${viewBtn('iso', '2.5D')}${viewBtn('plan', '2D')}</div>
        ${this.view === 'iso' ? '<button class="px-btn" data-action="rotate" aria-label="旋轉視角">↻ 旋轉</button>' : ''}
        <button class="px-btn is-accent push-right" data-action="start-edit">布置</button>
      </div>`;
  },

  furnitureToolbar() {
    if (!this.editMode || !this.selectedFurnitureId) return '';
    const f = Store.getFurniture(this.selectedFurnitureId);
    if (!f) return '';
    return `
      <div class="furniture-tools">
        <strong>${esc(f.name)}</strong>
        <button class="px-btn" data-action="rename-furniture">改名</button>
        <button class="px-btn" data-action="rotate-furniture">轉 90°</button>
        <button class="px-btn is-danger" data-action="delete-furniture">刪除</button>
      </div>
      <p class="hint">拖右下角的小方塊可以改大小。</p>`;
  },

  renderSyncStatus() {
    const el = document.getElementById('sync-status');
    if (!el) return;
    const text = {
      local: '',
      connecting: '雲端連線中…',
      'signed-out': '',
      syncing: '同步中…',
      synced: '雲端已同步',
      offline: '離線中，連上網會自動同步',
      error: '同步失敗，稍後會重試',
    }[Cloud.status] || '';
    el.textContent = text;
    el.dataset.status = Cloud.status;
    el.hidden = !text;
  },

  // ---------- 雲端登入 ----------

  authScreen() {
    return `
      <form id="auth-form" class="auth-card" novalidate>
        <h1>我的小套房</h1>
        <p class="muted">登入後，手機和電腦會看到同一份庫存資料。</p>
        <label class="field"><span>Email</span><input name="email" type="email" required autocomplete="email" inputmode="email"></label>
        <label class="field"><span>密碼（至少 6 個字元）</span><input name="password" type="password" required minlength="6" autocomplete="current-password"></label>
        <p class="auth-message" id="auth-message" role="alert"></p>
        <div class="auth-actions">
          <button class="px-btn is-accent" value="signin">登入</button>
          <button class="px-btn" value="signup">註冊新帳號</button>
        </div>
      </form>`;
  },

  async submitAuth(e) {
    const form = e.target;
    const msg = document.getElementById('auth-message');
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || password.length < 6) {
      msg.textContent = '請輸入 Email，以及至少 6 個字元的密碼。';
      return;
    }
    const mode = e.submitter ? e.submitter.value : 'signin';
    form.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    msg.textContent = mode === 'signup' ? '註冊中…' : '登入中…';
    const error = mode === 'signup' ? await Cloud.signUp(email, password) : await Cloud.signIn(email, password);
    form.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    if (error) { msg.textContent = error; return; }
    document.getElementById('auth-screen').innerHTML = '';
    this.selection = null;
    this.render();
    this.toast('登入成功');
  },

  async signOut() {
    document.getElementById('dialog').close();
    await Cloud.signOut();
    this.render();
  },

  // ---------- 選取 ----------

  selectStack(bottomId) {
    const stack = Store.stackFrom(bottomId);
    this.selection = { bottomId, boxId: stack.length === 1 ? bottomId : null };
    this.selectedFurnitureId = null;
    this.render();
    this.revealPanel();
  },

  // 點家具：布置模式下是選取要編輯的家具；平常是打開家具面板看裡面的東西
  selectFurniture(id) {
    const f = Store.getFurniture(id);
    if (!f) return;
    if (this.editMode) this.selectedFurnitureId = id;
    if (f.type !== 'door') this.selection = { furnitureId: id };
    this.render();
    if (!this.editMode && f.type !== 'door') this.revealPanel();
  },

  openFurniture(id) {
    this.tab = 'room';
    this.selection = { furnitureId: id };
    this.render();
    this.revealPanel();
  },

  openBox(boxId) {
    const bottom = Store.bottomOf(boxId);
    if (!bottom) return;
    this.tab = 'room';
    this.selection = { bottomId: bottom.id, boxId };
    this.selectedFurnitureId = null;
    this.render();
    this.revealPanel();
  },

  // 手機上面板在平面圖下方，選取後捲動過去
  revealPanel() {
    if (window.matchMedia('(max-width: 899px)').matches) {
      document.getElementById('panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  },

  // ---------- 按鈕動作 ----------

  handleAction(action, data) {
    const id = data.id;
    switch (action) {
      case 'tab': this.tab = data.tab; this.render(); window.scrollTo(0, 0); break;
      case 'view': this.view = data.view; this.render(); break;
      case 'rotate': this.rotation = (this.rotation + 1) % 4; this.render(); break;
      case 'start-edit': this.view = 'plan'; this.editMode = true; this.render(); break;
      case 'end-edit': this.editMode = false; this.view = 'iso'; this.selectedFurnitureId = null; this.render(); this.toast('布置已儲存'); break;
      case 'select-stack': this.selectStack(id); break;
      case 'open-box': this.openBox(id); break;
      case 'select-furniture': this.selectFurniture(id); break;
      case 'open-furniture': this.openFurniture(id); break;
      case 'edit-compartments': this.compartmentsDialog(Store.getFurniture(id)); break;
      case 'close-panel': this.selection = null; this.render(); break;
      case 'filter': this.itemFilter = data.filter; this.render(); break;
      case 'clear-search': this.clearSearch(); break;

      case 'inc': Store.changeQty(id, 1); this.render(); break;
      case 'dec': Store.changeQty(id, -1); this.render(); break;
      case 'set-level': Store.setLevel(id, data.level); this.render(); break;
      case 'add-item': this.itemDialog(null, this.placeDefaults(data)); break;
      case 'edit-item': this.itemDialog(Store.getItem(id)); break;
      case 'restock': this.restockDialog(Store.getItem(id)); break;

      case 'add-box': this.addBoxDialog(); break;
      case 'edit-box': this.boxDialog(Store.getBox(id)); break;
      case 'unstack': Store.unstackBox(id); this.openBox(id); this.toast('已經放到旁邊的空位'); break;

      case 'add-furniture': this.addFurnitureDialog(); break;
      case 'rename-furniture': this.renameFurnitureDialog(); break;
      case 'rotate-furniture': Store.rotateFurniture(this.selectedFurnitureId); this.render(); break;
      case 'delete-furniture': this.deleteFurniture(); break;

      case 'open-settings': this.settingsDialog(); break;
      case 'export-data': this.exportData(); break;
      case 'import-data': document.getElementById('import-file').click(); break;
      case 'reset-data': this.resetData(); break;
      case 'sign-out': this.signOut(); break;
    }
  },

  clearSearch() {
    const search = document.getElementById('search');
    search.value = '';
    this.query = '';
    this.render();
    search.focus();
  },

  // ---------- 對話框 ----------
  // body：表單內容 HTML；buttons：按鈕；onSubmit(按了哪個按鈕, 表單資料)
  // onSubmit 回傳 true 代表對話框不要關（例如資料有問題）
  openDialog({ title, body, buttons, onSubmit, onOpen }) {
    const dlg = document.getElementById('dialog');
    if (dlg.open) dlg.close();   // 從一個對話框開另一個（例如「刪除」的確認）時，先關掉舊的
    const btns = buttons.map((b) => `
      <button class="px-btn ${b.kind === 'primary' ? 'is-accent' : ''} ${b.kind === 'danger' ? 'is-danger' : ''}"
              value="${b.value}" ${b.value === 'cancel' || b.kind === 'danger' ? 'formnovalidate' : ''}>${b.label}</button>`).join('');
    dlg.innerHTML = `
      <form method="dialog" class="dialog-form">
        <h2>${title}</h2>
        <div class="dialog-body">${body}</div>
        <div class="dialog-actions">${btns}</div>
      </form>`;
    const form = dlg.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = e.submitter ? e.submitter.value : 'cancel';
      const keepOpen = value !== 'cancel' && onSubmit ? onSubmit(value, new FormData(form)) : false;
      if (!keepOpen) dlg.close();
    });
    if (onOpen) onOpen(form);
    dlg.showModal();
  },

  confirm(title, message, okLabel, onOk) {
    this.openDialog({
      title,
      body: `<p>${message}</p>`,
      buttons: [{ label: '取消', value: 'cancel' }, { label: okLabel, value: 'ok', kind: 'danger' }],
      onSubmit: (v) => { if (v === 'ok') onOk(); },
    });
  },

  // 新增物品時，預設要放在哪裡
  placeDefaults(data) {
    if (data.furniture) return { furnitureId: data.furniture, compartmentId: data.compartment || null };
    if (data.id) return { boxId: data.id };
    if (this.selection?.furnitureId) return { furnitureId: this.selection.furnitureId };
    if (this.selection?.boxId) return { boxId: this.selection.boxId };
    if (Store.data.boxes.length) return { boxId: Store.data.boxes[0].id };
    const f = Store.storageFurniture()[0];
    return f ? { furnitureId: f.id } : {};
  },

  itemDialog(item, place = {}) {
    if (Store.data.boxes.length === 0 && Store.storageFurniture().length === 0) {
      this.toast('請先到「布置」新增箱子或家具');
      return;
    }
    const buttons = [{ label: '取消', value: 'cancel' }];
    if (item) buttons.push({ label: '刪除', value: 'delete', kind: 'danger' });
    buttons.push({ label: '儲存', value: 'save', kind: 'primary' });

    this.openDialog({
      title: item ? `編輯：${esc(item.name)}` : '新增物品',
      body: UI.itemForm(item, place),
      buttons,
      onOpen: (form) => {
        // 切換記數方式時，顯示對應的欄位
        form.addEventListener('change', (e) => {
          if (e.target.name !== 'countType') return;
          const type = e.target.value;
          form.querySelectorAll('[data-show]').forEach((el) => { el.hidden = el.dataset.show !== type; });
        });
      },
      onSubmit: (value, fd) => {
        if (value === 'delete') {
          this.confirm('刪除物品', `確定要刪除「${esc(item.name)}」嗎？`, '刪除', () => {
            Store.deleteItem(item.id);
            this.render();
            this.toast('已刪除');
          });
          return true;   // 確認對話框已經取代了這個對話框，不要再關閉
        }
        const fields = Object.fromEntries(fd.entries());
        // 「放在哪裡」拆成箱子或家具＋分層
        const [kind, placeId, compId] = String(fields.place).split(':');
        delete fields.place;
        if (kind === 'furniture') Object.assign(fields, { furnitureId: placeId, compartmentId: compId || null, boxId: null });
        else Object.assign(fields, { boxId: placeId, furnitureId: null, compartmentId: null });
        if (item) {
          Store.updateItem(item.id, fields);
          this.toast('已儲存');
        } else {
          Store.addItem(fields);
          this.toast(`已新增「${fields.name.trim()}」`);
        }
        this.render();
        return false;
      },
    });
  },

  restockDialog(item) {
    if (!item) return;
    const isCount = item.countType === 'count';
    const body = isCount
      ? `<p>目前 ${item.quantity} ${esc(item.unit)}。</p>
         <label class="field"><span>買了幾${esc(item.unit)}？</span><input name="added" type="number" min="1" step="1" inputmode="numeric" required value="${Math.max(item.minQty || 1, 1)}"></label>`
      : `<label class="field"><span>補貨後的狀態</span><select name="level">${Object.entries(LEVEL_LABELS).map(([k, l]) => `<option value="${k}" ${k === 'full' ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    this.openDialog({
      title: `補貨：${esc(item.name)}`,
      body: `${body}<label class="field"><span>新的到期日（沒有可以不填）</span><input name="expiry" type="date" value="${esc(item.expiry || '')}"></label>`,
      buttons: [{ label: '取消', value: 'cancel' }, { label: '完成補貨', value: 'save', kind: 'primary' }],
      onSubmit: (v, fd) => {
        if (isCount) Store.updateItem(item.id, { quantity: item.quantity + Number(fd.get('added') || 0), expiry: fd.get('expiry') || null });
        else Store.updateItem(item.id, { level: fd.get('level'), expiry: fd.get('expiry') || null });
        this.render();
        this.toast('補貨完成');
      },
    });
  },

  addBoxDialog() {
    this.openDialog({
      title: '新增箱子',
      body: '<label class="field"><span>箱子名稱（例如：罐頭、清潔用品）</span><input name="name" required maxlength="12" autocomplete="off"></label>',
      buttons: [{ label: '取消', value: 'cancel' }, { label: '新增', value: 'save', kind: 'primary' }],
      onSubmit: (v, fd) => {
        const box = Store.addBox(fd.get('name').trim());
        this.selection = { bottomId: box.id, boxId: box.id };
        this.render();
        this.toast(`已新增 ${boxTitle(box)}，拖到你放它的位置吧`);
      },
    });
  },

  boxDialog(box) {
    if (!box) return;
    const swatches = BOX_COLORS.map((c) => `
      <label class="swatch"><input type="radio" name="color" value="${c}" ${c === box.color ? 'checked' : ''}>
        <span style="background:${c}" aria-label="顏色 ${c}"></span></label>`).join('');
    this.openDialog({
      title: `編輯箱子 ${esc(box.code)}`,
      body: `
        <label class="field"><span>箱子名稱</span><input name="name" required maxlength="12" value="${esc(box.name)}" autocomplete="off"></label>
        <label class="field"><span>代號（貼在實體箱子上的標籤）</span><input name="code" required maxlength="3" value="${esc(box.code)}" autocomplete="off"></label>
        <fieldset class="field"><legend>顏色</legend><div class="swatches">${swatches}</div></fieldset>`,
      buttons: [{ label: '取消', value: 'cancel' }, { label: '刪除箱子', value: 'delete', kind: 'danger' }, { label: '儲存', value: 'save', kind: 'primary' }],
      onSubmit: (v, fd) => {
        if (v === 'delete') {
          if (Store.itemsInBox(box.id).length > 0) {
            this.toast('箱子裡還有東西，請先移走或刪除');
            return true;
          }
          this.confirm('刪除箱子', `確定要刪除 ${esc(boxTitle(box))} 嗎？`, '刪除', () => {
            Store.deleteBox(box.id);
            this.selection = null;
            this.render();
            this.toast('已刪除箱子');
          });
          return true;
        }
        const code = fd.get('code').trim().toUpperCase();
        if (Store.data.boxes.some((b) => b.id !== box.id && b.code === code)) {
          this.toast(`代號 ${code} 已經有人用了`);
          return true;
        }
        Store.updateBox(box.id, { name: fd.get('name').trim(), code, color: fd.get('color') || box.color });
        this.render();
        this.toast('已儲存');
      },
    });
  },

  addFurnitureDialog() {
    const options = Object.entries(FURNITURE_TYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
    this.openDialog({
      title: '新增家具',
      body: `<label class="field"><span>種類</span><select name="type">${options}</select></label>
             <p class="hint">床和書桌底下可以放箱子；其他家具的箱子會放在上面。</p>`,
      buttons: [{ label: '取消', value: 'cancel' }, { label: '新增', value: 'save', kind: 'primary' }],
      onSubmit: (v, fd) => {
        const f = Store.addFurniture(fd.get('type'));
        this.selectedFurnitureId = f.id;
        this.render();
        this.toast(`已新增${f.name}，拖到正確的位置吧`);
      },
    });
  },

  renameFurnitureDialog() {
    const f = Store.getFurniture(this.selectedFurnitureId);
    if (!f) return;
    this.openDialog({
      title: '家具改名',
      body: `<label class="field"><span>名稱</span><input name="name" required maxlength="8" value="${esc(f.name)}" autocomplete="off"></label>`,
      buttons: [{ label: '取消', value: 'cancel' }, { label: '儲存', value: 'save', kind: 'primary' }],
      onSubmit: (v, fd) => { Store.updateFurniture(f.id, { name: fd.get('name').trim() }); this.render(); },
    });
  },

  deleteFurniture() {
    const f = Store.getFurniture(this.selectedFurnitureId);
    if (!f) return;
    if (Store.itemsInFurniture(f.id).length > 0) {
      this.toast(`${f.name}裡還有東西，請先移走或刪除`);
      return;
    }
    this.confirm('刪除家具', `確定要刪除「${esc(f.name)}」嗎？放在上面的箱子會留在原地。`, '刪除', () => {
      Store.deleteFurniture(f.id);
      this.selectedFurnitureId = null;
      this.selection = null;
      this.render();
    });
  },

  // 管理家具的分層：一行一個名稱
  compartmentsDialog(f) {
    if (!f) return;
    const names = (f.compartments || []).map((c) => c.name).join('\n');
    this.openDialog({
      title: `${esc(f.name)}的分層`,
      body: `
        <label class="field"><span>一行一個分層，由上到下（例如：上層抽屜、下層抽屜）</span>
          <textarea name="names" rows="6" maxlength="300">${esc(names)}</textarea>
        </label>
        <p class="hint">改名：直接改那一行的文字。刪掉某一行，裡面的東西會移到「其他位置」，不會被刪除。</p>`,
      buttons: [{ label: '取消', value: 'cancel' }, { label: '儲存', value: 'save', kind: 'primary' }],
      onSubmit: (v, fd) => {
        const list = String(fd.get('names')).split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 12);
        Store.setCompartments(f.id, list);
        this.render();
        this.toast('分層已更新');
      },
    });
  },

  // ---------- 設定：房間大小、備份 ----------

  settingsDialog() {
    const { w, d } = Store.data.room;
    this.openDialog({
      title: '設定',
      body: `
        <fieldset class="field">
          <legend>房間大小（1 格約 30 公分）</legend>
          <div class="field-row">
            <label class="field"><span>寬（格）</span><input name="w" type="number" min="4" max="30" step="1" value="${w}"></label>
            <label class="field"><span>深（格）</span><input name="d" type="number" min="4" max="30" step="1" value="${d}"></label>
          </div>
        </fieldset>
        <fieldset class="field">
          <legend>雲端同步</legend>
          ${!Cloud.enabled
            ? '<p class="hint">還沒設定。照「雲端同步設定教學.md」設定後，手機和電腦就能看到同一份資料。</p>'
            : Cloud.user
              ? `<p>已登入：${esc(Cloud.user.email)}</p>
                 <button type="button" class="px-btn" data-action="sign-out">登出</button>`
              : '<p class="hint">尚未登入。</p>'}
        </fieldset>
        <fieldset class="field">
          <legend>備份</legend>
          <p class="hint">${Cloud.user ? '資料已經存在雲端。另外匯出一份備份檔，可以防止不小心刪錯。' : '資料存在這個瀏覽器裡。換手機、清除瀏覽資料前，記得先匯出備份。'}</p>
          <div class="toolbar-row">
            <button type="button" class="px-btn" data-action="export-data">匯出備份</button>
            <button type="button" class="px-btn" data-action="import-data">匯入備份</button>
            <input type="file" id="import-file" accept="application/json,.json" hidden>
          </div>
        </fieldset>
        <fieldset class="field">
          <legend>重新開始</legend>
          <button type="button" class="px-btn is-danger" data-action="reset-data">重設為範例資料</button>
        </fieldset>`,
      buttons: [{ label: '關閉', value: 'cancel' }, { label: '儲存房間大小', value: 'save', kind: 'primary' }],
      onSubmit: (v, fd) => {
        const nw = Math.min(30, Math.max(4, Math.round(Number(fd.get('w')) || w)));
        const nd = Math.min(30, Math.max(4, Math.round(Number(fd.get('d')) || d)));
        Store.setRoomSize(nw, nd);
        this.render();
        this.toast('房間大小已更新');
      },
    });
  },

  exportData() {
    const blob = new Blob([JSON.stringify(Store.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `居家庫存備份-${toDateString(new Date())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.toast('已匯出備份檔');
  },

  importFile(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try { data = JSON.parse(reader.result); } catch { data = null; }
      if (!isValidData(data)) {
        this.toast('這個檔案不是正確的備份檔');
        return;
      }
      this.confirm('匯入備份', `要用「${esc(file.name)}」取代目前所有資料嗎？目前的資料會被覆蓋。`, '匯入', () => {
        Store.replaceAll(data);
        this.selection = null;
        this.render();
        this.toast('匯入完成');
      });
    };
    reader.readAsText(file);
  },

  resetData() {
    this.confirm('重設為範例資料', '目前所有的家具、箱子和物品都會被範例資料取代，而且無法復原。建議先匯出備份。', '重設', () => {
      Store.resetToTemplate();
      this.selection = null;
      this.selectedFurnitureId = null;
      this.render();
      this.toast('已重設');
    });
  },

  // ---------- 小提示 ----------
  toast(message) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.classList.add('is-on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('is-on'), 2200);
  },
};

App.init();
