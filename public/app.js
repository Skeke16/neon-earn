const tg = window.Telegram?.WebApp;
// Сохраняем подтверждённые Telegram WebApp данные для перехода в админ-панель в этой же вкладке.
try { if (tg?.initData) sessionStorage.setItem('neonTelegramInitData', tg.initData); } catch {}
const $ = (id) => document.getElementById(id);
const state = { user: null, tasks: [], withdrawals: [], selectedTask: null, demo: false, advertiser: null, support: [], referrals: null, growth: null, leaderboard: [], advertiserAnalytics: null };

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
  if (!response.ok) throw new Error(data.error || ('Ошибка запроса (' + response.status + ')'));
  return data;
}
function setVisible(id, visible) { $(id).classList.toggle('hidden', !visible); }

function renderTasks() {
  $('task-count').textContent = state.tasks.length;
  if (!state.tasks.length) { $('tasks-list').innerHTML = '<div class="panel empty">Сейчас активных заданий нет. Загляни позже.</div>'; return; }
  $('tasks-list').innerHTML = state.tasks.map(task => {
    const status = task.user_status;
    const statusText = status === 'approved' ? 'Выполнено' : status === 'pending' ? 'На проверке' : status === 'rejected' ? 'Отклонено — можно отправить снова' : 'Доступно';
    const action = status === 'pending' || status === 'approved'
      ? '<button class="btn btn-secondary" disabled>' + (status === 'pending' ? 'На проверке' : 'Зачтено') + '</button>'
      : task.task_type === 'subscribe'
        ? '<button class="btn btn-primary" data-check="' + task.id + '">Проверить подписку</button>'
        : '<button class="btn btn-primary" data-submit="' + task.id + '">Подтвердить</button>';
    const safeUrl = safeHttpUrl(task.url);
    const link = safeUrl && new URL(safeUrl).hostname !== 'example.com'
      ? '<a class="btn btn-secondary" href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer">Открыть задание ↗</a>' : '';
    return '<article class="task-card"><div class="task-top"><div><h3>' + escapeHtml(task.title) + '</h3><p>' + escapeHtml(task.description) + '</p></div><div class="reward">+$' + money(task.reward) + '</div></div><div class="task-actions"><span class="task-status ' + escapeHtml(status) + '">' + statusText + '</span><div style="display:flex;gap:7px">' + link + action + '</div></div></article>';
  }).join('');
  document.querySelectorAll('[data-submit]').forEach(btn => btn.addEventListener('click', () => openProof(Number(btn.dataset.submit))));
  document.querySelectorAll('[data-check]').forEach(btn => btn.addEventListener('click', async () => {
    btn.disabled = true;
    const oldText = btn.textContent; btn.textContent = 'Проверяем…';
    try {
      const result = await api('/api/tasks/' + btn.dataset.check + '/check', { method:'POST', body:JSON.stringify({}) });
      showToast(result.message || 'Проверка завершена.');
      await loadApp();
    } catch (error) { showToast(error.message); btn.disabled = false; btn.textContent = oldText; }
  }));
}

