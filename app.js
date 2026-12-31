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
  {k:'commit', name:'Expenses & Commitment', short:'Commitment', kind:'spend', ring:'#FFFFFF', col:'#3CCB8D', slider:'#1FA672'},
  {k:'sav', name:'Savings', short:'Savings', kind:'save', ring:'#FFC233', col:'#FFD166', slider:'#E5A400'},
  {k:'reward', name:'Self Rewards', short:'Self Rewards', kind:'spend', ring:'#FF7EB6', col:'#FF9EC4', slider:'#F0609E'},
  {k:'ef', name:'Emergency Fund', short:'Emergency', kind:'save', ring:'#5AA9FF', col:'#8EC5FF', slider:'#3D8EF0'},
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
const BANKS = ['Maybank','CIMB','Public Bank','RHB','Hong Leong','AmBank','Bank Islam','Bank Rakyat','BSN','Affin','Alliance','OCBC','HSBC','UOB','Standard Chartered','GXBank','AEON Bank','Boost Bank','Other'];
const BILL_CATS = ['Phone','Internet','Streaming','Music','Utilities','Insurance / Takaful','Gym','Apps & Cloud','Rent','Other'];
const COLLS = ['income','expenses','debts','savings','goals','cards','bills'];

const state = {settings: structuredClone(DEFAULTS), income: [], expenses: [], debts: [], savings: [], goals: [], cards: [], bills: []};
const ui = {tab: 'home', ym: today().slice(0, 7), filter: 'all', dview: 'loans'};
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
/* A salary that comes at the end of a month can be for the next one (`for` on the income entry). From that day on, everything
   paid counts in the new month, while every entry keeps its real date. Card cycles and due dates always use the real date. */
const nextYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; };
// The months that started early: {'2027-01': '2026-12-28'}.
function starts() {
  const o = {};
  for (const x of state.income) if (x.for && x.date && x.for === nextYm(x.date.slice(0, 7)) && !(o[x.for] <= x.date)) o[x.for] = x.date;
  return o;
}
const monthOf = (date, st = starts()) => { const m = (date || '').slice(0, 7); if (!m) return ''; const n = nextYm(m); return st[n] && date >= st[n] ? n : m; };
const nowYm = () => monthOf(today());
const inMonth = (x, ym, st) => (x.for || monthOf(x.date, st)) === ym;
// Bills and loans are kept under the month they are for (k), but count in the month whose money paid them.
const billsIn = (ym, st = starts()) => state.bills.flatMap(b => Object.entries(b.paid || {}).filter(([k, p]) => (p.m || (p.date ? monthOf(p.date, st) : k)) === ym).map(([, p]) => ({...p, b})));
const loansIn = (ym, st = starts()) => state.debts.reduce((t, d) => t + Object.entries(d.pay || {}).reduce((a, [k, v]) => a + ((d.paidOn?.[k] ? monthOf(d.paidOn[k], st) : k) === ym ? +v || 0 : 0), 0), 0);
const bucketOf = x => state.settings.cats.find(c => c.name === x.cat)?.b || x.b || 'need';
function calc(ym) {
  const S = state.settings, st = starts(), bills = billsIn(ym, st);
  const income = sum(state.income.filter(x => inMonth(x, ym, st)));
  const exp = state.expenses.filter(x => inMonth(x, ym, st));
  const needs = sum(exp.filter(x => bucketOf(x) === 'need'));
  const reward = sum(exp.filter(x => bucketOf(x) === 'reward'));
  const debt = loansIn(ym, st);
  const sav = sum(state.savings.filter(x => x.kind === 'sav' && inMonth(x, ym, st)));
  const ef = sum(state.savings.filter(x => x.kind === 'ef' && inMonth(x, ym, st)));
  const billsReward = sum(bills.filter(p => p.b.b === 'reward')), billsNeed = sum(bills) - billsReward;
  const actual = {commit: needs + debt + billsNeed, sav, reward: reward + billsReward, ef};
  // The split is a share of salary only. Side income, allowance and claims still count in the month's income and money left.
  // Someone who never logs a salary gets the split on all their income instead, so their budgets still work.
  const noSalary = !state.income.some(x => x.type === 'Salary');
  const base = noSalary ? income : sum(state.income.filter(x => x.type === 'Salary' && inMonth(x, ym, st)));
  const budget = Object.fromEntries(BUCKETS.map(b => [b.k, base * (+S.split[b.k] || 0) / 100]));
  // Budgets go down when a credit card is used. Income only goes down when the card is paid, so nothing is taken twice.
  const onCard = sum(exp.filter(x => x.method === 'Credit Card')) + sum(bills.filter(p => p.card));
  const cardPaid = state.cards.reduce((t, c) => t + sum((c.payments || []).filter(x => inMonth(x, ym, st))), 0);
  const out = actual.commit + sav + actual.reward + ef - onCard + cardPaid;
  return {income, base, baseName: noSalary ? 'income' : 'salary', needs, debt, bills: billsNeed + billsReward, actual, budget, onCard, cardPaid, out, left: income - out, exp, from: st[ym] || ''};
}
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const onDay = (y, m, day) => new Date(y, m, Math.min(Math.max(+day || 1, 1), new Date(y, m + 1, 0).getDate()));
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysTo = s => Math.round((parse(s) - parse(today())) / 864e5);
const ord = n => n + (['th','st','nd','rd'][(n % 10 < 4 && Math.floor(n / 10) % 10 !== 1) ? n % 10 : 0]);
const nice = s => { const d = parse(s); return `${d.getDate()} ${MN[d.getMonth()]}`; };
const when = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 ? `in ${n} days` : n === -1 ? '1 day late' : `${-n} days late`;
// Statement dates around `ref`. Spending on the statement day still belongs to the cycle that closes that day,
// so a cycle runs from the day after one statement up to and including the next. `stmt` is the latest statement out.
function cycleOf(c, ref = today()) {
  const r = parse(ref), S = +c.stmtDay || 1, at = n => iso(onDay(r.getFullYear(), r.getMonth() + n, S));
  const stmt = at(0) <= ref ? at(0) : at(-1);
  // A statement added on the statement day itself has closed that cycle already.
  const k = at(0) < ref || (c.stmtFor === ref && at(0) === ref) ? 0 : -1;
  return {stmt, prev: at(k - 1), last: at(k), next: at(k + 1), at: n => at(k + n)};
}
function dueAfter(c, stmt) {
  const s = parse(stmt), D = +c.dueDay || 1;
  let d = onDay(s.getFullYear(), s.getMonth(), D);
  if (d <= s) d = onDay(s.getFullYear(), s.getMonth() + 1, D);
  return iso(d);
}
const cardLabel = c => c ? `${c.bank || 'Card'}${c.name ? ' ' + c.name : ''}` : 'Credit card';
// Everything put on a card after one date and up to another: expenses paid with it plus bills paid with it.
function cardItems(c, after, upto) {
  const inR = d => d && d > after && d <= upto;
  return [...state.expenses.filter(x => x.method === 'Credit Card' && x.cardId === c.id && inR(x.date)).map(x => ({go: 'expenses', id: x.id, name: x.note || x.cat, cat: x.cat, date: x.date, amount: +x.amount || 0, reward: bucketOf(x) === 'reward'})),
    ...state.bills.flatMap(b => Object.values(b.paid || {}).filter(p => p.card === c.id && inR(p.date)).map(p => ({go: 'bills', id: b.id, name: b.name, cat: 'Bill', date: p.date, amount: +p.amount || 0, reward: b.b === 'reward'})))]
    .sort((a, b) => b.date.localeCompare(a.date));
}
// Credit card entries whose card is no longer in the app, for example after it was deleted and added again.
const lostCard = id => !state.cards.some(c => c.id === id);
const lostItems = () => [...state.expenses.filter(x => x.method === 'Credit Card' && lostCard(x.cardId)), ...state.bills.filter(b => b.method === 'Credit Card' && (lostCard(b.cardId) || Object.values(b.paid || {}).some(p => lostCard(p.card))))];
async function linkLost(cardId) {
  for (const x of lostItems()) {
    if (x.date) await store.put('expenses', {...x, cardId});
    else await store.put('bills', {...x, cardId: lostCard(x.cardId) ? cardId : x.cardId, paid: Object.fromEntries(Object.entries(x.paid || {}).map(([m, p]) => [m, lostCard(p.card) ? {...p, card: cardId} : p]))});
  }
}
function cardInfo(c) {
  const cy = cycleOf(c), base = c.stmtFor || cy.last;
  const now = cardItems(c, cy.last, cy.next), before = cardItems(c, cy.prev, cy.last);
  const stmt = c.stmtFor ? +c.stmtBal || 0 : 0;
  const paid = (c.payments || []).filter(p => p.date > base).reduce((t, p) => t + (+p.amount || 0), 0);
  const spentCycle = sum(now), spentSince = sum(cardItems(c, base, cy.next));
  // No statement added yet: what was logged in the last cycle is still owed until a payment is recorded.
  const os = c.stmtFor ? stmt - paid + spentSince : Math.max(sum(before) - paid, 0) + spentCycle, toPay = Math.max(stmt - paid, 0);
  const due = c.stmtFor ? dueAfter(c, c.stmtFor) : dueAfter(c, cy.last);
  const limit = +c.limit || 0;
  return {cy, now, before, stmt, paid, spentCycle, os, toPay, due, dueIn: daysTo(due), stale: !!c.stmtFor && c.stmtFor < cy.stmt,
    limit, avail: limit ? limit - os : 0, util: limit ? Math.min(Math.max(os / limit, 0), 1) : 0};
}
const payLabel = x => x.method === 'Credit Card' ? cardLabel(state.cards.find(c => c.id === x.cardId)) : x.method === 'Debit Card' && x.bank ? `${x.bank} debit` : x.method === 'Online Transfer' && x.bank ? `${x.bank} transfer` : x.method || '';
// Where the money came from: grouped by bank (debit, transfer and that bank's credit cards together), else by method.
function bySource(items) {
  const g = {};
  for (const {amount, method, bank, cardId} of items) {
    let key, part;
    if (method === 'Credit Card') { const c = state.cards.find(k => k.id === cardId); key = c?.bank || 'Credit card'; part = c ? `${c.name || 'Credit card'} (credit)` : 'Credit card'; }
    else if (BANK_METHODS.includes(method) && bank) { key = bank; part = method === 'Debit Card' ? 'Debit card' : 'Transfer'; }
    else { key = method || 'Other'; part = ''; }
    const o = g[key] ||= {name: key, total: 0, n: 0, bank: !!(bank || method === 'Credit Card'), parts: {}};
    o.total += +amount || 0; o.n++;
    if (part) o.parts[part] = (o.parts[part] || 0) + (+amount || 0);
  }
  return Object.values(g).sort((a, b) => b.total - a.total);
}
// Bills keep their payments in `paid`, loans in `pay`; both repeat every month on day `due`, starting in month `from` if set.
const paidIn = (b, ym) => (b.paid || b.pay)?.[ym];
const billDue = (b, ym) => iso(onDay(+ym.slice(0, 4), +ym.slice(5) - 1, b.due || 1));
// The next date this bill has to be paid: this month's (even if late), or a later one if that is paid or the bill starts later.
function nextDue(b) {
  let ym = today().slice(0, 7); if (b.from > ym) ym = b.from;
  while (paidIn(b, ym)) ym = iso(new Date(+ym.slice(0, 4), +ym.slice(5), 1)).slice(0, 7);
  return billDue(b, ym);
}
const daysLeft = n => n === 0 ? 'Due today' : n < 0 ? when(n) : `${n} day${n > 1 ? 's' : ''} left`;
function billState(b, ym) {
  if (paidIn(b, ym)) return {paid: true, txt: 'Paid', cls: 'ok'};
  const due = billDue(b, ym), n = daysTo(due);
  if (b.from > ym) return {paid: false, wait: true, txt: 'Not started', cls: '', n: Infinity};
  if (ym < today().slice(0, 7)) return {paid: false, txt: 'Not paid', cls: 'bad', n};
  if (ym > today().slice(0, 7)) return {paid: false, txt: daysLeft(n), cls: '', n, due};
  return {paid: false, txt: daysLeft(n), cls: n < 0 ? 'bad' : n <= 3 ? 'warn' : '', n, due};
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
const dayAfter = s => { const d = parse(s); d.setDate(d.getDate() + 1); return iso(d); };
const cycleTxt = (a, b) => `${nice(dayAfter(a))} – ${nice(b)}`;
// What was put on a card in one cycle, split into Commitment and Self Rewards.
function cardList(items) {
  const rw = sum(items.filter(x => x.reward)), row = x => `<li><button class="it" data-edit="${x.go}" data-id="${esc(x.id)}"><span class="m"><b>${esc(x.name)}</b><small>${nice(x.date)}${x.cat === x.name ? '' : ' · ' + esc(x.cat)}</small></span><span class="v num">${rm(x.amount)}<small class="bk ${x.reward ? 'reward' : ''}">${x.reward ? 'Self Rewards' : 'Commitment'}</small></span></button></li>`;
  return `<div class="cks num"><div><small><i></i>Commitment</small><b>${rm(sum(items) - rw)}</b></div><div><small><i class="reward"></i>Self Rewards</small><b>${rm(rw)}</b></div></div>
    <ul class="list">${items.slice(0, 5).map(row).join('')}</ul>${items.length > 5 ? `<details class="cmore"><summary>Show ${items.length - 5} more</summary><ul class="list">${items.slice(5).map(row).join('')}</ul></details>` : ''}`;
}
const milestone = p => p >= 1 ? 'Debt-free!' : p >= .75 ? 'Almost there' : p >= .5 ? 'Over halfway' : p >= .25 ? 'Quarter done' : p > 0 ? 'On the way' : 'Just started';
const span = m => { const y = Math.floor(m / 12), mo = m % 12; return [y ? `${y} yr${y > 1 ? 's' : ''}` : '', mo ? `${mo} mo` : ''].filter(Boolean).join(' '); };
const mLabel = ym => { const [y, m] = ym.split('-'); return `${MN[+m - 1]} ${y.slice(2)}`; };
const longMonth = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleString('en-MY', {month: 'long'});
const fmtDay = d => { const [, m, dd] = d.split('-'); return `${+dd} ${MN[+m - 1]}`; };
const initials = s => (s || '?').split(/[^A-Za-z]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const pctTxt = p => Math.round(p * 100);

/* ---------- New Year theme ---------- */
const burst = (x, y, R, col, cls = '', n = 14) => `<g class="twk ${cls}" stroke="${col}" stroke-width="${(R / 13).toFixed(1)}" stroke-linecap="round">${Array.from({length: n}, (_, i) => { const a = i / n * Math.PI * 2, r = i % 2 ? R * .72 : R, c = Math.cos(a), s = Math.sin(a); return `<path d="M${(x + c * r * .42).toFixed(1)} ${(y + s * r * .42).toFixed(1)}L${(x + c * r * .82).toFixed(1)} ${(y + s * r * .82).toFixed(1)}"/><circle cx="${(x + c * r).toFixed(1)}" cy="${(y + s * r).toFixed(1)}" r="${(R / 18).toFixed(1)}" fill="${col}" stroke="none"/>`; }).join('')}</g>`;
const HAT = '<path d="M33 20L55-13 71 14z" fill="#FF86B4" stroke="#171B45" stroke-width="4" stroke-linejoin="round"/><path d="M42 7l21-7M37 14.500l31-7" stroke="#FFCB45" stroke-width="4.500"/><path d="M31 20q21 4 41-6" stroke="#171B45" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="55" cy="-14" r="6.500" fill="#FFF0B8" stroke="#171B45" stroke-width="3"/>';
// For New Year 2027 only: after 31 January 2027 the usual cute money look comes back for good.
const isNY = () => today() >= '2026-12-26' && today() <= '2027-01-31';
// The year being welcomed: next year in December, this year in January.
const newYear = () => { const t = new Date(); return t.getMonth() === 11 ? t.getFullYear() + 1 : t.getFullYear(); };
// Shown only with this theme.
const QUOTE = 'Small savings today, big fireworks later.';
const fireworks = () => `<svg class="fw" viewBox="0 0 358 300" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">${burst(236, 26, 15, '#FFCB45')}${burst(318, 238, 38, '#FF86B4', 'b')}${burst(338, 150, 17, '#86C5FF', 'c')}</svg>`;
function yearBanner() {
  if (!isNY()) return '';
  const y = newYear(), n = daysTo(`${y}-01-01`);
  return `<section class="nyb"><div><svg viewBox="0 0 24 24" aria-hidden="true">${burst(12, 12, 10.500, '#171B45', '', 8)}</svg><span>${n > 0 ? `${n} day${n > 1 ? 's' : ''} to the new year` : 'Happy New Year!'}</span><b>${y}</b></div><p>${esc(QUOTE)}</p></section>`;
}

/* ---------- pieces ---------- */
// Duit the coin buddy. mood: happy | worried | star
function buddy(mood = 'happy', cls = '') {
  const eyes = mood === 'star'
    ? '<path d="M36 40l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8zM64 40l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="#2B2140"/>'
    : mood === 'worried'
      ? '<ellipse cx="38" cy="49" rx="4.2" ry="5.2" fill="#2B2140"/><ellipse cx="62" cy="49" rx="4.2" ry="5.2" fill="#2B2140"/><path d="M31 39l12 4M69 39l-12 4" stroke="#2B2140" stroke-width="3.5" stroke-linecap="round"/>'
      : '<path d="M32 50q6-8 12 0M56 50q6-8 12 0" stroke="#2B2140" stroke-width="4" fill="none" stroke-linecap="round"/>';
  const mouth = mood === 'worried' ? '<path d="M40 67q5-5 10 0t10 0" stroke="#2B2140" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    : mood === 'star' ? '<path d="M38 61q12 16 24 0z" fill="#2B2140"/><path d="M44 66q6 4 12 0" stroke="#FF7EB6" stroke-width="3" fill="none" stroke-linecap="round"/>'
    : '<path d="M40 62q10 10 20 0" stroke="#2B2140" stroke-width="4" fill="none" stroke-linecap="round"/>';
  const extra = mood === 'worried' ? '<path d="M78 30q5 8 0 11q-5-3 0-11z" fill="#8EC5FF" stroke="#2B2140" stroke-width="2"/>'
    : mood === 'star' ? '<path d="M86 14l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM12 22l1.5 4.5 4.5 1.5-4.5 1.5-1.5 4.5-1.5-4.5-4.5-1.5 4.5-1.5z" fill="#fff" stroke="#2B2140" stroke-width="1.5"/>' : '';
  return `<svg class="buddy ${cls} ${mood}" viewBox="${isNY() ? "0 -24 100 120" : "0 0 100 100"}" aria-hidden="true"><circle cx="50" cy="54" r="40" fill="#FFD166" stroke="#2B2140" stroke-width="4"/>
    <circle cx="50" cy="54" r="31" fill="none" stroke="#F2B53A" stroke-width="3.5"/><path d="M26 30a34 34 0 0 1 20-12" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".7"/>
    ${eyes}<ellipse cx="29" cy="60" rx="6" ry="4" fill="#FF9EC4"/><ellipse cx="71" cy="60" rx="6" ry="4" fill="#FF9EC4"/>${mouth}${extra}${isNY() ? HAT : ''}</svg>`;
}
function mood(c) {
  if (!c.income) return ['happy', "Hi! Add this month's income and let's go."];
  const over = BUCKETS.find(b => b.kind === 'spend' && c.actual[b.k] > c.budget[b.k]);
  if (over) return ['worried', `Uh-oh, ${over.short} is over budget.`];
  if (c.left < 0) return ['worried', 'More went out than came in this month.'];
  if (c.actual.sav >= c.budget.sav && c.actual.ef >= c.budget.ef && c.budget.sav > 0) return ['star', 'Savings targets smashed! You rock.'];
  const near = BUCKETS.find(b => b.kind === 'spend' && c.budget[b.k] > 0 && c.actual[b.k] >= .9 * c.budget[b.k]);
  if (near) return ['worried', `Careful – ${near.short} is almost used up.`];
  return ['happy', c.actual.sav > 0 ? "Nice saving! You're on track." : "You're on track – remember to save!"];
}
function rings(c) {
  const R = [62, 48, 34, 20];
  const used = c.income > 0 ? c.out / c.income : 0;
  return `<svg class="rings" viewBox="0 0 140 140" role="img" aria-label="Bucket rings: ${BUCKETS.map(b => `${b.short} ${c.budget[b.k] ? pctTxt(c.actual[b.k] / c.budget[b.k]) : 0}%`).join(', ')}">
    ${BUCKETS.map((b, i) => {
      const r = R[i], L = 2 * Math.PI * r, p = c.budget[b.k] > 0 ? Math.min(c.actual[b.k] / c.budget[b.k], 1) : 0;
      return `<circle cx="70" cy="70" r="${r}" stroke="rgba(43,33,64,.12)"/><circle cx="70" cy="70" r="${r}" stroke="${b.ring}" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - p)}" transform="rotate(-90 70 70)" ${p ? '' : 'stroke-opacity="0"'}/>`;
    }).join('')}
    <text x="70" y="75">${pctTxt(used)}%</text><text class="lbl" x="70" y="89">paid out</text></svg>`;
}
function tile(b, c) {
  const bud = c.budget[b.k], act = c.actual[b.k], p = bud > 0 ? Math.min(act / bud, 1) : 0, rem = bud - act;
  let tag;
  if (!bud) tag = `<span class="tag">Add ${c.baseName}</span>`;
  else if (b.kind === 'spend') tag = rem < 0 ? `<span class="tag bad">Over ${rm0(-rem)}</span>` : act >= .9 * bud ? `<span class="tag bad">${rm0(rem)} left</span>` : `<span class="tag">${rm0(rem)} left</span>`;
  else tag = rem <= 0 ? '<span class="tag good">Target met</span>' : `<span class="tag">${rm0(rem)} to go</span>`;
  return `<div class="tile ${b.k}"><div class="tt"><span>${b.short}</span><em>${state.settings.split[b.k]}%</em></div>
    <b class="num">${rm0(act)}</b><small class="num">of ${rm0(bud)}</small>
    <div class="mbar"><i style="width:${p * 100}%"></i></div>${tag}</div>`;
}
// What a category is measured against: its bucket's budget this month, or what the bucket has spent when there is no budget yet.
function catBase(c, rows) {
  const one = reward => {
    const budget = c.budget[reward ? 'reward' : 'commit'], name = reward ? 'Self Rewards' : 'Commitment';
    return {name, budget: budget > 0, amount: budget > 0 ? budget : rows.filter(x => x.reward === reward).reduce((t, x) => t + x.v, 0) || 1};
  };
  return {need: one(false), reward: one(true)};
}
const share = (v, base) => { const n = v / base * 100; return n > 0 && n < 1 ? '<1%' : Math.round(n) + '%'; };
// Month summary: budget, used and what's left for each bucket, for any split.
function summary(c, split) {
  const tp = BUCKETS.reduce((t, b) => t + (+split[b.k] || 0), 0);
  let tb = 0, tu = 0;
  const cell = (v, note, cls = '') => `<div class="${cls}">${v}${note ? `<small>${note}</small>` : ''}</div>`;
  const rows = BUCKETS.map(b => {
    const bud = c.base * (+split[b.k] || 0) / 100, used = c.actual[b.k], left = bud - used;
    tb += bud; tu += used;
    const spend = b.kind === 'spend';
    return `<div class="sr"><div class="k"><i style="background:${b.col}"></i>${b.name}<em>${+split[b.k] || 0}%</em></div>
      <div class="g">${cell(rm0(bud))}${cell(rm0(used))}${spend ? cell(rm0(left), left < 0 ? 'over budget' : 'to spend', left < 0 ? 'neg' : '') : cell(left <= 0 ? 'Done' : rm0(left), left <= 0 ? 'target met' : 'to save')}</div></div>`;
  }).join('');
  return `<div class="sum num"><div class="g h"><div>Budget</div><div>Used</div><div>Left</div></div>${rows}
    <div class="sr tot"><div class="k">Total<em>${tp}%</em></div><div class="g">${cell(rm0(tb))}${cell(rm0(tu))}${cell(rm0(tb - tu), '', tb - tu < 0 ? 'neg' : '')}</div></div></div>
    ${c.onCard || c.cardPaid ? `<p class="sumline">Used includes ${rm0(c.onCard)} put on credit cards this month. ${c.cardPaid ? `Card payments of ${rm0(c.cardPaid)} came off your income, not your budgets.` : 'It comes off your income when you pay the card.'}</p>` : ''}
    ${c.base ? `<p class="sumline">Split from ${c.baseName} ${rm0(c.base)}${tp !== 100 ? ` · <b class="${tp > 100 ? 'neg' : ''}">${tp > 100 ? `${tp - 100}% more than your ${c.baseName}` : `${100 - tp}% not planned yet (${rm0(c.base * (100 - tp) / 100)})`}</b>` : ''}</p>${c.income > c.base ? `<p class="sumline">Other income of ${rm0(c.income - c.base)} isn't in the split. It adds to your money left.</p>` : ''}` : `<p class="sumline">Add ${longMonth(ui.ym)}'s ${c.baseName} to see amounts.</p>`}`;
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
    <span class="m"><b>${esc(x.note || x.cat)}</b><small>${esc(x.note ? x.cat : '')}${x.note ? ' · ' : ''}${esc(payLabel(x))}</small></span>
    <span class="v num">${rm(+x.amount)}</span></button></li>`;
}
function dueSoon() {
  if (ui.ym !== nowYm()) return '';
  const items = [];
  for (const b of state.bills) { const n = daysTo(nextDue(b)); if (n <= 7) items.push({n, name: b.name, what: 'Bill', amt: +b.amount || 0, go: 'bills'}); }
  for (const d of state.debts) { if (d.due && debtInfo(d).rem > 0) { const n = daysTo(nextDue(d)); if (n <= 7) items.push({n, name: d.name, what: 'Loan', amt: +d.monthly || 0, go: 'loans'}); } }
  for (const c of state.cards) { const ci = cardInfo(c); if (ci.toPay > 0 && ci.dueIn <= 10) items.push({n: ci.dueIn, name: cardLabel(c), what: 'Card', amt: ci.toPay, go: 'cards'}); }
  if (!items.length) return '';
  items.sort((a, b) => a.n - b.n);
  return `<section class="card"><h2>Due soon</h2><ul class="list">${items.map(i => `<li><button class="it" data-jump="${i.go}"><span class="dot ${i.n < 0 ? 'bad' : i.what === 'Card' ? 'reward' : i.what === 'Bill' ? 'peri' : ''}">${i.what === 'Card' ? 'CC' : esc(initials(i.name))}</span><span class="m"><b>${esc(i.name)}</b><small class="${i.n < 0 ? 'neg' : ''}">${i.what} · ${i.n === 0 ? 'due today' : i.n < 0 ? when(i.n) : 'due ' + when(i.n)}</small></span><span class="v num">${rm0(i.amt)}</span></button></li>`).join('')}</ul></section>`;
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
    ${yearBanner()}
    <section class="hero ${isNY() ? 'night' : ''}" aria-label="This month">${isNY() ? fireworks() : ''}
      ${buddy(mood(c)[0], 'hb')}
      <small>Money left in ${longMonth(ui.ym)}${c.from ? ` · from ${nice(c.from)}` : ''}</small>
      <div class="big num ${c.left < 0 ? 'neg' : ''}">${rm0(c.left)}</div>
      <div class="split">
        ${rings(c)}
        <div class="row num"><div><span>Income</span>${rm0(c.income)}</div><div><span>Paid out</span>${rm0(c.out)}</div>${c.onCard ? `<div><span>Put on card</span>${rm0(c.onCard)}</div>` : ''}</div>
      </div>
      <p class="say">${esc(mood(c)[1])}</p>
    </section>
    ${c.income ? `<div class="tiles">${BUCKETS.map(b => tile(b, c)).join('')}</div>
    <section class="card"><h2>Month summary <button class="a" data-go="split">Adjust split</button></h2>${summary(c, state.settings.split)}</section>` : `<section class="card start">${buddy('happy', 'sb')}<h2>Start your month</h2><p class="empty">Add this month's income and your four buckets light up.</p><button class="cta" data-go="addIncome">Add income</button></section>`}
    ${dueSoon()}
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
    const total = sum(list), of = catBase(c, cats.map(([, o]) => ({v: o.v, reward: o.b === 'reward'})));
    const groups = {};
    for (const x of sortDesc(list)) (groups[x.date] ||= []).push(x);
    const billItems = billsIn(ui.ym).filter(p => ui.filter === 'all' || (p.b.b || 'need') === ui.filter)
      .map(p => ({amount: +p.amount || 0, method: p.b.method, bank: p.b.bank, cardId: p.card || p.b.cardId}));
    const src = bySource([...list, ...billItems]), srcTot = src.reduce((t, o) => t + o.total, 0) || 1;
    const srcCols = ['', 'reward', 'lime', 'aqua', 'peri'];
    const chip = (k, l) => `<button class="chip" data-filter="${k}" aria-pressed="${ui.filter === k}">${l}</button>`;
    return `
    <section class="hero pink"><small>Spent in ${longMonth(ui.ym)}${ui.filter === 'need' ? ' · Commitment' : ui.filter === 'reward' ? ' · Self Rewards' : ''}</small>
      <div class="big num">${rm(total)}</div>
      <div class="row num"><div><span>Needs</span>${rm0(c.needs)}</div><div><span>Rewards</span>${rm0(c.actual.reward)}</div><div><span>Bills</span>${rm0(c.bills)}</div><div><span>Loans</span>${rm0(c.debt)}</div></div>
    </section>
    <div class="chips">${chip('all', 'All')}${chip('need', 'Commitment')}${chip('reward', 'Self Rewards')}</div>
    ${cats.length ? `<section class="card"><h2>Where it went</h2><p class="sub">${c.base ? `Each bar shows how much of ${longMonth(ui.ym)}'s budget the category used.` : `Add ${longMonth(ui.ym)}'s ${c.baseName} to compare with your budget. For now, each bar is a share of what you spent.`}</p>${cats.map(([k, o]) => { const b = of[o.b === 'reward' ? 'reward' : 'need']; return `<div class="cat"><span>${esc(k)}</span><b class="num">${rm(o.v)}</b><div class="mbar"><i class="${o.b === 'reward' ? 'reward' : 'commit'}" style="width:${Math.min(o.v / b.amount, 1) * 100}%"></i></div><small class="num">${esc(share(o.v, b.amount))} of ${b.name}${b.budget ? '' : ' spending'} (${rm0(b.amount)})</small></div>`; }).join('')}</section>` : ''}
    ${src.length ? `<section class="card"><h2>By payment</h2>${src.map((o, i) => `<div class="src">
      <span class="dot ${srcCols[i % 5]}">${esc(o.bank ? initials(o.name) : o.name === 'Cash' ? 'RM' : initials(o.name))}</span>
      <div class="m"><div class="t"><b>${esc(o.name)}</b><b class="num">${rm(o.total)}</b></div>
        <div class="mbar"><i style="width:${o.total / srcTot * 100}%"></i></div>
        <small class="num">${pctTxt(o.total / srcTot)}% of spending · ${o.n} payment${o.n > 1 ? 's' : ''}${Object.keys(o.parts).length ? ' · ' + Object.entries(o.parts).map(([k, v]) => `${esc(k)} ${rm0(v)}`).join(' · ') : ''}</small></div></div>`).join('')}
      <p class="empty">Includes ${longMonth(ui.ym)}'s spending and paid bills${ui.filter !== 'all' ? ' in this bucket' : ''}. Loan instalments aren't included.</p></section>` : ''}
    <section class="card"><h2>Every ringgit</h2>
      ${list.length ? Object.entries(groups).map(([d, xs]) => `<div class="day">${fmtDay(d)} · ${rm(sum(xs))}</div><ul class="list">${xs.map(expItem).join('')}</ul>`).join('') : '<p class="empty">No expenses here yet. Tap + to add one.</p>'}
      <p class="empty">Loan instalments go in Debts and monthly subscriptions in Bills, so they aren't counted twice.</p>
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
    <section class="card"><h2>How it's split</h2><p class="sub">${c.base ? `From ${c.baseName} of ${rm0(c.base)}${c.income > c.base ? `. Other income of ${rm0(c.income - c.base)} isn't split` : ''}.` : `Add ${longMonth(ui.ym)}'s ${c.baseName} to fill these in.`}</p>
      ${BUCKETS.map(b => `<div class="cat"><span>${b.name} · ${S[b.k]}%</span><b class="num">${rm(c.budget[b.k])}</b><div class="mbar"><i class="${b.k}" style="width:${S[b.k] * 2}%"></i></div></div>`).join('')}
      <p class="empty">Pay yourself first: move Savings and Emergency Fund out on payday.</p>
    </section>
    <section class="card"><h2>Entries <button class="a" data-go="addIncome">+ Add</button></h2>
      ${list.length ? `<ul class="list">${list.map(x => `<li><button class="it" data-edit="income" data-id="${esc(x.id)}"><span class="dot lime">${esc(initials(x.type))}</span><span class="m"><b>${esc(x.note || x.type)}</b><small>${esc(x.type)} · ${fmtDay(x.date)}</small></span><span class="v num">+${rm(+x.amount)}</span></button></li>`).join('')}</ul>` : '<p class="empty">No income recorded for this month.</p>'}
    </section>`;
  },
  debts() {
    const sw = `<div class="chips">${[['loans', 'Loans'], ['cards', 'Credit cards']].map(([k, l]) => `<button class="chip" data-dview="${k}" aria-pressed="${ui.dview === k}">${l}</button>`).join('')}</div>`;
    if (ui.dview === 'cards') return sw + views.cards();
    const ds = state.debts.map(d => ({d, ...debtInfo(d)}));
    const totRem = ds.reduce((t, x) => t + x.rem, 0), totBase = ds.reduce((t, x) => t + x.base, 0);
    const overall = totBase ? (totBase - totRem) / totBase : 0;
    const monthly = state.debts.reduce((t, d) => t + (+d.monthly || 0), 0);
    const paidNow = state.debts.reduce((t, d) => t + (+d.pay?.[ui.ym] || 0), 0);
    const mon = MN[+ui.ym.slice(5) - 1];
    const L = 2 * Math.PI * 56;
    return sw + `
    <section class="hero"><small>Debt left (approx.)</small><div class="big num">${rm0(totRem)}</div><div class="split">
      <svg class="rings" viewBox="0 0 140 140" role="img" aria-label="${pctTxt(overall)}% of all debt paid off">
        <circle cx="70" cy="70" r="56" stroke="rgba(43,33,64,.12)" stroke-width="16"/>
        <circle cx="70" cy="70" r="56" stroke="#2B2140" stroke-width="16" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - overall)}" transform="rotate(-90 70 70)" ${overall ? '' : 'stroke-opacity="0"'}/>
        <text x="70" y="76" style="font-size:30px">${pctTxt(overall)}%</text><text class="lbl" x="70" y="92">paid off</text></svg>
      <div class="row num"><div><span>Per month</span>${rm0(monthly)}</div><div><span>Paid ${mon}</span>${rm0(paidNow)}</div></div>
    </div></section>
    ${ds.length ? ds.sort((a, b) => (+a.d.due || 99) - (+b.d.due || 99)).map(({d, rem, base, pct, months}) => {
      const thisM = +d.pay?.[ui.ym] || 0, st = d.due && rem > 0 ? billState(d, ui.ym) : null, nx = st && nextDue(d);
      return `<section class="debt"><div class="hd"><span class="dot">${esc(initials(d.type || d.name))}</span><div class="m"><h3>${esc(d.name)}</h3><small>${esc([d.type, d.lender].filter(Boolean).join(' · '))}</small>${st ? `<small class="dl">${st.paid || st.wait ? `Next due ${nice(nx)} · ${daysLeft(daysTo(nx))}` : `Due ${nice(billDue(d, ui.ym))}`}</small>` : ''}</div>
        ${thisM || st ? `<span class="pill ${thisM ? 'ok' : st.cls === 'bad' ? 'late' : ''}">${thisM ? `${mon} paid` : st.txt}</span>` : ''}</div>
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
  cards() {
    // Each card follows its own statement day. The month at the top picks that month's statement (January: the cycle that closes in January);
    // the current month shows the cycle running today. The arrows on a card move that card alone.
    const mth = s => +s.slice(0, 4) * 12 + +s.slice(5, 7);
    const cs = state.cards.map(c => { const i = cardInfo(c), off = (ui.ym === nowYm() ? 0 : mth(ui.ym) - mth(i.cy.next)) + (ui.cstep?.[c.id] || 0);
      const from = i.cy.at(off), to = i.cy.at(off + 1), prev = i.cy.at(off - 1), now = cardItems(c, from, to);
      return {c, ...i, off, from, to, prev, now, before: cardItems(c, prev, from), spentCycle: sum(now)}; });
    const arrow = (c, n, l, p) => `<button class="ib" data-cstep="${esc(c.id)}" data-d="${n}" aria-label="${l} statement"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="${p}"/></svg></button>`;
    const tot = k => cs.reduce((t, x) => t + x[k], 0);
    return `
    <section class="hero pink"><small>Credit card balance (outstanding)</small><div class="big num">${rm0(tot('os'))}</div>
      <div class="row num"><div><span>To pay</span>${rm0(tot('toPay'))}</div><div><span>${cs.every(x => !x.off) ? 'Spent this cycle' : 'Spent in cycle'}</span>${rm0(tot('spentCycle'))}</div>${cs.some(x => x.limit) ? `<div><span>Available</span>${rm0(tot('avail'))}</div>` : ''}</div>
    </section>
    ${cs.length && lostItems().length ? `<section class="card"><h2>Not linked to a card</h2><p class="empty">${lostItems().length} credit card ${lostItems().length > 1 ? 'entries belong' : 'entry belongs'} to a card that isn't in the app any more. Choose the card to count ${lostItems().length > 1 ? 'them' : 'it'} on.</p>${cs.map(({c}) => `<button class="cta ghost" data-link="${esc(c.id)}">Add to ${esc(cardLabel(c))}</button>`).join('')}</section>` : ''}
    ${cs.length ? cs.sort((a, b) => a.dueIn - b.dueIn).map(({c, cy, off, from, to, prev, now, before, stmt, paid, spentCycle, os, toPay, due, dueIn, stale, limit, avail, util}) => `
      <section class="ccard">
        <div class="plastic ${['#2B2140', '#14162B', '#3D5AFE'].includes(c.color) ? 'dk' : ''}" style="--cc:${c.color || '#3CCB8D'}">
          <div class="pt"><b>${esc(c.bank || 'Card')}</b><span>${esc(c.name || 'Credit card')}</span></div>
          <small>Outstanding</small><div class="pos num">${rm(os)}</div>
          ${limit ? `<div class="ubar"><i style="width:${util * 100}%"></i></div><div class="pl num"><span>${pctTxt(util)}% used</span><span>${rm0(avail)} available of ${rm0(limit)}</span></div>` : ''}
        </div>
        <div class="ccgrid num">
          <div><small>${off ? 'Spent in cycle' : 'Spent this cycle'}</small><b>${rm(spentCycle)}</b><em>${cycleTxt(from, to)}</em></div>
          <div><small>Statement balance</small><b>${c.stmtFor ? rm(stmt) : '–'}</b><em>${c.stmtFor ? `statement ${nice(c.stmtFor)}` : 'not added yet'}</em></div>
          <div><small>Still to pay</small><b class="${toPay > 0 && dueIn < 0 ? 'neg' : ''}">${c.stmtFor ? (toPay > 0 ? rm(toPay) : 'Paid') : '–'}</b><em>${paid ? `paid ${rm0(paid)} so far` : 'of statement'}</em></div>
          <div><small>Payment due</small><b class="${toPay > 0 && dueIn < 0 ? 'neg' : ''}">${nice(due)}</b><em>${toPay > 0 ? when(dueIn) : 'nothing due'}</em></div>
          <div><small>Statement date</small><b>${ord(+c.stmtDay || 1)}</b><em>closes ${nice(to)}</em></div>
          <div><small>Due date</small><b>${ord(+c.dueDay || 1)}</b><em>pay by ${nice(dueAfter(c, to))}</em></div>
        </div>
        ${stale ? `<p class="nudge">New statement since ${nice(cy.stmt)} – update the statement balance.</p>` : !c.stmtFor ? '<p class="nudge">Add your latest statement balance to see what you owe.</p>' : ''}
        <div class="cyc"><div class="cyh"><h3>${longMonth(to.slice(0, 7))} statement${off ? '' : ' <span class="tchip">Now</span>'}</h3>${arrow(c, -1, 'Previous', 'M15 5l-7 7 7 7')}${arrow(c, 1, 'Next', 'M9 5l7 7-7 7')}</div><p class="cyd num">${cycleTxt(from, to)} · pay by ${nice(dueAfter(c, to))}</p>${now.length ? cardList(now) : `<p class="empty">${off < 0 ? 'Nothing was logged with this card in this cycle.' : 'Nothing yet. Spending you log with this card shows here.'}</p>`}</div>
        ${before.length ? `<details class="cyc"><summary><b>${longMonth(from.slice(0, 7))} statement</b><span class="num">${rm(sum(before))}</span></summary>${cardList(before)}</details>` : ''}
        <div class="act"><button class="pay" data-ccpay="${esc(c.id)}">Record payment</button><button data-stmt="${esc(c.id)}">${stale || !c.stmtFor ? 'Add statement' : 'Statement'}</button><button data-edit="cards" data-id="${esc(c.id)}" style="flex:0 0 72px">Edit</button></div>
      </section>`).join('') : '<section class="card"><h2>No cards yet</h2><p class="empty">Add your credit card – bank, statement date and due date – then pick it when you log spending. The app adds up what you spend each cycle.</p></section>'}
    <button class="cta" data-go="addCard">Add a credit card</button>
    <p class="empty" style="margin-top:12px">Each card follows its own statement day. Change the month at the top to see that month's statement. Outstanding = statement balance − payments + new spending since the statement. Interest and fees aren't included, so check it against your bank app. Your Commitment and Self Rewards budgets go down when you use the card. Your income goes down when you record the payment, so nothing is counted twice.</p>`;
  },
  bills() {
    const ym = ui.ym, mon = MN[+ym.slice(5) - 1];
    const list = [...state.bills].sort((a, b) => (+a.due || 1) - (+b.due || 1));
    const total = list.reduce((t, b) => t + (+b.amount || 0), 0);
    const paid = list.reduce((t, b) => t + (+b.paid?.[ym]?.amount || 0), 0);
    const on = list.filter(b => b.paid?.[ym] || !(b.from > ym));
    const left = on.filter(b => !b.paid?.[ym]).reduce((t, b) => t + (+b.amount || 0), 0);
    return `
    <section class="hero peri"><small>Monthly commitments</small><div class="big num">${rm0(total)}<span class="per">/mo</span></div>
      <div class="row num"><div><span>Paid ${mon}</span>${rm0(paid)}</div><div><span>Left to pay</span>${rm0(left)}</div></div>
      <div class="stack" aria-hidden="true"><i style="width:${total ? Math.min(paid / total, 1) * 100 : 0}%;background:var(--dark)"></i></div>
    </section>
    <section class="card"><h2>${list.length ? `${on.filter(b => b.paid?.[ym]).length} of ${on.length} paid` : 'Your bills'} <button class="a" data-go="addBill">+ Add</button></h2>
      ${list.length ? `<ul class="list">${list.map(b => { const st = billState(b, ym), nx = nextDue(b);
        return `<li class="bill"><button class="it" data-edit="bills" data-id="${esc(b.id)}"><span class="dot ${b.b === 'reward' ? 'reward' : 'peri'}">${esc(initials(b.name))}</span>
          <span class="m"><b>${esc(b.name)}</b><small>${st.paid || st.wait ? `Next due ${nice(nx)} · ${daysLeft(daysTo(nx))}` : `Due ${nice(st.due || billDue(b, ym))}`}</small><small class="bsub">${esc([b.cat, payLabel(b)].filter(Boolean).join(' · '))}</small></span>
          <span class="v num">${rm(+b.amount || 0)}<small class="st ${st.cls}">${st.txt}</small></span></button>
          ${st.paid ? `<button class="bpay done" data-bunpay="${esc(b.id)}" aria-label="Undo payment for ${esc(b.name)}">Paid · Undo</button>` : st.wait ? '' : `<button class="bpay" data-bpay="${esc(b.id)}">Mark paid</button>`}</li>`; }).join('')}</ul>`
        : '<p class="empty">Add things you pay every month – phone bill, internet, Netflix, Spotify, gym, insurance – and tick them off each month.</p>'}
    </section>
    <p class="empty">Paid bills count in your Commitment bucket (or Self Rewards, if you choose that for a bill). A bill paid by credit card is also added to that card's spending.</p>`;
  },
  savings() {
    const c = calc(ui.ym), b = balances();
    const efp = b.efTarget ? Math.min(Math.max(b.ef / b.efTarget, 0), 1) : 0, S = state.settings;
    // All goals together. Extra money in a finished goal doesn't count towards the others.
    const goalTotal = state.goals.reduce((t, g) => t + (+g.target || 0), 0), goalSaved = state.goals.reduce((t, g) => t + Math.min(+g.saved || 0, +g.target || 0), 0);
    const gp = goalTotal ? Math.min(Math.max(goalSaved / goalTotal, 0), 1) : 0;
    const moves = sortDesc(state.savings.filter(x => inMonth(x, ui.ym)));
    const L = 2 * Math.PI * 56;
    return `
    <section class="hero aqua"><small>Savings balance</small><div class="big num">${rm0(b.sav)}</div><div class="split">
      <svg class="rings" viewBox="0 0 140 140" role="img" aria-label="${goalTotal ? `${pctTxt(gp)}% saved towards all goals` : 'No goals yet'}">
        <circle cx="70" cy="70" r="56" stroke="rgba(43,33,64,.14)" stroke-width="16"/>
        <circle cx="70" cy="70" r="56" stroke="#2B2140" stroke-width="16" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - gp)}" transform="rotate(-90 70 70)" ${gp ? '' : 'stroke-opacity="0"'}/>
        <text x="70" y="76" style="font-size:30px">${pctTxt(gp)}%</text><text class="lbl" x="70" y="92">of goals</text></svg>
      <div class="row num">${goalTotal ? `<div><span>Total goals</span>${rm0(goalTotal)}</div><div><span>Goals saved</span>${rm0(goalSaved)}</div>` : '<div>No goals yet</div>'}</div>
    </div></section>
    <div class="tiles">${tile(BUCKETS[1], c)}${tile(BUCKETS[3], c)}</div>
    <button class="cta" data-go="addDeposit" style="margin:0 0 14px">Add deposit or withdrawal</button>
    <section class="card"><h2>Emergency fund <button class="a" data-go="split">Change target</button></h2>
      <div class="cat"><span>${rm0(b.ef)} saved</span><b class="num">${pctTxt(efp)}%</b><div class="mbar"><i class="ef" style="width:${efp * 100}%"></i></div>
      <small class="num">${b.efTarget ? `Target ${rm0(b.efTarget)}: ${+S.efMonths} months of essentials at ${rm0(+S.essentials)} a month` : 'No target set yet'}</small></div></section>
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
  ['bills', 'Bills', '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'],
  ['debts', 'Debts', '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8h-8z" fill="currentColor"/>'],
  ['savings', 'Savings', '<path d="M5 11a7 6 0 0 1 13-2h2v4h-2a7 6 0 0 1-3 3v3h-3v-2h-3v2H6v-4a6 6 0 0 1-1-4z"/><circle cx="15" cy="10" r=".8" fill="currentColor"/>'],
];
function render() {
  document.documentElement.classList.toggle('ny', isNY());
  $('mlabel').textContent = mLabel(ui.ym);
  $('tabs').innerHTML = TABS.map(([k, l, p]) => `<button data-tab="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>${l}</button>`).join('');
  $('view').innerHTML = views[ui.tab]();
  $('fab').hidden = !(ui.tab === 'home' || ui.tab === 'spend');
}

/* ---------- fun ---------- */
function confetti(el) {
  if (reduce || !el) return;
  const r = el.getBoundingClientRect(), cols = ['#FFD166', '#3CCB8D', '#FF9EC4', '#8EC5FF'];
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('span'); s.className = 'conf';
    const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 90;
    if (i % 3 === 0) s.classList.add('coin');
    s.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;background:${cols[i % 4]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--r:${Math.random() * 540}deg`;
    document.body.appendChild(s); setTimeout(() => s.remove(), 950);
  }
}

/* ---------- sheets ---------- */
function field(f) {
  const v = esc(f.value ?? '');
  if (f.type === 'seg') return `<div class="fld"><span>${f.label}</span><div class="seg" data-seg="${f.id}">${f.options.map(([k, l]) => `<button type="button" data-val="${esc(k)}" aria-pressed="${k === f.value}">${l}</button>`).join('')}</div><input type="hidden" id="f_${f.id}" value="${v}"></div>`;
  if (f.type === 'select') return `<label class="fld" id="w_${f.id}" ${f.hide ? 'hidden' : ''}><span>${f.label}</span><select id="f_${f.id}">${f.options.map(o => { const [k, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}" ${k === f.value ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select></label>`;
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
const defDate = () => ui.ym === nowYm() ? today() : ui.ym + '-01';
// Paid today when this month's money is in use; otherwise it is filed under the month on screen.
const paidWhen = due => today().startsWith(ui.ym) || nowYm() === ui.ym ? {date: today()} : {date: iso(onDay(+ui.ym.slice(0, 4), +ui.ym.slice(5) - 1, due || 1)), m: ui.ym};
const counted = date => { const m = monthOf(date); return m && m !== ui.ym ? `Counted in ${longMonth(m)}` : ''; };
const find = (c, id) => state[c].find(x => x.id === id);

const payFields = x => [
  {id: 'method', label: 'Paid with', type: 'select', options: PAY_METHODS, value: x?.method ?? 'Debit Card'},
  {id: 'bank', label: 'Which bank?', type: 'select', options: BANKS, value: x?.bank || state.settings.lastBank || 'Maybank', hide: true},
  {id: 'card', label: 'Which credit card?', type: 'select', options: state.cards.length ? state.cards.map(c => [c.id, cardLabel(c)]) : [['', 'No cards yet']], value: x?.cardId || state.settings.lastCard || state.cards[0]?.id || '', hide: true},
  '<p class="empty" id="w_nocard" hidden>Add your card first: Debts → Credit cards → Add a credit card.</p>',
];
function wirePay() {
  const m = $('f_method'); if (!m) return;
  const upd = () => { const v = m.value; $('w_bank').hidden = !BANK_METHODS.includes(v); $('w_card').hidden = v !== 'Credit Card' || !state.cards.length; $('w_nocard').hidden = !(v === 'Credit Card' && !state.cards.length); };
  m.addEventListener('change', upd); upd();
}
// Shows the days left under a Due date field. An unchanged date keeps its saved day (the 31st in a short month).
function wireDue(was, day) {
  const hint = () => { const d = $('f_due').value; $('dueHint').textContent = d ? `${daysLeft(daysTo(d))}. Repeats every month on the ${ord(d === was ? +day || 1 : +d.slice(8))}.` : 'Pick the next date you need to pay. It repeats every month.'; };
  $('f_due').addEventListener('input', hint); hint();
}
// Salary at the end of a month is taken as next month's, unless the last one like it was kept in its own month.
function wireFor(x) {
  const box = $('f_for').parentElement, [same, next] = box.querySelectorAll('button');
  let touched = false;
  const guess = date => {
    const m = date.slice(0, 7);
    if (x && date === x.date) return x.for && x.for !== m ? 'next' : 'same';
    if (ui.ym === nextYm(m)) return 'next';
    if (+date.slice(8) < 25) return 'same';
    const last = sortDesc(state.income.filter(i => i.id !== x?.id && i.type === 'Salary' && i.for && +i.date.slice(8) >= 25))[0];
    return last && last.for === last.date.slice(0, 7) ? 'same' : 'next';
  };
  const upd = () => {
    const date = $('f_date').value, on = $('f_type').value === 'Salary' && !!date;
    box.hidden = $('forHint').hidden = !on; if (!on) return;
    const m = date.slice(0, 7), n = nextYm(m);
    if (!touched) $('f_for').value = guess(date);
    const v = $('f_for').value;
    same.textContent = longMonth(m); next.textContent = longMonth(n);
    same.setAttribute('aria-pressed', v !== 'next'); next.setAttribute('aria-pressed', v === 'next');
    $('forHint').textContent = v === 'next' ? `From ${nice(date)}, what you spend and pay comes off ${longMonth(n)}. The real dates stay.` : `Counts in ${longMonth(m)}, like the date.`;
  };
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; touched = true; $('f_for').value = b.dataset.val; upd(); });
  $('f_date').addEventListener('input', upd); $('f_type').addEventListener('change', upd); upd();
}
const BANK_METHODS = ['Debit Card', 'Online Transfer'];
const payOf = v => ({method: v.method, bank: BANK_METHODS.includes(v.method) ? v.bank : '', cardId: v.method === 'Credit Card' ? v.card : ''});
const rememberPay = v => { const S = state.settings; if ((BANK_METHODS.includes(v.method) && v.bank !== S.lastBank) || (v.method === 'Credit Card' && v.card && v.card !== S.lastCard)) store.settings({...S, ...(BANK_METHODS.includes(v.method) ? {lastBank: v.bank} : {lastCard: v.card})}); };
const open = {
  expenses(id) {
    const x = id ? find('expenses', id) : null;
    const cats = state.settings.cats.map(c => c.name);
    if (x?.cat && !cats.includes(x.cat)) cats.push(x.cat);
    openSheet('expenses', id, x ? 'Edit expense' : 'New expense', [
      {id: 'amount', label: 'Amount (RM)', type: 'money', big: true, value: x?.amount ?? '', ph: '0.00'},
      {id: 'cat', label: 'Category', type: 'select', options: cats, value: x?.cat ?? (sortDesc(state.expenses)[0]?.cat || (cats.includes('Food & Drinks') ? 'Food & Drinks' : cats[0]))},
      {id: 'note', label: 'Description (optional)', type: 'text', value: x?.note ?? '', ph: 'e.g. Lunch with team'},
      {id: 'date', label: 'Date', type: 'date', value: x?.date ?? defDate()},
      ...payFields(x),
    ], async v => {
      const amount = money(v.amount);
      if (!(amount > 0)) return 'Enter an amount above 0.';
      if (!v.date) return 'Pick a date.';
      if (v.method === 'Credit Card' && !v.card) return 'Add a credit card first, or choose another way to pay.';
      await store.put('expenses', {id: id || uid(), amount, cat: v.cat, b: state.settings.cats.find(c => c.name === v.cat)?.b || 'need', note: v.note, date: v.date, ...payOf(v), t: x?.t || Date.now()});
      rememberPay(v);
      const cc = v.method === 'Credit Card' && find('cards', v.card), cy = cc && cycleOf(cc);
      toast(cc ? `${cardLabel(cc)}: ${v.date > cy.next ? 'later cycle' : v.date > cy.last ? 'added to this cycle' : v.date > cy.prev ? 'added to last cycle' : 'older cycle'}` : counted(v.date) || (id ? 'Updated' : 'Logged – nice one'));
    }, id && (() => store.del('expenses', id)));
    wirePay();
  },
  bills(id) {
    const b = id ? find('bills', id) : null, was = b ? nextDue(b) : '';
    openSheet('bills', id, b ? 'Edit bill' : 'New monthly bill', [
      {id: 'name', label: 'Name', type: 'text', value: b?.name ?? '', ph: 'e.g. Netflix, Unifi, Celcom'},
      {id: 'amount', label: 'Amount each month (RM)', type: 'money', big: true, value: b?.amount ?? '', ph: '0.00'},
      [{id: 'cat', label: 'Type', type: 'select', options: BILL_CATS, value: b?.cat ?? 'Phone'}, {id: 'due', label: 'Due date', type: 'date', value: was}],
      '<p class="empty" id="dueHint" role="status"></p>',
      {id: 'b', label: 'Counts in', type: 'seg', options: [['need', 'Commitment'], ['reward', 'Self Rewards']], value: b?.b ?? 'need'},
      ...payFields(b),
    ], async v => {
      if (!v.name) return 'Give this bill a name.';
      const amount = money(v.amount);
      if (!(amount > 0)) return 'Enter an amount above 0.';
      if (!v.due) return 'Pick the due date.';
      // Unchanged date: keep the saved day (the 31st stays the 31st even when a short month shows the 28th).
      const same = b && v.due === was, due = same ? b.due : +v.due.slice(8), from = same ? b.from : v.due.slice(0, 7);
      if (v.method === 'Credit Card' && !v.card) return 'Add a credit card first, or choose another way to pay.';
      await store.put('bills', {id: id || uid(), name: v.name, amount, cat: v.cat, due, ...(from ? {from} : {}), b: v.b, ...payOf(v), paid: b?.paid || {}});
      toast(id ? 'Updated' : 'Bill added');
    }, id && (() => store.del('bills', id)));
    wirePay();
    wireDue(was, b?.due);
  },
  cards(id) {
    const c = id ? find('cards', id) : null;
    const COLORS = [['#3CCB8D', 'Mint'], ['#FFD166', 'Gold'], ['#FF9EC4', 'Pink'], ['#8EC5FF', 'Sky'], ['#C9B8FF', 'Lilac'], ['#2B2140', 'Plum']];
    openSheet('cards', id, c ? 'Edit card' : 'New credit card', [
      [{id: 'bank', label: 'Bank', type: 'select', options: BANKS, value: c?.bank ?? 'Maybank'}, {id: 'name', label: 'Card name', type: 'text', value: c?.name ?? '', ph: 'e.g. Visa Platinum'}],
      {id: 'limit', label: 'Credit limit (RM)', type: 'money', value: c?.limit ?? '', ph: 'Optional'},
      [{id: 'stmtDay', label: 'Statement date (day)', type: 'num', value: c?.stmtDay ?? '', ph: 'e.g. 25'}, {id: 'dueDay', label: 'Payment due (day)', type: 'num', value: c?.dueDay ?? '', ph: 'e.g. 15'}],
      [{id: 'stmtBal', label: 'Latest statement balance', type: 'money', value: c?.stmtFor ? c.stmtBal : '', ph: 'Optional'}, {id: 'stmtFor', label: 'Statement date of it', type: 'date', value: c?.stmtFor ?? ''}],
      {id: 'color', label: 'Card colour', type: 'seg', options: COLORS, value: c?.color ?? '#3CCB8D'},
      '<p class="empty">Only the bank and a nickname – never put your card number here.</p>',
    ], async v => {
      const sd = parseInt(v.stmtDay, 10), dd = parseInt(v.dueDay, 10);
      if (!(sd >= 1 && sd <= 31)) return 'Enter the statement day (1–31).';
      if (!(dd >= 1 && dd <= 31)) return 'Enter the payment due day (1–31).';
      const card = {id: id || uid(), bank: v.bank, name: v.name, limit: money(v.limit) > 0 ? money(v.limit) : '', stmtDay: sd, dueDay: dd, color: v.color, payments: c?.payments || []};
      const bal = money(v.stmtBal);
      if (isFinite(bal) && v.stmtBal !== '') { card.stmtBal = bal; card.stmtFor = v.stmtFor || cycleOf(card).stmt; }
      await store.put('cards', card);
      toast(id ? 'Card updated' : 'Card added');
    }, id && (() => store.del('cards', id)));
  },
  stmt(id) {
    const c = find('cards', id); if (!c) return;
    const cy = cycleOf(c);
    openSheet('stmt', id, `Statement · ${esc(cardLabel(c))}`, [
      {id: 'stmtBal', label: 'Statement balance (RM)', type: 'money', big: true, value: c.stmtFor === cy.stmt ? c.stmtBal : '', ph: '0.00'},
      {id: 'stmtFor', label: 'Statement date', type: 'date', value: c.stmtFor === cy.stmt ? c.stmtFor : cy.stmt},
      '<p class="empty">Copy the total from your latest statement. The app works out what you still owe and adds new spending on top.</p>',
    ], async v => {
      const bal = money(v.stmtBal);
      if (!isFinite(bal)) return 'Enter the statement balance.';
      await store.put('cards', {...c, stmtBal: bal, stmtFor: v.stmtFor || cy.stmt});
      toast('Statement saved');
    });
  },
  ccpay(id) {
    const c = find('cards', id); if (!c) return;
    const ci = cardInfo(c), recent = [...(c.payments || [])].map((p, i) => ({...p, i})).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    openSheet('ccpay', id, `Pay · ${esc(cardLabel(c))}`, [
      {id: 'amount', label: 'Amount paid (RM)', type: 'money', big: true, value: ci.toPay > 0 ? ci.toPay.toFixed(2) : '', ph: '0.00'},
      {id: 'date', label: 'Date paid', type: 'date', value: today()},
      '<p class="empty">This comes off your income in the month you pay, or the next month once that salary is in. Your budgets don\'t change, because they went down when you used the card.</p>',
      recent.length ? `<h3 style="font-size:17px;margin-top:14px">Recent payments</h3><ul class="list">${recent.map(p => `<li class="prow"><span class="num">${nice(p.date)}</span><b class="num">${rm(+p.amount)}</b><button type="button" class="ib" data-rmpay="${esc(c.id)}" data-i="${p.i}" aria-label="Remove payment of ${rm(+p.amount)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`).join('')}</ul>` : '',
    ], async v => {
      const amount = money(v.amount);
      if (!(amount > 0)) return 'Enter an amount above 0.';
      await store.put('cards', {...c, payments: [...(c.payments || []), {amount, date: v.date || today()}]});
      confetti($('fab'));
      toast(cardInfo({...c, payments: [...(c.payments || []), {amount, date: v.date || today()}]}).toPay <= 0 ? `Statement paid from ${longMonth(monthOf(v.date || today()))}'s income` : `${rm0(amount)} taken from ${longMonth(monthOf(v.date || today()))}'s income`);
    });
  },
  income(id) {
    const x = id ? find('income', id) : null;
    openSheet('income', id, x ? 'Edit income' : 'Money in', [
      {id: 'amount', label: 'Amount (RM)', type: 'money', big: true, value: x?.amount ?? '', ph: '0.00'},
      {id: 'type', label: 'Type', type: 'select', options: INCOME_TYPES, value: x?.type ?? 'Salary'},
      [{id: 'date', label: 'Date received', type: 'date', value: x?.date ?? defDate()}, {id: 'note', label: 'Note', type: 'text', value: x?.note ?? '', ph: 'e.g. Dec salary'}],
      {id: 'for', label: 'This salary is for', type: 'seg', options: [['same', ''], ['next', '']], value: 'same'},
      '<p class="empty" id="forHint" role="status"></p>',
      '<p class="empty">Use take-home pay (after EPF, SOCSO, EIS and PCB).</p>',
    ], async v => {
      const amount = money(v.amount);
      if (!(amount > 0)) return 'Enter an amount above 0.';
      if (!v.date) return 'Pick a date.';
      const m = v.date.slice(0, 7), pay = v.type === 'Salary' ? (v.for === 'next' ? nextYm(m) : m) : '';
      if (pay) ui.ym = pay;
      await store.put('income', {id: id || uid(), amount, type: v.type, date: v.date, ...(pay ? {for: pay} : {}), note: v.note, t: x?.t || Date.now()});
      if (!id) confetti($('fab'));
      toast(pay ? `Salary added to ${longMonth(pay)}` : counted(v.date) || (id ? 'Updated' : 'Payday! Income added'));
    }, id && (() => store.del('income', id)));
    wireFor(x);
  },
  debts(id) {
    const d = id ? find('debts', id) : null, was = d?.due ? nextDue(d) : '';
    openSheet('debts', id, d ? 'Edit debt' : 'New debt', [
      {id: 'name', label: 'Name', type: 'text', value: d?.name ?? '', ph: 'e.g. Car loan'},
      [{id: 'type', label: 'Type', type: 'select', options: DEBT_TYPES, value: d?.type ?? 'Car Loan'}, {id: 'lender', label: 'Lender', type: 'text', value: d?.lender ?? '', ph: 'Bank / person'}],
      [{id: 'original', label: 'Original amount', type: 'money', value: d?.original ?? '', ph: 'For % paid off'}, {id: 'balance', label: 'Balance now (RM)', type: 'money', value: d?.balance ?? ''}],
      [{id: 'monthly', label: 'Monthly payment', type: 'money', value: d?.monthly ?? ''}, {id: 'due', label: 'Payment due date', type: 'date', value: was}],
      '<p class="empty" id="dueHint" role="status"></p>',
      [{id: 'rate', label: 'Interest % p.a.', type: 'money', value: d?.rate ?? ''}, {id: 'end', label: 'End date', type: 'date', value: d?.end ?? ''}],
      ...(d ? [{id: 'paidNow', label: `Paid in ${longMonth(ui.ym)} (RM)`, type: 'money', value: d.pay?.[ui.ym] ?? ''}] : []),
    ], async v => {
      if (!v.name) return 'Give this debt a name.';
      const n = k => { const x = money(v[k]); return isFinite(x) ? x : ''; };
      const pay = {...(d?.pay || {})};
      if (d) { const p = money(v.paidNow); if (p > 0) pay[ui.ym] = p; else delete pay[ui.ym]; }
      await store.put('debts', {id: id || uid(), name: v.name, type: v.type, lender: v.lender, balance: n('balance'), monthly: n('monthly'), ...(v.due === was ? {due: d?.due ?? '', ...(d?.from ? {from: d.from} : {})} : v.due ? {due: +v.due.slice(8), from: v.due.slice(0, 7)} : {due: ''}), rate: n('rate'), original: n('original'), end: v.end, pay, ...(d?.paidOn ? {paidOn: d.paidOn} : {})});
      toast(id ? 'Updated' : 'Debt added – let\'s crush it');
    }, id && (() => store.del('debts', id)));
    wireDue(was, d?.due);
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
      `<h3 style="font-size:18px;margin-top:6px">Your split</h3><p class="empty">Slide to change. The summary below updates as you go, using ${longMonth(ui.ym)}'s ${calc(ui.ym).baseName} only.</p>
       <div id="splitBox">${BUCKETS.map(b => `<div class="sl"><div class="slt"><span>${b.name}</span><b id="pv_${b.k}" class="num">${S.split[b.k]}%</b></div>
         <div class="slr"><button type="button" class="ib step" data-step="${b.k}" data-d="-1" aria-label="${b.name} minus 1%">−</button><input type="range" id="f_${b.k}" min="0" max="100" step="1" value="${S.split[b.k]}" style="accent-color:${b.slider}" aria-label="${b.name} %"><button type="button" class="ib step" data-step="${b.k}" data-d="1" aria-label="${b.name} plus 1%">+</button></div></div>`).join('')}</div>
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
      await store.settings({...S, split, startSav: num('startSav'), startEf: num('startEf'), efMonths: num('efMonths'), essentials: num('essentials'), cats});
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
const shiftMonth = n => { const [y, m] = ui.ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); ui.ym = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; ui.cstep = {}; render(); };
$('prev').onclick = () => shiftMonth(-1);
$('next').onclick = () => shiftMonth(1);
$('gear').onclick = () => open.settings();
$('fab').onclick = () => open.expenses();
const go = {addBill: () => open.bills(), addCard: () => open.cards(), split: () => open.settings(), addIncome: () => open.income(), addDebt: () => open.debts(), addDeposit: () => open.savings(), addGoal: () => open.goals(), spend: () => { ui.tab = 'spend'; render(); scrollTo(0, 0); }};
document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) { if (e.target === $('scrim')) closeSheet(); return; }
  const d = t.dataset;
  if (d.tab) { ui.tab = d.tab; render(); scrollTo(0, 0); }
  else if (d.go) go[d.go]();
  else if (d.edit) open[d.edit](d.id);
  else if (d.filter) { ui.filter = d.filter; render(); }
  else if (d.cstep) { ui.cstep = {...ui.cstep, [d.cstep]: (ui.cstep?.[d.cstep] || 0) + +d.d}; render(); }
  else if (d.dview) { ui.cstep = {}; ui.dview = d.dview; render(); }
  else if (d.jump) { if (d.jump === 'bills') ui.tab = 'bills'; else { ui.tab = 'debts'; ui.dview = d.jump; } render(); scrollTo(0, 0); }
  else if (d.link) { t.disabled = true; await linkLost(d.link); toast('Added to your card'); }
  else if (d.ccpay) open.ccpay(d.ccpay);
  else if (d.stmt) open.stmt(d.stmt);
  else if (d.rmpay) { const c = find('cards', d.rmpay); if (!c) return; const payments = (c.payments || []).filter((_, i) => i !== +d.i); await store.put('cards', {...c, payments}); closeSheet(); toast('Payment removed'); }
  else if (d.bpay || d.bunpay) {
    const b = find('bills', d.bpay || d.bunpay); if (!b) return;
    const paid = {...(b.paid || {})};
    if (d.bpay) { paid[ui.ym] = {amount: +b.amount || 0, ...paidWhen(b.due), card: b.method === 'Credit Card' ? b.cardId || '' : ''}; confetti(t); }
    else delete paid[ui.ym];
    t.disabled = true;
    await store.put('bills', {...b, paid}).catch(() => {});
    toast(d.bpay ? `${b.name} paid${paid[ui.ym].m ? '' : counted(paid[ui.ym].date) && ' · ' + counted(paid[ui.ym].date)}` : 'Payment removed');
  }
  else if ('close' in d) closeSheet();
  else if ('rmcat' in d) t.parentElement.remove();
  else if (d.step) { const r = $('f_' + d.step); r.value = Math.min(100, Math.max(0, +r.value + +d.d)); splitPreview(); }
  else if (d.val !== undefined) { const seg = t.parentElement; seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === t)); $('f_' + seg.dataset.seg).value = d.val; }
  else if (d.pay || d.unpay) {
    const x = find('debts', d.pay || d.unpay); if (!x) return;
    const pay = {...(x.pay || {})};
    const paidOn = {...(x.paidOn || {})}, w = paidWhen(x.due);
    if (d.pay) { pay[ui.ym] = +x.monthly || 0; if (w.m) delete paidOn[ui.ym]; else paidOn[ui.ym] = w.date; } else { delete pay[ui.ym]; delete paidOn[ui.ym]; }
    if (d.pay && !pay[ui.ym]) { open.debts(x.id); return; }
    if (d.pay) confetti(t);
    t.disabled = true;
    await store.put('debts', {...x, pay, paidOn}).catch(() => {});
    const p = debtInfo({...x, pay}).pct;
    toast(d.pay ? (p >= 1 ? 'Debt-free! Amazing' : `Paid! ${pctTxt(p)}% done`) : 'Payment removed');
  }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && cur) closeSheet(); });

/* ---------- start ---------- */
document.body.insertAdjacentHTML('afterbegin', `<div class="sky" aria-hidden="true"><svg viewBox="0 0 560 640">${burst(120, 70, 44, '#FFCB45', 'b')}${burst(330, 30, 34, '#FF86B4')}${burst(470, 96, 48, '#86C5FF', 'c')}${burst(60, 300, 40, '#C3B1FF', 'c')}${burst(505, 380, 44, '#FFCB45')}</svg></div>`);
load();
ui.ym = nowYm();
render();
setStatus('');
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
