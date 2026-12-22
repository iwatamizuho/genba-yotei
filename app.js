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
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  let tab = innerWidth < 600 ? "day" : "grid", start = today(), day = today(), data = null, seq = 0;
  const bySort = (a, b) => a.sort - b.sort;
  const members = () => data.members.filter(m => m.active !== false).sort(bySort);
  const places = () => [...data.places].sort(bySort);
  const nextSort = l => Math.max(0, ...l.map(x => x.sort)) + 1;
  const val = (m, d) => data.entries.find(e => e.member_id === m && e.date === d)?.value || "";
  const paint = v => { const p = data.places.find(x => x.label === v); return p ? { background: p.bg, color: p.fg } : v ? { background: "#fff", color: "#000" } : {}; };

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
    const [a, b] = tab === "day" ? [day, day] : [start, add(start, DAYS - 1)];
    try {
      const d = await Store.load(a, b);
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
    $("tabs").replaceChildren(...[["day", "今日"], ["grid", "予定表"], ["notes", "連絡"], ["set", "設定"]].map(([k, t]) =>
      btn(t, () => { if (k === "day") day = today(); go(k); }, null, { "aria-current": k === tab ? "page" : null })));
    const w = main.querySelector(".gridwrap"), pos = w && [w.scrollLeft, w.scrollTop];
    main.replaceChildren(...{ day: dayView, grid: gridView, notes: notesView, set: setView }[tab]());
    const n = main.querySelector(".gridwrap"); if (n && pos) [n.scrollLeft, n.scrollTop] = pos;
  }

  // --- 予定表 ---
  function gridView() {
    const ds = Array.from({ length: DAYS }, (_, i) => add(start, i));
    const mv = s => { start = s; load(); };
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
    const cur = val(m.id, d);
    const until = h("select", {}, Array.from({ length: 31 }, (_, i) => h("option", { value: add(d, i) }, i ? `${mdw(add(d, i))}まで（${i + 1}日間）` : "この日だけ")));
    const skip = h("input", { type: "checkbox" }), free = h("input", { type: "text", maxlength: 20, placeholder: "例：神戸" });
    const put = async v => {
      const ds = []; for (let x = d; x <= until.value; x = add(x, 1)) if (!skip.checked || wd(x) % 6) ds.push(x);
      if (!ds.length) return toast("土日だけの期間です。入れる日がありません");
      close();
      let before;
      try { before = (await Store.load(d, until.value)).entries.filter(e => e.member_id === m.id && ds.includes(e.date)); }
      catch (e) { fail(e); return toast("保存できませんでした。電波を確認してください"); }
      const write = (value) => value ? Store.put("entries", ds.map(date => ({ member_id: m.id, date, value }))) : Store.del("entries", { member_id: [m.id], date: ds });
      const undo = () => save(async () => {
        const gone = ds.filter(x => !before.some(e => e.date === x));
        if (before.length) await Store.put("entries", before);
        if (gone.length) await Store.del("entries", { member_id: [m.id], date: gone });
      }, "元に戻しました");
      save(() => write(v), `${m.name} ${md(d)}${ds.length > 1 ? `から${ds.length}日分` : ""}を${v ? `「${v}」にしました` : "空にしました"}`, undo);
    };
    open(h("h2", {}, `${m.name}　${mdw(d)}`), field("いつまで", until), h("label", { class: "c" }, skip, "土日はとばす"),
      h("div", { class: "places" }, places().map(p => btn(p.label, () => put(p.label), p.label === cur ? "on" : null, { style: paint(p.label) }))),
      field("リストにない行き先", free),
      h("div", { class: "acts" }, btn("空にする", () => put(""), "danger"), btn("閉じる", close), btn("入力した行き先にする", () => { const v = free.value.trim(); v ? put(v) : free.focus(); }, "main")));
  }
  function editEvent(d) {
    const old = data.events.find(e => e.date === d)?.text || "", t = h("input", { type: "text", maxlength: 30, value: old, placeholder: "例：会議" });
    const w = v => v ? Store.put("events", [{ date: d, text: v }]) : Store.del("events", { date: [d] });
    open(h("h2", {}, `行事　${mdw(d)}`), field("内容（空にすると消えます）", t),
      h("div", { class: "acts" }, btn("閉じる", close), btn("保存", () => { const v = t.value.trim(); close(); save(() => w(v), "行事を保存しました", () => save(() => w(old), "元に戻しました")); }, "main")));
  }

  // --- 今日（行き先ごと） ---
  function dayView() {
    const mv = d => { day = d; load(); }, g = new Map();
    members().forEach(m => { const v = val(m.id, day); g.set(v, [...(g.get(v) || []), m]); });
    const order = places().map(p => p.label), rank = v => v === "" ? 1e4 : v === "×" ? 9e3 : order.includes(v) ? order.indexOf(v) : 5e3;
    const ev = data.events.find(e => e.date === day)?.text, ns = data.notes.filter(n => n.kind === "sched" && n.date === day);
    return [h("div", { class: "bar" }, btn("◀ 前日", () => mv(add(day, -1))), h("span", { class: "period" }, `${mdw(day)}${day === today() ? " 今日" : ""}`), btn("翌日 ▶", () => mv(add(day, 1)))),
      h("div", { class: "wrap" },
        (ev || ns.length) ? h("div", { class: "card" }, h("h2", {}, "この日の予定"), ev && h("div", { class: "row" }, ev), ns.map(n => h("div", { class: "row" }, h("span", { class: "t" }, n.text)))) : null,
        [...g].sort((a, b) => rank(a[0]) - rank(b[0])).map(([v, ms]) => h("section", { class: "card" },
          h("h3", { style: v ? paint(v) : { background: "#eceff3" } }, `${v === "×" ? "× 休み" : v || "未入力"}　${ms.length}件`),
          h("div", { class: "in" }, ms.map(m => btn(m.name, () => editEntry(m, day), "name"))))))];
  }

  // --- 連絡 ---
  function notesView() {
    const list = (kind, title) => {
      const l = data.notes.filter(n => n.kind === kind).sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.sort - b.sort);
      return h("section", { class: "card" }, h("h2", {}, title), l.map(n => h("div", { class: "row" }, n.date && h("span", { class: "dt" }, mdw(n.date)), h("span", { class: "t" }, n.text), btn("直す", () => editNote(kind, n)))),
        !l.length && h("div", { class: "row muted" }, "まだありません"), h("div", { class: "row" }, btn("＋ 追加", () => editNote(kind), "main")));
    };
    return [h("div", { class: "wrap" }, list("sched", "予定"), list("notice", "連絡事項"))];
  }
  function editNote(kind, n) {
    const dt = h("input", { type: "date", value: n?.date || today() }), t = h("input", { type: "text", maxlength: 200, value: n?.text || "" }), err = h("p", { class: "err", role: "alert" });
    open(h("h2", {}, `${kind === "sched" ? "予定" : "連絡事項"}を${n ? "直す" : "追加"}`), kind === "sched" && field("日付", dt), field("内容", t), err,
      h("div", { class: "acts" }, n && btn("削除", () => { close(); save(() => Store.del("notes", { id: [n.id] }), "削除しました", () => save(() => Store.put("notes", [n]), "元に戻しました")); }, "danger"), btn("閉じる", close),
        btn("保存", () => {
          const text = t.value.trim();
          if (!text || (kind === "sched" && !dt.value)) { err.textContent = "日付と内容を入れてください"; return; }
          close(); save(() => Store.put("notes", [{ id: n?.id || uid(), kind, date: kind === "sched" ? dt.value : null, text, sort: n?.sort ?? nextSort(data.notes) }]), "保存しました");
        }, "main")));
  }

  // --- 設定 ---
  function setView() {
    const hidden = data.members.filter(m => m.active === false);
    const swap = (l, i, j, t) => save(() => Store.put(t, [{ ...l[i], sort: l[j].sort }, { ...l[j], sort: l[i].sort }]));
    const ms = members(), ps = places();
    const ud = (l, i, t, n) => [btn("↑", () => swap(l, i, i - 1, t), null, { disabled: i === 0, "aria-label": `${n}を上へ` }), btn("↓", () => swap(l, i, i + 1, t), null, { disabled: i === l.length - 1, "aria-label": `${n}を下へ` })];
    return [h("div", { class: "wrap" },
      h("section", { class: "card" }, h("h2", {}, "名前"), ms.map((m, i) => h("div", { class: "row" }, h("span", { class: "t" }, m.name), ud(ms, i, "members", m.name), btn("直す", () => editMember(m)))), h("div", { class: "row" }, btn("＋ 人を追加", () => editMember(), "main"))),
      hidden.length ? h("section", { class: "card" }, h("h2", {}, "表に出していない人"), hidden.map(m => h("div", { class: "row" }, h("span", { class: "t" }, m.name), btn("表に戻す", () => save(() => Store.put("members", [{ ...m, active: true }]), "表に戻しました"))))) : null,
      h("section", { class: "card" }, h("h2", {}, "行き先"), ps.map((p, i) => h("div", { class: "row" }, h("span", { class: "t" }, h("span", { class: "name", style: { ...paint(p.label), padding: "6px 12px" } }, p.label), p.memo ? `　${p.memo}` : ""), ud(ps, i, "places", p.label), btn("直す", () => editPlace(p)))), h("div", { class: "row" }, btn("＋ 行き先を追加", () => editPlace(), "main"))),
      Store.mode === "cloud" && btn("この端末からログアウト", () => { Store.logout(); data = null; loginView(); }))];
  }
  function editMember(m) {
    const t = h("input", { type: "text", maxlength: 20, value: m?.name || "" }), err = h("p", { class: "err", role: "alert" });
    const put = (r, msg, undo) => { close(); save(() => Store.put("members", [r]), msg, undo); };
    open(h("h2", {}, m ? "名前を直す" : "人を追加"), field("名前", t), err, h("div", { class: "acts" },
      m && btn("表から外す", () => put({ ...m, active: false }, "表から外しました（予定は残っています）", () => save(() => Store.put("members", [m]), "元に戻しました")), "danger"), btn("閉じる", close),
      btn("保存", () => { const name = t.value.trim(); if (!name) { err.textContent = "名前を入れてください"; return; } put({ id: m?.id || uid(), name, sort: m?.sort ?? nextSort(data.members), active: true }, "保存しました"); }, "main")));
  }
  function editPlace(p) {
    const t = h("input", { type: "text", maxlength: 20, value: p?.label || "", disabled: !!p }), memo = h("input", { type: "text", maxlength: 60, value: p?.memo || "" }), c = h("input", { type: "color", value: p?.bg || "#D5E8D4" }), err = h("p", { class: "err", role: "alert" });
    open(h("h2", {}, p ? "行き先を直す" : "行き先を追加"), field("予定表での表示", t), field("正式名・メモ", memo), h("label", { class: "c" }, "色", c), err, h("div", { class: "acts" },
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

  const tick = () => { if (!document.hidden && !dlg.open && Store.signedIn() && data) load(); };
  setInterval(tick, 20000);
  document.addEventListener("visibilitychange", tick);
  Store.signedIn() ? load() : loginView();
})();