function renderSupport() {
  const labels = { open:'Ожидает ответа', answered:'Есть ответ' };
  $('support-history').innerHTML = state.support.length ? state.support.map(x =>
    '<article class="task-card"><div class="task-top"><div><h3>№' + x.id + ' · ' + escapeHtml(x.subject) + '</h3><p>' + escapeHtml(x.message) + '</p></div><span class="task-status">' + (labels[x.status] || x.status) + '</span></div>' +
    (x.adminReply ? '<div class="panel"><strong>Ответ поддержки</strong><p>' + escapeHtml(x.adminReply) + '</p></div>' : '') + '</article>'
  ).join('') : '<p class="empty">Ты ещё не отправлял обращения.</p>';
}
function renderGrowth() {
  const g = state.growth;
  if (!g) return;
  $('growth-level').textContent = g.levelName + ' · ур. ' + g.level;
  $('growth-xp').textContent = g.xp + ' XP';
  $('growth-next').textContent = 'Ещё ' + g.xpToNext + ' XP до уровня ' + (g.level + 1);
  $('growth-progress-fill').style.width = g.levelProgress + '%';
  $('daily-streak').textContent = 'Текущая серия: ' + g.daily.streak + ' дн. · бонус начисляет опыт, не деньги.';
  const dailyButton = $('daily-claim');
  dailyButton.disabled = g.daily.claimedToday;
  dailyButton.textContent = g.daily.claimedToday ? 'Уже получено' : 'Забрать XP';
  $('achievement-list').innerHTML = g.achievements.map(a =>
    '<article class="task-card achievement-card ' + (a.unlocked ? 'unlocked' : 'locked') + '"><div class="task-top"><div><h3>' + (a.unlocked ? '🏆 ' : '🔒 ') + escapeHtml(a.title) + '</h3><p>' + escapeHtml(a.description) + '</p></div><span class="reward">+' + a.xp + ' XP</span></div><span class="task-status">' + (a.unlocked ? 'Получено' : 'Не открыто') + '</span></article>'
  ).join('');
  $('leaderboard-list').innerHTML = state.leaderboard.length ? state.leaderboard.map(row =>
    '<div class="growth-row"><strong>#' + row.rank + ' ' + escapeHtml(row.name) + '</strong><span>' + row.xp + ' XP · ур. ' + row.level + '</span></div>'
  ).join('') : '<p class="empty">Пока нет участников рейтинга.</p>';
  $('referral-activity').innerHTML = g.referrals.length ? g.referrals.map(row =>
    '<div class="growth-row"><div><strong>' + escapeHtml(row.firstName || (row.username ? '@' + row.username : 'Участник')) + '</strong><small>' + row.completed + ' выполнено</small></div><span class="task-status ' + (row.active ? 'approved' : 'pending') + '">' + (row.active ? 'Активен · +25 XP' : 'Пока не активен') + '</span></div>'
  ).join('') : '<p class="empty">Пока никто не присоединился по твоей ссылке.</p>';
}
function renderAdvertiserAnalytics() {
  const a = state.advertiserAnalytics;
  if (!a) return;
  const t = a.totals;
  $('advertiser-analytics').innerHTML = '<div class="stats-grid"><article class="stat-card"><span class="stat-value">' + t.campaigns + '</span><span class="stat-label">Кампаний</span></article><article class="stat-card"><span class="stat-value">' + t.completed + '</span><span class="stat-label">Выполнено</span></article><article class="stat-card"><span class="stat-value">' + t.pending + '</span><span class="stat-label">На проверке</span></article><article class="stat-card"><span class="stat-value">function renderAdvertiser() {
  const a = state.advertiser || {};
  $('advertiser-balance').textContent = money(a.balance);
  const labels = { pending:'На модерации', approved:'Одобрена', rejected:'Отклонена', subscribe:'Подписка', like:'Лайк', repost:'Репост', other:'Другое действие' };
  $('topup-history').innerHTML = (a.topups || []).length
    ? '<div class="history-title">Заявки на пополнение</div>' + a.topups.map(x =>
      '<article class="task-card"><div class="task-top"><h3>$' + money(x.amount) + '</h3><span class="task-status ' + escapeHtml(x.status) + '">' + (labels[x.status] || 'Неизвестный статус') + '</span></div></article>').join('')
    : '<p class="empty">Заявок на пополнение пока нет.</p>';
  $('campaign-history').innerHTML = (a.campaigns || []).length
    ? '<div class="history-title">Мои кампании</div>' + a.campaigns.map(x =>
      '<article class="task-card"><div class="task-top"><div><h3>' + escapeHtml(x.title) + '</h3><p>' + (labels[x.taskType] || 'Другое действие') + ' · ' + x.paidCount + '/' + x.quantity + ' выполнено</p><p class="muted">Бюджет заданий $' + money(x.totalBudget) + ' · комиссия 15% $' + money(x.platformFee || 0) + '</p></div><span class="reward">Всего $' + money(x.chargedTotal ?? x.totalBudget) + '</span></div><p class="task-status ' + escapeHtml(x.status) + '">' + (labels[x.status] || 'Неизвестный статус') + '</p></article>').join('')
    : '<p class="empty">Рекламных кампаний пока нет.</p>';
}

function updateCampaignTotal() {
  const reward = Number($('campaign-reward').value) || 0;
  const quantity = Number($('campaign-quantity').value) || 0;
  const budget=Math.round(reward*quantity*100)/100; const fee=Math.round(budget*0.15*100)/100; $('campaign-total').textContent='Бюджет заданий: $'+money(budget)+' · комиссия 15%: $'+money(fee)+' · всего: $'+money(budget+fee);
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  $('ledger-list').innerHTML = items.length ? items.map(item =>
    '<div class="history-row"><div class="history-main"><strong>' + escapeHtml(item.description) + '</strong><small>' +
    escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU')) + '</small></div><span class="history-amount ' +
    (Number(item.amount) >= 0 ? 'positive' : 'negative') + '">' + (Number(item.amount) > 0 ? '+' : '') +
    '$' + money(item.amount) + '</span></div>').join('') : '<p class="empty">Пока операций нет</p>';
}
function renderWithdrawals(items) {
  const labels = { pending:'На проверке', approved:'Одобрена · ожидает выплаты', paid:'Выплачена', rejected:'Отклонена' };
  $('withdrawals-list').innerHTML = items.length ? items.map(item =>
    '<div class="history-row"><div class="history-main"><strong>$' + money(item.amount) + ' · комиссия $' + money(item.fee) + ' · к выплате $' + money(item.netAmount ?? item.amount) + ' · ' + escapeHtml(item.method) +
    '</strong><small>' + escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU')) +
    (item.note ? ' · ' + escapeHtml(item.note) : '') + '</small></div><span class="task-status ' +
    escapeHtml(item.status) + '">' + (labels[item.status] || 'Неизвестный статус') + '</span></div>').join('')
    : '<p class="empty">Заявок пока нет</p>';
}

