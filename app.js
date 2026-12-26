{
const $ = i => document.getElementById(i), byId = Object.fromEntries(S.films.map(f => [f.id, f]));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} } };
const KEY = S.id + '-films';
// Un enregistrement par film : {seen, rating 0-10 (demi-étoiles), note, date}.
let recs = store.get(KEY, {}), order = store.get(S.id + '-ordre', 'histoire'), tab = 'path', open = null, col = null;
if (!S.orders[order]) order = 'histoire';

const rec = id => ({seen: S.dejaVus.includes(id), rating: 0, note: '', date: '', ...recs[id]});
const seq = () => S.orders[order].flatMap(s => s.ids);
const next = () => byId[seq().find(id => !rec(id).seen)];
const dur = m => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
const num = n => String(n).replace('.', ',');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
const art = f => `<svg class="art" viewBox="0 0 200 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style="background:linear-gradient(${f.art[0]},${f.art[1]})">${f.art[3]}</svg>` + (pics[f.id] ? `<img class="own" alt="" src="${pics[f.id]}">` : '');
const SP = 'M12 2.300l2.900 6.300 6.900.8-5.100 4.700 1.400 6.800L12 17.500l-6.100 3.400 1.400-6.800L2.200 9.400l6.900-.8z';
const starSvg = fill => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SP}" fill="light-dark(#cfcfd4,#45464c)"/>${fill ? `<path d="${SP}" fill="var(--red)" ${fill < 1 ? 'style="clip-path:inset(0 50% 0 0)"' : ''}/>` : ''}</svg>`;
const stars = r => [0, 1, 2, 3, 4].map(i => starSvg(Math.max(0, Math.min(1, r / 2 - i)))).join('');

/* ---- Sauvegarde : tout reste dans ce téléphone (notes : localStorage, affiches : IndexedDB) ---- */
let warned = false;
const clean = r => ({seen: !!r?.seen, rating: Math.max(0, Math.min(10, Math.round(+r?.rating) || 0)), note: String(r?.note ?? '').slice(0, 2000), date: /^\d{4}-\d\d-\d\d$/.test(r?.date) ? r.date : ''});
function save(id, patch) {
  recs[id] = {...rec(id), ...patch};
  try { localStorage.setItem(KEY, JSON.stringify(recs)) }
  catch { if (!warned) { warned = true; alert("Ce téléphone refuse d'enregistrer tes notes. Vérifie que tu n'es pas en navigation privée et qu'il reste de la place.") } }
}
const pics = {};
const idb = new Promise((ok, no) => { const q = indexedDB.open(S.id, 1); q.onupgradeneeded = () => q.result.createObjectStore('affiches'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) });
idb.catch(e => console.warn(e));
const tx = async (mode, fn) => { const t = (await idb).transaction('affiches', mode), out = fn(t.objectStore('affiches')); return new Promise((ok, no) => { t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error) }) };
const okPic = s => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
tx('readonly', s => [s.getAllKeys(), s.getAll()]).then(([k, v]) => { k.result.forEach((id, i) => { if (byId[id] && okPic(v.result[i])) pics[id] = v.result[i] }); if (k.result.length) render() }).catch(e => console.warn(e));
navigator.storage?.persist?.().catch(() => {});

