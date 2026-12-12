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

function taskIcon(type) {
  const symbols = {subscribe:'➤',like:'♥',repost:'↗',comment:'★',other:'✦'};
  const safeType = Object.hasOwn(symbols, type) ? type : 'other';
  return '<span class="task-type-icon '+safeType+'" aria-hidden="true">'+symbols[safeType]+'</span>';
}
function animateBalance(value) {
  const el = $('balance'), target = Number(value) || 0;
  const from = Number(el.textContent) || 0;
  cancelAnimationFrame(animateBalance.frame || 0);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === target) { el.textContent=money(target); return; }
  const start=performance.now();
  const tick=now=>{const t=Math.min(1,(now-start)/450);el.textContent=money(from+(target-from)*(1-Math.pow(1-t,3)));if(t<1)animateBalance.frame=requestAnimationFrame(tick);};
  animateBalance.frame=requestAnimationFrame(tick);
}
function renderTasks() {
  const filter = $('task-filter').value;
  const category = $('task-types').querySelector('[aria-pressed="true"]')?.dataset.type || 'all';
  const query = $('task-search').value.trim().toLocaleLowerCase();
  const visibleTasks = state.tasks.filter(task =>
    (filter === 'all' || (filter === 'available' ? ['available','rejected'].includes(task.user_status) : task.user_status === filter)) &&
    (category === 'all' || (task.task_type || 'other') === category) &&
    (!query || (String(task.title || '') + ' ' + String(task.description || '')).toLocaleLowerCase().includes(query))
  );
  if ($('task-sort').value === 'reward') visibleTasks.sort((a,b) => Number(b.reward) - Number(a.reward));
  $('task-count').textContent = visibleTasks.length;
  if (!visibleTasks.length) { $('tasks-list').innerHTML = '<div class="panel empty">'+(state.tasks.length ? 'По выбранным фильтрам заданий нет.' : 'Сейчас активных заданий нет. Загляни позже.')+'</div>'; return; }
  $('tasks-list').innerHTML = visibleTasks.map(task => {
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
    return '<article class="task-card"><div class="task-top"><div class="task-title-wrap">' + taskIcon(task.task_type) + '<div><h3>' + escapeHtml(task.title) + '</h3><p>' + escapeHtml(task.description) + '</p></div></div><div class="reward">+$' + money(task.reward) + '</div></div><div class="task-actions"><span class="task-status ' + escapeHtml(status) + '">' + statusText + '</span><div style="display:flex;gap:7px">' + link + action + '</div></div></article>';
  }).join('');
  document.querySelectorAll('[data-submit]').forEach(btn => btn.addEventListener('click', () => openProof(btn.dataset.submit)));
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

function rankName(level) {
  return level >= 30 ? 'Legend' : level >= 20 ? 'Diamond' : level >= 10 ? 'Platinum' : level >= 5 ? 'Gold' : level >= 3 ? 'Silver' : 'Bronze';
}
function activeStreak(daily) {
  if (daily.claimedToday) return Math.max(0, Number(daily.streak) || 0);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
  const yesterday = new Date(Date.UTC(Number(parts.year), Number(parts.month)-1, Number(parts.day)-1)).toISOString().slice(0,10);
  return daily.lastClaim === yesterday ? Math.max(0, Number(daily.streak)||0) : 0;
}
function renderDashboard() {
  const g = state.growth, me = state.user;
  if (!g || !me) return;
  $('home-greeting').textContent = 'Привет, ' + (me.firstName || me.username || 'друг') + '! 👋';
  const rank = rankName(g.level);
  $('home-rank').textContent = 'Уровень '+g.level+' — '+rank;
  $('profile-display-name').textContent = me.firstName || me.username || 'Пользователь';
  $('profile-display-level').textContent = 'Уровень '+g.level+' — '+rank;
  $('profile-xp').textContent = g.xp + ' XP';
  $('profile-progress-fill').style.width = Math.max(0,Math.min(100,Number(g.levelProgress)||0))+'%';
  $('profile-progress').setAttribute('aria-valuenow',Math.max(0,Math.min(100,Number(g.levelProgress)||0)));
  $('home-xp').textContent = g.xp + ' / ' + (Number(g.xp)+Number(g.xpToNext)) + ' XP';
  $('home-xp-next').textContent = 'Ещё ' + g.xpToNext + ' XP';
  const progress = Math.max(0, Math.min(100, Number(g.levelProgress) || 0));
  $('home-progress-fill').style.width = progress + '%';
  $('home-progress').setAttribute('aria-valuenow', progress);
  $('home-daily').textContent = g.daily.claimedToday ? 'Получен сегодня' : 'Доступен →';
  const available = Math.max(0, Number(me.balance) || 0);
  const walletProgress = Math.min(100, available / 5 * 100);
  $('wallet-available').textContent = '$' + money(available);
  $('wallet-progress-fill').style.width = walletProgress + '%';
  $('wallet-progress').setAttribute('aria-valuenow', walletProgress);
  $('wallet-next').textContent = available >= 5 ? 'Минимальная сумма набрана. Выплаты проверяются вручную.' : 'До минимальной суммы вывода осталось $' + money(5 - available);
  const recommended = state.tasks.filter(t => ['available','rejected'].includes(t.user_status)).slice(0,3);
  const types = {subscribe:'Подписка',like:'Лайк',repost:'Репост',comment:'Комментарий',other:'Задание'};
  $('home-task-list').innerHTML = recommended.length ? recommended.map(t => '<a class="panel recommended-task" href="#tasks-section"><div class="task-title-wrap">' + taskIcon(t.task_type) + '<div><small>' + escapeHtml(types[t.task_type] || 'Задание') + '</small><strong>' + escapeHtml(t.title) + '</strong></div></div><span class="reward">+$' + money(t.reward) + ' →</span></a>').join('') : '<p class="panel empty">Нет новых доступных заданий.</p>';
}
$('task-filter').addEventListener('change', renderTasks);
$('task-sort').addEventListener('change', renderTasks);
$('task-search').addEventListener('input', renderTasks);
$('task-types').addEventListener('click', event => {
  const button = event.target.closest('button[data-type]');
  if (!button) return;
  $('task-types').querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  renderTasks();
});
function renderSupport() {
  const labels = {open:'Ожидает ответа',answered:'Есть ответ'};
  const query=$('support-search').value.trim().toLowerCase(),filter=$('support-status').value;
  $('support-open-count').textContent=state.support.filter(x=>x.status==='open').length;
  const items=state.support.filter(x=>(filter==='all'||x.status===filter)&&(!query||[x.id,x.subject,x.message].some(v=>String(v??'').toLowerCase().includes(query))));
  $('support-history').innerHTML=items.length?items.map(x=>'<article class="task-card workspace-ticket"><div class="workspace-ticket-top"><span class="muted">№'+escapeHtml(x.id)+' · '+escapeHtml(new Date(x.createdAt).toLocaleString('ru-RU'))+'</span><span class="task-status '+(x.status==='answered'?'approved':'pending')+'">'+(labels[x.status]||'Неизвестный статус')+'</span></div><h3>'+escapeHtml(x.subject)+'</h3><div class="workspace-message"><small>Ты</small><p>'+escapeHtml(x.message)+'</p></div>'+(x.adminReply?'<div class="workspace-message reply"><small>Поддержка EARNVILO</small><p>'+escapeHtml(x.adminReply)+'</p></div>':'<p class="form-hint">Ответ появится здесь после обработки обращения.</p>')+'</article>').join(''):'<div class="panel empty">'+(state.support.length?'Нет обращений по выбранному фильтру.':'У тебя пока нет обращений.')+'</div>';
}
function selectWorkspace(kind,pane){
  const panes=[...document.querySelectorAll('[data-'+kind+'-pane]')];
  if(!panes.some(el=>el.dataset[kind+'Pane']===pane))return;
  panes.forEach(el=>el.classList.toggle('hidden',el.dataset[kind+'Pane']!==pane));
  document.querySelectorAll('.workspace-tabs [data-'+kind+'-go]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset[kind+'Go']===pane)));
}
document.addEventListener('click',event=>{
  const ad=event.target.closest('[data-ad-go]'),help=event.target.closest('[data-help-go]');
  if(ad)selectWorkspace('ad',ad.dataset.adGo);
  if(help)selectWorkspace('help',help.dataset.helpGo);
});
$('support-search').addEventListener('input',renderSupport);
$('support-status').addEventListener('change',renderSupport);
$('support-message').addEventListener('input',()=>{$('support-counter').textContent=$('support-message').value.length+' / 2000';});
$('support-refresh').addEventListener('click',async()=>{const b=$('support-refresh');b.disabled=true;try{state.support=await api('/api/support');renderSupport();showToast('Обращения обновлены');}catch(e){showToast(e.message);}finally{b.disabled=false;}});

function achievementArt(key) {
  const art = {first_task:'check',tasks_10:'coins',tasks_50:'bolt',referral_1:'team',referral_5:'team',streak_7:'flame'};
  const id = Object.hasOwn(art,key) ? art[key] : 'star';
  return '<svg class="achievement-emblem hq-art" viewBox="0 0 120 120" aria-hidden="true"><use href="#hq-'+id+'"></use></svg>';
}
const previouslyUnlocked = new Set();
let hasAchievementSnapshot = false;
function renderAchievements() {
  const items = state.growth?.achievements || [];
  const selected = $('achievement-filters').querySelector('[aria-pressed="true"]')?.dataset.achievement || 'all';
  const count = items.filter(a=>a.unlocked).length;
  const justUnlocked = new Set(items.filter(a=>a.unlocked&&hasAchievementSnapshot&&!previouslyUnlocked.has(a.key)).map(a=>a.key));
  items.filter(a=>a.unlocked).forEach(a=>previouslyUnlocked.add(a.key));
  hasAchievementSnapshot = true;
  $('achievement-count').textContent = count + ' / ' + items.length;
  const visible = items.filter(a=>selected==='all'||(selected==='unlocked'?a.unlocked:!a.unlocked));
  $('achievement-list').innerHTML = visible.length ? visible.map(a=>
    '<article class="achievement-card '+(a.unlocked?'unlocked':'locked')+(justUnlocked.has(a.key)?' is-unlocking':'')+'">'+achievementArt(a.key)+'<h3>'+escapeHtml(a.title)+'</h3><p>'+escapeHtml(a.description)+'</p><span class="achievement-xp">+'+Number(a.xp||0)+' XP</span><span class="achievement-state">'+(a.unlocked?'Получено':'Не открыто')+'</span></article>'
  ).join('') : '<p class="panel empty">В этой категории пока нет достижений.</p>';
}
$('achievement-filters').addEventListener('click', event=>{
  const b=event.target.closest('button[data-achievement]');
  if(!b)return;
  $('achievement-filters').querySelectorAll('button').forEach(item=>item.setAttribute('aria-pressed',String(item===b)));
  renderAchievements();
});
function renderGrowth() {
  const g = state.growth;
  if (!g) return;
  $('growth-level').textContent = rankName(g.level) + ' · ур. ' + g.level;
  const nextRank = [[3,'Silver'],[5,'Gold'],[10,'Platinum'],[20,'Diamond'],[30,'Legend']].find(([level])=>level>g.level);
  $('rank-next').textContent = nextRank ? 'Следующий ранг: '+nextRank[1]+' · ур. '+nextRank[0] : 'Высший ранг достигнут';
  $('growth-xp').textContent = g.xp + ' XP';
  $('growth-next').textContent = 'Ещё ' + g.xpToNext + ' XP до уровня ' + (g.level + 1);
  $('growth-progress-fill').style.width = g.levelProgress + '%';
  const streak = activeStreak(g.daily);
  $('daily-streak').textContent = 'Получай XP каждый день. Серия: '+streak+' дн. · XP не деньги.';
  const dailyButton = $('daily-claim');
  dailyButton.disabled = g.daily.claimedToday;
  dailyButton.textContent = g.daily.claimedToday ? 'Уже получено' : 'Забрать XP';
  // Display verified streak only; never invent completed days or cash rewards.
  const done = streak ? ((streak - 1) % 7) + 1 : 0;
  $('vilo-week').innerHTML = Array.from({length:7}, (_,i) => '<div class="vilo-day '+(i<done?'is-done':i===done?'is-next':'')+'"><span>День '+(i+1)+'</span><strong>'+(i<done?'✓':i===done?'✦':'·')+'</strong></div>').join('');

  renderAchievements();
  $('leaderboard-list').innerHTML = state.leaderboard.length ? state.leaderboard.map(row=>{
    const rank=Number(row.rank)||0;
    const name=String(row.name||'Участник');
    const medal=rank>=1&&rank<=3?' medal-'+rank:'';
    return '<div class="vilo-leader-row"><span class="vilo-position'+medal+'">'+rank+'</span><span class="vilo-user-avatar" aria-hidden="true"><svg viewBox="0 0 120 120"><use href="#hq-fox"></use></svg></span><div class="vilo-leader-name"><strong>'+escapeHtml(name)+'</strong><small>'+rankName(Number(row.level))+' · ур. '+Number(row.level||1)+'</small></div><strong class="vilo-leader-xp">'+Number(row.xp||0).toLocaleString('ru-RU')+' XP</strong></div>';
  }).join('') : '<p class="empty">Пока нет участников рейтинга.</p>';
  // Only actual ranked users are displayed; never fabricate competitors.
  const podium = state.leaderboard.slice(0,3);
  $('leaderboard-podium').innerHTML=podium.map(row=>{
    const rank=Number(row.rank);
    const name=String(row.name||'Участник');
    return '<article class="podium-person place-'+rank+'"><svg class="podium-crown" viewBox="0 0 48 26" aria-hidden="true"><path d="M5 4 15 13 24 2 33 13 43 4 38 23H10Z"/><circle cx="5" cy="4" r="2"/><circle cx="24" cy="2" r="2"/><circle cx="43" cy="4" r="2"/></svg><div class="podium-avatar"><svg viewBox="0 0 120 120" aria-hidden="true"><use href="#hq-fox"></use></svg></div><strong class="podium-name">'+escapeHtml(name)+'</strong><span class="podium-xp">'+Number(row.xp||0).toLocaleString('ru-RU')+' XP</span><div class="podium-base"><strong>'+rank+'</strong></div></article>';
  }).join('');
  $('leaderboard-podium').classList.toggle('hidden', !podium.length);
  $('leaderboard-podium').dataset.count=String(podium.length);
  // Keep all actual ranks in the accessible list, visually omit the top three duplicates.
  $('leaderboard-list').classList.toggle('podium-listed',podium.length>0);
  const members = Array.isArray(g.referrals)?g.referrals:[];
  $('referral-active-count').textContent = members.filter(row=>row.active).length+' активных в списке';
  const team = members.length ? members.map(row=>
    '<div class="growth-row"><div><strong>' + escapeHtml(row.firstName || (row.username ? '@' + row.username : 'Участник')) + '</strong><small>' + Number(row.completed||0) + ' выполнено</small></div><span class="task-status ' + (row.active ? 'approved' : 'pending') + '">' + (row.active ? 'Активен · +25 XP' : 'Пока не активен') + '</span></div>'
  ).join('') : '<p class="empty">Пока никто не присоединился по твоей ссылке.</p>';
  $('referral-activity').innerHTML=team;
  $('referral-team-list').innerHTML=team;
  $('share-referral').disabled=!safeHttpUrl(state.referrals?.link);

}
function renderAdvertiserAnalytics() {
  const a = state.advertiserAnalytics;
  if (!a) return;
  const t = a.totals;
  $('advertiser-analytics').innerHTML = '<div class="stats-grid"><article class="stat-card"><span class="stat-value">' + t.campaigns + '</span><span class="stat-label">Кампаний</span></article><article class="stat-card"><span class="stat-value">' + t.completed + '</span><span class="stat-label">Выполнено</span></article><article class="stat-card"><span class="stat-value">' + t.pending + '</span><span class="stat-label">На проверке</span></article><article class="stat-card"><span class="stat-value">$' + money(t.budget) + '</span><span class="stat-label">Бюджет кампаний</span></article></div>';
}

function renderAdvertiser() {
  const a = state.advertiser || {};
  $('advertiser-balance').textContent = money(a.balance);
  const labels = { pending:'На модерации', approved:'Одобрена', rejected:'Отклонена', closed:'Завершена', subscribe:'Подписка', like:'Лайк', repost:'Репост', comment:'Комментарий', other:'Другое действие' };
  $('advertiser-wallet').value = a.depositAddress || 'Пополнение временно недоступно';
  $('copy-advertiser-wallet').disabled = !a.depositAddress;
  $('topup-form').querySelector('button[type="submit"],button:not([type])').disabled = !a.depositAddress;
  $('topup-history').innerHTML = (a.topups || []).length
    ? '<div class="history-title">История оплат рекламного баланса</div>' + a.topups.map(x =>
      '<article class="task-card"><div class="task-top"><div><h3>' + money(x.amount) + ' USDT</h3><p class="muted">TXID: ' + escapeHtml(x.txId || 'Старая заявка без TXID') + '</p></div><span class="task-status ' + escapeHtml(x.status) + '">' + (labels[x.status] || 'Неизвестный статус') + '</span></div></article>').join('')
    : '<p class="empty">Оплат пока нет.</p>';
  $('ad-campaign-summary').textContent=(a.campaigns||[]).length+' кампаний';
  renderCampaignList();
  updateCampaignTotal();
}
function renderCampaignList(){
  const labels={pending:'На модерации',approved:'Одобрена',rejected:'Отклонена',closed:'Завершена',subscribe:'Подписка',like:'Лайк',repost:'Репост',comment:'Комментарий',other:'Другое действие'};
  const all=state.advertiser?.campaigns||[],query=$('campaign-search').value.trim().toLowerCase(),filter=$('campaign-status').value;
  const campaigns=all.filter(x=>(filter==='all'||x.status===filter)&&(!query||String(x.title).toLowerCase().includes(query)));
  $('campaign-history').innerHTML=campaigns.length?campaigns.map(x=>{
    const total=Math.max(0,Number(x.quantity)||0),done=Math.max(0,Number(x.paidCount)||0),progress=total?Math.min(100,100*done/total):0;
    return '<article class="task-card workspace-campaign"><div class="workspace-ticket-top"><span class="muted">№'+escapeHtml(x.id)+' · '+(labels[x.taskType]||'Задание')+'</span><span class="task-status '+escapeHtml(x.status)+'">'+(labels[x.status]||'Неизвестный статус')+'</span></div><h3>'+escapeHtml(x.title)+'</h3><div class="workspace-progress-label"><span>Подтверждено</span><strong>'+done+' / '+total+'</strong></div><div class="growth-progress" role="progressbar" aria-label="Выполнения" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+progress+'"><span style="width:'+progress+'%"></span></div><div class="workspace-money-row"><span>Бюджет $'+money(x.totalBudget)+'</span><strong>Всего $'+money(x.chargedTotal??x.totalBudget)+'</strong></div><p class="form-hint">Комиссия 15%: $'+money(x.platformFee||0)+'</p></article>';
  }).join(''):'<div class="panel empty">'+(all.length?'Нет кампаний по выбранному фильтру.':'Кампаний пока нет. Создай первое задание.')+'</div>';
}
$('campaign-search').addEventListener('input',renderCampaignList);
$('campaign-status').addEventListener('change',renderCampaignList);

function updateCampaignTotal() {
  const reward = Number($('campaign-reward').value) || 0;
  const quantity = Number($('campaign-quantity').value) || 0;
  const budget=Math.round(reward*quantity*100)/100; const fee=Math.round(budget*0.15*100)/100; $('campaign-total').textContent='Бюджет заданий: 
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  const localDate = value => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
  const today = localDate(new Date());
  const total = items.reduce((sum,item)=>{const t=new Date(item.createdAt);const amount=Number(item.amount);return Number.isFinite(t.getTime())&&localDate(t)===today&&Number.isFinite(amount)&&amount>0?sum+amount:sum;},0);
  $('today-earned').textContent='Поступления сегодня: +$'+money(total);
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
    const response = await fetch('/api/health');
    if (!response.ok) throw new Error('Сервис временно недоступен. Попробуй ещё раз чуть позже.');
    const health = await response.json();
    state.demo = Boolean(health.demoMode);
    if (!state.demo && health.telegramBotEnabled === false) {
      throw new Error('Вход через Telegram временно недоступен. Попробуй ещё раз позже.');
    }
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
    state.user = me; animateBalance(me.balance); $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderDashboard(); renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport(); renderGrowth(); renderAdvertiserAnalytics();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  // PostgreSQL returns BIGINT as text. Keep the full ID even beyond Number.MAX_SAFE_INTEGER.
  const task = state.tasks.find(t => String(t.id) === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  const proofLabel = document.querySelector('label[for="proof-text"]');
  proofLabel.textContent = task.task_type === 'comment' ? 'Твой комментарий' : 'Что ты сделал?';
  $('proof-text').placeholder = task.task_type === 'comment' ? 'Напиши комментарий, который оставил под публикацией…' : 'Опиши выполнение задания или добавь ссылку на подтверждение';
  $('proof-text').value = '';
  $('proof-error').textContent = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  const errorMessage = $('proof-error');
  errorMessage.textContent = '';
  if (proof.length < 4) {
    errorMessage.textContent = 'Добавь подтверждение выполнения (минимум 4 символа).';
    return;
  }
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { errorMessage.textContent = error.message; }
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

function toggleWithdrawal(open){const form=$('withdraw-form');form.classList.toggle('hidden',!open);$('open-withdraw').setAttribute('aria-expanded',String(open));if(open)requestAnimationFrame(()=>form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));}
$('open-withdraw').addEventListener('click',()=>toggleWithdrawal($('withdraw-form').classList.contains('hidden')));
function syncPaymentMethods() {
  document.querySelectorAll('[data-method]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.method===$('withdraw-method').value)));
}
document.querySelectorAll('[data-method]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-method').value=button.dataset.method;syncPaymentMethods();
}));
$('withdraw-method').addEventListener('change',syncPaymentMethods);
$('withdraw-form').addEventListener('reset',()=>queueMicrotask(syncPaymentMethods));
document.querySelectorAll('[data-amount]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-amount').value=button.dataset.amount;
  $('withdraw-amount').dispatchEvent(new Event('input',{bubbles:true}));
}));
syncPaymentMethods();
$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('share-referral').addEventListener('click', async () => {
  const link = safeHttpUrl(state.referrals?.link);
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  const shareUrl = 'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Присоединяйся к EARNVILO!');
  try {
    if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
    else if (navigator.share) await navigator.share({title:'EARNVILO',url:link});
    else window.open(shareUrl,'_blank','noopener,noreferrer');
  } catch (error) {
    if(error?.name!=='AbortError') showToast('Не удалось поделиться. Можно скопировать ссылку.');
  }
});
$('copy-advertiser-wallet').addEventListener('click', async () => {
  const address = $('advertiser-wallet').value;
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return showToast('Адрес кошелька пока недоступен.');
  try { await navigator.clipboard.writeText(address); showToast('Адрес кошелька скопирован.'); }
  catch { $('advertiser-wallet').focus(); $('advertiser-wallet').select(); showToast('Выдели адрес и скопируй его вручную.'); }
});
$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"],button:not([type])');
  const txId = $('topup-txid').value.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(txId)) return showToast('TXID должен содержать 64 шестнадцатеричных символа.');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), txId
    }) });
    showToast(result.message || 'TXID отправлен на проверку.'); form.reset(); await loadApp();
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
    showToast(result.message || 'Кампания отправлена на модерацию.'); form.reset(); updateCampaignTotal(); await loadApp(); selectWorkspace('ad','campaigns');
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

