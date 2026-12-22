// データの読み書き。お試し（端末内）とクラウド（共有）を同じ形で扱う。
(() => {
  const cfg = window.YOTEI_CONFIG || {};
  const PK = { members: ["id"], places: ["label"], entries: ["member_id", "date"], events: ["date"], notes: ["id"],
    attendance: ["member_id", "date"], meetings: ["id"], rsvps: ["meeting_id", "member_id"], extras: ["id"], sites: ["id"] };
  const inRange = (r, a, b) => r.date >= a && r.date <= b;

  // --- お試しモード ---
  const LS = "yotei-demo-v1";
  const local = {
    mode: "local",
    signedIn: () => true,
    isAdmin: () => true,
    read() {
      const s = localStorage.getItem(LS);
      return { ...Object.fromEntries(Object.keys(PK).map(t => [t, []])), ...(s ? JSON.parse(s) : structuredClone(window.YOTEI_SEED || {})) };
    },
    async load(a, b) {
      const d = this.read();
      return { ...d, entries: d.entries.filter(r => inRange(r, a, b)), events: d.events.filter(r => inRange(r, a, b)) };
    },
    // 出欠：その日の出勤と、since 以降の行事・返事
    async loadAtt(day, since) {
      const d = this.read(), meetings = d.meetings.filter(m => m.date >= since);
      return { attendance: d.attendance.filter(r => r.date === day), extras: d.extras.filter(r => r.date === day), meetings, rsvps: d.rsvps.filter(r => meetings.some(m => m.id === r.meeting_id)) };
    },
    async loadReport(a, b) {
      const d = this.read();
      return Object.fromEntries(["entries", "attendance", "extras"].map(t => [t, d[t].filter(r => inRange(r, a, b))]));
    },
    async loadSites() { const d = this.read(); return { rows: d.sites, maps: d.files || {} }; },
    async upload(path, file) {
      const url = await new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ng; r.readAsDataURL(file); }), d = this.read();
      (d.files ||= {})[path] = url;
      localStorage.setItem(LS, JSON.stringify(d));
    },
    // 編集の記録（新しい順）
    async loadLogs(n) {
      const d = this.read();
      return { rows: (d.logs || []).slice(-n).reverse(), meetings: d.meetings };
    },
    log(d, t, before, after) {
      if (JSON.stringify(before) !== JSON.stringify(after)) (d.logs ||= []).push({ id: d.logs.length + 1, at: new Date().toISOString(), tbl: t, before: before || null, after: after || null });
    },
    async put(t, rows) {
      const d = this.read(), key = r => JSON.stringify(PK[t].map(k => r[k]));
      const m = new Map(d[t].map(r => [key(r), r]));
      rows.forEach(r => { const old = m.get(key(r)), now = { ...old, ...r }; this.log(d, t, old, now); m.set(key(r), now); });
      d[t] = [...m.values()];
      localStorage.setItem(LS, JSON.stringify(d));
    },
    // where: {列名: [値, ...]}
    async del(t, where) {
      const d = this.read();
      const hit = r => Object.entries(where).every(([k, v]) => v.includes(r[k]));
      d[t].filter(hit).forEach(r => this.log(d, t, r, null));
      d[t] = d[t].filter(r => !hit(r));
      localStorage.setItem(LS, JSON.stringify(d));
    }
  };

  // --- 共有モード（Supabase） ---
  const SK = "yotei-session";
  let ses = null, refreshing = null;
  try { ses = JSON.parse(localStorage.getItem(SK)); } catch { /* 壊れていたら未ログイン扱い */ }
  const keep = s => { ses = s; s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK); };
  async function token(grant, body, admin) {
    const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=${grant}`, {
      method: "POST", headers: { apikey: cfg.key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { const e = new Error("auth"); e.status = r.status; throw e; }
    const j = await r.json();
    keep({ a: j.access_token, r: j.refresh_token, x: Date.now() + j.expires_in * 1000, admin });
  }
  function refresh() {
    return refreshing ||= token("refresh_token", { refresh_token: ses.r }, ses.admin)
      .catch(e => { if (e.status === 400 || e.status === 401 || e.status === 403) { keep(null); e.login = true; } throw e; })
      .finally(() => { refreshing = null; });
  }
  async function api(path, opt = {}, base = "rest/v1") {
    if (!ses) { const e = new Error("login"); e.login = true; throw e; }
    if (Date.now() > ses.x - 60000) await refresh();
    const r = await fetch(`${cfg.url}/${base}/${path}`, { ...opt, cache: "no-store",
      headers: { apikey: cfg.key, Authorization: `Bearer ${ses.a}`, "Content-Type": "application/json", ...opt.headers } });
    if (r.status === 401) { keep(null); const e = new Error("login"); e.login = true; throw e; }
    if (!r.ok) { const e = new Error(`保存先エラー ${r.status}`); e.status = r.status; throw e; }
    return r;
  }
  const BUCKET = "site-maps";
  let maps = { until: 0, url: {} };
  const cloud = {
    mode: "cloud",
    signedIn: () => !!ses,
    // 合言葉は、みんな用と管理者用のどちらでも入れる
    login: pw => token("password", { email: cfg.loginEmail, password: pw }, false).catch(e => { if (e.status === 400 && cfg.adminEmail) return cloud.loginAdmin(pw); throw e; }),
    loginAdmin: pw => token("password", { email: cfg.adminEmail, password: pw }, true),
    // 画面を出し分けるための目印。実際の制限はデータベース側でかけている。adminEmail が無いうちは全員が設定を使える
    isAdmin: () => !cfg.adminEmail || !!ses?.admin,
    logout: () => keep(null),
    async load(a, b) {
      const g = p => api(p).then(r => r.json()), rng = `date=gte.${a}&date=lte.${b}`;
      const [members, places, entries, events, notes] = await Promise.all([
        g("members?select=*"), g("places?select=*"), g(`entries?select=member_id,date,value&${rng}`), g(`events?select=date,text&${rng}`), g("notes?select=*")]);
      return { members, places, entries, events, notes };
    },
    async loadAtt(day, since) {
      const g = p => api(p).then(r => r.json());
      const [attendance, extras, meetings] = await Promise.all([g(`attendance?select=member_id,date,status&date=eq.${day}`), g(`extras?select=id,date,name,place,status&date=eq.${day}`), g(`meetings?select=id,title,date,memo&date=gte.${since}`)]);
      const rsvps = meetings.length ? await g(`rsvps?select=meeting_id,member_id,answer&meeting_id=in.(${meetings.map(m => encodeURIComponent(`"${m.id}"`)).join(",")})`) : [];
      return { attendance, extras, meetings, rsvps };
    },
    // 集計用。一度に1000件までしか返らないので、続きがある間くり返し取る
    async loadReport(a, b) {
      const all = async (t, order) => {
        const out = [];
        for (;;) {
          const l = await (await api(`${t}?select=*&date=gte.${a}&date=lte.${b}&order=${order}&limit=1000&offset=${out.length}`)).json();
          out.push(...l);
          if (l.length < 1000) return out;
        }
      };
      const [entries, attendance, extras] = await Promise.all([all("entries", "date,member_id"), all("attendance", "date,member_id"), all("extras", "id")]);
      return { entries, attendance, extras };
    },
    // 案内図のPDFは非公開なので、1時間だけ使える住所をまとめて作り、30分は使い回す
    async loadSites() {
      const rows = await (await api("sites?select=*")).json(), paths = rows.map(s => s.map_path).filter(Boolean);
      if (Date.now() > maps.until) maps = { until: Date.now() + 18e5, url: {} };
      const need = paths.filter(p => !maps.url[p]);
      if (need.length) {
        // 案内図だけ失敗しても、住所や電話は見られるようにする
        const l = await api(`object/sign/${BUCKET}`, { method: "POST", body: JSON.stringify({ expiresIn: 3600, paths: need }) }, "storage/v1").then(r => r.json()).catch(e => { if (e.login) throw e; return []; });
        l.forEach(x => { if (x.signedURL) maps.url[x.path] = `${cfg.url}/storage/v1${x.signedURL}`; });
      }
      return { rows, maps: { ...maps.url } };
    },
    upload: (path, file) => api(`object/${BUCKET}/${path}`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file }, "storage/v1"),
    // 編集の記録（新しい順）。書くのはデータベース側で、アプリは読むだけ
    async loadLogs(n) {
      const g = p => api(p).then(r => r.json());
      const [rows, meetings] = await Promise.all([g(`logs?select=*&order=id.desc&limit=${n}`), g("meetings?select=id,title")]);
      return { rows, meetings };
    },
    put: (t, rows) => api(`${t}?on_conflict=${PK[t].join(",")}`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) }),
    del(t, where) {
      const q = Object.entries(where).map(([k, v]) => `${k}=in.(${v.map(x => encodeURIComponent(`"${String(x).replace(/["\\]/g, "\\$&")}"`)).join(",")})`).join("&");
      return api(`${t}?${q}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    }
  };
  window.Store = cfg.url ? cloud : local;
})();