async function exportAll() {
  const file = new File([JSON.stringify({app: 'parcours-marvel', version: 1, films: recs, affiches: pics})], `parcours-marvel-${today()}.json`, {type: 'application/json'});
  if (navigator.canShare?.({files: [file]})) { try { await navigator.share({files: [file]}); return } catch (e) { if (e.name === 'AbortError') return } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function importAll(file) {
  try {
    const d = JSON.parse(await file.text()); if (d?.app !== 'parcours-marvel') throw Error('format');
    const ids = Object.keys(d.films ?? {}).filter(i => byId[i]), im = Object.entries(d.affiches ?? {}).filter(([i, s]) => byId[i] && okPic(s));
    if (!confirm(`Restaurer ${ids.length} fiche(s) et ${im.length} affiche(s) ? Pour ces films, les notes actuelles seront remplacées.`)) return;
    if (im.length) await tx('readwrite', s => im.forEach(([i, v]) => s.put(v, i)));
    im.forEach(([i, v]) => pics[i] = v); ids.forEach(i => save(i, clean(d.films[i]))); render();
  } catch (e) { console.warn(e); alert("Ce fichier n'est pas une sauvegarde de l'app, ou il est abîmé.") }
}

/* ---- Image « Mon top Marvel » à partager ---- */
const ranked = () => S.films.filter(f => rec(f.id).seen && rec(f.id).rating).sort((a, b) => rec(b.id).rating - rec(a.id).rating);
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src });
const svgImg = f => loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1296" viewBox="0 0 200 240">${f.art[3]}</svg>`));
async function topImage(films) {
  const W = 1080, H = 1040 + (films.length - 1) * 186 + 110, c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = W; c.height = H;
  await Promise.all(['800 90px "Barlow Condensed"', '600 40px Barlow', '500 34px Barlow'].map(f => document.fonts.load(f))).catch(() => {});
  const imgs = await Promise.all(films.map(async f => (pics[f.id] && await loadImg(pics[f.id]).catch(() => null)) || svgImg(f)));
  const cond = s => `800 ${s}px "Barlow Condensed", "Arial Narrow", sans-serif`, txt = (s, w = 500) => `${w} ${s}px Barlow, sans-serif`;
  const pic = (f, im, X, Y, w, h) => {
    x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip();
    const g = x.createLinearGradient(0, Y, 0, Y + h); g.addColorStop(0, f.art[0]); g.addColorStop(1, f.art[1]); x.fillStyle = g; x.fillRect(X, Y, w, h);
    const k = Math.max(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * k, ih = im.naturalHeight * k;
    x.drawImage(im, X + (w - iw) / 2, Y + (h - ih) * .3, iw, ih); x.restore();
  };
  const star5 = (r, X, Y, s) => { const p = new Path2D(SP); for (let i = 0; i < 5; i++) { const v = Math.max(0, Math.min(1, r / 2 - i)); x.save(); x.translate(X + i * s * 1.08, Y); x.scale(s / 24, s / 24); x.fillStyle = '#55565d'; x.fill(p); if (v) { x.beginPath(); x.rect(0, 0, 24 * v, 24); x.clip(); x.fillStyle = '#ff3b44'; x.fill(p) } x.restore() } };
  // Coupe un titre en lignes, en réduisant la taille s'il est trop long.
  const lines = (t, w, max, size) => { for (;; size -= 3) { x.font = cond(size); const out = ['']; for (const m of t.split(' ')) { const l = out.at(-1), n = l ? l + ' ' + m : m; if (l && x.measureText(n).width > w) out.push(m); else out[out.length - 1] = n } if (size < 30 || (out.length <= max && out.every(l => x.measureText(l).width <= w))) return {out, size} } };
  x.fillStyle = '#0c0c0e'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#d8131c'; x.fillRect(0, 0, W, 190);
  x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; x.font = cond(112); x.fillText('Mon top Marvel', 60, 134);
  const [a] = films; pic(a, imgs[0], 0, 190, W, 810);
  const g = x.createLinearGradient(0, 480, 0, 1000); g.addColorStop(0, 'rgba(12,12,14,0)'); g.addColorStop(.62, 'rgba(12,12,14,.86)'); g.addColorStop(1, '#0c0c0e'); x.fillStyle = g; x.fillRect(0, 480, W, 521);
  const big = lines(a.title, 780, 2, 96); x.fillStyle = '#fff'; x.font = cond(230); x.fillText('1', 60, 970); x.font = cond(big.size);
  big.out.forEach((l, i) => x.fillText(l, 210, 890 - (big.out.length - 1 - i) * big.size * 1.02)); star5(rec(a.id).rating, 208, 920, 52);
  films.slice(1).forEach((f, i) => {
    const Y = 1040 + i * 186, t = lines(f.title, 650, 2, 54), top = Y + 80 - (t.out.length * t.size * 1.04 + 52) / 2;
    x.fillStyle = '#fff'; x.font = cond(104); x.textAlign = 'center'; x.fillText(i + 2, 104, Y + 116); x.textAlign = 'left';
    pic(f, imgs[i + 1], 190, Y, 130, 160); x.fillStyle = '#fff'; x.font = cond(t.size);
    t.out.forEach((l, j) => x.fillText(l, 356, top + t.size * (.84 + j * 1.04))); star5(rec(f.id).rating, 354, top + t.out.length * t.size * 1.04 + 10, 38);
  });
  x.fillStyle = '#b9bac0'; x.font = txt(32); x.fillText('Fais le tien : ' + (location.host + location.pathname).replace(/index\.html$|\/$/g, ''), 60, H - 44);
  const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('image')), 'image/png'));
  return new File([blob], 'mon-top-marvel.png', {type: 'image/png'});
}
let topFile = null, topUrl = '';
async function openTop() {
  // L'image est prête avant l'appui sur Partager : iOS refuse un partage lancé trop longtemps après le geste.
  $('shr-go').disabled = true; $('shr-img').hidden = true; $('shr-msg').textContent = 'Création de ton image…'; $('shr').showModal();
  try {
    topFile = await topImage(ranked().slice(0, 5)); URL.revokeObjectURL(topUrl); topUrl = URL.createObjectURL(topFile);
    $('shr-img').src = topUrl; $('shr-img').hidden = false; $('shr-go').disabled = false; $('shr-msg').textContent = '';
  } catch (e) { console.warn(e); $('shr-msg').textContent = "L'image n'a pas pu être créée. Ferme cette fenêtre, puis réessaie." }
}
async function shareTop() {
  if (navigator.canShare?.({files: [topFile]})) { try { await navigator.share({files: [topFile]}) } catch (e) { if (e.name !== 'AbortError') $('shr-msg').textContent = "Le partage n'a pas marché. Garde le doigt appuyé sur l'image pour l'enregistrer." } return }
  const a = document.createElement('a'); a.href = topUrl; a.download = topFile.name; a.click();
}