$('daily-claim').addEventListener('click', async () => {
  const button = $('daily-claim'); button.disabled = true;
  try {
    const result = await api('/api/daily-bonus', { method:'POST', body:JSON.stringify({}) });
    showToast(result.message || 'Ежедневный опыт начислен.');
    try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
    await loadApp();
    const flare = $('reward-flare');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && state.growth?.daily?.claimedToday) {
      flare.classList.remove('is-celebrating');
      void flare.offsetWidth;
      flare.classList.add('is-celebrating');
    }
  } catch (error) { showToast(error.message); button.disabled = false; }
});


// Mini-games are isolated in /games.js so they keep working independently of the main app script.

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', menu:'menu-page', support:'support-page' };
const menuPageTitles = {'tasks-page':'Задания','balance-page':'Вывод средств','advertiser-page':'Рекламодателям','history-page':'История операций','referral-section':'Реферальная программа','growth-section':'Бонусы','achievements-section':'Достижения','ranking-section':'Рейтинг','games-section':'Мини-игры'};
function openMenuPage(pageId) {
  if (!menuPageTitles[pageId]) return;
  const anchor = pageId === 'achievements-section' || pageId === 'referral-section' ? pageId : null;
  if (pageId === 'achievements-section') pageId = 'growth-section';
  if (pageId === 'referral-section') pageId = 'balance-page';
  $('menu-index').classList.add('hidden');
  document.querySelector('.menu-intro')?.classList.add('hidden');
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.toggle('hidden', page.id !== pageId));
  $('menu-subpage-toolbar').classList.remove('hidden');
  $('menu-subpage-title').textContent = menuPageTitles[pageId];
  $('menu-subpage-toolbar').classList.toggle('vilo-primary-page', ['tasks-page','growth-section','balance-page','ranking-section'].includes(pageId));
  updateNav(({ 'tasks-page':'tasks', 'growth-section':'bonuses', 'ranking-section':'bonuses', 'balance-page':'wallet', 'history-page':'wallet' })[pageId] || 'menu');
  history.replaceState(null, '', '#menu-' + (anchor || pageId));
  window.scrollTo({ top:0, behavior:'instant' });
  if (anchor) requestAnimationFrame(() => $(anchor).scrollIntoView({block:'start',behavior:'instant'}));
}
function showMenuIndex(updateHash = true) {
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.add('hidden'));
  $('menu-index').classList.remove('hidden');
  document.querySelector('.menu-intro')?.classList.remove('hidden');
  $('menu-subpage-toolbar').classList.add('hidden');
  if (updateHash) updateNav('menu');
  if (updateHash) history.replaceState(null, '', '#menu');
  window.scrollTo({ top:0, behavior:'instant' });
}
document.querySelectorAll('[data-open-menu]').forEach(button => button.addEventListener('click', () => openMenuPage(button.dataset.openMenu)));
$('menu-back').addEventListener('click', () => showMenuIndex());
function updateNav(active) {
  document.querySelectorAll('.nav-item').forEach(link => {
    const selected = link.dataset.tab === active;
    link.classList.toggle('active', selected);
    if (selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
}
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  updateNav(tab === 'support' ? 'menu' : tab);
  if (tab === 'menu') showMenuIndex(false);
  if (updateHash) history.replaceState(null, '', {home:'#home',menu:'#menu',support:'#support'}[tab]);
  window.scrollTo({ top:0, behavior:'instant' });
}
function tabFromHash() {
  const hash = location.hash;
  if (['#support','#support-section','#support-page'].includes(hash)) return 'support';
  if (hash === '#menu' || hash.startsWith('#menu-') || [
    '#tasks-section','#tasks-page','#withdraw-section','#balance-page','#balance-section',
    '#history-section','#history-page','#advertiser-section','#advertiser-page',
    '#referral-section','#growth-section','#games-section','#achievements-section','#ranking-section'
  ].includes(hash)) return 'menu';
  return 'home';
}
function routeFromHash() {
  const hash = location.hash;
  const menuRoutes = {
    '#tasks-section':'tasks-page', '#tasks-page':'tasks-page', '#menu-tasks-page':'tasks-page',
    '#withdraw-section':'balance-page', '#balance-page':'balance-page', '#balance-section':'balance-page', '#menu-balance-page':'balance-page',
    '#advertiser-section':'advertiser-page', '#advertiser-page':'advertiser-page', '#menu-advertiser-page':'advertiser-page',
    '#history-section':'history-page', '#history-page':'history-page', '#menu-history-page':'history-page',
    '#referral-section':'referral-section', '#menu-referral-section':'referral-section',
    '#growth-section':'growth-section', '#menu-growth-section':'growth-section', '#achievements-section':'achievements-section','#menu-achievements-section':'achievements-section','#ranking-section':'ranking-section','#menu-ranking-section':'ranking-section',
    '#games-section':'games-section', '#menu-games-section':'games-section'
  };
  if (menuRoutes[hash]) {
    activateTab('menu', false);
    openMenuPage(menuRoutes[hash]);
    if (hash === '#withdraw-section') toggleWithdrawal(true);
    if(hash==='#advertiser-section'&&document.activeElement?.closest('.home-actions'))selectWorkspace('ad','funds');
    return;
  }
  activateTab(tabFromHash(), false);
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  const hash = link.getAttribute('href');
  history.replaceState(null, '', hash); routeFromHash();
}));
$('spin-game').addEventListener('click', async () => {
  const button = $('spin-game');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const art = $('game-wheel-art');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && art.animate) {
      await art.animate([{transform:'rotate(0deg)'},{transform:'rotate(720deg)'}],{duration:850,easing:'cubic-bezier(.15,.65,.2,1)'}).finished.catch(()=>{});
    }
    if ($('growth-section').classList.contains('hidden') || $('menu-page').classList.contains('hidden')) return;
    const games = ['quiz','guess','memory'];
    const selected = games[Math.floor(Math.random()*games.length)];
    history.replaceState(null,'','#games-section');
    routeFromHash();
    document.querySelector('#games-section [data-game-start="'+selected+'"]')?.click();
  } finally { button.disabled = false; }
});
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', routeFromHash);
document.addEventListener('visibilitychange',()=>document.body.classList.toggle('motion-paused',document.hidden));
routeFromHash();
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#080b19'); tg.setBackgroundColor?.('#080b19'); }
loadApp();

