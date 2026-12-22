(() => {
  const DAYS = 20, W = "日月火水木金土";
  const $ = id => document.getElementById(id), main = $("main"), dlg = $("dlg");
  // 画面部品を作る。文字は必ずテキストとして入れる（HTMLとして解釈させない）。
  function h(tag, p = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(p)) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "style") Object.assign(e.style, v);
      else if (k === "value") e.value = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat().filter(x => x != null && x !== false));
    return e;
  }
  const btn = (t, onclick, cls, more) => h("button", { type: "button", class: cls, onclick, ...more }, t);
  const field = (t, el) => h("label", { class: "f" }, t, el);

  // 日付は "2026-12-22" の文字で扱う
  const add = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const wd = s => new Date(s + "T00:00:00Z").getUTCDay();
  const md = s => `${+s.slice(5, 7)}/${+s.slice(8)}`;
  const mdw = s => `${md(s)}（${W[wd(s)]}）`;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const dayCls = s => [wd(s) === 6 && "sat", wd(s) === 0 && "sun", s === today() && "today"].filter(Boolean).join(" ") || null;
  const monthEnd = m => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n, 0)).toISOString().slice(0, 10); };
  const monthAdd = (m, k) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n - 1 + k, 1)).toISOString().slice(0, 7); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  let tab = innerWidth < 600 ? "day" : "grid", start = today(), day = today(), data = null, seq = 0, attMode = "daily", openMeet = null, month = today().slice(0, 7), openSite = null, sumAll = false, setMode = "set", logN = 100;
  const bySort = (a, b) => a.sort - b.sort;
  const members = () => data.members.filter(m => m.active !== false).sort(bySort);
  const places = () => [...data.places].sort(bySort);
  const nextSort = l => Math.max(0, ...l.map(x => x.sort)) + 1;
  const val = (m, d) => data.entries.find(e => e.member_id === m && e.date === d)?.value || "";
  const listed = v => data.places.some(p => p.label === v);
  // 「A・B」のように現場をつないだ行き先なら [A, B] を返す。リストに1つの名前として登録された「A・B」は、AもBもリストにあるときだけ分ける
  const pair = v => { const l = (v || "").split("・"); return l.length > 1 && new Set(l).size === l.length && l.every(x => x.trim()) && (!listed(v) || l.every(listed)) ? l : null; };
  // 行き先を現場ごとに分ける。2現場の日は、それぞれの現場に0.5ずつ数える
  const parts = v => pair(v) || [v], share = v => 1 / parts(v).length, num = x => String(Math.round(x * 10) / 10);
  const paint = v => { const p = data.places.find(x => x.label === v), two = pair(v); if (two?.length === 2) { const [a, b] = two.map(x => data.places.find(q => q.label === x)?.bg || "#fff"); return { background: `linear-gradient(90deg, ${a} 50%, ${b} 50%)`, color: "#000" }; } return p ? { background: p.bg, color: p.fg } : v ? { background: "#fff", color: "#000" } : {}; };

  function toast(msg, undo) {
    const t = $("toast"); clearTimeout(toast.t);
    t.replaceChildren(h("span", {}, msg), ...(undo ? [btn("元に戻す", () => { t.hidden = true; undo(); })] : []));
    t.hidden = false; toast.t = setTimeout(() => { t.hidden = true; }, 7000);
  }
  function fail(e) {
    if (e.login) { data = null; dlg.close(); return loginView(); }
    $("status").textContent = "⚠ 通信できません";
    return false;
  }
  async function load() {
    const my = ++seq;
    const [a, b] = tab === "day" || tab === "att" ? [day, day] : [start, add(start, DAYS - 1)];
    try {
      const sum = tab === "att" && attMode === "sum", m = sumAll ? "all" : month;
      const log = tab === "set" && setMode === "log" && Store.isAdmin();
      const [base, att, rep, logs, sites] = await Promise.all([Store.load(a, b), tab === "att" ? Store.loadAtt(day, add(today(), -60)) : {}, sum ? (m === "all" ? Store.loadReport("2000-01-01", "2999-12-31") : Store.loadReport(`${m}-01`, monthEnd(m))) : null, log ? Store.loadLogs(logN) : null, tab === "sites" ? Store.loadSites() : null]);
      const d = { ...base, ...att, ...(rep && { rep: { month: m, ...rep } }), log: logs, sites: sites?.rows, maps: sites?.maps };
      if (my !== seq) return;
      const changed = JSON.stringify(d) !== JSON.stringify(data);
      const err = $("status").textContent.startsWith("⚠");
      data = d;
      $("status").textContent = Store.mode === "local" ? "お試し：この端末だけに保存" : `${new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })} 更新`;
      if (changed || err || !main.childElementCount) render();
    } catch (e) { if (my === seq) { fail(e); if (!data && !e.login) main.replaceChildren(h("div", { class: "wrap" }, h("p", {}, "予定を読み込めませんでした。電波を確認してください。"), btn("もう一度読み込む", load, "main"))); } }
  }
  // 保存。成功したら true
  async function save(fn, msg, undo) {
    try { await fn(); } catch (e) { fail(e); toast(e.login ? "もう一度ログインしてください" : "保存できませんでした。電波を確認してください"); return false; }
    await load();
    if (msg) toast(msg, undo);
    return true;
  }
  function open(...kids) { dlg.replaceChildren(...kids); if (!dlg.open) dlg.showModal(); }
  const close = () => dlg.close();
  dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
  function go(t) { tab = t; main.replaceChildren(); load(); }
  function render() {
    $("tabs").replaceChildren(...[["grid", "予定表"], ["day", "今日"], ["att", "出欠"], ["notes", "連絡"], ["sites", "現場一覧"], ["set", "設定"]].map(([k, t]) =>
      btn(t, () => { if (k === "day" || k === "att") day = today(); go(k); }, null, { "aria-current": k === tab ? "page" : null })));
    const w = main.querySelector(".gridwrap"), pos = w && [w.scrollLeft, w.scrollTop], top = main.scrollTop;
    main.replaceChildren(...{ day: dayView, grid: gridView, att: attView, notes: notesView, sites: sitesView, set: setView }[tab]());
    const n = main.querySelector(".gridwrap"); if (n && pos) [n.scrollLeft, n.scrollTop] = pos;
    main.scrollTop = top;
  }

  // --- 予定表 ---
  function gridView() {
    const ds = Array.from({ length: DAYS }, (_, i) => add(start, i));
    // 期間を変えたら、表の横位置も先頭（最初の日）に戻す
    const mv = s => { start = s; const w = main.querySelector(".gridwrap"); if (w) w.scrollLeft = 0; load(); };
    const cell = (v, d, st, label, click) => h("td", { class: dayCls(d)?.replace("today", "") }, btn(v, click, v.length > 3 ? "long" : null, { style: st, "aria-label": `${label} ${mdw(d)} ${v || "空き"}` }));
    return [
      h("div", { class: "bar" }, btn("◀ 1週前", () => mv(add(start, -7))), btn("今日", () => mv(today())), btn("1週後 ▶", () => mv(add(start, 7))),
        h("input", { type: "date", value: start, "aria-label": "表示の開始日", class: "noph", onchange: e => e.target.value && mv(e.target.value) }),
        h("span", { class: "period" }, `${mdw(start)}～${mdw(ds[DAYS - 1])}`), btn("印刷", () => print(), "noph")),
      h("div", { class: "gridwrap" }, h("table", {},
        h("colgroup", {}, h("col", { class: "n" }), ds.map(() => h("col", { class: "d" }))),
        h("thead", {}, h("tr", {}, h("th", {}, "名前"), ds.map(d => h("th", { class: dayCls(d) }, md(d), h("small", {}, W[wd(d)]))))),
        h("tbody", {},
          h("tr", { class: "ev" }, h("th", {}, "行事"), ds.map(d => cell(data.events.find(e => e.date === d)?.text || "", d, {}, "行事", () => editEvent(d)))),
          members().map(m => h("tr", {}, h("th", {}, m.name), ds.map(d => { const v = val(m.id, d); return cell(v, d, paint(v), m.name, () => editEntry(m, d)); }))))))
    ];
  }
  function editEntry(m, d) {
    const cur = val(m.id, d), free = h("input", { type: "text", maxlength: 20, placeholder: "例：神戸" });
    const write = v => v ? Store.put("entries", [{ member_id: m.id, date: d, value: v }]) : Store.del("entries", { member_id: [m.id], date: [d] });
    const put = v => { close(); save(() => write(v), `${m.name} ${md(d)}を${v ? `「${v}」にしました` : "空にしました"}`, () => save(() => write(cur), "元に戻しました")); };
    const order = places().map(p => p.label), rank = v => order.includes(v) ? order.indexOf(v) : 999, box = h("div", {}), err = h("p", { class: "err", role: "alert" });
    let picked = [];
    // 押した順に関係なく同じ名前にそろえる
    const join = l => [...l].sort((x, y) => rank(x) - rank(y) || x.localeCompare(y, "ja")).join("・");
    // 押した現場と、入力欄の現場を合わせたもの
    const chosen = () => { const v = free.value.trim(); return v && !picked.includes(v) ? [...picked, v] : picked; };
    const ok = btn("決定", () => {
      const l = chosen();
      err.textContent = !l.length ? "行き先を押すか、入力してください" : l.length > 2 || (l.length === 2 && picked.length === 1 && l[1].includes("・")) ? "選べるのは2つまでです" : l.length === 2 && l.includes("休み") ? "「休み」は現場と一緒に選べません" : "";
      if (!err.textContent) put(l.length === 1 ? l[0] : join(l));
    }, "main decide");
    const label = () => { const l = chosen(); err.textContent = ""; ok.textContent = l.length && l.length < 3 ? `「${join(l)}」に決定` : "決定"; };
    const pick = v => {
      // 「休み」と現場は一緒に選べないので、あとから押したほうに切り替える
      picked = picked.filter(x => (x === "休み") === (v === "休み"));
      if (v === "休み") free.value = "";
      if (!picked.includes(v) && chosen().length > 1) { err.textContent = "選べるのは2つまでです。変えるときは、選んだものをもう一度押すと外れます"; return; }
      picked = picked.includes(v) ? picked.filter(x => x !== v) : [...picked, v];
      draw();
    };
    free.addEventListener("input", label);
    const draw = () => {
      box.replaceChildren(...places().map(p => { const on = picked.includes(p.label); return btn(p.label, () => pick(p.label), on ? "on" : null, { style: paint(p.label), "aria-pressed": String(on) }); }));
      label();
    };
    box.className = "places";
    draw();
    open(h("h2", {}, `${m.name}　${mdw(d)}`), cur && h("p", { class: "muted" }, `今の予定：${cur}`), h("p", { class: "how" }, "行き先を押して、下の「決定」を押す", h("br"), "2か所の日は、2つ押す"), box,
      field("リストにない行き先", free), err,
      ok, h("div", { class: "acts ends" }, btn("空にする", () => put(""), "danger"), btn("閉じる", close)));
  }
  function editEvent(d) {
    const old = data.events.find(e => e.date === d)?.text || "", t = h("input", { type: "text", maxlength: 30, value: old, placeholder: "例：会議" });
    const w = v => v ? Store.put("events", [{ date: d, text: v }]) : Store.del("events", { date: [d] });
    open(h("h2", {}, `行事　${mdw(d)}`), field("内容（空にすると消えます）", t),
      h("div", { class: "acts" }, btn("閉じる", close), btn("保存", () => { const v = t.value.trim(); close(); save(() => w(v), "行事を保存しました", () => save(() => w(old), "元に戻しました")); }, "main")));
  }

  // その日の行き先ごとに人をまとめる。2現場の人は両方の現場に入れる。現場 → 休み → 予定なし の順
  function groups(d, sites = []) {
    const g = new Map(), order = places().map(p => p.label);
    members().forEach(m => parts(val(m.id, d)).forEach(v => g.set(v, [...(g.get(v) || []), m])));
    sites.forEach(v => g.has(v) || g.set(v, []));
    const rank = v => v === "" ? 1e4 : v === "休み" ? 9e3 : order.includes(v) ? order.indexOf(v) : 5e3;
    return [...g].sort((a, b) => rank(a[0]) - rank(b[0]));
  }

  // --- 今日（行き先ごと） ---
  function dayView() {
    const mv = d => { day = d; load(); };
    const ev = data.events.find(e => e.date === day)?.text, ns = data.notes.filter(n => n.kind === "sched" && n.date === day);
    return [h("div", { class: "bar" }, btn("◀ 前日", () => mv(add(day, -1))), h("span", { class: "period" }, `${mdw(day)}${day === today() ? " 今日" : ""}`), btn("翌日 ▶", () => mv(add(day, 1)))),
      h("div", { class: "wrap" },
        (ev || ns.length) ? h("div", { class: "card" }, h("h2", {}, "この日の予定"), ev && h("div", { class: "row" }, ev), ns.map(n => h("div", { class: "row" }, h("span", { class: "t" }, n.text)))) : null,
        groups(day).map(([v, ms]) => h("section", { class: "card" },
          h("h3", { style: v ? paint(v) : { background: "#eceff3" } }, `${v || "予定なし"}　${num(ms.reduce((t, m) => t + share(val(m.id, day)), 0))}人`),
          h("div", { class: "in" }, ms.map(m => btn(share(val(m.id, day)) < 1 ? `${m.name}（${num(share(val(m.id, day)))}）` : m.name, () => editEntry(m, day), "name"))))))];
  }

  // --- 出欠 ---
  const COLOR = { 出勤: "ok", 出席: "ok", 休み: "ng", 欠席: "ng", 遅刻: "mid", 早退: "mid" };
  // 選択ボタン。選んであるものをもう一度押すと未入力に戻る。
  const picks = (name, opts, cur, set) => h("div", { class: "picks", role: "group", "aria-label": name }, opts.map(o =>
    btn(o, () => set(o === cur ? "" : o), o === cur ? COLOR[o] : null, { "aria-pressed": String(o === cur), "aria-label": `${name} ${o}` })));
  // l は [出欠, 数え方（1か0.5）] の並び
  const tally = (opts, l) => {
    const n = o => num(l.reduce((t, [v, w]) => t + (v === o ? w : 0), 0));
    return h("div", { class: "row tally" }, [...opts.map(o => [o, n(o)]), ["未入力", n("")]].map(([t, c]) => h("span", {}, `${t} `, h("b", {}, c))));
  };
  function attView() {
    const sw = (k, t) => btn(t, () => { attMode = k; render(); if (k === "sum") load(); }, k === attMode ? "main" : null, { "aria-pressed": String(k === attMode) });
    return [h("div", { class: "bar" }, sw("daily", "毎日の出勤"), sw("sum", "現場ごとの集計"), sw("meet", "行事の参加")), ...{ daily: dailyView, meet: meetView, sum: sumView }[attMode]()];
  }
  function dailyView() {
    const OPT = ["出勤", "休み", "遅刻", "早退"], mv = d => { day = d; load(); }, on = day;
    const get = m => data.attendance.find(r => r.member_id === m.id)?.status || "";
    const set = (m, v) => {
      const old = get(m), w = x => x ? Store.put("attendance", [{ member_id: m.id, date: on, status: x }]) : Store.del("attendance", { member_id: [m.id], date: [on] });
      save(() => w(v), `${m.name} ${md(on)}を${v ? `「${v}」にしました` : "未入力に戻しました"}`, () => save(() => w(old), "元に戻しました"));
    };
    // 「その他」に入れた人は、二重に数えないよう現場の一覧から外す
    const ex = [...data.extras].sort((a, b) => a.name.localeCompare(b.name, "ja")), moved = m => ex.some(e => e.name === m.name);
    const gs = groups(day, ex.flatMap(e => parts(e.place)).filter(Boolean)).map(([v, ms]) => [v, ms.filter(m => !moved(m)), v ? ex.filter(e => parts(e.place).includes(v)) : []]).filter(([, ms, xs]) => ms.length + xs.length), here = members().filter(m => !moved(m));
    const w = m => share(val(m.id, day)), size = (ms, xs) => num([...ms.map(w), ...xs.map(e => share(e.place))].reduce((a, b) => a + b, 0));
    // 2現場の人には、もう1つの現場を書いておく（出欠は1日に1つなので、どちらで押しても両方に出る）
    const also = (place, v) => { const l = parts(place).filter(x => x !== v); return l.length > 0 && v && h("span", { class: "muted" }, `　${l.join("・")}も（${num(share(place))}ずつ）`); };
    const setEx = (e, v) => save(() => Store.put("extras", [{ ...e, status: v }]), `${e.name} ${md(on)}を${v ? `「${v}」にしました` : "未入力に戻しました"}`, () => save(() => Store.put("extras", [e]), "元に戻しました"));
    const exRow = (e, v) => h("div", { class: "row att" }, h("span", { class: "t" }, h("b", {}, e.name), h("span", { class: "muted" }, "　その他"), also(e.place, v)), picks(e.name, OPT, e.status, v => setEx(e, v)), btn("修正", () => editExtra(e), null, { "aria-label": `${e.name}を修正` }));
    return [h("div", { class: "bar" }, btn("◀ 前日", () => mv(add(day, -1))), h("span", { class: "period" }, `${mdw(day)}${day === today() ? " 今日" : ""}`), btn("翌日 ▶", () => mv(add(day, 1)))),
      h("div", { class: "wrap" }, h("section", { class: "card" }, h("h2", {}, "全体"), tally(OPT, [...here.map(m => [get(m), 1]), ...ex.map(e => [e.status, 1])])),
        gs.map(([v, ms, xs]) => h("section", { class: "card" }, h("h3", { style: v ? paint(v) : { background: "#eceff3" } }, `${v || "予定なし"}　${size(ms, xs)}人`), tally(OPT, [...ms.map(m => [get(m), w(m)]), ...xs.map(e => [e.status, share(e.place)])]),
          ms.map(m => h("div", { class: `row att${w(m) === 1 ? " one" : ""}` }, h("span", { class: "t" }, h("b", {}, m.name), also(val(m.id, day), v)), picks(m.name, OPT, get(m), x => set(m, x)))), xs.map(e => exRow(e, v)),
          v && v !== "休み" && h("div", { class: "row" }, btn("＋ その他の人を入れる", () => editExtra(null, v), null, { "aria-label": `${v}にその他の人を入れる` })))),
        h("section", { class: "card" }, h("h3", { style: { background: "#eceff3" } }, "上にない現場・現場が未定の人"), ex.filter(e => !e.place).map(e => exRow(e, "")),
          h("div", { class: "row" }, btn("＋ 名前を入れる", () => editExtra(null, "")))))];
  }
  // 現場ごと・名前ごとに日数を数える。「その他」に入れた日は、元の予定ではなく入れた現場で数える。
  function report(r) {
    const zero = () => ({ plan: 0, 出勤: 0, 遅刻: 0, 早退: 0, 休み: 0, none: 0 });
    const t0 = today(), nm = new Map(data.members.map(m => [m.id, m.name])), sites = new Map(), all = zero();
    const at = (site, name) => {
      if (!sites.has(site)) sites.set(site, new Map());
      const g = sites.get(site);
      if (!g.has(name)) g.set(name, zero());
      return g.get(name);
    };
    const count = (site, name, k) => { parts(site).forEach(x => at(x, name)[k] += share(site)); all[k]++; };
    const key = (d, n) => `${d}|${n}`, moved = new Set(r.extras.map(e => key(e.date, e.name)));
    const st = new Map(r.attendance.map(x => [key(x.date, x.member_id), x.status]));
    r.entries.forEach(e => {
      const k = key(e.date, e.member_id), s = st.get(k), n = nm.get(e.member_id);
      st.delete(k);
      if (moved.has(key(e.date, n)) || (e.value === "休み" && (!s || s === "休み"))) return;
      const site = e.value === "休み" ? "休みの予定だった日" : e.value;
      if (e.value !== "休み") count(site, n, "plan");
      if (s) count(site, n, s); else if (e.date <= t0) count(site, n, "none");
    });
    // 予定が入っていない日につけた出欠
    st.forEach((s, k) => { const [d, id] = k.split("|"), n = nm.get(id); if (!moved.has(key(d, n))) count("予定なし", n, s); });
    r.extras.forEach(e => count(e.place || "現場未定", e.name, e.status || "none"));
    return { sites, all };
  }
  const came = c => c.出勤 + c.遅刻 + c.早退;
  function sumView() {
    const mv = k => { month = monthAdd(month, k); openSite = null; render(); load(); }, [y, n] = month.split("-").map(Number);
    const sw = (on, t) => btn(t, () => { sumAll = on; openSite = null; render(); load(); }, on === sumAll ? "main" : null, { "aria-pressed": String(on === sumAll) });
    const bar = h("div", {}, h("div", { class: "bar" }, sw(false, "月ごと"), sw(true, "全部の合計")),
      !sumAll && h("div", { class: "bar" }, btn("◀ 前の月", () => mv(-1)), h("span", { class: "period" }, `${y}年${n}月`), btn("次の月 ▶", () => mv(1))));
    if (data.rep?.month !== (sumAll ? "all" : month)) return [bar, h("div", { class: "wrap" }, h("p", { class: "muted" }, "集計しています…"))];
    const order = places().map(p => p.label), rank = v => order.includes(v) ? order.indexOf(v) : 999;
    const { sites, all } = report(data.rep), l = [...sites].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], "ja"));
    const total = g => [...g.values()].reduce((t, c) => { for (const k in c) t[k] = (t[k] || 0) + c[k]; return t; }, {});
    const line = c => h("div", { class: "row tally" }, [["出勤", c.出勤], ["休み", c.休み], ["遅刻", c.遅刻], ["早退", c.早退], ["未入力", c.none]].map(([t, v]) => h("span", {}, `${t} `, h("b", {}, num(v)))));
    const ds = [...data.rep.entries.filter(r => r.date <= today()), ...data.rep.attendance, ...data.rep.extras].map(r => r.date).sort();
    const ymd = d => `${+d.slice(0, 4)}/${md(d)}`, period = ds.length ? `${ymd(ds[0])}～${ymd(ds.at(-1))}` : "";
    return [bar, h("div", { class: "wrap" },
      !l.length && h("p", {}, sumAll ? "予定と出欠はまだありません。" : "この月の予定と出欠はまだありません。"),
      l.length > 0 && h("section", { class: "card" }, h("h2", {}, `全現場の合計　出た日数 ${num(came(all))}日`), sumAll && h("div", { class: "row muted" }, period), line(all)),
      l.map(([v, g]) => {
        const t = total(g), open = openSite === v;
        return h("section", { class: "card" }, h("h3", { style: order.includes(v) ? paint(v) : { background: "#eceff3" } }, `${v}　出た日数 ${num(came(t))}日`), line(t),
          h("div", { class: "row" }, btn(open ? "閉じる" : "名前ごとに見る", () => { openSite = open ? null : v; render(); }, null, { "aria-expanded": String(open) })),
          open && [...g].sort((a, b) => came(b[1]) - came(a[1]) || b[1].plan - a[1].plan).map(([name, c]) => h("div", { class: "row" }, h("b", { class: "t" }, name), h("span", {}, `出た日 ${num(came(c))}日`))));
      }),
      l.length > 0 && h("p", { class: "muted" }, "「出た日数」は、みんなの出た日を足した数です（2人が3日ずつ出たら6日）。遅刻と早退も入ります。", h("br"), "2か所の日は、それぞれの現場に0.5日ずつ数えます。", h("br"), "「未入力」は、今日までで出欠を押していない数です。"))];
  }
  function editExtra(e, site) {
    const on = e?.date || day, t = h("input", { type: "text", maxlength: 40, value: e?.name || "", list: "names", placeholder: "名前を入力", autocomplete: "off" }),
      pl = h("input", { type: "text", maxlength: 40, value: e ? e.place : site, list: "sites", placeholder: "例：現場の名前", autocomplete: "off" }), err = h("p", { class: "err", role: "alert" });
    open(h("h2", {}, `その他　${mdw(on)}`), field("名前", t), field("現場（決まっていなければ空でよい）", pl), h("datalist", { id: "names" }, members().map(m => h("option", { value: m.name }))),
      h("datalist", { id: "sites" }, places().filter(p => p.label !== "休み").map(p => h("option", { value: p.label }))), err,
      h("div", { class: "acts" }, e && btn("消す", () => { close(); save(() => Store.del("extras", { id: [e.id] }), `${e.name}を「その他」から消しました`, () => save(() => Store.put("extras", [e]), "元に戻しました")); }, "danger"), btn("閉じる", close),
        btn("保存", () => {
          const name = t.value.trim();
          if (!name) { err.textContent = "名前を入れてください"; return; }
          if (data.extras.some(x => x.name === name && x.id !== e?.id)) { err.textContent = "この日の「その他」に、同じ名前がもうあります。その人の「修正」から現場を変えられます"; return; }
          close(); save(() => Store.put("extras", [{ id: e?.id || uid(), date: on, name, place: pl.value.trim(), status: e ? e.status : "出勤" }]), e ? "保存しました" : `${name}を${pl.value.trim() || "現場未定"}に「出勤」で入れました`);
        }, "main")));
  }
  function meetView() {
    const OPT = ["出席", "欠席"], l = [...data.meetings].sort((a, b) => a.date.localeCompare(b.date)), t0 = today();
    const card = x => {
      const get = m => data.rsvps.find(r => r.meeting_id === x.id && r.member_id === m.id)?.answer || "", open = openMeet === x.id;
      const set = (m, v) => {
        const old = get(m), w = a => a ? Store.put("rsvps", [{ meeting_id: x.id, member_id: m.id, answer: a }]) : Store.del("rsvps", { meeting_id: [x.id], member_id: [m.id] });
        save(() => w(v), `${m.name}を${v ? `「${v}」にしました` : "未入力に戻しました"}`, () => save(() => w(old), "元に戻しました"));
      };
      return h("section", { class: "card" }, h("h2", {}, `${mdw(x.date)}　${x.title}`), x.memo && h("div", { class: "row" }, h("span", { class: "t" }, x.memo)), tally(OPT, members().map(m => [get(m), 1])),
        h("div", { class: "row" }, btn(open ? "閉じる" : "返事を見る・入れる", () => { openMeet = open ? null : x.id; render(); }, open ? null : "main", { "aria-expanded": String(open) }), btn("行事を修正", () => editMeet(x))),
        open && members().map(m => h("div", { class: "row att one" }, h("b", { class: "t" }, m.name), picks(m.name, OPT, get(m), v => set(m, v)))));
    };
    const next = l.filter(x => x.date >= t0), past = l.filter(x => x.date < t0).reverse();
    return [h("div", { class: "wrap" }, h("p", {}, btn("＋ 行事を追加", () => editMeet(), "main")), next.map(card),
      !next.length && h("p", { class: "muted" }, "これからの行事はまだありません。「＋ 行事を追加」から登録してください。"),
      past.length > 0 && h("h2", {}, "終わった行事（60日以内）"), past.map(card))];
  }
  function editMeet(x) {
    const t = h("input", { type: "text", maxlength: 60, value: x?.title || "", placeholder: "例：1月会議" }), dt = h("input", { type: "date", value: x?.date || today() }),
      memo = h("input", { type: "text", maxlength: 200, value: x?.memo || "", placeholder: "例：18:00 事務所" }), err = h("p", { class: "err", role: "alert" });
    const ask = () => open(h("h2", {}, "行事を削除しますか？"), h("p", {}, `「${x.title}」と、入っている返事がすべて消えます。元に戻せません。`),
      h("div", { class: "acts" }, btn("やめる", close), btn("削除する", () => { close(); save(() => Store.del("meetings", { id: [x.id] }), "行事を削除しました"); }, "danger")));
    open(h("h2", {}, x ? "行事を修正" : "行事を追加"), field("行事の名前", t), field("日付", dt), field("時間・場所など（なくてもよい）", memo), err,
      h("div", { class: "acts" }, x && btn("削除", ask, "danger"), btn("閉じる", close), btn("保存", () => {
        const title = t.value.trim();
        if (!title || !dt.value) { err.textContent = "行事の名前と日付を入れてください"; return; }
        const id = x?.id || uid(); if (!x) openMeet = id;
        close(); save(() => Store.put("meetings", [{ id, title, date: dt.value, memo: memo.value.trim() }]), "保存しました");
      }, "main")));
  }

  // --- 連絡 ---
  function notesView() {
    const list = (kind, title) => {
      const l = data.notes.filter(n => n.kind === kind).sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.sort - b.sort);
      return h("section", { class: "card" }, h("h2", {}, title), l.map(n => h("div", { class: "row" }, n.date && h("span", { class: "dt" }, mdw(n.date)), h("span", { class: "t" }, n.text), btn("修正", () => editNote(kind, n)))),
        !l.length && h("div", { class: "row muted" }, "まだありません"), h("div", { class: "row" }, btn("＋ 追加", () => editNote(kind), "main")));
    };
    return [h("div", { class: "wrap" }, list("sched", "予定"), list("notice", "連絡事項"))];
  }
  function editNote(kind, n) {
    const dt = h("input", { type: "date", value: n?.date || today() }), t = h("input", { type: "text", maxlength: 200, value: n?.text || "" }), err = h("p", { class: "err", role: "alert" });
    open(h("h2", {}, `${kind === "sched" ? "予定" : "連絡事項"}を${n ? "修正" : "追加"}`), kind === "sched" && field("日付", dt), field("内容", t), err,
      h("div", { class: "acts" }, n && btn("削除", () => { close(); save(() => Store.del("notes", { id: [n.id] }), "削除しました", () => save(() => Store.put("notes", [n]), "元に戻しました")); }, "danger"), btn("閉じる", close),
        btn("保存", () => {
          const text = t.value.trim();
          if (!text || (kind === "sched" && !dt.value)) { err.textContent = "日付と内容を入れてください"; return; }
          close(); save(() => Store.put("notes", [{ id: n?.id || uid(), kind, date: kind === "sched" ? dt.value : null, text, sort: n?.sort ?? nextSort(data.notes) }]), "保存しました");
        }, "main")));
  }

  // --- 設定 ---
  // --- 現場一覧（住所・地図・担当者） ---
  function sitesView() {
    if (!data.sites) return [h("div", { class: "wrap" }, h("p", { class: "muted" }, "読み込んでいます…"))];
    const order = places().map(p => p.label), rank = v => order.includes(v) ? order.indexOf(v) : 999;
    const l = [...data.sites].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "ja")), rest = order.filter(v => v !== "休み" && !pair(v) && !l.some(s => s.name === v));
    const link = (t, href, more) => h("a", { class: "btn", href, ...more }, t), out = { target: "_blank", rel: "noopener noreferrer" };
    const line = (t, v, act) => (v || act) && h("div", { class: "row" }, h("span", { class: "muted lb" }, t), h("span", { class: "t pre" }, v), act);
    return [h("div", { class: "wrap" },
      l.map(s => {
        const map = s.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address)}` : "", tel = s.phone.normalize("NFKC").replace(/[^\d+]/g, "");
        return h("section", { class: "card" }, h("h3", { style: order.includes(s.name) ? paint(s.name) : { background: "#eceff3" } }, s.name),
          line("住所", s.address, map && link("地図を開く", map, out)), line("案内図", s.map_name, s.map_path && (data.maps[s.map_path] ? link("案内図を開く", data.maps[s.map_path], out) : h("span", { class: "muted" }, "開けません"))), line("担当者", s.contact), line("電話", s.phone, tel && link("電話する", `tel:${tel}`)), line("メモ", s.memo),
          h("div", { class: "row" }, btn("修正", () => editSite(s), null, { "aria-label": `${s.name}を修正` })));
      }),
      rest.length > 0 && h("section", { class: "card" }, h("h2", {}, "まだ入れていない現場"), h("div", { class: "row muted" }, "押すと、住所や担当者を入れられます"), h("div", { class: "in" }, rest.map(v => btn(v, () => editSite(null, v), "name", { style: paint(v) })))),
      btn("＋ ほかの現場を追加", () => editSite(null, ""), "main"))];
  }
  function editSite(s, name) {
    const inp = (k, max, ph, type = "text") => h("input", { type, maxlength: max, value: s?.[k] || "", placeholder: ph, autocomplete: "off" });
    const n = inp("name", 40, "例：神戸"), ad = inp("address", 200, "例：大阪市〇〇区〇〇1-2-3"), ct = inp("contact", 100, "例：〇〇設備　田中さん"), ph = inp("phone", 40, "例：06-0000-0000", "tel");
    const file = h("input", { type: "file", accept: "application/pdf,.pdf" }), now = h("div", {});
    let kept = s?.map_path ? { map_path: s.map_path, map_name: s.map_name } : { map_path: "", map_name: "" };
    const showNow = () => now.replaceChildren(...(kept.map_path ? [h("div", { class: "now" }, h("span", { class: "t" }, `今の案内図：${kept.map_name}`), btn("外す", () => { kept = { map_path: "", map_name: "" }; showNow(); }, "danger"))] : []));
    showNow();
    const memo = h("textarea", { maxlength: 2000, rows: 3, placeholder: "例：入口は裏側、駐車場は2台まで" }), err = h("p", { class: "err", role: "alert" });
    if (!s) n.value = name;
    memo.value = s?.memo || "";
    const ok = btn("保存", async () => {
      const f = file.files[0], r = { id: s?.id || uid(), name: n.value.trim(), address: ad.value.trim(), contact: ct.value.trim(), phone: ph.value.trim(), memo: memo.value.trim(), ...kept };
      err.textContent = !r.name ? "現場名を入れてください" : data.sites.some(x => x.name === r.name && x.id !== r.id) ? "同じ名前の現場がもうあります" : f && f.size > 10485760 ? "PDFが大きすぎます。10MBまでにしてください" : "";
      if (err.textContent) return;
      if (f) {
        // 送り終わるまで画面を閉じない（失敗しても入力が消えないように）
        ok.disabled = true; ok.textContent = "PDFを送っています…";
        try {
          if (await f.slice(0, 5).text() !== "%PDF-") throw Object.assign(new Error("pdf"), { pdf: true });
          r.map_path = `${uid()}.pdf`; r.map_name = f.name.slice(0, 200);
          await Store.upload(r.map_path, f);
        } catch (e) {
          ok.disabled = false; ok.textContent = "保存";
          if (e.login) return fail(e);
          err.textContent = e.pdf ? "PDFのファイルを選んでください" : "PDFを送れませんでした。電波を確認して、もう一度押してください";
          return;
        }
        if (!dlg.open) return;
      }
      close(); save(() => Store.put("sites", [r]), `${r.name}を保存しました`, s && (() => save(() => Store.put("sites", [s]), "元に戻しました")));
    }, "main");
    open(h("h2", {}, s ? "現場を修正" : "現場を追加"), field("現場名", n), field("住所（入れると地図が開けます）", ad), field("担当者", ct), field("電話", ph), field("メモ（何でも貼り付けられます）", memo), field("現場案内図（PDF、10MBまで）", file), now, err,
      h("div", { class: "acts" }, s && btn("削除", () => { close(); save(() => Store.del("sites", { id: [s.id] }), `${s.name}を現場一覧から消しました`, () => save(() => Store.put("sites", [s]), "元に戻しました")); }, "danger"), btn("閉じる", close),
        ok));
  }

  // --- 編集の記録 ---
  // 1件の変更を [何を, どう変えたか] の言葉にする
  function describe({ tbl, before: b, after: a }, meetings) {
    const r = a || b, who = data.members.find(m => m.id === r.member_id)?.name || "？", to = (f, none) => `${b && f(b) || none} → ${a && f(a) || none}`;
    const order = b && a && b.sort !== a.sort, title = id => meetings.find(m => m.id === id)?.title || "消した行事";
    switch (tbl) {
      case "entries": return [`${who}　${md(r.date)}の予定`, to(x => x.value, "空き")];
      case "attendance": return [`${who}　${md(r.date)}の出欠`, to(x => x.status, "未入力")];
      case "extras": return [`${r.name}　${md(r.date)}の出欠（その他）`, to(x => `${x.name !== r.name ? `${x.name} ` : ""}${x.place || "現場未定"} ${x.status || "未入力"}`, "なし")];
      case "events": return [`${md(r.date)}の行事`, to(x => x.text, "空き")];
      case "notes": return [r.kind === "sched" ? "連絡の「予定」" : "連絡事項", to(x => `${x.date ? `${md(x.date)} ` : ""}${x.text}`, "なし")];
      case "meetings": return ["行事の参加", to(x => `${md(x.date)} ${x.title}${x.memo ? `（${x.memo}）` : ""}`, "なし")];
      case "rsvps": return [`${who}　「${title(r.meeting_id)}」への返事`, to(x => x.answer, "未入力")];
      case "members": return [`名前「${r.name}」`, !b ? "追加" : !a ? "削除" : b.name !== a.name ? `${b.name} → ${a.name}` : b.active !== a.active ? (a.active ? "表に戻した" : "表から外した") : order ? "並び順を変えた" : "変更"];
      case "sites": {
        const F = { name: "現場名", address: "住所", map_url: "地図", map_name: "案内図", contact: "担当者", phone: "電話", memo: "メモ" }, ch = b && a ? Object.keys(F).filter(k => a[k] !== b[k]) : [];
        return [`現場一覧「${r.name}」`, !b ? "追加" : !a ? "削除" : ch.map(k => k === "map_url" || k === "map_name" || k === "memo" ? `${F[k]}を変えた` : `${F[k]}：${b[k] || "空き"} → ${a[k] || "空き"}`).join("、")];
      }
      case "places": return [`行き先「${r.label}」`, !b ? "追加" : !a ? "リストから外した" : order ? "並び順を変えた" : "色・メモを変えた"];
      default: return [tbl, "変更"];
    }
  }
  function logView() {
    if (!data.log) return h("p", { class: "muted" }, "読み込んでいます…");
    const { rows, meetings } = data.log, days = new Map();
    rows.forEach(r => { const t = new Date(r.at), d = t.toLocaleDateString("sv-SE"); days.set(d, [...(days.get(d) || []), [t.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }), ...describe(r, meetings)]]); });
    return [!rows.length && h("p", {}, "まだ記録はありません。これから変えたものが、ここに出ます。"),
      ...[...days].map(([d, l]) => h("section", { class: "card" }, h("h2", {}, mdw(d)), l.map(([t, what, how]) => h("div", { class: "row log" }, h("span", { class: "muted" }, t), h("span", { class: "t" }, h("b", {}, what), h("br"), how))))),
      rows.length >= logN && btn("もっと前を見る", () => { logN += 200; load(); })];
  }
  // 管理者でない端末の「設定」。管理者の合言葉を入れると中身が出る
  function lockView() {
    const pw = h("input", { type: "password", autocomplete: "current-password", required: true }), err = h("p", { class: "err", role: "alert" });
    return [h("form", { class: "wrap", onsubmit: async e => {
      e.preventDefault(); err.textContent = "";
      try { await Store.loginAdmin(pw.value); main.replaceChildren(); load(); }
      catch (x) { err.textContent = x.status === 400 ? "管理者の合言葉が違います" : x.status === 429 ? "回数が多すぎます。少し待ってください" : "つながりませんでした。電波を確認してください"; }
    } }, h("h2", {}, "設定は管理者だけが使えます"), field("管理者の合言葉", pw), err, h("button", { class: "main" }, "開く")),
      h("div", { class: "wrap" }, btn("この端末からログアウト", () => { Store.logout(); data = null; loginView(); }))];
  }
  function setView() {
    if (!Store.isAdmin()) return lockView();
    const sw = (k, t) => btn(t, () => { setMode = k; logN = 100; main.replaceChildren(); load(); }, k === setMode ? "main" : null, { "aria-pressed": String(k === setMode) });
    const bar = h("div", { class: "bar" }, sw("set", "名前・行き先"), sw("log", "編集の記録"));
    if (setMode === "log") return [bar, h("div", { class: "wrap" }, logView())];
    const hidden = data.members.filter(m => m.active === false);
    const swap = (l, i, j, t) => save(() => Store.put(t, [{ ...l[i], sort: l[j].sort }, { ...l[j], sort: l[i].sort }]), `${l[i].name || l[i].label}を${j < i ? "上" : "下"}へ動かしました`, () => save(() => Store.put(t, [l[i], l[j]]), "元に戻しました"));
    const ms = members(), ps = places();
    const ud = (l, i, t, n) => [btn("↑", () => swap(l, i, i - 1, t), null, { disabled: i === 0, "aria-label": `${n}を上へ` }), btn("↓", () => swap(l, i, i + 1, t), null, { disabled: i === l.length - 1, "aria-label": `${n}を下へ` })];
    return [bar, h("div", { class: "wrap" },
      h("section", { class: "card" }, h("h2", {}, "名前"), ms.map((m, i) => h("div", { class: "row" }, h("span", { class: "t" }, m.name), ud(ms, i, "members", m.name), btn("修正", () => editMember(m)))), h("div", { class: "row" }, btn("＋ 人を追加", () => editMember(), "main"))),
      hidden.length ? h("section", { class: "card" }, h("h2", {}, "表に出していない人"), hidden.map(m => h("div", { class: "row" }, h("span", { class: "t" }, m.name), btn("表に戻す", () => save(() => Store.put("members", [{ ...m, active: true }]), "表に戻しました"))))) : null,
      h("section", { class: "card" }, h("h2", {}, "行き先"), ps.map((p, i) => h("div", { class: "row" }, h("span", { class: "t" }, h("span", { class: "name", style: { ...paint(p.label), padding: "6px 12px" } }, p.label), p.memo ? `　${p.memo}` : ""), ud(ps, i, "places", p.label), btn("修正", () => editPlace(p)))), h("div", { class: "row" }, btn("＋ 行き先を追加", () => editPlace(), "main"))),
      Store.mode === "cloud" && btn("この端末からログアウト", () => { Store.logout(); data = null; loginView(); }))];
  }
  function editMember(m) {
    const t = h("input", { type: "text", maxlength: 20, value: m?.name || "" }), err = h("p", { class: "err", role: "alert" });
    const put = (r, msg, undo) => { close(); save(() => Store.put("members", [r]), msg, undo); };
    open(h("h2", {}, m ? "名前を修正" : "人を追加"), field("名前", t), err, h("div", { class: "acts" },
      m && btn("表から外す", () => put({ ...m, active: false }, "表から外しました（予定は残っています）", () => save(() => Store.put("members", [m]), "元に戻しました")), "danger"), btn("閉じる", close),
      btn("保存", () => { const name = t.value.trim(); if (!name) { err.textContent = "名前を入れてください"; return; } put({ id: m?.id || uid(), name, sort: m?.sort ?? nextSort(data.members), active: true }, "保存しました"); }, "main")));
  }
  function editPlace(p) {
    const t = h("input", { type: "text", maxlength: 20, value: p?.label || "", disabled: !!p }), memo = h("input", { type: "text", maxlength: 60, value: p?.memo || "" }), c = h("input", { type: "color", value: p?.bg || "#D5E8D4" }), err = h("p", { class: "err", role: "alert" });
    open(h("h2", {}, p ? "行き先を修正" : "行き先を追加"), field("予定表での表示", t), field("正式名・メモ", memo), h("label", { class: "c" }, "色", c), err, h("div", { class: "acts" },
      p && btn("リストから外す", () => { close(); save(() => Store.del("places", { label: [p.label] }), "リストから外しました（入力済みの予定は残っています）", () => save(() => Store.put("places", [p]), "元に戻しました")); }, "danger"), btn("閉じる", close),
      btn("保存", () => {
        const label = t.value.trim();
        if (!label) { err.textContent = "表示する文字を入れてください"; return; }
        if (!p && data.places.some(x => x.label === label)) { err.textContent = "同じ行き先がすでにあります"; return; }
        const n = parseInt(c.value.slice(1), 16), dark = ((n >> 16) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000 < 140;
        close(); save(() => Store.put("places", [{ label, memo: memo.value.trim(), bg: c.value, fg: dark ? "#ffffff" : p && p.fg !== "#ffffff" ? p.fg : "#000000", sort: p?.sort ?? nextSort(data.places) }]), "保存しました");
      }, "main")));
  }

  // --- ログイン ---
  function loginView() {
    seq++; $("tabs").replaceChildren(); $("status").textContent = "";
    const pw = h("input", { type: "password", autocomplete: "current-password", required: true }), err = h("p", { class: "err", role: "alert" });
    main.replaceChildren(h("form", { class: "wrap", onsubmit: async e => {
      e.preventDefault(); err.textContent = "";
      try { await Store.login(pw.value); main.replaceChildren(); load(); }
      catch (x) { err.textContent = x.status === 400 ? "合言葉が違います" : x.status === 429 ? "回数が多すぎます。少し待ってください" : "つながりませんでした。電波を確認してください"; }
    } }, h("h2", {}, "合言葉を入れてください"), field("会社の合言葉", pw), err, h("button", { class: "main" }, "開く")));
  }

  // 集計は件数が多いので自動更新せず、開いたときに読み込む。管理者の合言葉の入力中も、消えないよう更新しない
  const tick = () => { if (!(tab === "att" && attMode === "sum") && !(tab === "set" && !Store.isAdmin()) && !document.hidden && !dlg.open && Store.signedIn() && data) load(); };
  setInterval(tick, 20000);
  document.addEventListener("visibilitychange", tick);
  Store.signedIn() ? load() : loginView();
})();