/* ---- Affichage ---- */
const check = f => `<button class="chk" data-chk="${f.id}" aria-pressed="${rec(f.id).seen}" aria-label="${esc(f.title)} : vu"><svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="13"/><path d="M9.500 15.500l4 4 7.500-8.500"/></svg></button>`;
function row(f, nx) {
  const r = rec(f.id), info = `${order === 'histoire' ? esc(f.when) : f.year} · ${dur(f.min)}`;
  const under = f === nx ? `<b>À regarder maintenant</b><br>${info}` : r.seen ? (r.rating ? `<span class="mini">${stars(r.rating)}</span>${num(r.rating / 2)}` : '<span class="st">Vu, à noter</span>') : info;
  return `<li class="row ${f === nx ? 'now' : ''}"><button class="open" data-open="${f.id}"><span class="th">${art(f)}</span><span><h3>${esc(f.title)}</h3><small>${under}</small></span></button>${check(f)}</li>`;
}
function render() {
  const nx = next(), ids = seq(), seen = ids.filter(i => rec(i).seen), left = ids.filter(i => !rec(i).seen).reduce((s, i) => s + byId[i].min, 0);
  const last = byId[ids.at(-1)];
  $('hero').innerHTML = nx
    ? `<div class="pic">${art(nx)}</div><div class="txt"><p class="kick">${seen.length ? 'Ton prochain film' : 'Commence par celui-ci'}</p><h1>${esc(nx.title)}</h1><p class="meta">${order === 'histoire' ? 'Époque : ' + esc(nx.when) : 'Sorti en ' + nx.year} · ${dur(nx.min)}</p><div class="acts"><button class="btn" id="saw" data-saw="${nx.id}">Je l'ai vu</button><button class="btn alt" id="more" data-open="${nx.id}">Voir la fiche</button></div></div>`
    : `<div class="pic">${art(last)}</div><div class="txt"><h1>Tu as vu tous les films</h1><p class="meta">Retrouve ton classement dans Mes notes.</p><div class="acts"><button class="btn" id="saw" data-tab="notes">Voir mes notes</button></div></div>`;
  $('spines').innerHTML = ids.map(i => `<i${rec(i).seen ? ` style="background:${byId[i].art[2]}"` : ''}></i>`).join('');
  $('count').textContent = `${seen.length} film${seen.length > 1 ? 's' : ''} vu${seen.length > 1 ? 's' : ''} sur ${ids.length}` + (left ? `, encore ${Math.round(left / 60)} h à regarder` : '');
  for (const b of document.querySelectorAll('[data-order]')) b.setAttribute('aria-pressed', b.dataset.order === order);
  $('hint').textContent = order === 'histoire' ? "Les événements dans l'ordre où ils se déroulent, du plus ancien au plus récent." : "Les films dans l'ordre où ils sont arrivés au cinéma.";
  $('list').innerHTML = S.orders[order].map(s => `<section><h2>${esc(s.name)}</h2>${s.sub ? `<p class="sub">${esc(s.sub)}</p>` : ''}<ul>${s.ids.map(i => row(byId[i], nx)).join('')}</ul></section>`).join('');
  notes();
  $('path').hidden = tab !== 'path'; $('notes').hidden = tab !== 'notes';
  for (const b of document.querySelectorAll('.tabs button')) b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
}
function notes() {
  const seen = S.films.filter(f => rec(f.id).seen), rated = ranked(), todo = seen.filter(f => !rec(f.id).rating);
  const avg = rated.length ? num((rated.reduce((s, f) => s + rec(f.id).rating, 0) / rated.length / 2).toFixed(1)) : '–';
  const li = (f, u) => `<li class="row"><button class="open" data-open="${f.id}"><span class="th">${art(f)}</span><span><h3>${esc(f.title)}</h3><small>${u}</small>${rec(f.id).note ? `<span class="quote">${esc(rec(f.id).note)}</span>` : ''}</span></button></li>`;
  $('notes').innerHTML = `<h1>Mes notes</h1><div class="fig"><div><b>${seen.length}</b><span>film${seen.length > 1 ? 's' : ''} vu${seen.length > 1 ? 's' : ''}</span></div><div><b>${avg}</b><span>note moyenne</span></div><div><b>${dur(seen.reduce((s, f) => s + f.min, 0))}</b><span>devant l'écran</span></div></div>`
    + (todo.length ? `<section><h2>À noter</h2><ul>${todo.map(f => li(f, '<span class="st">Donner une note</span>')).join('')}</ul></section>` : '')
    + (rated.length ? `<section><h2>Mon classement</h2><button class="btn" id="top" style="width:100%;margin:12px 0 4px">Partager mon top</button><ul>${rated.map(f => li(f, `<span class="mini">${stars(rec(f.id).rating)}</span>${num(rec(f.id).rating / 2)} sur 5`)).join('')}</ul></section>` : '')
    + (!seen.length ? `<p class="hint" style="margin-top:20px">Coche un film dans Parcours, puis donne-lui une note. Ton classement apparaîtra ici.</p>` : '')
    + `<section class="bak"><h2>Sauvegarde</h2><p class="sub">Tes notes sont uniquement dans ce téléphone. Garde une copie de temps en temps, par exemple dans Fichiers.</p><div class="acts"><button class="btn" id="exp">Créer une copie</button><button class="btn alt" id="imp">Restaurer</button></div></section>`;
}