$('support-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form=event.currentTarget, button=form.querySelector('[type="submit"]');
  const prefix=$('support-topic').value?'Категория: '+$('support-topic').value+'\n\n':'';
  if(prefix.length+$('support-message').value.trim().length>2000)return showToast('Сообщение с категорией должно быть не длиннее 2000 символов.');
  button.disabled=true;
  try {
    const result=await api('/api/support',{method:'POST',body:JSON.stringify({subject:$('support-subject').value.trim(),message:($('support-topic').value?'Категория: '+$('support-topic').value+'\n\n':'')+$('support-message').value.trim()})});
    showToast(result.message || 'Обращение отправлено.'); form.reset(); $('support-counter').textContent='0 / 2000'; state.support=await api('/api/support'); $('support-status').value='all'; $('support-search').value=''; renderSupport(); selectWorkspace('help','tickets');
  } catch(error) { showToast(error.message); }
  finally { button.disabled=false; }
});
+money(budget)+' · комиссия 15%: 
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  const localDate = value => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
  const today = localDate(new Date());
  const total = items.reduce((sum,item)=>{const t=new Date(item.createdAt);const amount=Number(item.amount);return Number.isFinite(t.getTime())&&localDate(t)===today&&Number.isFinite(amount)&&amount>0?sum+amount:sum;},0);
  $('today-earned').textContent='Поступления сегодня: +$'+money(total);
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
    const response = await fetch('/api/health');
    if (!response.ok) throw new Error('Сервис временно недоступен. Попробуй ещё раз чуть позже.');
    const health = await response.json();
    state.demo = Boolean(health.demoMode);
    if (!state.demo && health.telegramBotEnabled === false) {
      throw new Error('Вход через Telegram временно недоступен. Попробуй ещё раз позже.');
    }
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
    state.user = me; animateBalance(me.balance); $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderDashboard(); renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport(); renderGrowth(); renderAdvertiserAnalytics();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  // PostgreSQL returns BIGINT as text. Keep the full ID even beyond Number.MAX_SAFE_INTEGER.
  const task = state.tasks.find(t => String(t.id) === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  const proofLabel = document.querySelector('label[for="proof-text"]');
  proofLabel.textContent = task.task_type === 'comment' ? 'Твой комментарий' : 'Что ты сделал?';
  $('proof-text').placeholder = task.task_type === 'comment' ? 'Напиши комментарий, который оставил под публикацией…' : 'Опиши выполнение задания или добавь ссылку на подтверждение';
  $('proof-text').value = '';
  $('proof-error').textContent = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  const errorMessage = $('proof-error');
  errorMessage.textContent = '';
  if (proof.length < 4) {
    errorMessage.textContent = 'Добавь подтверждение выполнения (минимум 4 символа).';
    return;
  }
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { errorMessage.textContent = error.message; }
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

function toggleWithdrawal(open){const form=$('withdraw-form');form.classList.toggle('hidden',!open);$('open-withdraw').setAttribute('aria-expanded',String(open));if(open)requestAnimationFrame(()=>form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));}
$('open-withdraw').addEventListener('click',()=>toggleWithdrawal($('withdraw-form').classList.contains('hidden')));
function syncPaymentMethods() {
  document.querySelectorAll('[data-method]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.method===$('withdraw-method').value)));
}
document.querySelectorAll('[data-method]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-method').value=button.dataset.method;syncPaymentMethods();
}));
$('withdraw-method').addEventListener('change',syncPaymentMethods);
$('withdraw-form').addEventListener('reset',()=>queueMicrotask(syncPaymentMethods));
document.querySelectorAll('[data-amount]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-amount').value=button.dataset.amount;
  $('withdraw-amount').dispatchEvent(new Event('input',{bubbles:true}));
}));
syncPaymentMethods();
$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('share-referral').addEventListener('click', async () => {
  const link = safeHttpUrl(state.referrals?.link);
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  const shareUrl = 'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Присоединяйся к EARNVILO!');
  try {
    if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
    else if (navigator.share) await navigator.share({title:'EARNVILO',url:link});
    else window.open(shareUrl,'_blank','noopener,noreferrer');
  } catch (error) {
    if(error?.name!=='AbortError') showToast('Не удалось поделиться. Можно скопировать ссылку.');
  }
});
$('copy-advertiser-wallet').addEventListener('click', async () => {
  const address = $('advertiser-wallet').value;
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return showToast('Адрес кошелька пока недоступен.');
  try { await navigator.clipboard.writeText(address); showToast('Адрес кошелька скопирован.'); }
  catch { $('advertiser-wallet').focus(); $('advertiser-wallet').select(); showToast('Выдели адрес и скопируй его вручную.'); }
});
$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"],button:not([type])');
  const txId = $('topup-txid').value.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(txId)) return showToast('TXID должен содержать 64 шестнадцатеричных символа.');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), txId
    }) });
    showToast(result.message || 'TXID отправлен на проверку.'); form.reset(); await loadApp();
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
    try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
    await loadApp();
    const flare = $('reward-flare');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && state.growth?.daily?.claimedToday) {
      flare.classList.remove('is-celebrating');
      void flare.offsetWidth;
      flare.classList.add('is-celebrating');
    }
  } catch (error) { showToast(error.message); button.disabled = false; }
});