async function loadApp() {
  $('loading').classList.remove('hidden');
  setVisible('error-state', false); setVisible('browser-notice', false);
  setVisible('app-content', false); setVisible('bottom-nav', false);
  try {
    const health = await fetch('/api/health').then(r => r.json());
    state.demo = Boolean(health.demoMode);
    if (!tg?.initData && !state.demo) {
      setVisible('loading', false); setVisible('browser-notice', true); return;
    }
    const referralCodeFromUrl = new URLSearchParams(window.location.search).get('ref');
    if (referralCodeFromUrl) {
      try { await api('/api/referrals/claim', { method:'POST', body:JSON.stringify({ code:referralCodeFromUrl }) }); }
      catch (claimError) { console.warn('Referral attribution was not applied:', claimError.message); }
      const cleanUrl = new URL(window.location.href); cleanUrl.searchParams.delete('ref'); window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.hash);
    }
    const [me, tasks, ledger, withdrawals, advertiser, support, referrals, growth, leaderboard, advertiserAnalytics] = await Promise.all([
      api('/api/me'), api('/api/tasks'), api('/api/ledger'), api('/api/withdrawals'), api('/api/advertiser'), api('/api/support'), api('/api/referrals'),
      api('/api/growth'), api('/api/leaderboard'), api('/api/advertiser/analytics')
    ]);
    state.referrals = referrals; state.growth = growth; state.leaderboard = leaderboard; state.advertiserAnalytics = advertiserAnalytics;
    $('referral-link').value = referrals.link || 'Ссылка пока недоступна. Открой приложение ещё раз.';
    $('referral-count').textContent = referrals.invited;
    $('referral-earned').textContent = '$' + money(referrals.earned);
    state.user = me; $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('profile-avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('profile-name').textContent = me.firstName || 'Пользователь';
    $('profile-username').textContent = me.username ? '@' + me.username : 'Пользователь Telegram';
    $('profile-completed').textContent = me.completed;
    $('profile-earned').textContent = '
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport(); renderGrowth(); renderAdvertiserAnalytics();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  $('proof-text').value = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  if (proof.length < 4) return showToast('Добавь подтверждение выполнения (минимум 4 символа).');
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});
$('close-dialog').addEventListener('click', () => $('proof-dialog').close());

$('withdraw-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const payload = { amount:Number($('withdraw-amount').value), method:$('withdraw-method').value, details:$('withdraw-details').value.trim() };
  if (!Number.isFinite(payload.amount) || payload.amount < 5) return showToast('Минимальная сумма вывода — $5.00.'); const feePreview=Math.round(payload.amount*0.10*100)/100; const netPreview=Math.round((payload.amount-feePreview)*100)/100; if(!confirm('Вывод $'+money(payload.amount)+' | комиссия NEON EARN 10%: $'+money(feePreview)+' | к выплате: $'+money(netPreview)+'. Продолжить?')) return;
  button.disabled = true;
  try {
    const result = await api('/api/withdrawals', { method:'POST', body:JSON.stringify(payload) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), paymentDetails:$('topup-details').value.trim()
    }) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('campaign-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/campaigns', { method:'POST', body:JSON.stringify({
      title:$('campaign-title').value, taskType:$('campaign-type').value,
      description:$('campaign-description').value, url:$('campaign-url').value,
      reward:Number($('campaign-reward').value), quantity:Number($('campaign-quantity').value)
    }) });
    showToast(result.message || 'Кампания отправлена на модерацию.'); form.reset(); updateCampaignTotal(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('daily-claim').addEventListener('click', async () => {
  const button = $('daily-claim'); button.disabled = true;
  try {
    const result = await api('/api/daily-bonus', { method:'POST', body:JSON.stringify({}) });
    showToast(result.message || 'Ежедневный опыт начислен.');
    await loadApp();
  } catch (error) { showToast(error.message); button.disabled = false; }
});

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', tasks:'tasks-page', balance:'balance-page', advertiser:'advertiser-page', history:'history-page', support:'support-page' };
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  document.querySelectorAll('.nav-item').forEach(link => link.classList.toggle('active', link.dataset.tab === tab));
  if (updateHash) {
    const hashes = { home:'#home', tasks:'#tasks-section', balance:'#withdraw-section', history:'#history-section', advertiser:'#advertiser-section', support:'#support-section' };
    history.replaceState(null, '', hashes[tab]);
  }
  window.scrollTo({ top:0, behavior:'smooth' });
}
function tabFromHash() {
  const hash = location.hash;
  if (hash === '#tasks-section') return 'tasks';
  if (hash === '#withdraw-section' || hash === '#balance-section') return 'balance';
  if (hash === '#history-section') return 'history';
  if (hash === '#advertiser-section') return 'advertiser';
  if (hash === '#support-section') return 'support';
  return 'home';
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault(); activateTab(link.dataset.tab);
}));
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', () => activateTab(tabFromHash(), false));
activateTab(tabFromHash(), false);
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#09090f'); tg.setBackgroundColor?.('#09090f'); }
loadApp();

