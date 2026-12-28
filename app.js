"use strict";
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const pad = n => String(n).padStart(2,'0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const rm = (n, dp = 2) => (n < 0 ? '-' : '') + 'RM ' + Math.abs(+n || 0).toLocaleString('en-MY', {minimumFractionDigits: dp, maximumFractionDigits: dp});
const rm0 = n => rm(n, 0);
const sum = a => a.reduce((t, x) => t + (+x.amount || 0), 0);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const BUCKETS = [
  {k:'commit', name:'Expenses & Commitment', short:'Commitment', kind:'spend', ring:'#B9C6FF', col:'#3D5AFE'},
  {k:'sav', name:'Savings', short:'Savings', kind:'save', ring:'#C8F04A', col:'#C8F04A'},
  {k:'reward', name:'Self Rewards', short:'Self Rewards', kind:'spend', ring:'#FF7EB6', col:'#FF7EB6'},
  {k:'ef', name:'Emergency Fund', short:'Emergency', kind:'save', ring:'#3DD9C1', col:'#3DD9C1'},
];
const DEFAULTS = {
  split: {commit: 50, sav: 20, reward: 15, ef: 15},
  startSav: 0, startEf: 0, efMonths: 6, essentials: 2500,
  cats: [
    ['Rent / Housing','need'],['Utilities','need'],['Phone & Internet','need'],['Groceries','need'],
    ['Food & Drinks','need'],['Transport','need'],['Insurance / Takaful','need'],['Medical & Health','need'],
    ['Family Support','need'],['Education','need'],['Household','need'],['Personal Care','need'],
    ['Zakat / Donation','need'],['Other Essentials','need'],
    ['Dining Out / Cafe','reward'],['Shopping','reward'],['Entertainment','reward'],['Subscriptions','reward'],
    ['Travel & Holidays','reward'],['Hobbies','reward'],['Beauty & Self-care','reward'],['Other Rewards','reward'],
  ].map(([name, b]) => ({name, b})),
};
const INCOME_TYPES = ['Salary','Side Income','Allowance','Claim','Other'];
const DEBT_TYPES = ['Car Loan','Housing Loan','PTPTN / Study Loan','Personal Loan','Credit Card','BNPL','Family / Friend','Other'];
const PAY_METHODS = ['Cash','Debit Card','Credit Card','E-wallet','Online Transfer','BNPL'];
const COLLS = ['income','expenses','debts','savings','goals'];

const state = {settings: structuredClone(DEFAULTS), income: [], expenses: [], debts: [], savings: [], goals: []};
const ui = {tab: 'home', ym: today().slice(0, 7), filter: 'all'};
let cur = null;

/* ---------- storage ----------
   All data lives on this device (localStorage). Use Settings > Backup to save a copy to iCloud Drive.
   Want real cloud sync later? Replace the 3 functions in `store` (put, del, settings) with calls to
   your cloud (for example CloudKit). Nothing else in the app needs to change. */
const KEY = 'mymoney.v1';
function setStatus(t, warn) { const s = $('status'); s.textContent = t || ''; s.className = 'note' + (warn ? ' warn' : ''); s.hidden = !t; }
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { setStatus("Couldn't save on this device – storage may be full or blocked (private browsing?).", true); return false; }
}
function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (saved) { for (const c of COLLS) state[c] = Array.isArray(saved[c]) ? saved[c] : []; state.settings = {...structuredClone(DEFAULTS), ...(saved.settings || {})}; }
}
const store = {
  put: async (c, o) => { const i = state[c].findIndex(x => x.id === o.id); i < 0 ? state[c].push(o) : state[c][i] = o; persist(); render(); },
  del: async (c, id) => { state[c] = state[c].filter(x => x.id !== id); persist(); render(); },
  settings: async o => { state.settings = o; persist(); render(); },
};