// Mini-games are isolated in /games.js so they keep working independently of the main app script.

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', menu:'menu-page', support:'support-page' };
const menuPageTitles = {'tasks-page':'Задания','balance-page':'Вывод средств','advertiser-page':'Рекламодателям','history-page':'История операций','referral-section':'Реферальная программа','growth-section':'Бонусы','achievements-section':'Достижения','ranking-section':'Рейтинг','games-section':'Мини-игры'};
function openMenuPage(pageId) {
  if (!menuPageTitles[pageId]) return;
  const anchor = pageId === 'achievements-section' || pageId === 'referral-section' ? pageId : null;
  if (pageId === 'achievements-section') pageId = 'growth-section';
  if (pageId === 'referral-section') pageId = 'balance-page';
  $('menu-index').classList.add('hidden');
  document.querySelector('.menu-intro')?.classList.add('hidden');
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.toggle('hidden', page.id !== pageId));
  $('menu-subpage-toolbar').classList.remove('hidden');
  $('menu-subpage-title').textContent = menuPageTitles[pageId];
  $('menu-subpage-toolbar').classList.toggle('vilo-primary-page', ['tasks-page','growth-section','balance-page','ranking-section'].includes(pageId));
  updateNav(({ 'tasks-page':'tasks', 'growth-section':'bonuses', 'ranking-section':'bonuses', 'balance-page':'wallet', 'history-page':'wallet' })[pageId] || 'menu');
  history.replaceState(null, '', '#menu-' + (anchor || pageId));
  window.scrollTo({ top:0, behavior:'instant' });
  if (anchor) requestAnimationFrame(() => $(anchor).scrollIntoView({block:'start',behavior:'instant'}));
}
function showMenuIndex(updateHash = true) {
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.add('hidden'));
  $('menu-index').classList.remove('hidden');
  document.querySelector('.menu-intro')?.classList.remove('hidden');
  $('menu-subpage-toolbar').classList.add('hidden');
  if (updateHash) updateNav('menu');
  if (updateHash) history.replaceState(null, '', '#menu');
  window.scrollTo({ top:0, behavior:'instant' });
}
document.querySelectorAll('[data-open-menu]').forEach(button => button.addEventListener('click', () => openMenuPage(button.dataset.openMenu)));
$('menu-back').addEventListener('click', () => showMenuIndex());
function updateNav(active) {
  document.querySelectorAll('.nav-item').forEach(link => {
    const selected = link.dataset.tab === active;
    link.classList.toggle('active', selected);
    if (selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
}
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  updateNav(tab === 'support' ? 'menu' : tab);
  if (tab === 'menu') showMenuIndex(false);
  if (updateHash) history.replaceState(null, '', {home:'#home',menu:'#menu',support:'#support'}[tab]);
  window.scrollTo({ top:0, behavior:'instant' });
}
function tabFromHash() {
  const hash = location.hash;
  if (['#support','#support-section','#support-page'].includes(hash)) return 'support';
  if (hash === '#menu' || hash.startsWith('#menu-') || [
    '#tasks-section','#tasks-page','#withdraw-section','#balance-page','#balance-section',
    '#history-section','#history-page','#advertiser-section','#advertiser-page',
    '#referral-section','#growth-section','#games-section','#achievements-section','#ranking-section'
  ].includes(hash)) return 'menu';
  return 'home';
}
function routeFromHash() {
  const hash = location.hash;
  const menuRoutes = {
    '#tasks-section':'tasks-page', '#tasks-page':'tasks-page', '#menu-tasks-page':'tasks-page',
    '#withdraw-section':'balance-page', '#balance-page':'balance-page', '#balance-section':'balance-page', '#menu-balance-page':'balance-page',
    '#advertiser-section':'advertiser-page', '#advertiser-page':'advertiser-page', '#menu-advertiser-page':'advertiser-page',
    '#history-section':'history-page', '#history-page':'history-page', '#menu-history-page':'history-page',
    '#referral-section':'referral-section', '#menu-referral-section':'referral-section',
    '#growth-section':'growth-section', '#menu-growth-section':'growth-section', '#achievements-section':'achievements-section','#menu-achievements-section':'achievements-section','#ranking-section':'ranking-section','#menu-ranking-section':'ranking-section',
    '#games-section':'games-section', '#menu-games-section':'games-section'
  };
  if (menuRoutes[hash]) {
    activateTab('menu', false);
    openMenuPage(menuRoutes[hash]);
    if (hash === '#withdraw-section') toggleWithdrawal(true);
    return;
  }
  activateTab(tabFromHash(), false);
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  const hash = link.getAttribute('href');
  history.replaceState(null, '', hash); routeFromHash();
}));
$('spin-game').addEventListener('click', async () => {
  const button = $('spin-game');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const art = $('game-wheel-art');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && art.animate) {
      await art.animate([{transform:'rotate(0deg)'},{transform:'rotate(720deg)'}],{duration:850,easing:'cubic-bezier(.15,.65,.2,1)'}).finished.catch(()=>{});
    }
    if ($('growth-section').classList.contains('hidden') || $('menu-page').classList.contains('hidden')) return;
    const games = ['quiz','guess','memory'];
    const selected = games[Math.floor(Math.random()*games.length)];
    history.replaceState(null,'','#games-section');
    routeFromHash();
    document.querySelector('#games-section [data-game-start="'+selected+'"]')?.click();
  } finally { button.disabled = false; }
});
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', routeFromHash);
document.addEventListener('visibilitychange',()=>document.body.classList.toggle('motion-paused',document.hidden));
routeFromHash();
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#080b19'); tg.setBackgroundColor?.('#080b19'); }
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
+money(fee)+' · всего: 
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  const localDate = value => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
  const today = localDate(new Date());
  const total = items.reduce((sum,item)=>{const t=new Date(item.createdAt);const amount=Number(item.amount);return Number.isFinite(t.getTime())&&localDate(t)===today&&Number.isFinite(amount)&&amount>0?sum+amount:sum;},0);
  $('today-earned').textContent='Поступления сегодня: +$'+money(total);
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
    const response = await fetch('/api/health');
    if (!response.ok) throw new Error('Сервис временно недоступен. Попробуй ещё раз чуть позже.');
    const health = await response.json();
    state.demo = Boolean(health.demoMode);
    if (!state.demo && health.telegramBotEnabled === false) {
      throw new Error('Вход через Telegram временно недоступен. Попробуй ещё раз позже.');
    }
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
    state.user = me; animateBalance(me.balance); $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderDashboard(); renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport(); renderGrowth(); renderAdvertiserAnalytics();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  // PostgreSQL returns BIGINT as text. Keep the full ID even beyond Number.MAX_SAFE_INTEGER.
  const task = state.tasks.find(t => String(t.id) === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  const proofLabel = document.querySelector('label[for="proof-text"]');
  proofLabel.textContent = task.task_type === 'comment' ? 'Твой комментарий' : 'Что ты сделал?';
  $('proof-text').placeholder = task.task_type === 'comment' ? 'Напиши комментарий, который оставил под публикацией…' : 'Опиши выполнение задания или добавь ссылку на подтверждение';
  $('proof-text').value = '';
  $('proof-error').textContent = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  const errorMessage = $('proof-error');
  errorMessage.textContent = '';
  if (proof.length < 4) {
    errorMessage.textContent = 'Добавь подтверждение выполнения (минимум 4 символа).';
    return;
  }
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { errorMessage.textContent = error.message; }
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

function toggleWithdrawal(open){const form=$('withdraw-form');form.classList.toggle('hidden',!open);$('open-withdraw').setAttribute('aria-expanded',String(open));if(open)requestAnimationFrame(()=>form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));}
$('open-withdraw').addEventListener('click',()=>toggleWithdrawal($('withdraw-form').classList.contains('hidden')));
function syncPaymentMethods() {
  document.querySelectorAll('[data-method]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.method===$('withdraw-method').value)));
}
document.querySelectorAll('[data-method]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-method').value=button.dataset.method;syncPaymentMethods();
}));
$('withdraw-method').addEventListener('change',syncPaymentMethods);
$('withdraw-form').addEventListener('reset',()=>queueMicrotask(syncPaymentMethods));
document.querySelectorAll('[data-amount]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-amount').value=button.dataset.amount;
  $('withdraw-amount').dispatchEvent(new Event('input',{bubbles:true}));
}));
syncPaymentMethods();
$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('share-referral').addEventListener('click', async () => {
  const link = safeHttpUrl(state.referrals?.link);
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  const shareUrl = 'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Присоединяйся к EARNVILO!');
  try {
    if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
    else if (navigator.share) await navigator.share({title:'EARNVILO',url:link});
    else window.open(shareUrl,'_blank','noopener,noreferrer');
  } catch (error) {
    if(error?.name!=='AbortError') showToast('Не удалось поделиться. Можно скопировать ссылку.');
  }
});
$('copy-advertiser-wallet').addEventListener('click', async () => {
  const address = $('advertiser-wallet').value;
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return showToast('Адрес кошелька пока недоступен.');
  try { await navigator.clipboard.writeText(address); showToast('Адрес кошелька скопирован.'); }
  catch { $('advertiser-wallet').focus(); $('advertiser-wallet').select(); showToast('Выдели адрес и скопируй его вручную.'); }
});
$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"],button:not([type])');
  const txId = $('topup-txid').value.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(txId)) return showToast('TXID должен содержать 64 шестнадцатеричных символа.');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), txId
    }) });
    showToast(result.message || 'TXID отправлен на проверку.'); form.reset(); await loadApp();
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
    try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
    await loadApp();
    const flare = $('reward-flare');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && state.growth?.daily?.claimedToday) {
      flare.classList.remove('is-celebrating');
      void flare.offsetWidth;
      flare.classList.add('is-celebrating');
    }
  } catch (error) { showToast(error.message); button.disabled = false; }
});


