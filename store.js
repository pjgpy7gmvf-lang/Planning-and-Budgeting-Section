// ที่เก็บข้อมูลของเว็บ: อ่านจาก data.json ส่วนการแก้ไขในหน้าจัดการเก็บเป็น "ฉบับร่าง" ในเบราว์เซอร์นี้
// จนกว่าผู้ดูแลจะดาวน์โหลด data.json ฉบับใหม่ไปอัปโหลดแทนไฟล์เดิม
{
  const KEY = 'budget-portal-draft';
  const copy = o => JSON.parse(JSON.stringify(o));
  // เรียงคีย์ก่อนเทียบ เพื่อให้ลำดับในไฟล์ไม่มีผล
  const stable = v => v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join() + '}' : JSON.stringify(v);
  const subs = [];
  let published = null, state = null, draft = false;

  const loading = (async () => {
    const r = await fetch('data.json', {cache: 'no-store'});
    if (!r.ok) throw new Error('data.json ' + r.status);
    published = await r.json();
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    draft = !!(saved && saved.site && saved.cats && saved.apps && stable(saved) !== stable(published));
    if (saved && !draft) try { localStorage.removeItem(KEY); } catch (e) {}
    state = draft ? saved : copy(published);
  })();

  const emit = () => { for (const f of subs) f(); dispatchEvent(new Event('draftchange')); };
  async function change(fn) {
    await loading;
    const next = copy(state);
    fn(next);
    const same = stable(next) === stable(published);
    if (same) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(next));
    state = next; draft = !same;
    emit();
  }
  const watch = (read, ok, fail) => loading.then(() => { const f = () => ok(read()); subs.push(f); f(); }, fail);
  const meta = {fromCache: false};
  const snap = (id, d) => ({id, exists: d !== undefined, data: () => d, metadata: meta});

  const db = {
    doc(path) {
      const [coll, id] = path.split('/');
      const isSite = coll === 'site';
      return {
        onSnapshot: (ok, fail) => watch(() => snap(id, isSite ? state.site : state[coll][id]), ok, fail),
        set: d => change(s => { if (isSite) s.site = d; else s[coll][id] = d; }),
        update: d => change(s => { Object.assign(s[coll][id], d); }),
        delete: () => change(s => { delete s[coll][id]; })
      };
    },
    collection: coll => ({
      onSnapshot: (ok, fail) => watch(() => ({docs: Object.entries(state[coll]).map(([id, d]) => snap(id, d)), metadata: meta}), ok, fail),
      add: d => change(s => { s[coll][Date.now().toString(36) + Math.random().toString(36).slice(2, 7)] = d; })
    })
  };

  // ย่อโลโก้เหลือไม่เกิน 256px แล้วฝังไว้ใน data.json
  async function shrinkLogo(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode().catch(() => { throw new Error('เปิดไฟล์รูปนี้ไม่ได้'); });
      const w = img.naturalWidth || 256, h = img.naturalHeight || 256, k = Math.min(1, 256 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    } finally { URL.revokeObjectURL(url); }
  }

  window.store = {
    db, shrinkLogo,
    hasDraft: () => draft,
    discard: () => { localStorage.removeItem(KEY); state = copy(published); draft = false; emit(); },
    download() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2) + '\n'], {type: 'application/json'}));
      a.download = 'data.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
}