/* ---- Fiche ---- */
function sheet(id) {
  const f = byId[id], r = rec(id), was = open; open = id;
  const n = seq().indexOf(id) + 1;
  $('body').innerHTML = `<div class="pic" id="pic">${art(f)}</div><div class="in"><h2 id="dt">${esc(f.title)}</h2><p class="sub" style="margin-top:6px">Film ${n} sur ${seq().length} · ${dur(f.min)}</p>
  <div class="pbar" id="pbar" hidden><label class="pbtn" for="pfile" id="plab"></label><input type="file" id="pfile" accept="image/*"><button id="pdel">Retirer</button></div><p class="sub" id="perr" role="alert"></p>
  <div class="rate"><div class="hd"><b id="rl"></b><button id="clr">Effacer</button></div>
  <div id="stars" role="slider" tabindex="0" aria-label="Ma note" aria-valuemin="0" aria-valuemax="5"></div>
  <div id="extra"><label for="note">Mon avis</label><textarea id="note" rows="3" maxlength="2000" placeholder="Ce que tu as aimé, ou pas"></textarea><label for="date">Vu le</label><input type="date" id="date"></div>
  <button class="btn seenb" id="seen" style="margin-top:16px"></button></div>
  <p>${esc(f.pitch)}</p>
  ${f.tip ? `<p class="warn"><b>Attention, spoiler.</b> ${esc(f.tip)}</p>` : ''}
  <dl><dt>Époque</dt><dd>${esc(f.when)}</dd><dt>Sortie</dt><dd>${f.year}</dd><dt>Réalisation</dt><dd>${esc(f.by)}</dd><dt>Générique</dt><dd>${f.bonus ? 'Il y a une scène bonus' : 'Pas de scène bonus'}</dd></dl></div>`;
  $('note').value = r.note; $('date').value = r.date; $('date').max = today();
  paint(); posterUi();
  $('pfile').onchange = e => e.target.files[0] && addPoster(id, e.target.files[0]);
  $('pdel').onclick = () => swapPoster(id, '').catch(e => { console.warn(e); $('perr').textContent = "L'affiche n'a pas pu être retirée. Réessaie." });
  if (!$('dlg').open) $('dlg').showModal();
  if (was !== id) $('body').scrollTop = 0;
  $('note').oninput = e => save(id, {note: e.target.value});
  $('date').onchange = e => save(id, {date: e.target.value});
  $('clr').onclick = () => { save(id, {rating: 0}); paint(); $('stars').focus() };
  $('seen').onclick = () => { const s = !rec(id).seen; save(id, {seen: s, date: s ? rec(id).date || today() : ''}); $('date').value = rec(id).date; paint() };
  const st = $('stars'), set = v => { v = Math.max(1, Math.min(10, v)); const c = rec(id); if (v === c.rating && c.seen) return; save(id, {rating: v, seen: true, date: c.date || (c.seen ? '' : today())}); $('date').value = rec(id).date; paint() };
  const at = e => { const b = st.firstElementChild.getBoundingClientRect(); set(Math.ceil((e.clientX - b.left) / b.width * 2)) };
  let drag = false;
  st.onpointerdown = e => { drag = e.pointerType === 'mouse'; try { st.setPointerCapture(e.pointerId) } catch {} ; if (drag) at(e); else st.dataset.x = e.clientX };
  st.onpointermove = e => { if (e.pointerType !== 'mouse' && st.dataset.x && Math.abs(e.clientX - st.dataset.x) > 6) drag = true; if (drag) at(e) };
  st.onpointerup = e => { at(e); drag = false; delete st.dataset.x };
  st.onpointercancel = () => { drag = false; delete st.dataset.x };
  st.onkeydown = e => { const d = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1}[e.key]; if (d) { e.preventDefault(); set(rec(id).rating + d) } };
}
function paint() {
  const r = rec(open), t = r.rating ? num(r.rating / 2) + ' sur 5' : 'Ta note';
  $('rl').textContent = t; $('stars').innerHTML = stars(r.rating);
  $('stars').setAttribute('aria-valuenow', r.rating / 2); $('stars').setAttribute('aria-valuetext', r.rating ? t : 'Pas encore noté');
  $('clr').hidden = !r.rating; $('extra').hidden = !r.seen;
  $('seen').textContent = r.seen ? "Je ne l'ai pas vu" : "Je l'ai vu"; $('seen').setAttribute('aria-pressed', r.seen);
}
/* ---- Affiches ajoutées par l'utilisateur ---- */
let sending = false;
function posterUi() {
  const has = !!pics[open];
  $('pbar').hidden = false; $('pdel').hidden = !has || sending; $('pfile').disabled = sending;
  $('plab').textContent = sending ? 'Un instant…' : has ? "Changer l'affiche" : 'Mettre une affiche';
}
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, 800 / im.naturalWidth, 1200 / im.naturalHeight), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .85);
  } finally { URL.revokeObjectURL(url) }
}
async function addPoster(id, file) {
  if (sending) return;
  sending = true; $('perr').textContent = ''; posterUi(); let err = '';
  try {
    const data = await shrink(file).catch(() => { throw {code: 'image'} });
    if (!okPic(data)) throw {code: 'image'};
    await swapPoster(id, data);
  } catch (e) {
    console.warn(e);
    err = e?.code === 'image' ? "Cette image ne s'ouvre pas. Essaie en JPG ou PNG." : "L'affiche n'a pas pu être enregistrée. Vérifie qu'il reste de la place sur le téléphone.";
  }
  sending = false; if (!open) return;
  posterUi(); if (open === id) { $('perr').textContent = err; $('pfile').value = '' }
}
async function swapPoster(id, data) {
  await tx('readwrite', s => { data ? s.put(data, id) : s.delete(id) });
  if (data) pics[id] = data; else delete pics[id];
  if (open === id) { $('pic').innerHTML = art(byId[id]); posterUi() } else render();
}
$('x').onclick = () => $('dlg').close();
$('shr').onclick = e => { if (e.target === $('shr')) $('shr').close() };
$('dlg').onclick = e => { if (e.target === $('dlg')) $('dlg').close() };
$('dlg').addEventListener('close', () => { const id = open; open = null; render(); if (id && tab === 'path') document.querySelector(`#list [data-open="${id}"]`)?.focus({preventScroll: true}) });