// Mini-games are isolated in /games.js so they keep working independently of the main app script.

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', menu:'menu-page', support:'support-page' };
const menuPageTitles = {'tasks-page':'Задания','balance-page':'Вывод средств','advertiser-page':'Рекламодателям','history-page':'История операций','referral-section':'Реферальная программа','growth-section':'Бонусы','achievements-section':'Достижения','ranking-section':'Рейтинг','games-section':'Мини-игры'};
function openMenuPage(pageId) {
  if (!menuPageTitles[pageId]) return;
  const anchor = pageId === 'achievements-section' || pageId === 'referral-section' ? pageId : null;
  if (pageId === 'achievements-section') pageId = 'growth-section';
  if (pageId === 'referral-section') pageId = 'balance-page';
  $('menu-index').classList.add('hidden');
  document.querySelector('.menu-intro')?.classList.add('hidden');
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.toggle('hidden', page.id !== pageId));
  $('menu-subpage-toolbar').classList.remove('hidden');
  $('menu-subpage-title').textContent = menuPageTitles[pageId];
  $('menu-subpage-toolbar').classList.toggle('vilo-primary-page', ['tasks-page','growth-section','balance-page','ranking-section'].includes(pageId));
  updateNav(({ 'tasks-page':'tasks', 'growth-section':'bonuses', 'ranking-section':'bonuses', 'balance-page':'wallet', 'history-page':'wallet' })[pageId] || 'menu');
  history.replaceState(null, '', '#menu-' + (anchor || pageId));
  window.scrollTo({ top:0, behavior:'instant' });
  if (anchor) requestAnimationFrame(() => $(anchor).scrollIntoView({block:'start',behavior:'instant'}));
}
function showMenuIndex(updateHash = true) {
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.add('hidden'));
  $('menu-index').classList.remove('hidden');
  document.querySelector('.menu-intro')?.classList.remove('hidden');
  $('menu-subpage-toolbar').classList.add('hidden');
  if (updateHash) updateNav('menu');
  if (updateHash) history.replaceState(null, '', '#menu');
  window.scrollTo({ top:0, behavior:'instant' });
}
document.querySelectorAll('[data-open-menu]').forEach(button => button.addEventListener('click', () => openMenuPage(button.dataset.openMenu)));
$('menu-back').addEventListener('click', () => showMenuIndex());
function updateNav(active) {
  document.querySelectorAll('.nav-item').forEach(link => {
    const selected = link.dataset.tab === active;
    link.classList.toggle('active', selected);
    if (selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
}
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  updateNav(tab === 'support' ? 'menu' : tab);
  if (tab === 'menu') showMenuIndex(false);
  if (updateHash) history.replaceState(null, '', {home:'#home',menu:'#menu',support:'#support'}[tab]);
  window.scrollTo({ top:0, behavior:'instant' });
}
function tabFromHash() {
  const hash = location.hash;
  if (['#support','#support-section','#support-page'].includes(hash)) return 'support';
  if (hash === '#menu' || hash.startsWith('#menu-') || [
    '#tasks-section','#tasks-page','#withdraw-section','#balance-page','#balance-section',
    '#history-section','#history-page','#advertiser-section','#advertiser-page',
    '#referral-section','#growth-section','#games-section','#achievements-section','#ranking-section'
  ].includes(hash)) return 'menu';
  return 'home';
}
function routeFromHash() {
  const hash = location.hash;
  const menuRoutes = {
    '#tasks-section':'tasks-page', '#tasks-page':'tasks-page', '#menu-tasks-page':'tasks-page',
    '#withdraw-section':'balance-page', '#balance-page':'balance-page', '#balance-section':'balance-page', '#menu-balance-page':'balance-page',
    '#advertiser-section':'advertiser-page', '#advertiser-page':'advertiser-page', '#menu-advertiser-page':'advertiser-page',
    '#history-section':'history-page', '#history-page':'history-page', '#menu-history-page':'history-page',
    '#referral-section':'referral-section', '#menu-referral-section':'referral-section',
    '#growth-section':'growth-section', '#menu-growth-section':'growth-section', '#achievements-section':'achievements-section','#menu-achievements-section':'achievements-section','#ranking-section':'ranking-section','#menu-ranking-section':'ranking-section',
    '#games-section':'games-section', '#menu-games-section':'games-section'
  };
  if (menuRoutes[hash]) {
    activateTab('menu', false);
    openMenuPage(menuRoutes[hash]);
    if (hash === '#withdraw-section') toggleWithdrawal(true);
    return;
  }
  activateTab(tabFromHash(), false);
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  const hash = link.getAttribute('href');
  history.replaceState(null, '', hash); routeFromHash();
}));
$('spin-game').addEventListener('click', async () => {
  const button = $('spin-game');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const art = $('game-wheel-art');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && art.animate) {
      await art.animate([{transform:'rotate(0deg)'},{transform:'rotate(720deg)'}],{duration:850,easing:'cubic-bezier(.15,.65,.2,1)'}).finished.catch(()=>{});
    }
    if ($('growth-section').classList.contains('hidden') || $('menu-page').classList.contains('hidden')) return;
    const games = ['quiz','guess','memory'];
    const selected = games[Math.floor(Math.random()*games.length)];
    history.replaceState(null,'','#games-section');
    routeFromHash();
    document.querySelector('#games-section [data-game-start="'+selected+'"]')?.click();
  } finally { button.disabled = false; }
});
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', routeFromHash);
document.addEventListener('visibilitychange',()=>document.body.classList.toggle('motion-paused',document.hidden));
routeFromHash();
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#080b19'); tg.setBackgroundColor?.('#080b19'); }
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
+money(budget+fee); const available=Number(state.advertiser?.balance)||0; const missing=Math.max(0,Math.round((budget+fee-available)*100)/100); $('campaign-affordability').textContent=missing>0?'Недостаточно рекламного баланса. Не хватает 
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  const localDate = value => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
  const today = localDate(new Date());
  const total = items.reduce((sum,item)=>{const t=new Date(item.createdAt);const amount=Number(item.amount);return Number.isFinite(t.getTime())&&localDate(t)===today&&Number.isFinite(amount)&&amount>0?sum+amount:sum;},0);
  $('today-earned').textContent='Поступления сегодня: +$'+money(total);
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
    const response = await fetch('/api/health');
    if (!response.ok) throw new Error('Сервис временно недоступен. Попробуй ещё раз чуть позже.');
    const health = await response.json();
    state.demo = Boolean(health.demoMode);
    if (!state.demo && health.telegramBotEnabled === false) {
      throw new Error('Вход через Telegram временно недоступен. Попробуй ещё раз позже.');
    }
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
    state.user = me; animateBalance(me.balance); $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderDashboard(); renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport(); renderGrowth(); renderAdvertiserAnalytics();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  // PostgreSQL returns BIGINT as text. Keep the full ID even beyond Number.MAX_SAFE_INTEGER.
  const task = state.tasks.find(t => String(t.id) === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  const proofLabel = document.querySelector('label[for="proof-text"]');
  proofLabel.textContent = task.task_type === 'comment' ? 'Твой комментарий' : 'Что ты сделал?';
  $('proof-text').placeholder = task.task_type === 'comment' ? 'Напиши комментарий, который оставил под публикацией…' : 'Опиши выполнение задания или добавь ссылку на подтверждение';
  $('proof-text').value = '';
  $('proof-error').textContent = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  const errorMessage = $('proof-error');
  errorMessage.textContent = '';
  if (proof.length < 4) {
    errorMessage.textContent = 'Добавь подтверждение выполнения (минимум 4 символа).';
    return;
  }
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { errorMessage.textContent = error.message; }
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

function toggleWithdrawal(open){const form=$('withdraw-form');form.classList.toggle('hidden',!open);$('open-withdraw').setAttribute('aria-expanded',String(open));if(open)requestAnimationFrame(()=>form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));}
$('open-withdraw').addEventListener('click',()=>toggleWithdrawal($('withdraw-form').classList.contains('hidden')));
function syncPaymentMethods() {
  document.querySelectorAll('[data-method]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.method===$('withdraw-method').value)));
}
document.querySelectorAll('[data-method]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-method').value=button.dataset.method;syncPaymentMethods();
}));
$('withdraw-method').addEventListener('change',syncPaymentMethods);
$('withdraw-form').addEventListener('reset',()=>queueMicrotask(syncPaymentMethods));
document.querySelectorAll('[data-amount]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-amount').value=button.dataset.amount;
  $('withdraw-amount').dispatchEvent(new Event('input',{bubbles:true}));
}));
syncPaymentMethods();
$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('share-referral').addEventListener('click', async () => {
  const link = safeHttpUrl(state.referrals?.link);
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  const shareUrl = 'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Присоединяйся к EARNVILO!');
  try {
    if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
    else if (navigator.share) await navigator.share({title:'EARNVILO',url:link});
    else window.open(shareUrl,'_blank','noopener,noreferrer');
  } catch (error) {
    if(error?.name!=='AbortError') showToast('Не удалось поделиться. Можно скопировать ссылку.');
  }
});
$('copy-advertiser-wallet').addEventListener('click', async () => {
  const address = $('advertiser-wallet').value;
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return showToast('Адрес кошелька пока недоступен.');
  try { await navigator.clipboard.writeText(address); showToast('Адрес кошелька скопирован.'); }
  catch { $('advertiser-wallet').focus(); $('advertiser-wallet').select(); showToast('Выдели адрес и скопируй его вручную.'); }
});
$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"],button:not([type])');
  const txId = $('topup-txid').value.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(txId)) return showToast('TXID должен содержать 64 шестнадцатеричных символа.');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), txId
    }) });
    showToast(result.message || 'TXID отправлен на проверку.'); form.reset(); await loadApp();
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
    try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
    await loadApp();
    const flare = $('reward-flare');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && state.growth?.daily?.claimedToday) {
      flare.classList.remove('is-celebrating');
      void flare.offsetWidth;
      flare.classList.add('is-celebrating');
    }
  } catch (error) { showToast(error.message); button.disabled = false; }
});


