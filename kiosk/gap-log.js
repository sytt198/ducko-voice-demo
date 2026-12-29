/* Local review inbox. Only missed questions are passed in by the guide.
 * No audio, transcripts of other turns, account IDs or network calls. */
(function (root) {
  'use strict';
  const MAX = 500, LIFETIME = 30 * 86400000;
  const DB = 'ducko-kiosk-gaps-v1', STORE = 'misses';
  const statuses = new Set(['local_miss', 'offline', 'searching', 'web', 'no_result',
    'error', 'cancelled', 'sensitive', 'restricted', 'declined']);
  const mask = '[已隐去]';
  // Best-effort filters only. A human must review exports before circulating them.
  const risks = [
    /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,
    /(?:\+?\d[\s().-]*){6,}\d[Xx]?/g,
    /(?:[零〇一二三四五六七八九幺两][\s-]*){7,}/g,
    /(?:学号|工号|学生证号|微信号?|身份证号?|银行卡号?|手机号码?|电话号码?|护照号?|student\s*(?:id|no\.?|number)|wechat\s*id|passport\s*(?:id|number))\s*(?:是|为|is)?\s*[:=#-]?\s*[a-z0-9_.-]{4,}/gi,
    /(?:sk-|gh[pousr]_|github_pat_|AKIA|LTAI)[a-z0-9_.-]{6,}/gi,
    /(?:密钥|密码|验证码|令牌|api[\s_-]?key|access[\s_-]?(?:token|key)|authorization|password|bearer)\s*(?:是|为|is)?\s*[:=]?\s*[^\s,，。]{3,}/gi
  ];
  function clean(value) {
    return String(value ?? '')
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
      .replace(/[\u0000-\u001F\u007F\s]+/g, ' ').trim();
  }
  function sensitive(value) {
    const s = clean(value).normalize('NFKC');
    return risks.some(re => s.search(re) >= 0);
  }
  function redact(value) {
    const s = clean(value);
    return sensitive(s) ? risks.reduce((t, re) => t.replace(re, mask), s.normalize('NFKC')) : s;
  }
  function newId() {
    if (root.crypto.randomUUID) return root.crypto.randomUUID();
    const bytes = root.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
  }
  function link(source) {
    try {
      const url = new URL(source.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !url.hostname.includes('.') || /\.(?:local|localhost|internal|onion|test|invalid)$|^\d+\./i.test(url.hostname)) return null;
      url.hash = '';
      // Numeric MediaWiki page IDs are public reference IDs, not phone numbers.
      if (url.href.length > 2048 || (!/^\?curid=\d+$/.test(url.search) &&
          sensitive(decodeURIComponent(url.search)))) url.search = '';
      if (url.href.length > 2048 || /@|(?:sk-|gh[pousr]_|github_pat_)[\w.-]{6,}/i.test(decodeURIComponent(url.pathname))) return null;
      return {title:redact(source.title || url.hostname).slice(0, 200), url:url.href};
    } catch { return null; }
  }
  function snapshot(r) {
    if (typeof r.id !== 'string' || !/^[a-z0-9_-]{8,80}$/i.test(r.id) || !statuses.has(r.status)) throw new Error('Invalid review record');
    const hidden = r.status === 'sensitive' || sensitive(r.question);
    const web = !hidden && r.source === 'web' && r.status === 'web';
    return {
      id:r.id, at:new Date(r.at).toISOString(), language:r.language === 'en' ? 'en' : 'zh',
      input:r.input === 'voice' ? 'voice' : 'typed', topic:hidden ? '' : redact(r.topic).slice(0, 180),
      question:hidden ? mask : redact(r.question).slice(0, 800),
      answer:redact(r.answer).slice(0, 3200), status:hidden ? 'sensitive' : r.status,
      source:web ? 'web' : 'local',
      sources:web ? (r.sources || []).slice(0, 5).map(link).filter(Boolean) : []
    };
  }

  let opening, queue = Promise.resolve();
  const memory = new Map();
  function serial(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }
  function database() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const request = root.indexedDB.open(DB, 1);
        const timer = setTimeout(() => reject(new Error('Storage timeout')), 3000);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore(STORE, {keyPath:'id'});
          store.createIndex('at', 'at');
        };
        request.onerror = request.onblocked = () => {
          clearTimeout(timer);
          reject(new Error('Storage unavailable'));
        };
        request.onsuccess = () => {
          clearTimeout(timer);
          const db = request.result;
          db.onversionchange = () => { db.close(); opening = undefined; };
          db.onclose = () => { opening = undefined; };
          resolve(db);
        };
      }).catch(error => { opening = undefined; throw error; });
    }
    return opening;
  }
  const cutoff = () => new Date(Date.now() - LIFETIME).toISOString();
  async function transaction(action, item) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
      let rows = [];
      tx.oncomplete = () => resolve(rows);
      tx.onabort = () => reject(tx.error || new Error('Storage aborted'));
      if (action === 'clear') { store.clear(); return; }
      if (item) store.put(item);
      // Count and prune in the same transaction, including concurrent tabs.
      const oldest = cutoff();
      store.count().onsuccess = event => {
        let excess = event.target.result - MAX;
        store.index('at').openKeyCursor().onsuccess = e => {
          const cursor = e.target.result;
          if (cursor && (excess > 0 || cursor.key < oldest)) {
            store.delete(cursor.primaryKey);
            excess--;
            cursor.continue();
          } else if (action === 'list') {
            store.getAll().onsuccess = result => { rows = result.target.result; };
          }
        };
      };
    });
  }
  function recent(rows) {
    const oldest = cutoff();
    return Array.from(rows).filter(r => r.at >= oldest)
      .sort((a,b) => b.at.localeCompare(a.at)).slice(0, MAX);
  }
  function save(record) {
    const item = snapshot(record);
    return serial(async () => {
      try {
        await transaction('save', item);
        memory.delete(item.id);
        return true;
      } catch {
        memory.set(item.id, item);
        const keep = new Set(recent(memory.values()).map(r => r.id));
        for (const id of memory.keys()) if (!keep.has(id)) memory.delete(id);
        return false;
      }
    });
  }
  function list() {
    return serial(async () => {
      const rows = await transaction('list').catch(() => []);
      const merged = new Map(rows.map(r => [r.id, r]));
      for (const [id, item] of memory) merged.set(id, item);
      return recent(merged.values());
    });
  }
  function clear() {
    return serial(async () => {
      memory.clear();
      try { await transaction('clear'); return true; }
      catch { return false; }
    });
  }
  root.DuckoGapLog = Object.freeze({newId, save, list, clear, sensitive, redact});
})(window);