$('support-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form=event.currentTarget, button=form.querySelector('[type="submit"]');
  button.disabled=true;
  try {
    const result=await api('/api/support',{method:'POST',body:JSON.stringify({subject:$('support-subject').value.trim(),message:$('support-message').value.trim()})});
    showToast(result.message || 'Обращение отправлено.'); form.reset(); state.support=await api('/api/support'); renderSupport();
  } catch(error) { showToast(error.message); }
  finally { button.disabled=false; }
});
 + money(t.budget) + '</span><span class="stat-label">Бюджет кампаний</span></article></div>' +
    (a.campaigns.length ? a.campaigns.map(c => '<div class="growth-row"><div><strong>' + escapeHtml(c.title) + '</strong><small>' + c.paidCount + '/' + c.quantity + ' выполнено · ' + c.pending + ' ожидают · ' + c.rejected + ' отклонено</small></div><span class="task-status">' + escapeHtml(c.status) + '</span></div>').join('') : '<p class="empty">Создай первую кампанию, чтобы увидеть статистику.</p>');
}
function renderAdvertiser() {
  const a = state.advertiser || {};
  $('advertiser-balance').textContent = money(a.balance);
  const labels = { pending:'На модерации', approved:'Одобрена', rejected:'Отклонена', subscribe:'Подписка', like:'Лайк', repost:'Репост', other:'Другое действие' };
  $('topup-history').innerHTML = (a.topups || []).length
    ? '<div class="history-title">Заявки на пополнение</div>' + a.topups.map(x =>
      '<article class="task-card"><div class="task-top"><h3>$' + money(x.amount) + '</h3><span class="task-status ' + escapeHtml(x.status) + '">' + (labels[x.status] || 'Неизвестный статус') + '</span></div></article>').join('')
    : '<p class="empty">Заявок на пополнение пока нет.</p>';
  $('campaign-history').innerHTML = (a.campaigns || []).length
    ? '<div class="history-title">Мои кампании</div>' + a.campaigns.map(x =>
      '<article class="task-card"><div class="task-top"><div><h3>' + escapeHtml(x.title) + '</h3><p>' + (labels[x.taskType] || 'Другое действие') + ' · ' + x.paidCount + '/' + x.quantity + ' выполнено</p><p class="muted">Бюджет заданий $' + money(x.totalBudget) + ' · комиссия 15% $' + money(x.platformFee || 0) + '</p></div><span class="reward">Всего $' + money(x.chargedTotal ?? x.totalBudget) + '</span></div><p class="task-status ' + escapeHtml(x.status) + '">' + (labels[x.status] || 'Неизвестный статус') + '</p></article>').join('')
    : '<p class="empty">Рекламных кампаний пока нет.</p>';
}