// Mini-games are isolated in /games.js so they keep working independently of the main app script.

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', menu:'menu-page', support:'support-page' };
const menuPageTitles = {'tasks-page':'Задания','balance-page':'Вывод средств','advertiser-page':'Рекламодателям','history-page':'История операций','referral-section':'Реферальная программа','growth-section':'Бонусы','achievements-section':'Достижения','ranking-section':'Рейтинг','games-section':'Мини-игры'};
function openMenuPage(pageId) {
  if (!menuPageTitles[pageId]) return;
  const anchor = pageId === 'achievements-section' || pageId === 'referral-section' ? pageId : null;
  if (pageId === 'achievements-section') pageId = 'growth-section';
  if (pageId === 'referral-section') pageId = 'balance-page';
  $('menu-index').classList.add('hidden');
  document.querySelector('.menu-intro')?.classList.add('hidden');
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.toggle('hidden', page.id !== pageId));
  $('menu-subpage-toolbar').classList.remove('hidden');
  $('menu-subpage-title').textContent = menuPageTitles[pageId];
  $('menu-subpage-toolbar').classList.toggle('vilo-primary-page', ['tasks-page','growth-section','balance-page','ranking-section'].includes(pageId));
  updateNav(({ 'tasks-page':'tasks', 'growth-section':'bonuses', 'ranking-section':'bonuses', 'balance-page':'wallet', 'history-page':'wallet' })[pageId] || 'menu');
  history.replaceState(null, '', '#menu-' + (anchor || pageId));
  window.scrollTo({ top:0, behavior:'instant' });
  if (anchor) requestAnimationFrame(() => $(anchor).scrollIntoView({block:'start',behavior:'instant'}));
}
function showMenuIndex(updateHash = true) {
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.add('hidden'));
  $('menu-index').classList.remove('hidden');
  document.querySelector('.menu-intro')?.classList.remove('hidden');
  $('menu-subpage-toolbar').classList.add('hidden');
  if (updateHash) updateNav('menu');
  if (updateHash) history.replaceState(null, '', '#menu');
  window.scrollTo({ top:0, behavior:'instant' });
}
document.querySelectorAll('[data-open-menu]').forEach(button => button.addEventListener('click', () => openMenuPage(button.dataset.openMenu)));
$('menu-back').addEventListener('click', () => showMenuIndex());
function updateNav(active) {
  document.querySelectorAll('.nav-item').forEach(link => {
    const selected = link.dataset.tab === active;
    link.classList.toggle('active', selected);
    if (selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
}
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  updateNav(tab === 'support' ? 'menu' : tab);
  if (tab === 'menu') showMenuIndex(false);
  if (updateHash) history.replaceState(null, '', {home:'#home',menu:'#menu',support:'#support'}[tab]);
  window.scrollTo({ top:0, behavior:'instant' });
}
function tabFromHash() {
  const hash = location.hash;
  if (['#support','#support-section','#support-page'].includes(hash)) return 'support';
  if (hash === '#menu' || hash.startsWith('#menu-') || [
    '#tasks-section','#tasks-page','#withdraw-section','#balance-page','#balance-section',
    '#history-section','#history-page','#advertiser-section','#advertiser-page',
    '#referral-section','#growth-section','#games-section','#achievements-section','#ranking-section'
  ].includes(hash)) return 'menu';
  return 'home';
}
function routeFromHash() {
  const hash = location.hash;
  const menuRoutes = {
    '#tasks-section':'tasks-page', '#tasks-page':'tasks-page', '#menu-tasks-page':'tasks-page',
    '#withdraw-section':'balance-page', '#balance-page':'balance-page', '#balance-section':'balance-page', '#menu-balance-page':'balance-page',
    '#advertiser-section':'advertiser-page', '#advertiser-page':'advertiser-page', '#menu-advertiser-page':'advertiser-page',
    '#history-section':'history-page', '#history-page':'history-page', '#menu-history-page':'history-page',
    '#referral-section':'referral-section', '#menu-referral-section':'referral-section',
    '#growth-section':'growth-section', '#menu-growth-section':'growth-section', '#achievements-section':'achievements-section','#menu-achievements-section':'achievements-section','#ranking-section':'ranking-section','#menu-ranking-section':'ranking-section',
    '#games-section':'games-section', '#menu-games-section':'games-section'
  };
  if (menuRoutes[hash]) {
    activateTab('menu', false);
    openMenuPage(menuRoutes[hash]);
    if (hash === '#withdraw-section') toggleWithdrawal(true);
    return;
  }
  activateTab(tabFromHash(), false);
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  const hash = link.getAttribute('href');
  history.replaceState(null, '', hash); routeFromHash();
}));
$('spin-game').addEventListener('click', async () => {
  const button = $('spin-game');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const art = $('game-wheel-art');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && art.animate) {
      await art.animate([{transform:'rotate(0deg)'},{transform:'rotate(720deg)'}],{duration:850,easing:'cubic-bezier(.15,.65,.2,1)'}).finished.catch(()=>{});
    }
    if ($('growth-section').classList.contains('hidden') || $('menu-page').classList.contains('hidden')) return;
    const games = ['quiz','guess','memory'];
    const selected = games[Math.floor(Math.random()*games.length)];
    history.replaceState(null,'','#games-section');
    routeFromHash();
    document.querySelector('#games-section [data-game-start="'+selected+'"]')?.click();
  } finally { button.disabled = false; }
});
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', routeFromHash);
document.addEventListener('visibilitychange',()=>document.body.classList.toggle('motion-paused',document.hidden));
routeFromHash();
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#080b19'); tg.setBackgroundColor?.('#080b19'); }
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
+money(missing):'Рекламного баланса достаточно для указанного бюджета.'; $('campaign-affordability').classList.toggle('insufficient',missing>0);
}
$('campaign-reward').addEventListener('input', updateCampaignTotal);
$('campaign-quantity').addEventListener('input', updateCampaignTotal);

