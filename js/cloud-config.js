// ====== 雲端同步設定 ======
// 照「雲端同步設定教學.md」建立 Supabase 專案後，把專案網址和公開金鑰貼在下面兩個引號裡。
// 兩個都留空時，APP 只會把資料存在這台裝置的瀏覽器裡（跟以前一樣）。
//
// 這把「公開金鑰」本來就是設計給網頁使用的，放在網站裡沒關係；
// 真正保護資料的是資料庫的權限規則（每個人只能讀寫自己的資料）。
// 但「secret」或「service_role」開頭的金鑰絕對不能貼在這裡。

const CLOUD_CONFIG = {
  url: 'https://uzdocyepauwsuqfbwgrk.supabase.co',       // 專案網址，例如 'https://abcdefghijk.supabase.co'
  anonKey: 'sb_publishable_3NZOBbDKmUw7mZEiCdB8hA_PWubyjhu',   // 公開金鑰：sb_publishable_ 開頭，或舊版的 anon public（eyJ 開頭的長字串）
};