function updateCampaignTotal() {
  const reward = Number($('campaign-reward').value) || 0;
  const quantity = Number($('campaign-quantity').value) || 0;
  const budget=Math.round(reward*quantity*100)/100; const fee=Math.round(budget*0.15*100)/100; $('campaign-total').textContent='Бюджет заданий: $'+money(budget)+' · комиссия 15%: $'+money(fee)+' · всего: $'+money(budget+fee);
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  $('ledger-list').innerHTML = items.length ? items.map(item =>
    '<div class="history-row"><div class="history-main"><strong>' + escapeHtml(item.description) + '</strong><small>' +
    escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU')) + '</small></div><span class="history-amount ' +
    (Number(item.amount) >= 0 ? 'positive' : 'negative') + '">' + (Number(item.amount) > 0 ? '+' : '') +
    '$' + money(item.amount) + '</span></div>').join('') : '<p class="empty">Пока операций нет</p>';
}
function renderWithdrawals(items) {
  const labels = { pending:'На проверке', approved:'Одобрена · ожидает выплаты', paid:'Выплачена', rejected:'Отклонена' };
  $('withdrawals-list').innerHTML = items.length ? items.map(item =>
    '<div class="history-row"><div class="history-main"><strong>$' + money(item.amount) + ' · комиссия $' + money(item.fee) + ' · к выплате $' + money(item.netAmount ?? item.amount) + ' · ' + escapeHtml(item.method) +
    '</strong><small>' + escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU')) +
    (item.note ? ' · ' + escapeHtml(item.note) : '') + '</small></div><span class="task-status ' +
    escapeHtml(item.status) + '">' + (labels[item.status] || 'Неизвестный статус') + '</span></div>').join('')
    : '<p class="empty">Заявок пока нет</p>';
}

async function loadApp() {
  $('loading').classList.remove('hidden');
  setVisible('error-state', false); setVisible('browser-notice', false);
  setVisible('app-content', false); setVisible('bottom-nav', false);
  try {
    const health = await fetch('/api/health').then(r => r.json());
    state.demo = Boolean(health.demoMode);
    if (!tg?.initData && !state.demo) {
      setVisible('loading', false); setVisible('browser-notice', true); return;
    }
    const referralCodeFromUrl = new URLSearchParams(window.location.search).get('ref');
    if (referralCodeFromUrl) {
      try { await api('/api/referrals/claim', { method:'POST', body:JSON.stringify({ code:referralCodeFromUrl }) }); }
      catch (claimError) { console.warn('Referral attribution was not applied:', claimError.message); }
      const cleanUrl = new URL(window.location.href); cleanUrl.searchParams.delete('ref'); window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.hash);
    }
    const [me, tasks, ledger, withdrawals, advertiser, support, referrals] = await Promise.all([
      api('/api/me'), api('/api/tasks'), api('/api/ledger'), api('/api/withdrawals'), api('/api/advertiser'), api('/api/support'), api('/api/referrals')
    ]);
    state.referrals = referrals;
    $('referral-link').value = referrals.link || 'Ссылка пока недоступна. Открой приложение ещё раз.';
    $('referral-count').textContent = referrals.invited;
    $('referral-earned').textContent = '$' + money(referrals.earned);
    state.user = me; $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('balance').textContent = money(me.balance);
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  $('proof-text').value = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  if (proof.length < 4) return showToast('Добавь подтверждение выполнения (минимум 4 символа).');
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});
$('close-dialog').addEventListener('click', () => $('proof-dialog').close());

$('withdraw-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const payload = { amount:Number($('withdraw-amount').value), method:$('withdraw-method').value, details:$('withdraw-details').value.trim() };
  if (!Number.isFinite(payload.amount) || payload.amount < 5) return showToast('Минимальная сумма вывода — $5.00.'); const feePreview=Math.round(payload.amount*0.10*100)/100; const netPreview=Math.round((payload.amount-feePreview)*100)/100; if(!confirm('Вывод $'+money(payload.amount)+' | комиссия NEON EARN 10%: $'+money(feePreview)+' | к выплате: $'+money(netPreview)+'. Продолжить?')) return;
  button.disabled = true;
  try {
    const result = await api('/api/withdrawals', { method:'POST', body:JSON.stringify(payload) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), paymentDetails:$('topup-details').value.trim()
    }) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('campaign-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/campaigns', { method:'POST', body:JSON.stringify({
      title:$('campaign-title').value, taskType:$('campaign-type').value,
      description:$('campaign-description').value, url:$('campaign-url').value,
      reward:Number($('campaign-reward').value), quantity:Number($('campaign-quantity').value)
    }) });
    showToast(result.message || 'Кампания отправлена на модерацию.'); form.reset(); updateCampaignTotal(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', tasks:'tasks-page', balance:'balance-page', advertiser:'advertiser-page', history:'history-page', support:'support-page' };
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  document.querySelectorAll('.nav-item').forEach(link => link.classList.toggle('active', link.dataset.tab === tab));
  if (updateHash) {
    const hashes = { home:'#home', tasks:'#tasks-section', balance:'#withdraw-section', history:'#history-section', advertiser:'#advertiser-section', support:'#support-section' };
    history.replaceState(null, '', hashes[tab]);
  }
  window.scrollTo({ top:0, behavior:'smooth' });
}
function tabFromHash() {
  const hash = location.hash;
  if (hash === '#tasks-section') return 'tasks';
  if (hash === '#withdraw-section' || hash === '#balance-section') return 'balance';
  if (hash === '#history-section') return 'history';
  if (hash === '#advertiser-section') return 'advertiser';
  if (hash === '#support-section') return 'support';
  return 'home';
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault(); activateTab(link.dataset.tab);
}));
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', () => activateTab(tabFromHash(), false));
activateTab(tabFromHash(), false);
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#09090f'); tg.setBackgroundColor?.('#09090f'); }
loadApp();