function renderLedger(items) {
  const localDate = value => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
  const today = localDate(new Date());
  const total = items.reduce((sum,item)=>{const t=new Date(item.createdAt);const amount=Number(item.amount);return Number.isFinite(t.getTime())&&localDate(t)===today&&Number.isFinite(amount)&&amount>0?sum+amount:sum;},0);
  $('today-earned').textContent='Поступления сегодня: +$'+money(total);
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
    const response = await fetch('/api/health');
    if (!response.ok) throw new Error('Сервис временно недоступен. Попробуй ещё раз чуть позже.');
    const health = await response.json();
    state.demo = Boolean(health.demoMode);
    if (!state.demo && health.telegramBotEnabled === false) {
      throw new Error('Вход через Telegram временно недоступен. Попробуй ещё раз позже.');
    }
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
    state.user = me; animateBalance(me.balance); $('admin-entry').classList.toggle('hidden', !me.isAdmin); state.tasks = tasks; state.withdrawals = withdrawals; state.advertiser = advertiser; state.support = support;
    $('user-name').textContent = me.firstName || me.username || 'Пользователь';
    $('avatar').textContent = (me.firstName || 'N').slice(0, 1).toUpperCase();
    $('completed-count').textContent = me.completed;
    $('pending-count').textContent = withdrawals.filter(w => w.status === 'pending').length + tasks.filter(t => t.user_status === 'pending').length;
    renderDashboard(); renderTasks(); renderLedger(ledger); renderWithdrawals(withdrawals); renderAdvertiser(); renderSupport(); renderGrowth(); renderAdvertiserAnalytics();
    setVisible('loading', false); setVisible('app-content', true); setVisible('bottom-nav', true);
  } catch (error) {
    setVisible('loading', false); setVisible('error-state', true); $('error-message').textContent = error.message;
  }
}

function openProof(taskId) {
  // PostgreSQL returns BIGINT as text. Keep the full ID even beyond Number.MAX_SAFE_INTEGER.
  const task = state.tasks.find(t => String(t.id) === taskId);
  if (!task) return;
  state.selectedTask = task;
  $('proof-title').textContent = task.title;
  $('proof-description').textContent = task.description;
  const proofLabel = document.querySelector('label[for="proof-text"]');
  proofLabel.textContent = task.task_type === 'comment' ? 'Твой комментарий' : 'Что ты сделал?';
  $('proof-text').placeholder = task.task_type === 'comment' ? 'Напиши комментарий, который оставил под публикацией…' : 'Опиши выполнение задания или добавь ссылку на подтверждение';
  $('proof-text').value = '';
  $('proof-error').textContent = '';
  $('proof-dialog').showModal();
}

