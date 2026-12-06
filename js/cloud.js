// ====== 雲端同步（Supabase） ======
// 做法：每個帳號在雲端資料庫有「一列」資料，裡面存整份庫存（就是 Store.data）。
//   - 本機有變動 → 稍等一下就上傳（連續按很多下 ＋ 只會上傳一次）
//   - 其他裝置有變動 → 雲端即時通知這台裝置，下載新的資料
//   - 沒有網路時 → 先存在本機，連上網再自動上傳
// 沒有填 cloud-config.js 時，整個雲端功能都不會啟動。

const Cloud = {
  client: null,
  user: null,
  status: 'local',   // local 只存本機 / connecting 連線中 / signed-out 未登入 / syncing 同步中 / synced 已同步 / offline 離線 / error 失敗
  pending: false,    // 有本機變動還沒上傳
  pushTimer: null,
  channel: null,

  get enabled() {
    return Boolean(CLOUD_CONFIG.url && CLOUD_CONFIG.anonKey && window.supabase);
  },

  async init() {
    if (!this.enabled) { this.setStatus('local'); return; }
    this.setStatus('connecting');
    try {
      this.client = window.supabase.createClient(CLOUD_CONFIG.url, CLOUD_CONFIG.anonKey);
      const { data } = await this.client.auth.getSession();   // 之前登入過，會自動記住
      this.user = data.session ? data.session.user : null;
    } catch (err) {
      console.error('雲端初始化失敗', err);
      this.setStatus('error');
      return;
    }

    if (this.user) await this.afterLogin();
    else this.setStatus('signed-out');

    // 重新連上網路、或從背景切回這個分頁時，檢查一次
    window.addEventListener('online', () => this.sync());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.sync();
    });
  },

  // ---------- 帳號 ----------

  async signIn(email, password) {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) return authErrorText(error);
    this.user = data.user;
    await this.afterLogin();
    return null;
  },

  async signUp(email, password) {
    const { data, error } = await this.client.auth.signUp({ email, password });
    if (error) return authErrorText(error);
    if (!data.session) return '註冊成功！請到信箱點確認連結，然後回來登入。';
    this.user = data.user;
    await this.afterLogin();
    return null;
  },

  async signOut() {
    await this.flush();
    if (this.channel) { this.client.removeChannel(this.channel); this.channel = null; }
    await this.client.auth.signOut();
    this.user = null;
    this.setStatus('signed-out');
  },

  // 登入後：雲端有資料就下載；雲端還沒有（第一次用）就把這台裝置的資料上傳
  async afterLogin() {
    this.setStatus('syncing');
    const remote = await this.fetchRemote();
    if (remote === undefined) { this.setStatus(navigator.onLine ? 'error' : 'offline'); return; }

    if (remote) {
      if (remote.data.updatedAt !== Store.data.updatedAt) {
        // 保險：先把這台裝置原本的資料另外存一份，萬一需要可以找回來
        try { localStorage.setItem(`${STORAGE_KEY}-before-sync`, JSON.stringify(Store.data)); } catch { /* 存不下就算了 */ }
        Store.applyRemote(remote.data);
      }
    } else {
      this.pending = true;
      await this.pushNow();
    }
    this.subscribe();
    if (!this.pending) this.setStatus('synced');
  },

  // ---------- 上傳 ----------

  // Store.save() 每次存檔都會呼叫這裡
  schedulePush() {
    if (!this.user) return;
    this.pending = true;
    this.setStatus('syncing');
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.pushNow(), 800);
  },

  async pushNow() {
    if (!this.user || !this.pending) return;
    clearTimeout(this.pushTimer);
    const stamp = Store.data.updatedAt;
    const { error } = await this.client.from('inventories').upsert({
      user_id: this.user.id,
      data: Store.data,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      console.warn('上傳失敗，稍後會再試', error);
      this.setStatus(navigator.onLine ? 'error' : 'offline');
      return;
    }
    // 上傳的這段時間如果又有新的變動，再上傳一次
    if (Store.data.updatedAt !== stamp) { this.schedulePush(); return; }
    this.pending = false;
    this.setStatus('synced');
  },

  async flush() {
    if (this.pending) await this.pushNow();
  },

  // ---------- 下載 ----------

  async fetchRemote() {
    const { data, error } = await this.client
      .from('inventories')
      .select('data, updated_at')
      .eq('user_id', this.user.id)
      .maybeSingle();
    if (error) { console.warn('下載失敗', error); return undefined; }
    return data;   // 沒有資料時是 null
  },

  // 檢查一次：有沒上傳的先上傳；沒有的話看雲端有沒有比較新的
  async sync() {
    if (!this.user) return;
    if (this.pending) { await this.pushNow(); return; }
    const remote = await this.fetchRemote();
    if (remote) this.receive(remote.data);
  },

  // 收到雲端的資料（其他裝置改的）
  receive(remoteData) {
    if (!remoteData || this.pending) return;                 // 自己有還沒上傳的變動：以自己的為準
    if (remoteData.updatedAt === Store.data.updatedAt) return; // 一樣的資料（通常是自己剛上傳的）
    Store.applyRemote(remoteData);
    this.setStatus('synced');
    App.onRemoteChange();
  },

  // 即時通知：其他裝置一改，這裡馬上收到
  subscribe() {
    if (this.channel) return;
    this.channel = this.client
      .channel('inventory-changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'inventories', filter: `user_id=eq.${this.user.id}` },
        () => this.sync())   // 收到通知後重新下載一次，最保險
      .subscribe();
  },

  setStatus(status) {
    this.status = status;
    if (typeof App !== 'undefined' && App.renderSyncStatus) App.renderSyncStatus();
  },
};

// 把 Supabase 的英文錯誤訊息換成中文
function authErrorText(error) {
  const msg = String(error.message || '');
  if (/invalid login credentials/i.test(msg)) return 'Email 或密碼不正確。';
  if (/already registered|already been registered/i.test(msg)) return '這個 Email 已經註冊過了，請直接登入。';
  if (/password should be at least/i.test(msg)) return '密碼至少要 6 個字元。';
  if (/email not confirmed/i.test(msg)) return '還沒完成 Email 確認，請先到信箱點確認連結。';
  if (/signups not allowed|signup is disabled/i.test(msg)) return '目前不開放註冊新帳號。';
  if (/invalid email|unable to validate email/i.test(msg)) return 'Email 格式不正確。';
  if (/failed to fetch|network/i.test(msg)) return '連不上雲端，請檢查網路。';
  return `發生錯誤：${msg}`;
}