$('support-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form=event.currentTarget, button=form.querySelector('[type="submit"]');
  button.disabled=true;
  try {
    const result=await api('/api/support',{method:'POST',body:JSON.stringify({subject:$('support-subject').value.trim(),message:$('support-message').value.trim()})});
    showToast(result.message || 'Обращение отправлено.'); form.reset(); state.support=await api('/api/support'); renderSupport();
  } catch(error) { showToast(error.message); }
  finally { button.disabled=false; }
});
 + money(me.earned);
    $('profile-joined').textContent = me.joinedAt ? new Date(me.joinedAt + 'Z').toLocaleDateString('ru-RU') : '—';
    $('balance').textContent = money(me.balance);
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport(); renderGrowth(); renderAdvertiserAnalytics();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  $('proof-text').value = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  if (proof.length < 4) return showToast('Добавь подтверждение выполнения (минимум 4 символа).');
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});
$('close-dialog').addEventListener('click', () => $('proof-dialog').close());

$('withdraw-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const payload = { amount:Number($('withdraw-amount').value), method:$('withdraw-method').value, details:$('withdraw-details').value.trim() };
  if (!Number.isFinite(payload.amount) || payload.amount < 5) return showToast('Минимальная сумма вывода — $5.00.'); const feePreview=Math.round(payload.amount*0.10*100)/100; const netPreview=Math.round((payload.amount-feePreview)*100)/100; if(!confirm('Вывод $'+money(payload.amount)+' | комиссия NEON EARN 10%: $'+money(feePreview)+' | к выплате: $'+money(netPreview)+'. Продолжить?')) return;
  button.disabled = true;
  try {
    const result = await api('/api/withdrawals', { method:'POST', body:JSON.stringify(payload) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), paymentDetails:$('topup-details').value.trim()
    }) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('campaign-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/campaigns', { method:'POST', body:JSON.stringify({
      title:$('campaign-title').value, taskType:$('campaign-type').value,
      description:$('campaign-description').value, url:$('campaign-url').value,
      reward:Number($('campaign-reward').value), quantity:Number($('campaign-quantity').value)
    }) });
    showToast(result.message || 'Кампания отправлена на модерацию.'); form.reset(); updateCampaignTotal(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('daily-claim').addEventListener('click', async () => {
  const button = $('daily-claim'); button.disabled = true;
  try {
    const result = await api('/api/daily-bonus', { method:'POST', body:JSON.stringify({}) });
    showToast(result.message || 'Ежедневный опыт начислен.');
    await loadApp();
  } catch (error) { showToast(error.message); button.disabled = false; }
});

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', tasks:'tasks-page', balance:'balance-page', advertiser:'advertiser-page', history:'history-page', support:'support-page' };
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  document.querySelectorAll('.nav-item').forEach(link => link.classList.toggle('active', link.dataset.tab === tab));
  if (updateHash) {
    const hashes = { home:'#home', tasks:'#tasks-section', balance:'#withdraw-section', history:'#history-section', advertiser:'#advertiser-section', support:'#support-section' };
    history.replaceState(null, '', hashes[tab]);
  }
  window.scrollTo({ top:0, behavior:'smooth' });
}
function tabFromHash() {
  const hash = location.hash;
  if (hash === '#tasks-section') return 'tasks';
  if (hash === '#withdraw-section' || hash === '#balance-section') return 'balance';
  if (hash === '#history-section') return 'history';
  if (hash === '#advertiser-section') return 'advertiser';
  if (hash === '#support-section') return 'support';
  return 'home';
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault(); activateTab(link.dataset.tab);
}));
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', () => activateTab(tabFromHash(), false));
activateTab(tabFromHash(), false);
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#09090f'); tg.setBackgroundColor?.('#09090f'); }
loadApp();