/* ---------- backup (iCloud Drive via the Files app) ---------- */
function backupFile() {
  const data = {settings: state.settings};
  for (const c of COLLS) data[c] = state[c];
  const json = JSON.stringify({app: 'my-money', version: 1, exported: new Date().toISOString(), data}, null, 2);
  return new File([json], `my-money-backup-${today()}.json`, {type: 'application/json'});
}
async function exportBackup() {
  const file = backupFile();
  if (navigator.canShare?.({files: [file]})) {
    try { await navigator.share({files: [file], title: 'My Money backup'}); toast('Backup ready'); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast('Backup downloaded');
}
async function readBackup(file) {
  const o = JSON.parse(await file.text()), d = o?.data || o;
  if (!d || !Array.isArray(d.expenses) || !Array.isArray(d.income)) throw new Error('Not a My Money backup');
  return {d, when: o?.exported ? new Date(o.exported).toLocaleString('en-MY') : 'unknown date'};
}
function restore(d) {
  for (const c of COLLS) state[c] = Array.isArray(d[c]) ? d[c] : [];
  state.settings = {...structuredClone(DEFAULTS), ...(d.settings || {})};
  persist(); render();
}

/* ---------- calculations ---------- */
const inMonth = (x, ym) => (x.date || '').startsWith(ym);
const bucketOf = x => state.settings.cats.find(c => c.name === x.cat)?.b || x.b || 'need';
function calc(ym) {
  const S = state.settings;
  const income = sum(state.income.filter(x => inMonth(x, ym)));
  const exp = state.expenses.filter(x => inMonth(x, ym));
  const needs = sum(exp.filter(x => bucketOf(x) === 'need'));
  const reward = sum(exp.filter(x => bucketOf(x) === 'reward'));
  const debt = state.debts.reduce((t, d) => t + (+d.pay?.[ym] || 0), 0);
  const sav = sum(state.savings.filter(x => x.kind === 'sav' && inMonth(x, ym)));
  const ef = sum(state.savings.filter(x => x.kind === 'ef' && inMonth(x, ym)));
  const actual = {commit: needs + debt, sav, reward, ef};
  const budget = Object.fromEntries(BUCKETS.map(b => [b.k, income * (+S.split[b.k] || 0) / 100]));
  return {income, needs, debt, actual, budget, left: income - needs - debt - sav - reward - ef, exp};
}
const balances = () => {
  const S = state.settings;
  const sav = (+S.startSav || 0) + sum(state.savings.filter(x => x.kind === 'sav'));
  const ef = (+S.startEf || 0) + sum(state.savings.filter(x => x.kind === 'ef'));
  return {sav, ef, efTarget: (+S.efMonths || 0) * (+S.essentials || 0)};
};
const debtPaid = d => Object.values(d.pay || {}).reduce((t, v) => t + (+v || 0), 0);
// Progress of one debt: against the original loan when known, else against the balance when tracking began.
function debtInfo(d) {
  const bal = +d.balance || 0, paid = debtPaid(d), rem = Math.max(bal - paid, 0);
  const base = Math.max(+d.original || 0, bal);
  const pct = base > 0 ? (base - rem) / base : 0;
  const months = (+d.monthly > 0 && rem > 0) ? Math.ceil(rem / +d.monthly) : 0;
  return {bal, paid, rem, base, pct: Math.min(Math.max(pct, 0), 1), months};
}
const milestone = p => p >= 1 ? 'Debt-free!' : p >= .75 ? 'Almost there' : p >= .5 ? 'Over halfway' : p >= .25 ? 'Quarter done' : p > 0 ? 'On the way' : 'Just started';
const span = m => { const y = Math.floor(m / 12), mo = m % 12; return [y ? `${y} yr${y > 1 ? 's' : ''}` : '', mo ? `${mo} mo` : ''].filter(Boolean).join(' '); };
const mLabel = ym => { const [y, m] = ym.split('-'); return `${MN[+m - 1]} ${y.slice(2)}`; };
const longMonth = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleString('en-MY', {month: 'long'});
const fmtDay = d => { const [, m, dd] = d.split('-'); return `${+dd} ${MN[+m - 1]}`; };
const initials = s => (s || '?').split(/[^A-Za-z]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const pctTxt = p => Math.round(p * 100);

/* ---------- pieces ---------- */
function rings(c) {
  const R = [62, 48, 34, 20];
  const used = c.income > 0 ? (c.income - c.left) / c.income : 0;
  return `<svg class="rings" viewBox="0 0 140 140" role="img" aria-label="Bucket rings: ${BUCKETS.map(b => `${b.short} ${c.budget[b.k] ? pctTxt(c.actual[b.k] / c.budget[b.k]) : 0}%`).join(', ')}">
    ${BUCKETS.map((b, i) => {
      const r = R[i], L = 2 * Math.PI * r, p = c.budget[b.k] > 0 ? Math.min(c.actual[b.k] / c.budget[b.k], 1) : 0;
      return `<circle cx="70" cy="70" r="${r}" stroke="rgba(255,255,255,.18)"/><circle cx="70" cy="70" r="${r}" stroke="${b.ring}" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - p)}" transform="rotate(-90 70 70)" ${p ? '' : 'stroke-opacity="0"'}/>`;
    }).join('')}
    <text x="70" y="75">${pctTxt(used)}%</text><text class="lbl" x="70" y="89">used</text></svg>`;
}
function tile(b, c) {
  const bud = c.budget[b.k], act = c.actual[b.k], p = bud > 0 ? Math.min(act / bud, 1) : 0, rem = bud - act;
  let tag;
  if (!bud) tag = '<span class="tag">Add income</span>';
  else if (b.kind === 'spend') tag = rem < 0 ? `<span class="tag bad">Over ${rm0(-rem)}</span>` : act >= .9 * bud ? `<span class="tag bad">${rm0(rem)} left</span>` : `<span class="tag">${rm0(rem)} left</span>`;
  else tag = rem <= 0 ? '<span class="tag good">Target met</span>' : `<span class="tag">${rm0(rem)} to go</span>`;
  return `<div class="tile ${b.k}"><div class="tt"><span>${b.short}</span><em>${state.settings.split[b.k]}%</em></div>
    <b class="num">${rm0(act)}</b><small class="num">of ${rm0(bud)}</small>
    <div class="mbar"><i style="width:${p * 100}%"></i></div>${tag}</div>`;
}
// Month summary: budget, used and what's left for each bucket, for any split.
function summary(c, split) {
  const tp = BUCKETS.reduce((t, b) => t + (+split[b.k] || 0), 0);
  let tb = 0, tu = 0;
  const cell = (v, note, cls = '') => `<div class="${cls}">${v}${note ? `<small>${note}</small>` : ''}</div>`;
  const rows = BUCKETS.map(b => {
    const bud = c.income * (+split[b.k] || 0) / 100, used = c.actual[b.k], left = bud - used;
    tb += bud; tu += used;
    const spend = b.kind === 'spend';
    return `<div class="sr"><div class="k"><i style="background:${b.col}"></i>${b.name}<em>${+split[b.k] || 0}%</em></div>
      <div class="g">${cell(rm0(bud))}${cell(rm0(used))}${spend ? cell(rm0(left), left < 0 ? 'over budget' : 'to spend', left < 0 ? 'neg' : '') : cell(left <= 0 ? 'Done' : rm0(left), left <= 0 ? 'target met' : 'to save')}</div></div>`;
  }).join('');
  return `<div class="sum num"><div class="g h"><div>Budget</div><div>Used</div><div>Left</div></div>${rows}
    <div class="sr tot"><div class="k">Total<em>${tp}%</em></div><div class="g">${cell(rm0(tb))}${cell(rm0(tu))}${cell(rm0(tb - tu), '', tb - tu < 0 ? 'neg' : '')}</div></div></div>
    ${c.income ? `<p class="sumline">Income ${rm0(c.income)}${tp !== 100 ? ` · <b class="${tp > 100 ? 'neg' : ''}">${tp > 100 ? `${tp - 100}% more than your income` : `${100 - tp}% not planned yet (${rm0(c.income * (100 - tp) / 100)})`}</b>` : ''}</p>` : `<p class="sumline">Add ${longMonth(ui.ym)}'s income to see amounts.</p>`}`;
}
function splitPreview() {
  const sp = {};
  for (const b of BUCKETS) { sp[b.k] = +$('f_' + b.k).value || 0; $('pv_' + b.k).textContent = sp[b.k] + '%'; }
  const t = BUCKETS.reduce((a, b) => a + sp[b.k], 0);
  $('preview').innerHTML = `<h2>Preview · ${longMonth(ui.ym)} <span class="tchip ${t === 100 ? 'ok' : 'bad'}">${t === 100 ? 'Total 100%' : t > 100 ? `Total ${t}% · remove ${t - 100}%` : `Total ${t}% · add ${100 - t}%`}</span></h2>${summary(calc(ui.ym), sp)}`;
}
function expItem(x) {
  const r = bucketOf(x) === 'reward';
  return `<li><button class="it" data-edit="expenses" data-id="${esc(x.id)}"><span class="dot ${r ? 'reward' : ''}">${esc(initials(x.cat))}</span>
    <span class="m"><b>${esc(x.note || x.cat)}</b><small>${esc(x.note ? x.cat : '')}${x.note ? ' · ' : ''}${esc(x.method || '')}</small></span>
    <span class="v num">${rm(+x.amount)}</span></button></li>`;
}
const sortDesc = a => [...a].sort((p, q) => (q.date || '').localeCompare(p.date || '') || (q.t || 0) - (p.t || 0));
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

const views = {
  home() {
    const c = calc(ui.ym);
    const recent = sortDesc(c.exp).slice(0, 5);
    const days = new Set(c.exp.map(x => x.date)).size;
    const y = ui.ym.slice(0, 4);
    const yr = Array.from({length: 12}, (_, i) => calc(`${y}-${pad(i + 1)}`));
    const ysum = k => yr.reduce((t, m) => t + k(m), 0);
    return `
    <p class="hi">${greet()} · ${days ? `spending logged on ${days} day${days > 1 ? 's' : ''} this month` : 'ready to track this month?'}</p>
    <section class="hero" aria-label="This month">
      <small>Still free in ${longMonth(ui.ym)}</small>
      <div class="big num ${c.left < 0 ? 'neg' : ''}">${rm0(c.left)}</div>
      <div class="split">
        ${rings(c)}
        <div class="row num"><div><span>Income</span>${rm0(c.income)}</div><div><span>Used</span>${rm0(c.income - c.left)}</div></div>
      </div>
    </section>
    ${c.income ? `<div class="tiles">${BUCKETS.map(b => tile(b, c)).join('')}</div>
    <section class="card"><h2>Month summary <button class="a" data-go="split">Adjust split</button></h2>${summary(c, state.settings.split)}</section>` : `<section class="card"><h2>Start your month</h2><p class="empty">Add this month's income and your four buckets light up.</p><button class="cta" data-go="addIncome">Add income</button></section>`}
    <section class="card"><h2>Recent spending <button class="a" data-go="spend">See all</button></h2>
      ${recent.length ? `<ul class="list">${recent.map(expItem).join('')}</ul>` : '<p class="empty">Nothing yet this month. Tap the pink + to log your first one.</p>'}
    </section>
    <section class="card"><h2>${y} so far</h2>
      <div class="kv num">
        <div><small>Income</small><b>${rm0(ysum(m => m.income))}</b></div>
        <div><small>Spent (incl. debts)</small><b>${rm0(ysum(m => m.actual.commit + m.actual.reward))}</b></div>
        <div><small>Saved</small><b>${rm0(ysum(m => m.actual.sav))}</b></div>
        <div><small>Emergency fund</small><b>${rm0(ysum(m => m.actual.ef))}</b></div>
      </div>
    </section>`;
  },
  spend() {
    const c = calc(ui.ym);
    const list = c.exp.filter(x => ui.filter === 'all' || bucketOf(x) === ui.filter);
    const byCat = {};
    for (const x of list) byCat[x.cat] = byCat[x.cat] || {v: 0, b: bucketOf(x)}, byCat[x.cat].v += (+x.amount || 0);
    const cats = Object.entries(byCat).sort((a, b) => b[1].v - a[1].v);
    const max = cats[0]?.[1].v || 1, total = sum(list);
    const groups = {};
    for (const x of sortDesc(list)) (groups[x.date] ||= []).push(x);
    const chip = (k, l) => `<button class="chip" data-filter="${k}" aria-pressed="${ui.filter === k}">${l}</button>`;
    return `
    <section class="hero pink"><small>Spent in ${longMonth(ui.ym)}${ui.filter === 'need' ? ' · Commitment' : ui.filter === 'reward' ? ' · Self Rewards' : ''}</small>
      <div class="big num">${rm(total)}</div>
      <div class="row num"><div><span>Needs</span>${rm0(c.needs)}</div><div><span>Rewards</span>${rm0(c.actual.reward)}</div><div><span>Debts</span>${rm0(c.debt)}</div></div>
    </section>
    <div class="chips">${chip('all', 'All')}${chip('need', 'Commitment')}${chip('reward', 'Self Rewards')}</div>
    ${cats.length ? `<section class="card"><h2>Where it went</h2>${cats.map(([k, o]) => `<div class="cat"><span>${esc(k)}</span><b class="num">${rm(o.v)}</b><div class="mbar"><i class="${o.b === 'reward' ? 'reward' : 'commit'}" style="width:${o.v / max * 100}%"></i></div></div>`).join('')}</section>` : ''}
    <section class="card"><h2>Every ringgit</h2>
      ${list.length ? Object.entries(groups).map(([d, xs]) => `<div class="day">${fmtDay(d)} · ${rm(sum(xs))}</div><ul class="list">${xs.map(expItem).join('')}</ul>`).join('') : '<p class="empty">No expenses here yet. Tap + to add one.</p>'}
      <p class="empty">Loan instalments go in Debts, so they aren't counted twice.</p>
    </section>`;
  },
  income() {
    const c = calc(ui.ym);
    const list = sortDesc(state.income.filter(x => inMonth(x, ui.ym)));
    const byType = INCOME_TYPES.map(t => [t, sum(list.filter(x => x.type === t))]).filter(x => x[1]);
    const S = state.settings.split;
    return `
    <section class="hero lime"><small>Money in · ${longMonth(ui.ym)}</small>
      <div class="big num">${rm(c.income)}</div>
      <div class="row num">${byType.map(([t, v]) => `<div><span>${t}</span>${rm0(v)}</div>`).join('') || '<div>Salary, side income, allowance or claims</div>'}</div>
      <div class="stack" aria-hidden="true">${BUCKETS.map(b => `<i style="width:${S[b.k]}%;background:${b.col}"></i>`).join('')}</div>
    </section>
    <section class="card"><h2>How it's split</h2>
      ${BUCKETS.map(b => `<div class="cat"><span>${b.name} · ${S[b.k]}%</span><b class="num">${rm(c.budget[b.k])}</b><div class="mbar"><i class="${b.k}" style="width:${S[b.k] * 2}%"></i></div></div>`).join('')}
      <p class="empty">Pay yourself first: move Savings and Emergency Fund out on payday.</p>
    </section>
    <section class="card"><h2>Entries <button class="a" data-go="addIncome">+ Add</button></h2>
      ${list.length ? `<ul class="list">${list.map(x => `<li><button class="it" data-edit="income" data-id="${esc(x.id)}"><span class="dot lime">${esc(initials(x.type))}</span><span class="m"><b>${esc(x.note || x.type)}</b><small>${esc(x.type)} · ${fmtDay(x.date)}</small></span><span class="v num">+${rm(+x.amount)}</span></button></li>`).join('')}</ul>` : '<p class="empty">No income recorded for this month.</p>'}
    </section>`;
  },
  debts() {
    const ds = state.debts.map(d => ({d, ...debtInfo(d)}));
    const totRem = ds.reduce((t, x) => t + x.rem, 0), totBase = ds.reduce((t, x) => t + x.base, 0);
    const overall = totBase ? (totBase - totRem) / totBase : 0;
    const monthly = state.debts.reduce((t, d) => t + (+d.monthly || 0), 0);
    const paidNow = state.debts.reduce((t, d) => t + (+d.pay?.[ui.ym] || 0), 0);
    const mon = MN[+ui.ym.slice(5) - 1];
    const L = 2 * Math.PI * 56;
    return `
    <section class="hero"><small>Debt left (approx.)</small><div class="big num">${rm0(totRem)}</div><div class="split">
      <svg class="rings" viewBox="0 0 140 140" role="img" aria-label="${pctTxt(overall)}% of all debt paid off">
        <circle cx="70" cy="70" r="56" stroke="rgba(255,255,255,.18)" stroke-width="16"/>
        <circle cx="70" cy="70" r="56" stroke="#C8F04A" stroke-width="16" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - overall)}" transform="rotate(-90 70 70)" ${overall ? '' : 'stroke-opacity="0"'}/>
        <text x="70" y="76" style="font-size:30px">${pctTxt(overall)}%</text><text class="lbl" x="70" y="92">paid off</text></svg>
      <div class="row num"><div><span>Per month</span>${rm0(monthly)}</div><div><span>Paid ${mon}</span>${rm0(paidNow)}</div></div>
    </div></section>
    ${ds.length ? ds.sort((a, b) => (+a.d.due || 99) - (+b.d.due || 99)).map(({d, rem, base, pct, months}) => {
      const thisM = +d.pay?.[ui.ym] || 0;
      return `<section class="debt"><div class="hd"><span class="dot">${esc(initials(d.type || d.name))}</span><div class="m"><h3>${esc(d.name)}</h3><small>${esc([d.type, d.lender].filter(Boolean).join(' · '))}</small></div>
        <span class="pill ${thisM ? 'ok' : ''}">${thisM ? `${mon} paid` : d.due ? `Due ${esc(d.due)}${['th','st','nd','rd'][(+d.due % 10 < 4 && Math.floor(+d.due / 10) !== 1) ? +d.due % 10 : 0]}` : 'Due'}</span></div>
        <div class="pct"><div><b class="num">${pctTxt(pct)}<sup>%</sup></b><span>paid off</span></div><div class="r"><strong class="num">${rm0(rem)}</strong><span>left of ${rm0(base)}</span></div></div>
        <div class="track" role="progressbar" aria-valuenow="${pctTxt(pct)}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(d.name)} paid off"><i style="width:${pct * 100}%"></i><u style="left:25%"></u><u style="left:50%"></u><u style="left:75%"></u></div>
        <div class="ticks"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
        <div class="meta"><span class="ms">${milestone(pct)}</span>${d.monthly ? `<span class="num">${rm0(+d.monthly)}/mo</span>` : ''}${months ? `<span>~${span(months)} to go</span>` : ''}${d.rate ? `<span>${esc(d.rate)}% p.a.</span>` : ''}</div>
        <div class="act">${thisM ? `<button class="paid" data-unpay="${esc(d.id)}">Paid ${rm0(thisM)} · Undo</button>` : `<button class="pay" data-pay="${esc(d.id)}">Mark ${mon} paid</button>`}
        <button data-edit="debts" data-id="${esc(d.id)}" style="flex:0 0 84px">Edit</button></div></section>`;
    }).join('') : '<section class="card"><h2>No debts yet</h2><p class="empty">Add each loan once – car loan, PTPTN, credit card, BNPL – and watch the percent climb every month.</p></section>'}
    <button class="cta" data-go="addDebt">Add a debt</button>
    <p class="empty" style="margin-top:12px">% paid off is measured against the original amount when you add it, otherwise against the balance when you started. Interest isn't counted, so update the balance from your statement now and then.</p>`;
  },
  savings() {
    const c = calc(ui.ym), b = balances();
    const efp = b.efTarget ? Math.min(b.ef / b.efTarget, 1) : 0;
    const moves = sortDesc(state.savings.filter(x => inMonth(x, ui.ym)));
    const L = 2 * Math.PI * 56;
    return `
    <section class="hero aqua"><small>Savings balance</small><div class="big num">${rm0(b.sav)}</div><div class="split">
      <svg class="rings" viewBox="0 0 140 140" role="img" aria-label="Emergency fund ${pctTxt(efp)}% of goal">
        <circle cx="70" cy="70" r="56" stroke="rgba(20,22,43,.14)" stroke-width="16"/>
        <circle cx="70" cy="70" r="56" stroke="#14162B" stroke-width="16" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - efp)}" transform="rotate(-90 70 70)" ${efp ? '' : 'stroke-opacity="0"'}/>
        <text x="70" y="76" style="font-size:30px">${pctTxt(efp)}%</text><text class="lbl" x="70" y="92">safety net</text></svg>
      <div class="row num"><div><span>Emergency</span>${rm0(b.ef)}</div><div><span>Goal</span>${rm0(b.efTarget)}</div></div>
    </div></section>
    <div class="tiles">${tile(BUCKETS[1], c)}${tile(BUCKETS[3], c)}</div>
    <button class="cta" data-go="addDeposit" style="margin:0 0 14px">Add deposit or withdrawal</button>
    <section class="card"><h2>Goals <button class="a" data-go="addGoal">+ Add</button></h2>
      ${state.goals.length ? state.goals.map(g => {
        const p = +g.target ? Math.min((+g.saved || 0) / +g.target, 1) : 0;
        const need = Math.max((+g.target || 0) - (+g.saved || 0), 0);
        let per = '';
        if (g.date && need) { const n = new Date(), [yy, mm] = g.date.split('-').map(Number); const months = Math.max(1, (yy - n.getFullYear()) * 12 + mm - (n.getMonth() + 1)); per = `${rm0(need / months)}/mo · ${months} mo`; }
        return `<button class="goal" data-edit="goals" data-id="${esc(g.id)}"><div class="t"><b>${esc(g.name)}</b><strong class="num">${pctTxt(p)}%</strong></div>
          <div class="mbar"><i style="width:${p * 100}%"></i></div>
          <small class="num"><span>${p >= 1 ? 'Reached!' : `${rm0(+g.saved || 0)} of ${rm0(+g.target || 0)}`}</span><span>${per}</span></small></button>`;
      }).join('') : '<p class="empty">Saving for a holiday, a car or a house? Add it here.</p>'}
    </section>
    <section class="card"><h2>${longMonth(ui.ym)} moves</h2>
      ${moves.length ? `<ul class="list">${moves.map(x => `<li><button class="it" data-edit="savings" data-id="${esc(x.id)}"><span class="dot ${x.kind === 'ef' ? 'aqua' : 'lime'}">${x.kind === 'ef' ? 'EF' : 'SV'}</span><span class="m"><b>${esc(x.note || (x.kind === 'ef' ? 'Emergency fund' : 'Savings'))}</b><small>${x.kind === 'ef' ? 'Emergency fund' : 'Savings'} · ${fmtDay(x.date)}</small></span><span class="v num ${x.amount < 0 ? 'neg' : ''}">${x.amount > 0 ? '+' : ''}${rm(+x.amount)}</span></button></li>`).join('')}</ul>` : '<p class="empty">No deposits yet this month.</p>'}
    </section>`;
  },
};

