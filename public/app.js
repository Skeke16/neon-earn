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
  $('advertiser-analytics').innerHTML = '<div class="stats-grid"><article class="stat-card"><span class="stat-value">' + t.campaigns + '</span><span class="stat-label">Кампаний</span></article><article class="stat-card"><span class="stat-value">' + t.completed + '</span><span class="stat-label">Выполнено</span></article><article class="stat-card"><span class="stat-value">' + t.pending + '</span><span class="stat-label">На проверке</span></article><article class="stat-card"><span class="stat-value">$' + money(t.budget) + '</span><span class="stat-label">Бюджет кампаний</span></article></div>';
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
    $('profile-earned').textContent = '$' + money(me.earned);
    $('profile-joined').textContent = me.joinedAt ? new Date(me.joinedAt).toLocaleDateString('ru-RU') : '—';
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
  const proofLabel = document.querySelector('label[for="proof-text"]');
  proofLabel.textContent = task.task_type === 'comment' ? 'Твой комментарий' : 'Что ты сделал?';
  $('proof-text').placeholder = task.task_type === 'comment' ? 'Напиши комментарий, который оставил под публикацией…' : 'Опиши выполнение задания или добавь ссылку на подтверждение';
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


const gameStage = $('game-stage');
const gameQuestions = [
  { q:'Сколько будет 7 × 8?', a:['54','56','64','48'], correct:1 },
  { q:'Какая планета известна как Красная планета?', a:['Венера','Марс','Юпитер','Меркурий'], correct:1 },
  { q:'Сколько сторон у шестиугольника?', a:['5','6','7','8'], correct:1 },
  { q:'Какой океан самый большой?', a:['Атлантический','Индийский','Тихий','Северный Ледовитый'], correct:2 },
  { q:'Какое число является простым?', a:['9','15','17','21'], correct:2 },
  { q:'Сколько минут в двух часах?', a:['100','110','120','130'], correct:2 },
  { q:'Как называется столица Японии?', a:['Сеул','Пекин','Токио','Осака'], correct:2 }
];
let activeGame = null;
function showGameMenu() {
  activeGame = null;
  gameStage.classList.add('hidden');
  gameStage.innerHTML = '';
  document.querySelector('.games-grid').classList.remove('hidden');
}
function beginGame(type) {
  activeGame = type;
  document.querySelector('.games-grid').classList.add('hidden');
  gameStage.classList.remove('hidden');
  if (type === 'quiz') startQuiz();
  if (type === 'guess') startGuess();
  if (type === 'memory') startMemory();
}
function gameBackButton() { return '<button class="btn btn-secondary" type="button" data-game-back>← Все игры</button>'; }
function startQuiz() {
  const questions = [...gameQuestions].sort(() => Math.random() - .5).slice(0,5);
  let index = 0, score = 0;
  const draw = (feedback = '') => {
    if (index >= questions.length) {
      gameStage.innerHTML = '<div class="game-topline"><span class="eyebrow">ВИКТОРИНА ЗАВЕРШЕНА</span><strong>' + score + ' / 5</strong></div><h3>' + (score === 5 ? 'Идеально! 🏆' : score >= 3 ? 'Отличный результат! ⚡' : 'Хорошая попытка! 💪') + '</h3><p>Правильных ответов: ' + score + ' из 5.</p><div class="game-controls"><button class="btn btn-primary" data-game-start="quiz">Ещё раз</button>' + gameBackButton() + '</div>';
      return;
    }
    const q = questions[index];
    gameStage.innerHTML = '<div class="game-topline"><span class="eyebrow">ВОПРОС ' + (index+1) + ' ИЗ 5</span><strong>' + score + ' очк.</strong></div><div class="game-progress"><span style="width:' + (index/5*100) + '%"></span></div><h3>' + q.q + '</h3><div class="game-options">' + q.a.map((answer,i) => '<button class="btn btn-secondary game-option" data-quiz-answer="' + i + '">' + answer + '</button>').join('') + '</div><p class="game-feedback">' + feedback + '</p>' + gameBackButton();
  };
  draw();
  gameStage.onclick = event => {
    const answer = event.target.closest('[data-quiz-answer]');
    if (!answer || answer.disabled || activeGame !== 'quiz') return;
    const chosen = Number(answer.dataset.quizAnswer);
    const correct = chosen === questions[index].correct;
    if (correct) score++;
    gameStage.querySelectorAll('[data-quiz-answer]').forEach(button => { button.disabled = true; if (Number(button.dataset.quizAnswer) === questions[index].correct) button.classList.add('game-correct'); else if (button === answer) button.classList.add('game-wrong'); });
    const feedback = correct ? 'Верно! ✅' : 'Не совсем. Правильный ответ: ' + questions[index].a[questions[index].correct];
    const next = document.createElement('button'); next.className='btn btn-primary'; next.textContent=index===4?'Результат':'Следующий вопрос'; next.type='button'; next.addEventListener('click',()=>{index++;draw();});
    gameStage.querySelector('.game-feedback').textContent = feedback;
    gameStage.querySelector('.game-feedback').after(next);
  };
}
function startGuess() {
  const secret = Math.floor(Math.random()*100)+1;
  let attempts = 7;
  gameStage.innerHTML = '<span class="eyebrow">УГАДАЙ ЧИСЛО</span><h3>Я загадал число от 1 до 100</h3><p>У тебя 7 попыток. После каждой я подскажу направление.</p><div class="guess-row"><input id="guess-input" type="number" min="1" max="100" placeholder="Твоё число"><button class="btn btn-primary" id="guess-submit">Проверить</button></div><p id="guess-feedback" class="game-feedback">Удачи! 🍀</p><p id="guess-attempts">Осталось попыток: 7</p>' + gameBackButton();
  $('guess-submit').onclick = () => {
    const input=$('guess-input'), value=Number(input.value);
    if (!Number.isInteger(value)||value<1||value>100){$('guess-feedback').textContent='Введи целое число от 1 до 100.';return;}
    attempts--; input.value='';
    const won=value===secret, lost=!won&&attempts===0;
    $('guess-feedback').textContent=won?'Ты угадал! 🎉':lost?'Попытки закончились. Было загадано число '+secret+'.':value<secret?'Моё число больше ⬆️':'Моё число меньше ⬇️';
    $('guess-attempts').textContent='Осталось попыток: '+attempts;
    if(won||lost){$('guess-submit').disabled=true;input.disabled=true;const again=document.createElement('button');again.className='btn btn-primary';again.textContent='Играть ещё';again.onclick=startGuess;$('guess-attempts').after(again);}
  };
}
function startMemory() {
  const symbols=['🚀','🎮','💎','⚡'];
  const deck=[...symbols,...symbols].sort(()=>Math.random()-.5);
  let first=null, locked=false, matched=0, moves=0;
  gameStage.innerHTML='<span class="eyebrow">НАЙДИ ПАРУ</span><h3>Открой все одинаковые карточки</h3><p id="memory-stats">Ходы: 0 · Найдено пар: 0 из 4</p><div class="memory-grid">'+deck.map((symbol,i)=>'<button class="memory-card" type="button" data-memory="'+i+'" aria-label="Закрытая карточка">?</button>').join('')+'</div><p id="memory-feedback" class="game-feedback">Запоминай расположение символов.</p>'+gameBackButton();
  gameStage.onclick=event=>{
    const card=event.target.closest('[data-memory]');
    if(!card||locked||card.classList.contains('flipped')||card.classList.contains('matched')||activeGame!=='memory')return;
    const i=Number(card.dataset.memory);card.textContent=deck[i];card.classList.add('flipped');card.setAttribute('aria-label',deck[i]);
    if(first===null){first=card;return;}
    moves++;const second=card;
    if(deck[Number(first.dataset.memory)]===deck[i]){first.classList.add('matched');second.classList.add('matched');first=null;matched++;$('memory-stats').textContent='Ходы: '+moves+' · Найдено пар: '+matched+' из 4';if(matched===4)$('memory-feedback').textContent='Победа! Все пары найдены за '+moves+' ходов. 🏆';}
    else{locked=true;$('memory-stats').textContent='Ходы: '+moves+' · Найдено пар: '+matched+' из 4';setTimeout(()=>{first.textContent='?';second.textContent='?';first.classList.remove('flipped');second.classList.remove('flipped');first.setAttribute('aria-label','Закрытая карточка');second.setAttribute('aria-label','Закрытая карточка');first=null;locked=false;},750);}
  };
}
document.querySelector('#games-section').addEventListener('click', event => {
  const start=event.target.closest('[data-game-start]');
  if(start){beginGame(start.dataset.gameStart);return;}
  if(event.target.closest('[data-game-back]'))showGameMenu();
});
document.querySelectorAll('[data-open-menu="games-section"]').forEach(button=>button.addEventListener('click',showGameMenu));