$('support-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form=event.currentTarget, button=form.querySelector('[type="submit"]');
  button.disabled=true;
  try {
    const result=await api('/api/support',{method:'POST',body:JSON.stringify({subject:$('support-subject').value.trim(),message:$('support-message').value.trim()})});
    showToast(result.message || 'Обращение отправлено.'); form.reset(); state.support=await api('/api/support'); renderSupport();
  } catch(error) { showToast(error.message); }
  finally { button.disabled=false; }
});
 + money(t.budget) + '</span><span class="stat-label">Бюджет кампаний</span></article></div>' +
    (a.campaigns.length ? a.campaigns.map(c => '<div class="growth-row"><div><strong>' + escapeHtml(c.title) + '</strong><small>' + c.paidCount + '/' + c.quantity + ' выполнено · ' + c.pending + ' ожидают · ' + c.rejected + ' отклонено</small></div><span class="task-status">' + escapeHtml(c.status) + '</span></div>').join('') : '<p class="empty">Создай первую кампанию, чтобы увидеть статистику.</p>');
}
function renderAdvertiser() {
  const a = state.advertiser || {};
  $('advertiser-balance').textContent = money(a.balance);
  const labels = { pending:'На модерации', approved:'Одобрена', rejected:'Отклонена', subscribe:'Подписка', like:'Лайк', repost:'Репост', other:'Другое действие' };
  $('topup-history').innerHTML = (a.topups || []).length
    ? '<div class="history-title">Заявки на пополнение</div>' + a.topups.map(x =>
      '<article class="task-card"><div class="task-top"><h3>$' + money(x.amount) + '</h3><span class="task-status ' + escapeHtml(x.status) + '">' + (labels[x.status] || 'Неизвестный статус') + '</span></div></article>').join('')
    : '<p class="empty">Заявок на пополнение пока нет.</p>';
  $('campaign-history').innerHTML = (a.campaigns || []).length
    ? '<div class="history-title">Мои кампании</div>' + a.campaigns.map(x =>
      '<article class="task-card"><div class="task-top"><div><h3>' + escapeHtml(x.title) + '</h3><p>' + (labels[x.taskType] || 'Другое действие') + ' · ' + x.paidCount + '/' + x.quantity + ' выполнено</p><p class="muted">Бюджет заданий $' + money(x.totalBudget) + ' · комиссия 15% $' + money(x.platformFee || 0) + '</p></div><span class="reward">Всего $' + money(x.chargedTotal ?? x.totalBudget) + '</span></div><p class="task-status ' + escapeHtml(x.status) + '">' + (labels[x.status] || 'Неизвестный статус') + '</p></article>').join('')
    : '<p class="empty">Рекламных кампаний пока нет.</p>';
}

function updateCampaignTotal() {
  const reward = Number($('campaign-reward').value) || 0;
  const quantity = Number($('campaign-quantity').value) || 0;
  const budget=Math.round(reward*quantity*100)/100; const fee=Math.round(budget*0.15*100)/100; $('campaign-total').textContent='Бюджет заданий: $'+money(budget)+' · комиссия 15%: $'+money(fee)+' · всего: $'+money(budget+fee);
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  $('ledger-list').innerHTML = items.length ? items.map(item =>
    '<div class="history-row"><div class="history-main"><strong>' + escapeHtml(item.description) + '</strong><small>' +
    escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU')) + '</small></div><span class="history-amount ' +
    (Number(item.amount) >= 0 ? 'positive' : 'negative') + '">' + (Number(item.amount) > 0 ? '+' : '') +
    '$' + money(item.amount) + '</span></div>').join('') : '<p class="empty">Пока операций нет</p>';
}
function renderWithdrawals(items) {
  const labels = { pending:'На проверке', approved:'Одобрена · ожидает выплаты', paid:'Выплачена', rejected:'Отклонена' };
  $('withdrawals-list').innerHTML = items.length ? items.map(item =>
    '<div class="history-row"><div class="history-main"><strong>$' + money(item.amount) + ' · комиссия $' + money(item.fee) + ' · к выплате $' + money(item.netAmount ?? item.amount) + ' · ' + escapeHtml(item.method) +
    '</strong><small>' + escapeHtml(new Date(item.createdAt).toLocaleString('ru-RU')) +
    (item.note ? ' · ' + escapeHtml(item.note) : '') + '</small></div><span class="task-status ' +
    escapeHtml(item.status) + '">' + (labels[item.status] || 'Неизвестный статус') + '</span></div>').join('')
    : '<p class="empty">Заявок пока нет</p>';
}