const TABS = [
  ['home', 'Home', '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'],
  ['spend', 'Spending', '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M7 15h4"/>'],
  ['income', 'Income', '<path d="M12 19V5M6 11l6-6 6 6"/>'],
  ['debts', 'Debts', '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8h-8z" fill="currentColor"/>'],
  ['savings', 'Savings', '<path d="M5 11a7 6 0 0 1 13-2h2v4h-2a7 6 0 0 1-3 3v3h-3v-2h-3v2H6v-4a6 6 0 0 1-1-4z"/><circle cx="15" cy="10" r=".8" fill="currentColor"/>'],
];
function render() {
  $('mlabel').textContent = mLabel(ui.ym);
  $('tabs').innerHTML = TABS.map(([k, l, p]) => `<button data-tab="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>${l}</button>`).join('');
  $('view').innerHTML = views[ui.tab]();
  $('fab').hidden = !(ui.tab === 'home' || ui.tab === 'spend');
}

/* ---------- fun ---------- */
function confetti(el) {
  if (reduce || !el) return;
  const r = el.getBoundingClientRect(), cols = ['#3D5AFE', '#C8F04A', '#FF7EB6', '#3DD9C1'];
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('span'); s.className = 'conf';
    const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 90;
    s.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;background:${cols[i % 4]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--r:${Math.random() * 540}deg`;
    document.body.appendChild(s); setTimeout(() => s.remove(), 950);
  }
}

/* ---------- sheets ---------- */
function field(f) {
  const v = esc(f.value ?? '');
  if (f.type === 'seg') return `<div class="fld"><span>${f.label}</span><div class="seg" data-seg="${f.id}">${f.options.map(([k, l]) => `<button type="button" data-val="${esc(k)}" aria-pressed="${k === f.value}">${l}</button>`).join('')}</div><input type="hidden" id="f_${f.id}" value="${v}"></div>`;
  if (f.type === 'select') return `<label class="fld"><span>${f.label}</span><select id="f_${f.id}">${f.options.map(o => `<option ${o === f.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
  const t = {money: 'text', num: 'text', date: 'date', text: 'text'}[f.type];
  const im = f.type === 'money' ? 'inputmode="decimal"' : f.type === 'num' ? 'inputmode="numeric"' : '';
  return `<label class="fld"><span>${f.label}</span><input id="f_${f.id}" type="${t}" ${im} value="${v}" ${f.ph ? `placeholder="${esc(f.ph)}"` : ''} class="${f.big ? 'amt' : ''}" autocomplete="off"></label>`;
}
function openSheet(kind, id, title, rows, onSave, onDel) {
  cur = {kind, id, onSave};
  $('sheet').innerHTML = `<div class="grab"></div><header><h2>${title}</h2><button class="ib gear" data-close aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
    <form id="form" novalidate>${rows.map(r => Array.isArray(r) ? `<div class="two">${r.map(field).join('')}</div>` : typeof r === 'string' ? r : field(r)).join('')}
    <p class="err" id="err" role="alert"></p><button class="cta" type="submit">Save</button>${onDel ? '<button type="button" class="del" id="delBtn">Delete</button>' : ''}</form>`;
  $('scrim').classList.add('on');
  $('form').onsubmit = async e => {
    e.preventDefault();
    const err = await onSave(vals());
    if (err) { $('err').textContent = err; return; }
    closeSheet();
  };
  if (onDel) { let armed = false; $('delBtn').onclick = async () => { if (!armed) { armed = true; $('delBtn').textContent = 'Tap again to delete'; return; } await onDel(); closeSheet(); toast('Deleted'); }; }
  const first = $('sheet').querySelector('input.amt');
  if (first && !id) setTimeout(() => first.focus(), 60);
}
const vals = () => Object.fromEntries([...$('sheet').querySelectorAll('[id^=f_]')].map(e => [e.id.slice(2), e.value.trim()]));
const money = s => { const n = parseFloat(String(s).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
function closeSheet() { $('scrim').classList.remove('on'); $('sheet').innerHTML = ''; cur = null; }
let tt; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 1900); }
const defDate = () => today().startsWith(ui.ym) ? today() : ui.ym + '-01';
const find = (c, id) => state[c].find(x => x.id === id);

const open = {
  expenses(id) {
    const x = id ? find('expenses', id) : null;
    const cats = state.settings.cats.map(c => c.name);
    if (x?.cat && !cats.includes(x.cat)) cats.push(x.cat);
    openSheet('expenses', id, x ? 'Edit expense' : 'New expense', [
      {id: 'amount', label: 'Amount (RM)', type: 'money', big: true, value: x?.amount ?? '', ph: '0.00'},
      {id: 'cat', label: 'Category', type: 'select', options: cats, value: x?.cat ?? (sortDesc(state.expenses)[0]?.cat || (cats.includes('Food & Drinks') ? 'Food & Drinks' : cats[0]))},
      {id: 'note', label: 'Description (optional)', type: 'text', value: x?.note ?? '', ph: 'e.g. Lunch with team'},
      [{id: 'date', label: 'Date', type: 'date', value: x?.date ?? defDate()}, {id: 'method', label: 'Paid with', type: 'select', options: PAY_METHODS, value: x?.method ?? 'Debit Card'}],
    ], async v => {
      const amount = money(v.amount);
      if (!(amount > 0)) return 'Enter an amount above 0.';
      if (!v.date) return 'Pick a date.';
      await store.put('expenses', {id: id || uid(), amount, cat: v.cat, b: state.settings.cats.find(c => c.name === v.cat)?.b || 'need', note: v.note, date: v.date, method: v.method, t: x?.t || Date.now()});
      toast(id ? 'Updated' : 'Logged – nice one');
    }, id && (() => store.del('expenses', id)));
  },
  income(id) {
    const x = id ? find('income', id) : null;
    openSheet('income', id, x ? 'Edit income' : 'Money in', [
      {id: 'amount', label: 'Amount (RM)', type: 'money', big: true, value: x?.amount ?? '', ph: '0.00'},
      {id: 'type', label: 'Type', type: 'select', options: INCOME_TYPES, value: x?.type ?? 'Salary'},
      [{id: 'date', label: 'Date received', type: 'date', value: x?.date ?? defDate()}, {id: 'note', label: 'Note', type: 'text', value: x?.note ?? '', ph: 'e.g. Dec salary'}],
      '<p class="empty">Use take-home pay (after EPF, SOCSO, EIS and PCB).</p>',
    ], async v => {
      const amount = money(v.amount);
      if (!(amount > 0)) return 'Enter an amount above 0.';
      if (!v.date) return 'Pick a date.';
      await store.put('income', {id: id || uid(), amount, type: v.type, date: v.date, note: v.note, t: x?.t || Date.now()});
      if (!id) confetti($('fab'));
      toast(id ? 'Updated' : 'Payday! Income added');
    }, id && (() => store.del('income', id)));
  },
  debts(id) {
    const d = id ? find('debts', id) : null;
    openSheet('debts', id, d ? 'Edit debt' : 'New debt', [
      {id: 'name', label: 'Name', type: 'text', value: d?.name ?? '', ph: 'e.g. Car loan'},
      [{id: 'type', label: 'Type', type: 'select', options: DEBT_TYPES, value: d?.type ?? 'Car Loan'}, {id: 'lender', label: 'Lender', type: 'text', value: d?.lender ?? '', ph: 'Bank / person'}],
      [{id: 'original', label: 'Original amount', type: 'money', value: d?.original ?? '', ph: 'For % paid off'}, {id: 'balance', label: 'Balance now (RM)', type: 'money', value: d?.balance ?? ''}],
      [{id: 'monthly', label: 'Monthly payment', type: 'money', value: d?.monthly ?? ''}, {id: 'due', label: 'Due day (1–31)', type: 'num', value: d?.due ?? ''}],
      [{id: 'rate', label: 'Interest % p.a.', type: 'money', value: d?.rate ?? ''}, {id: 'end', label: 'End date', type: 'date', value: d?.end ?? ''}],
      ...(d ? [{id: 'paidNow', label: `Paid in ${longMonth(ui.ym)} (RM)`, type: 'money', value: d.pay?.[ui.ym] ?? ''}] : []),
    ], async v => {
      if (!v.name) return 'Give this debt a name.';
      const n = k => { const x = money(v[k]); return isFinite(x) ? x : ''; };
      const pay = {...(d?.pay || {})};
      if (d) { const p = money(v.paidNow); if (p > 0) pay[ui.ym] = p; else delete pay[ui.ym]; }
      await store.put('debts', {id: id || uid(), name: v.name, type: v.type, lender: v.lender, balance: n('balance'), monthly: n('monthly'), due: v.due.replace(/\D/g, '').slice(0, 2), rate: n('rate'), original: n('original'), end: v.end, pay});
      toast(id ? 'Updated' : 'Debt added – let\'s crush it');
    }, id && (() => store.del('debts', id)));
  },
  savings(id) {
    const x = id ? find('savings', id) : null;
    openSheet('savings', id, x ? 'Edit entry' : 'Savings move', [
      {id: 'kind', label: 'Account', type: 'seg', options: [['sav', 'Savings'], ['ef', 'Emergency fund']], value: x?.kind ?? 'sav'},
      {id: 'dir', label: 'Type', type: 'seg', options: [['in', 'Deposit'], ['out', 'Withdraw']], value: x && x.amount < 0 ? 'out' : 'in'},
      {id: 'amount', label: 'Amount (RM)', type: 'money', big: true, value: x ? Math.abs(x.amount) : '', ph: '0.00'},
      [{id: 'date', label: 'Date', type: 'date', value: x?.date ?? defDate()}, {id: 'note', label: 'Note', type: 'text', value: x?.note ?? ''}],
    ], async v => {
      const amount = money(v.amount);
      if (!(amount > 0)) return 'Enter an amount above 0.';
      if (!v.date) return 'Pick a date.';
      await store.put('savings', {id: id || uid(), kind: v.kind, amount: v.dir === 'out' ? -amount : amount, date: v.date, note: v.note, t: x?.t || Date.now()});
      if (!id && v.dir === 'in') { confetti(document.querySelector('.hero')); toast('Saved – future you says thanks'); } else toast('Saved');
    }, id && (() => store.del('savings', id)));
  },
  goals(id) {
    const g = id ? find('goals', id) : null;
    openSheet('goals', id, g ? 'Edit goal' : 'New goal', [
      {id: 'name', label: 'Goal', type: 'text', value: g?.name ?? '', ph: 'e.g. Holiday'},
      [{id: 'target', label: 'Target (RM)', type: 'money', value: g?.target ?? ''}, {id: 'saved', label: 'Saved so far', type: 'money', value: g?.saved ?? ''}],
      {id: 'date', label: 'Target date', type: 'date', value: g?.date ?? ''},
    ], async v => {
      if (!v.name) return 'Name your goal.';
      const target = money(v.target);
      if (!(target > 0)) return 'Enter a target above 0.';
      const saved = money(v.saved);
      await store.put('goals', {id: id || uid(), name: v.name, target, saved: isFinite(saved) ? saved : 0, date: v.date});
      toast((isFinite(saved) && saved >= target) ? 'Goal reached!' : 'Goal saved');
    }, id && (() => store.del('goals', id)));
  },
  settings() {
    const S = state.settings;
    const catRows = S.cats.map((c, i) => catRow(c, i)).join('');
    openSheet('settings', null, 'Settings', [
      `<h3 style="font-size:18px;margin-top:6px">Your split</h3><p class="empty">Slide to change. The summary below updates as you go, using ${longMonth(ui.ym)}'s income.</p>
       <div id="splitBox">${BUCKETS.map(b => `<div class="sl"><div class="slt"><span>${b.name}</span><b id="pv_${b.k}" class="num">${S.split[b.k]}%</b></div>
         <div class="slr"><button type="button" class="ib step" data-step="${b.k}" data-d="-1" aria-label="${b.name} minus 1%">−</button><input type="range" id="f_${b.k}" min="0" max="100" step="1" value="${S.split[b.k]}" style="accent-color:${b.col === '#C8F04A' ? '#8DB31A' : b.col}" aria-label="${b.name} %"><button type="button" class="ib step" data-step="${b.k}" data-d="1" aria-label="${b.name} plus 1%">+</button></div></div>`).join('')}</div>
       <div class="card prev" id="preview"></div>`,
      '<h3 style="font-size:18px;margin-top:18px">Starting balances</h3>',
      [{id: 'startSav', label: 'Savings already have', type: 'money', value: S.startSav}, {id: 'startEf', label: 'Emergency fund already have', type: 'money', value: S.startEf}],
      [{id: 'efMonths', label: 'Emergency goal (months)', type: 'num', value: S.efMonths}, {id: 'essentials', label: 'Monthly essentials (RM)', type: 'money', value: S.essentials}],
      `<h3 style="font-size:18px;margin-top:18px">Expense categories</h3><div id="cats">${catRows}</div><button type="button" class="cta ghost" id="addCat">+ Add category</button>`,
      `<h3 style="font-size:18px;margin-top:22px">Backup to iCloud Drive</h3>
       <p class="empty">Your data is stored on this phone. Export now and then: choose <b>Save to Files → iCloud Drive</b>. Import restores from that file.</p>
       <div class="two"><button type="button" class="cta ghost" id="expBtn">Export backup</button><label class="cta ghost filebtn">Import backup<input type="file" id="impFile" accept="application/json,.json" hidden></label></div>
       <p class="err" id="impMsg" role="status"></p><button type="button" class="cta" id="impGo" hidden>Replace my data with this backup</button>`,
    ], async v => {
      const split = {commit: +v.commit || 0, sav: +v.sav || 0, reward: +v.reward || 0, ef: +v.ef || 0};
      const t = split.commit + split.sav + split.reward + split.ef;
      if (Math.abs(t - 100) > 0.001) return `Your split adds up to ${t}%. It needs to be 100%.`;
      const cats = [...$('cats').querySelectorAll('.catrow')].map(r => ({name: r.querySelector('input').value.trim(), b: r.querySelector('select').value})).filter(c => c.name);
      if (!cats.length) return 'Keep at least one category.';
      const num = k => { const x = money(v[k]); return isFinite(x) ? x : 0; };
      await store.settings({split, startSav: num('startSav'), startEf: num('startEf'), efMonths: num('efMonths'), essentials: num('essentials'), cats});
      toast('Settings saved');
    });
    let pending = null;
    $('expBtn').onclick = exportBackup;
    $('impFile').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const {d, when} = await readBackup(f); pending = d;
        $('impMsg').textContent = `Backup from ${when}: ${d.expenses.length} expenses, ${d.debts?.length || 0} debts. This replaces everything in the app.`; $('impGo').hidden = false; }
      catch (err) { pending = null; $('impGo').hidden = true; $('impMsg').textContent = "That file isn't a My Money backup."; }
    };
    $('impGo').onclick = () => { if (!pending) return; restore(pending); closeSheet(); toast('Backup restored'); };
    $('splitBox').addEventListener('input', splitPreview);
    splitPreview();
    $('addCat').onclick = () => { $('cats').insertAdjacentHTML('beforeend', catRow({name: '', b: 'need'}, Date.now())); $('cats').lastElementChild.querySelector('input').focus(); };
  },
};
const catRow = (c, i) => `<div class="catrow"><input id="c_n${i}" value="${esc(c.name)}" aria-label="Category name" placeholder="Category"><select id="c_b${i}" aria-label="Bucket"><option value="need" ${c.b === 'need' ? 'selected' : ''}>Commitment</option><option value="reward" ${c.b === 'reward' ? 'selected' : ''}>Reward</option></select><button type="button" class="ib" data-rmcat aria-label="Remove category"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;

/* ---------- events ---------- */
const shiftMonth = n => { const [y, m] = ui.ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); ui.ym = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; render(); };
$('prev').onclick = () => shiftMonth(-1);
$('next').onclick = () => shiftMonth(1);
$('gear').onclick = () => open.settings();
$('fab').onclick = () => open.expenses();
const go = {split: () => open.settings(), addIncome: () => open.income(), addDebt: () => open.debts(), addDeposit: () => open.savings(), addGoal: () => open.goals(), spend: () => { ui.tab = 'spend'; render(); scrollTo(0, 0); }};
document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) { if (e.target === $('scrim')) closeSheet(); return; }
  const d = t.dataset;
  if (d.tab) { ui.tab = d.tab; render(); scrollTo(0, 0); }
  else if (d.go) go[d.go]();
  else if (d.edit) open[d.edit](d.id);
  else if (d.filter) { ui.filter = d.filter; render(); }
  else if ('close' in d) closeSheet();
  else if ('rmcat' in d) t.parentElement.remove();
  else if (d.step) { const r = $('f_' + d.step); r.value = Math.min(100, Math.max(0, +r.value + +d.d)); splitPreview(); }
  else if (d.val !== undefined) { const seg = t.parentElement; seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === t)); $('f_' + seg.dataset.seg).value = d.val; }
  else if (d.pay || d.unpay) {
    const x = find('debts', d.pay || d.unpay); if (!x) return;
    const pay = {...(x.pay || {})};
    if (d.pay) pay[ui.ym] = +x.monthly || 0; else delete pay[ui.ym];
    if (d.pay && !pay[ui.ym]) { open.debts(x.id); return; }
    if (d.pay) confetti(t);
    t.disabled = true;
    await store.put('debts', {...x, pay}).catch(() => {});
    const p = debtInfo({...x, pay}).pct;
    toast(d.pay ? (p >= 1 ? 'Debt-free! Amazing' : `Paid! ${pctTxt(p)}% done`) : 'Payment removed');
  }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && cur) closeSheet(); });

/* ---------- start ---------- */
load();
render();
setStatus('');
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