$('proof-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.selectedTask) return;
  const proof = $('proof-text').value.trim();
  const errorMessage = $('proof-error');
  errorMessage.textContent = '';
  if (proof.length < 4) {
    errorMessage.textContent = 'Добавь подтверждение выполнения (минимум 4 символа).';
    return;
  }
  const button = $('proof-form').querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/tasks/' + state.selectedTask.id + '/submit', { method:'POST', body:JSON.stringify({ proof }) });
    $('proof-dialog').close(); showToast('Подтверждение отправлено на проверку.'); await loadApp();
  } catch (error) { errorMessage.textContent = error.message; }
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

function toggleWithdrawal(open){const form=$('withdraw-form');form.classList.toggle('hidden',!open);$('open-withdraw').setAttribute('aria-expanded',String(open));if(open)requestAnimationFrame(()=>form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));}
$('open-withdraw').addEventListener('click',()=>toggleWithdrawal($('withdraw-form').classList.contains('hidden')));
function syncPaymentMethods() {
  document.querySelectorAll('[data-method]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.method===$('withdraw-method').value)));
}
document.querySelectorAll('[data-method]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-method').value=button.dataset.method;syncPaymentMethods();
}));
$('withdraw-method').addEventListener('change',syncPaymentMethods);
$('withdraw-form').addEventListener('reset',()=>queueMicrotask(syncPaymentMethods));
document.querySelectorAll('[data-amount]').forEach(button=>button.addEventListener('click',()=>{
  $('withdraw-amount').value=button.dataset.amount;
  $('withdraw-amount').dispatchEvent(new Event('input',{bubbles:true}));
}));
syncPaymentMethods();
$('copy-referral-link').addEventListener('click', async () => {
  const link = state.referrals?.link || '';
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  try { await navigator.clipboard.writeText(link); showToast('Реферальная ссылка скопирована.'); }
  catch { $('referral-link').focus(); $('referral-link').select(); showToast('Выдели ссылку и скопируй её вручную.'); }
});

$('share-referral').addEventListener('click', async () => {
  const link = safeHttpUrl(state.referrals?.link);
  if (!link) return showToast('Реферальная ссылка пока недоступна.');
  const shareUrl = 'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Присоединяйся к EARNVILO!');
  try {
    if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
    else if (navigator.share) await navigator.share({title:'EARNVILO',url:link});
    else window.open(shareUrl,'_blank','noopener,noreferrer');
  } catch (error) {
    if(error?.name!=='AbortError') showToast('Не удалось поделиться. Можно скопировать ссылку.');
  }
});
$('copy-advertiser-wallet').addEventListener('click', async () => {
  const address = $('advertiser-wallet').value;
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return showToast('Адрес кошелька пока недоступен.');
  try { await navigator.clipboard.writeText(address); showToast('Адрес кошелька скопирован.'); }
  catch { $('advertiser-wallet').focus(); $('advertiser-wallet').select(); showToast('Выдели адрес и скопируй его вручную.'); }
});
$('topup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"],button:not([type])');
  const txId = $('topup-txid').value.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(txId)) return showToast('TXID должен содержать 64 шестнадцатеричных символа.');
  button.disabled = true;
  try {
    const result = await api('/api/advertiser/topups', { method:'POST', body:JSON.stringify({
      amount:Number($('topup-amount').value), txId
    }) });
    showToast(result.message || 'TXID отправлен на проверку.'); form.reset(); await loadApp();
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
    try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
    await loadApp();
    const flare = $('reward-flare');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && state.growth?.daily?.claimedToday) {
      flare.classList.remove('is-celebrating');
      void flare.offsetWidth;
      flare.classList.add('is-celebrating');
    }
  } catch (error) { showToast(error.message); button.disabled = false; }
});


// Mini-games are isolated in /games.js so they keep working independently of the main app script.

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', menu:'menu-page', support:'support-page' };
const menuPageTitles = {'tasks-page':'Задания','balance-page':'Вывод средств','advertiser-page':'Рекламодателям','history-page':'История операций','referral-section':'Реферальная программа','growth-section':'Бонусы','achievements-section':'Достижения','ranking-section':'Рейтинг','games-section':'Мини-игры'};
function openMenuPage(pageId) {
  if (!menuPageTitles[pageId]) return;
  const anchor = pageId === 'achievements-section' || pageId === 'referral-section' ? pageId : null;
  if (pageId === 'achievements-section') pageId = 'growth-section';
  if (pageId === 'referral-section') pageId = 'balance-page';
  $('menu-index').classList.add('hidden');
  document.querySelector('.menu-intro')?.classList.add('hidden');
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.toggle('hidden', page.id !== pageId));
  $('menu-subpage-toolbar').classList.remove('hidden');
  $('menu-subpage-title').textContent = menuPageTitles[pageId];
  $('menu-subpage-toolbar').classList.toggle('vilo-primary-page', ['tasks-page','growth-section','balance-page','ranking-section'].includes(pageId));
  updateNav(({ 'tasks-page':'tasks', 'growth-section':'bonuses', 'ranking-section':'bonuses', 'balance-page':'wallet', 'history-page':'wallet' })[pageId] || 'menu');
  history.replaceState(null, '', '#menu-' + (anchor || pageId));
  window.scrollTo({ top:0, behavior:'instant' });
  if (anchor) requestAnimationFrame(() => $(anchor).scrollIntoView({block:'start',behavior:'instant'}));
}
function showMenuIndex(updateHash = true) {
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.add('hidden'));
  $('menu-index').classList.remove('hidden');
  document.querySelector('.menu-intro')?.classList.remove('hidden');
  $('menu-subpage-toolbar').classList.add('hidden');
  if (updateHash) updateNav('menu');
  if (updateHash) history.replaceState(null, '', '#menu');
  window.scrollTo({ top:0, behavior:'instant' });
}
document.querySelectorAll('[data-open-menu]').forEach(button => button.addEventListener('click', () => openMenuPage(button.dataset.openMenu)));
$('menu-back').addEventListener('click', () => showMenuIndex());
function updateNav(active) {
  document.querySelectorAll('.nav-item').forEach(link => {
    const selected = link.dataset.tab === active;
    link.classList.toggle('active', selected);
    if (selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
}
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  updateNav(tab === 'support' ? 'menu' : tab);
  if (tab === 'menu') showMenuIndex(false);
  if (updateHash) history.replaceState(null, '', {home:'#home',menu:'#menu',support:'#support'}[tab]);
  window.scrollTo({ top:0, behavior:'instant' });
}
function tabFromHash() {
  const hash = location.hash;
  if (['#support','#support-section','#support-page'].includes(hash)) return 'support';
  if (hash === '#menu' || hash.startsWith('#menu-') || [
    '#tasks-section','#tasks-page','#withdraw-section','#balance-page','#balance-section',
    '#history-section','#history-page','#advertiser-section','#advertiser-page',
    '#referral-section','#growth-section','#games-section','#achievements-section','#ranking-section'
  ].includes(hash)) return 'menu';
  return 'home';
}
function routeFromHash() {
  const hash = location.hash;
  const menuRoutes = {
    '#tasks-section':'tasks-page', '#tasks-page':'tasks-page', '#menu-tasks-page':'tasks-page',
    '#withdraw-section':'balance-page', '#balance-page':'balance-page', '#balance-section':'balance-page', '#menu-balance-page':'balance-page',
    '#advertiser-section':'advertiser-page', '#advertiser-page':'advertiser-page', '#menu-advertiser-page':'advertiser-page',
    '#history-section':'history-page', '#history-page':'history-page', '#menu-history-page':'history-page',
    '#referral-section':'referral-section', '#menu-referral-section':'referral-section',
    '#growth-section':'growth-section', '#menu-growth-section':'growth-section', '#achievements-section':'achievements-section','#menu-achievements-section':'achievements-section','#ranking-section':'ranking-section','#menu-ranking-section':'ranking-section',
    '#games-section':'games-section', '#menu-games-section':'games-section'
  };
  if (menuRoutes[hash]) {
    activateTab('menu', false);
    openMenuPage(menuRoutes[hash]);
    if (hash === '#withdraw-section') toggleWithdrawal(true);
    return;
  }
  activateTab(tabFromHash(), false);
}
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  const hash = link.getAttribute('href');
  history.replaceState(null, '', hash); routeFromHash();
}));
$('spin-game').addEventListener('click', async () => {
  const button = $('spin-game');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const art = $('game-wheel-art');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && art.animate) {
      await art.animate([{transform:'rotate(0deg)'},{transform:'rotate(720deg)'}],{duration:850,easing:'cubic-bezier(.15,.65,.2,1)'}).finished.catch(()=>{});
    }
    if ($('growth-section').classList.contains('hidden') || $('menu-page').classList.contains('hidden')) return;
    const games = ['quiz','guess','memory'];
    const selected = games[Math.floor(Math.random()*games.length)];
    history.replaceState(null,'','#games-section');
    routeFromHash();
    document.querySelector('#games-section [data-game-start="'+selected+'"]')?.click();
  } finally { button.disabled = false; }
});
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); activateTab('home'); });
window.addEventListener('hashchange', routeFromHash);
document.addEventListener('visibilitychange',()=>document.body.classList.toggle('motion-paused',document.hidden));
routeFromHash();
if (tg) { tg.ready(); tg.expand(); tg.setHeaderColor?.('#080b19'); tg.setBackgroundColor?.('#080b19'); }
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
