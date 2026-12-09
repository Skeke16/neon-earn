const tg = window.Telegram?.WebApp;
const $ = (id) => document.getElementById(id);
const state = { user: null, tasks: [], withdrawals: [], selectedTask: null, demo: false, advertiser: null };

function money(value) { return Number(value || 0).toFixed(2); }
function safeHttpUrl(value) { try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function showToast(message) { const el = $('toast'); el.textContent = message; el.classList.add('show'); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => el.classList.remove('show'), 3000); }
function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (tg?.initData) headers['x-telegram-init-data'] = tg.initData;
  else if (state.demo) headers['x-demo-user'] = 'local-preview';
  return headers;
}
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Ошибка запроса (${response.status})`);
  return data;
}
function setVisible(id, visible) { $(id).classList.toggle('hidden', !visible); }
function renderTasks() {
  $('task-count').textContent = state.tasks.length;
  if (!state.tasks.length) { $('tasks-list').innerHTML = '<div class="panel empty">Сейчас активных заданий нет. Загляни позже.</div>'; return; }
  $('tasks-list').innerHTML = state.tasks.map(task => {
    const status = task.user_status;
    const statusText = status === 'approved' ? 'Выполнено' : status === 'pending' ? 'На проверке' : status === 'rejected' ? 'Отклонено — можно отправить снова' : 'Доступно';
    const action = status === 'pending' || status === 'approved' ? `<button class="btn btn-secondary" disabled>${status === 'pending' ? 'На проверке' : 'Зачтено'}</button>` : `<button class="btn btn-primary" data-submit="${task.id}">Подтвердить</button>`;
    const safeUrl = safeHttpUrl(task.url);
    const link = safeUrl && new URL(safeUrl).hostname !== 'example.com' ? `<a class="btn btn-secondary" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Открыть задание ↗</a>` : '';
    return `<article class="task-card"><div class="task-top"><div><h3>${escapeHtml(task.title)}</h3><p>${escapeHtml(task.description)}</p></div><div class="reward">+$${money(task.reward)}</div></div><div class="task-actions"><span class="task-status ${status}">${statusText}</span><div style="display:flex;gap:7px">${link}${action}</div></div></article>`;
  }).join('');
  document.querySelectorAll('[data-submit]').forEach(btn => btn.addEventListener('click', () => openProof(Number(btn.dataset.submit))));
}

function renderAdvertiser(){
 const a=state.advertiser||{}; $('advertiser-balance').textContent=money(a.balance);
 const labels={pending:'На модерации',approved:'Активна',rejected:'Отклонена',subscribe:'Подписка',like:'Лайк',repost:'Репост',other:'Другое'};
 $('topup-history').innerHTML=(a.topups||[]).length?'<div class="history-title">Заявки на пополнение</div>'+a.topups.map(x=>`<article class="task-card"><div class="task-top"><h3>${money(x.amount)}</h3><span class="task-status ${escapeHtml(x.status)}">${labels[x.status]||x.status}</span></div></article>`).join(''):'';
 $('campaign-history').innerHTML=(a.campaigns||[]).length?'<div class="history-title">Мои кампании</div>'+a.campaigns.map(x=>`<article class="task-card"><div class="task-top"><div><h3>${escapeHtml(x.title)}</h3><p>${labels[x.taskType]||x.taskType} · ${x.paidCount}/${x.quantity} выполнено</p></div><span class="reward">$ ${money(x.totalBudget)}</span></div><p class="task-status ${escapeHtml(x.status)}">${labels[x.status]||x.status}</p></article>`).join(''):'';
}
$('campaign-reward').addEventListener('input',updateCampaignTotal); $('campaign-quantity').addEventListener('input',updateCampaignTotal);
function updateCampaignTotal(){const r=Number($('campaign-reward').value)||0,q=Number($('campaign-quantity').value)||0;$('campaign-total').textContent='Общий бюджет: 
  $('ledger-list').innerHTML = items.length ? items.map(item => `<div class="history-row"><div class="history-main"><strong>${escapeHtml(item.description)}</strong><small>${escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU'))}</small></div><span class="history-amount ${Number(item.amount) >= 0 ? 'positive':'negative'}">${Number(item.amount)>0?'+':''}$${money(item.amount)}</span></div>`).join('') : '<p class="empty">Пока операций нет</p>';
}
function renderWithdrawals(items) {
  $('withdrawals-list').innerHTML = items.length ? items.map(item => { const labels={pending:'На проверке',approved:'Одобрена',rejected:'Отклонена'}; return `<div class="history-row"><div class="history-main"><strong>$${money(item.amount)} · ${escapeHtml(item.method)}</strong><small>${escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU'))}${item.note ? ' · '+escapeHtml(item.note):''}</small></div><span class="task-status ${escapeHtml(item.status)}">${labels[item.status] || escapeHtml(item.status)}</span></div>`; }).join('') : '<p class="empty">Заявок пока нет</p>';
}
async function loadApp() {
  $('loading').classList.remove('hidden'); setVisible('error-state', false); setVisible('browser-notice', false); setVisible('app-content', false); setVisible('bottom-nav', false);
  try {
    const health = await fetch('/api/health').then(r => r.json());
    state.demo = Boolean(health.demoMode);
    if (!tg?.initData && !state.demo) { setVisible('loading', false); setVisible('browser-notice', true); return; }
    const [me, tasks, ledger, withdrawals, advertiser] = await Promise.all([api('/api/me'), api('/api/tasks'), api('/api/ledger'), api('/api/withdrawals'), api('/api/advertiser')]);
    state.user = me; state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь'; $('avatar').textContent = (me.firstName || 'N').slice(0,1).toUpperCase();
    $('balance').textContent = money(me.balance); $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}
function openProof(taskId) {
  const task = state.tasks.find(t => t.id === taskId); if (!task) return;
  state.selectedTask = task; $('proof-title').textContent = task.title; $('proof-description').textContent = task.description; $('proof-text').value = '';
  $('proof-dialog').showModal();
}
$('proof-form').addEventListener('submit', async (event) => {
  event.preventDefault(); if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim(); if (proof.length < 4) return showToast('Добавь подтверждение выполнения (минимум 4 символа).');
  const button = $('proof-form').querySelector('[type="submit"]'); button.disabled = true;
  try { await api(`/api/tasks/${state.selectedTask.id}/submit`, { method:'POST', body:JSON.stringify({proof}) }); $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp(); }
  catch (error) { showToast(error.message); } finally { button.disabled = false; }
});
$('close-dialog').addEventListener('click', () => $('proof-dialog').close());
$('withdraw-form').addEventListener('submit', async (event) => {
  event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('[type="submit"]');
  const payload = { amount:Number($('withdraw-amount').value), method:$('withdraw-method').value, details:$('withdraw-details').value.trim() };
  if (!Number.isFinite(payload.amount) || payload.amount < 5) return showToast('Минимальная сумма вывода — $5.00.');
  button.disabled = true;
  try { const result = await api('/api/withdrawals', {method:'POST',body:JSON.stringify(payload)}); showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp(); }
  catch(error) { showToast(error.message); } finally { button.disabled = false; }
});
$('refresh-btn').addEventListener('click', loadApp); $('retry-btn').addEventListener('click', loadApp);
const tabTargets = { home:'home-page', tasks:'tasks-page', balance:'balance-page', advertiser:'advertiser-page', history:'history-page' };
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  document.querySelectorAll('.nav-item').forEach(link => link.classList.toggle('active', link.dataset.tab === tab));
  if (updateHash) {
    const hashes = { home:'#home', tasks:'#tasks-section', balance:'#withdraw-section', history:'#history-section', advertiser:'#advertiser-section' };
    history.replaceState(null, '', hashes[tab]);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function tabFromHash() {
  const hash = location.hash;
  if (hash === '#tasks-section') return 'tasks';
  if (hash === '#withdraw-section' || hash === '#balance-section') return 'balance';
  if (hash === '#history-section') return 'history';
  if (hash === '#advertiser-section') return 'advertiser';
  return 'home';
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  activateTab(link.dataset.tab);
}));
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', () => activateTab(tabFromHash(), false));
activateTab(tabFromHash(), false);
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#09090f'); tg.setBackgroundColor?.('#09090f'); }
loadApp();
+money(r*q);}
$('topup-form').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{const d=await api('/api/advertiser/topups',{method:'POST',body:JSON.stringify({amount:Number($('topup-amount').value),paymentDetails:$('topup-details').value.trim()})});showToast(d.message);e.currentTarget.reset();await loadApp();}catch(err){showToast(err.message);}finally{b.disabled=false;}});
$('campaign-form').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{const d=await api('/api/advertiser/campaigns',{method:'POST',body:JSON.stringify({title:$('campaign-title').value,taskType:$('campaign-type').value,description:$('campaign-description').value,url:$('campaign-url').value,reward:Number($('campaign-reward').value),quantity:Number($('campaign-quantity').value)})});showToast(d.message);e.currentTarget.reset();updateCampaignTotal();await loadApp();}catch(err){showToast(err.message);}finally{b.disabled=false;}});