$('refresh-btn').addEventListener('click', loadApp);
$('retry-btn').addEventListener('click', loadApp);

const tabTargets = { home:'home-page', menu:'menu-page', support:'support-page' };
const menuPageTitles = {'tasks-page':'Задания','balance-page':'Вывод средств','advertiser-page':'Рекламодателям','history-page':'История операций','referral-section':'Реферальная программа','growth-section':'Уровень и достижения','games-section':'Мини-игры'};
function openMenuPage(pageId) {
  if (!menuPageTitles[pageId]) return;
  $('menu-index').classList.add('hidden');
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.toggle('hidden', page.id !== pageId));
  $('menu-subpage-toolbar').classList.remove('hidden');
  $('menu-subpage-title').textContent = menuPageTitles[pageId];
  history.replaceState(null, '', '#menu-' + pageId);
  window.scrollTo({ top:0, behavior:'smooth' });
}
function showMenuIndex(updateHash = true) {
  document.querySelectorAll('.menu-subpage').forEach(page => page.classList.add('hidden'));
  $('menu-index').classList.remove('hidden');
  $('menu-subpage-toolbar').classList.add('hidden');
  if (updateHash) history.replaceState(null, '', '#menu');
  window.scrollTo({ top:0, behavior:'smooth' });
}
document.querySelectorAll('[data-open-menu]').forEach(button => button.addEventListener('click', () => openMenuPage(button.dataset.openMenu)));
$('menu-back').addEventListener('click', () => showMenuIndex());
function activateTab(name, updateHash = true) {
  const tab = tabTargets[name] ? name : 'home';
  Object.entries(tabTargets).forEach(([key, id]) => $(id).classList.toggle('hidden', key !== tab));
  document.querySelectorAll('.nav-item').forEach(link => link.classList.toggle('active', link.dataset.tab === tab));
  if (tab === 'menu') showMenuIndex(false);
  if (updateHash) history.replaceState(null, '', {home:'#home',menu:'#menu',support:'#support'}[tab]);
  window.scrollTo({ top:0, behavior:'smooth' });
}
function tabFromHash() {
  const hash = location.hash;
  if (hash === '#support') return 'support';
  if (hash === '#menu' || hash.startsWith('#menu-') || ['#tasks-section','#withdraw-section','#balance-section','#history-section','#advertiser-section'].includes(hash)) return 'menu';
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