/* ---- Actions ---- */
let tt;
function toast(msg, undo, label = 'Annuler', ms = 5000) { const t = $('toast'); t.lastElementChild.textContent = label; t.firstElementChild.textContent = msg; t.lastElementChild.onclick = () => { undo(); t.classList.remove('on') }; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms) }
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.id === 'top') openTop();
  else if (b.id === 'shr-go') shareTop();
  else if (b.id === 'shr-x') $('shr').close();
  else if (b.id === 'exp') exportAll();
  else if (b.id === 'imp') $('impf').click();
  else if (d.open) sheet(d.open);
  else if (d.saw) { save(d.saw, {seen: true, date: today()}); sheet(d.saw) }
  else if (d.chk) {
    const id = d.chk, old = rec(id), s = !old.seen; save(id, {seen: s, date: s ? today() : ''}); render();
    document.querySelector(`[data-chk="${id}"]`)?.focus({preventScroll: true});
    toast(s ? 'Marqué comme vu' : 'Remis dans les films à voir', () => { save(id, {seen: old.seen, date: old.date}); render() });
  }
  else if (d.order) { order = d.order; store.set(S.id + '-ordre', order); render() }
  else if (d.tab) { tab = d.tab; render(); scrollTo(0, 0) }
});
$('impf').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importAll(f) };
render();
// Dans Safari (pas encore installée) : expliquer l'installation, car l'app installée a sa propre mémoire.
$('inst').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
if ('serviceWorker' in navigator) {
  let go = false;
  const offer = w => { if (w && navigator.serviceWorker.controller) toast('Nouvelle version disponible', () => { go = true; w.postMessage('maj') }, 'Mettre à jour', 20000) };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (go) location.reload() });
  navigator.serviceWorker.register('sw.js').then(r => {
    offer(r.waiting);
    r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w) }) });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}) });
  }).catch(e => console.warn(e));
}
}