async function loadApp() {
  $('loading').classList.remove('hidden');
  setVisible('error-state', false); setVisible('browser-notice', false);
  setVisible('app-content', false); setVisible('bottom-nav', false);
  try {
    const health = await fetch('/api/health').then(r => r.json());
    state.demo = Boolean(health.demoMode);
    if (!tg?.initData && !state.demo) {
      setVisible('loading', false); setVisible('browser-notice', true); return;
    }
    const referralCodeFromUrl = new URLSearchParams(window.location.search).get('ref');
    if (referralCodeFromUrl) {
      try { await api('/api/referrals/claim', { method:'POST', body:JSON.stringify({ code:referralCodeFromUrl }) }); }
      catch (claimError) { console.warn('Referral attribution was not applied:', claimError.message); }
      const cleanUrl = new URL(window.location.href); cleanUrl.searchParams.delete('ref'); window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.hash);
    }
    const [me, tasks, ledger, withdrawals, advertiser, support, referrals] = await Promise.all([
      api('/api/me'), api('/api/tasks'), api('/api/ledger'), api('/api/withdrawals'), api('/api/advertiser'), api('/api/support'), api('/api/referrals')
    ]);
    state.referrals = referrals;
    $('referral-link').value = referrals.link || 'Ссылка пока недоступна. Открой приложение ещё раз.';
    $('referral-count').textContent = referrals.invited;
    $('referral-earned').textContent = '$' + money(referrals.earned);
    state.user = me; $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('balance').textContent = money(me.balance);
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  $('proof-text').value = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  if (proof.length < 4) return showToast('Добавь подтверждение выполнения (минимум 4 символа).');
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});
$('close-dialog').addEventListener('click', () => $('proof-dialog').close());

$('withdraw-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const payload = { amount:Number($('withdraw-amount').value), method:$('withdraw-method').value, details:$('withdraw-details').value.trim() };
  if (!Number.isFinite(payload.amount) || payload.amount < 5) return showToast('Минимальная сумма вывода — $5.00.'); const feePreview=Math.round(payload.amount*0.10*100)/100; const netPreview=Math.round((payload.amount-feePreview)*100)/100; if(!confirm('Вывод $'+money(payload.amount)+' | комиссия NEON EARN 10%: $'+money(feePreview)+' | к выплате: $'+money(netPreview)+'. Продолжить?')) return;
  button.disabled = true;
  try {
    const result = await api('/api/withdrawals', { method:'POST', body:JSON.stringify(payload) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), paymentDetails:$('topup-details').value.trim()
    }) });
    showToast(result.message || 'Заявка отправлена.'); form.reset(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('campaign-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/campaigns', { method:'POST', body:JSON.stringify({
      title:$('campaign-title').value, taskType:$('campaign-type').value,
      description:$('campaign-description').value, url:$('campaign-url').value,
      reward:Number($('campaign-reward').value), quantity:Number($('campaign-quantity').value)
    }) });
    showToast(result.message || 'Кампания отправлена на модерацию.'); form.reset(); updateCampaignTotal(); await loadApp();
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', tasks:'tasks-page', balance:'balance-page', advertiser:'advertiser-page', history:'history-page', support:'support-page' };
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  document.querySelectorAll('.nav-item').forEach(link => link.classList.toggle('active', link.dataset.tab === tab));
  if (updateHash) {
    const hashes = { home:'#home', tasks:'#tasks-section', balance:'#withdraw-section', history:'#history-section', advertiser:'#advertiser-section', support:'#support-section' };
    history.replaceState(null, '', hashes[tab]);
  }
  window.scrollTo({ top:0, behavior:'smooth' });
}
function tabFromHash() {
  const hash = location.hash;
  if (hash === '#tasks-section') return 'tasks';
  if (hash === '#withdraw-section' || hash === '#balance-section') return 'balance';
  if (hash === '#history-section') return 'history';
  if (hash === '#advertiser-section') return 'advertiser';
  if (hash === '#support-section') return 'support';
  return 'home';
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault(); activateTab(link.dataset.tab);
}));
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', () => activateTab(tabFromHash(), false));
activateTab(tabFromHash(), false);
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#09090f'); tg.setBackgroundColor?.('#09090f'); }
loadApp();

$('support-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form=event.currentTarget, button=form.querySelector('[type="submit"]');
  button.disabled=true;
  try {
    const result=await api('/api/support',{method:'POST',body:JSON.stringify({subject:$('support-subject').value.trim(),message:$('support-message').value.trim()})});
    showToast(result.message || 'Обращение отправлено.'); form.reset(); state.support=await api('/api/support'); renderSupport();
  } catch(error) { showToast(error.message); }
  finally { button.disabled=false; }
});