function renderLedger(items) {
  $('ledger-list').innerHTML = items.length ? items.map(item => `<div class="history-row"><div class="history-main"><strong>${escapeHtml(item.description)}</strong><small>${escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU'))}</small></div><span class="history-amount ${Number(item.amount) >= 0 ? 'positive':'negative'}">${Number(item.amount)>0?'+':''}$${money(item.amount)}</span></div>`).join('') : '<p class="empty">Пока операций нет</p>';
}
function renderWithdrawals(items) {
  $('withdrawals-list').innerHTML = items.length ? items.map(item => { const labels={pending:'На проверке',approved:'Одобрена',rejected:'Отклонена'}; return `<div class="history-row"><div class="history-main"><strong>$${money(item.amount)} · ${escapeHtml(item.method)}</strong><small>${escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU'))}${item.note ? ' · '+escapeHtml(item.note):''}</small></div><span class="task-status ${escapeHtml(item.status)}">${labels[item.status] || escapeHtml(item.status)}</span></div>`; }).join('') : '<p class="empty">Заявок пока нет</p>';
}
async function loadApp() {
  $('loading').classList.remove('hidden'); setVisible('error-state', false); setVisible('browser-notice', false); setVisible('app-content', false); setVisible('bottom-nav', false);
  try {
    const health = await fetch('/api/health').then(r => r.json());
    state.demo = Boolean(health.demoMode);
    if (!tg?.initData && !state.demo) { setVisible('loading', false); setVisible('browser-notice', true); return; }
    const [me, tasks, ledger, withdrawals, advertiser] = await Promise.all([api('/api/me'), api('/api/tasks'), api('/api/ledger'), api('/api/withdrawals'), api('/api/advertiser')]);
    state.user = me; state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь'; $('avatar').textContent = (me.firstName || 'N').slice(0,1).toUpperCase();
    $('balance').textContent = money(me.balance); $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}
function openProof(taskId) {
  const task = state.tasks.find(t => t.id === taskId); if (!task) return;
  state.selectedTask = task; $('proof-title').textContent = task.title; $('proof-description').textContent = task.description; $('proof-text').value = '';
  $('proof-dialog').showModal();
}
$('proof-form').addEventListener('submit', async (event) => {
  event.preventDefault(); if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim(); if (proof.length < 4) return showToast('Добавь подтверждение выполнения (минимум 4 символа).');
  const button = $('proof-form').querySelector('[type="submit"]'); button.disabled = true;
  try { await api(`/api/tasks/${state.selectedTask.id}/submit`, { method:'POST', body:JSON.stringify({proof}) }); $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp(); }
  catch (error) { showToast(error.message); } finally { button.disabled = false; }
});
$('close-dialog').addEventListener('click', () => $('proof-dialog').close());
$('withdraw-form').addEventListener('submit', async (event) => {
  event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('[type="submit"]');
  const payload = { amount:Number($('withdraw-amount').value), method:$('withdraw-method').value, details:$('withdraw-details').value.trim() };
  if (!Number.isFinite(payload.amount) || payload.amount < 5) return showToast('Минимальная сумма вывода — $5.00.');
  button.disabled = true;
  try { const result = await api('/api/withdrawals', {method:'POST',body:JSON.stringify(payload)}); showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp(); }
  catch(error) { showToast(error.message); } finally { button.disabled = false; }
});
$('refresh-btn').addEventListener('click', loadApp); $('retry-btn').addEventListener('click', loadApp);
const tabTargets = { home:'home-page', tasks:'tasks-page', balance:'balance-page', advertiser:'advertiser-page', history:'history-page' };
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  document.querySelectorAll('.nav-item').forEach(link => link.classList.toggle('active', link.dataset.tab === tab));
  if (updateHash) {
    const hashes = { home:'#home', tasks:'#tasks-section', balance:'#withdraw-section', history:'#history-section', advertiser:'#advertiser-section' };
    history.replaceState(null, '', hashes[tab]);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function tabFromHash() {
  const hash = location.hash;
  if (hash === '#tasks-section') return 'tasks';
  if (hash === '#withdraw-section' || hash === '#balance-section') return 'balance';
  if (hash === '#history-section') return 'history';
  if (hash === '#advertiser-section') return 'advertiser';
  return 'home';
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  activateTab(link.dataset.tab);
}));
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', () => activateTab(tabFromHash(), false));
activateTab(tabFromHash(), false);
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#09090f'); tg.setBackgroundColor?.('#09090f'); }
loadApp();
