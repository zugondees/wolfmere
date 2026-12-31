const $ = (i) => document.getElementById(i), L = window.launcher;
let was = '';
function show(s) {
  $('text').textContent = s.text + (s.step === 'load' ? ` (${Math.round((s.part || 0) * 100)}%)` : '');
  $('ver').textContent = s.version ? `Version ${s.version}` : '';
  const bar = $('bar'); bar.classList.toggle('wait', s.step === 'check');
  bar.firstElementChild.style.transform = s.step === 'load' ? `scaleX(${s.part || 0})` : s.step === 'ready' ? 'scaleX(1)' : '';
  const p = $('play'); p.dataset.do = s.step === 'fail' ? 'again' : 'play';
  p.textContent = s.step === 'fail' ? 'Try again' : s.step === 'load' ? 'Updating' : 'Play'; p.style.fontSize = s.step === 'fail' || s.step === 'load' ? '21px' : ''; p.disabled = s.step !== 'fail' && !s.canPlay;
  document.querySelectorAll('#screens button').forEach((b) => { const on = b.dataset.m === s.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const key = JSON.stringify(s.news); if (key === was) return; was = key;
  const list = $('list'); list.textContent = '';
  (s.news || []).forEach((n) => { const a = document.createElement('article'), h = document.createElement('h3'), t = document.createElement('time'), u = document.createElement('ul'); h.textContent = n.title; t.textContent = n.date; (n.items || []).forEach((q) => { const l = document.createElement('li'); l.textContent = q; u.append(l); }); a.append(h, t, u); list.append(a); });
}
L.onState(show); L.info().then(show);
$('play').onclick = () => ($('play').dataset.do === 'again' ? L.again() : L.play());
$('small').onclick = () => L.small(); $('quit').onclick = () => L.quit();
document.querySelectorAll('#screens button').forEach((b) => (b.onclick = () => L.mode(b.dataset.m)));
