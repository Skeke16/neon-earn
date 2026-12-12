let adminKey = '';
let adminTickets=[];
const replyDrafts=new Map();
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
let telegramInitData = tg?.initData || '';
try { if (!telegramInitData) telegramInitData = sessionStorage.getItem('neonTelegramInitData') || ''; } catch {}
const $ = id => document.getElementById(id);
const statusLabel = value => ({pending:'На проверке',approved:'Одобрено',paid:'Выплачено',rejected:'Отклонено',closed:'Завершена',subscribe:'Подписка',like:'Лайк',repost:'Репост',comment:'Комментарий',other:'Другое действие'}[value] || 'Неизвестно');
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function selectAdminPane(pane){document.querySelectorAll('[data-admin-pane]').forEach(el=>el.classList.toggle('hidden',el.dataset.adminPane!==pane));document.querySelectorAll('[data-admin-go]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.adminGo===pane)));}
document.querySelectorAll('[data-admin-go]').forEach(el=>el.addEventListener('click',()=>{selectAdminPane(el.dataset.adminGo);if(el.dataset.adminGo==='ai')loadViloAI();}));
$('admin-refresh').addEventListener('click',()=>{if(document.querySelector('[data-admin-go="ai"][aria-pressed="true"]'))loadViloAI();else load();});
function renderAdminSupport(){
 const query=$('admin-support-search').value.trim().toLowerCase(),filter=$('admin-support-status').value,open=adminTickets.filter(t=>t.status==='open').length;
 $('admin-open-count').textContent=open;
 $('admin-support-summary').textContent='Ожидают ответа: '+open+' · Всего в списке: '+adminTickets.length;
 const rows=adminTickets.filter(t=>(filter==='all'||t.status===filter)&&(!query||[t.id,t.subject,t.message,t.firstName,t.username,t.telegramId].some(v=>String(v??'').toLowerCase().includes(query))));
 $('support-tickets').innerHTML=rows.length?rows.map(t=>'<article class="task-card workspace-ticket"><div class="workspace-ticket-top"><span class="muted">№'+esc(t.id)+' · '+esc(new Date(t.createdAt).toLocaleString('ru-RU'))+'</span><span class="task-status '+(t.status==='answered'?'approved':'pending')+'">'+(t.status==='answered'?'Есть ответ':'Ожидает ответа')+'</span></div><h3>'+esc(t.subject)+'</h3><p class="muted">'+esc(t.firstName||'Пользователь')+' · @'+esc(t.username||'без username')+' · Telegram ID: '+esc(t.telegramId)+'</p><div class="workspace-message"><small>Сообщение пользователя</small><p>'+esc(t.message)+'</p></div>'+(t.adminReply?'<div class="workspace-message reply"><small>Текущий ответ</small><p>'+esc(t.adminReply)+'</p></div>':'')+'<details '+(replyDrafts.has(String(t.id))?'open':'')+' class="workspace-reply"><summary>'+(t.adminReply?'Изменить ответ':'Ответить')+'</summary><form data-reply-form="'+esc(t.id)+'" class="form-panel"><label>Ответ пользователю</label><textarea name="reply" rows="4" maxlength="2000" required placeholder="Напиши ответ…">'+esc(replyDrafts.get(String(t.id))||'')+'</textarea>'+(t.adminReply?'<p class="form-hint">Новый ответ заменит предыдущий в карточке обращения.</p>':'')+'<button class="btn btn-primary" type="submit">Отправить ответ</button></form></details></article>').join(''):'<div class="panel empty">Нет обращений по выбранному фильтру.</div>';
 document.querySelectorAll('[data-reply-form]').forEach(form=>{
 const id=form.dataset.replyForm;form.elements.reply.addEventListener('input',()=>replyDrafts.set(id,form.elements.reply.value));
 form.addEventListener('submit',async e=>{e.preventDefault();const b=form.querySelector('button');if(b.disabled)return;const reply=form.elements.reply.value.trim();if(!reply)return; b.disabled=true;try{await call('/api/admin/support/'+encodeURIComponent(id)+'/reply',{method:'POST',body:JSON.stringify({reply})});replyDrafts.delete(id);toast('Ответ сохранён');await load();}catch(err){toast(err.message);b.disabled=false;}});
 });
}
$('admin-support-search').addEventListener('input',renderAdminSupport);
$('admin-support-status').addEventListener('change',renderAdminSupport);
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2800);}
async function call(path,options={}){const r=await fetch(path,{...options,headers:{'Content-Type':'application/json',...(telegramInitData ? {'x-telegram-init-data':telegramInitData} : {}),...(adminKey ? {'x-admin-key':adminKey} : {}),...options.headers}});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||`Ошибка запроса (${r.status})`);return d;}
async function load(){try{const [subs,deposits,withdrawals,advertisers,tickets,tasks]=await Promise.all([call('/api/admin/submissions'),call('/api/admin/deposits'),call('/api/admin/withdrawals'),call('/api/admin/advertisers'),call('/api/admin/support'),call('/api/admin/tasks')]);$('submissions').innerHTML=subs.length?subs.map(s=>`<article class="task-card"><div class="task-top"><div><h3>${esc(s.title)} · @${esc(s.username||'без username')}</h3><p>${esc(s.proof)}</p><p class="muted">Telegram ID: ${esc(s.telegramId)} · ${esc(new Date(s.createdAt).toLocaleString('ru-RU'))}</p></div><div class="reward">$${Number(s.reward).toFixed(2)}</div></div><div class="task-actions"><span class="task-status ${esc(s.status)}">${statusLabel(s.status)}</span>${s.status==='pending'?`<div style="display:flex;gap:7px"><button class="btn btn-primary" data-sub="${s.id}" data-ok="true">Одобрить</button><button class="btn btn-secondary" data-sub="${s.id}" data-ok="false">Отклонить</button></div>`:''}</div></article>`).join(''):'<div class="panel empty">Новых подтверждений пока нет.</div>';
$('admin-deposits').innerHTML=deposits.length?deposits.map(d=>`<article class="task-card"><div class="task-top"><div><h3>${Number(d.amount).toFixed(2)} USDT · @${esc(d.username||'без username')}</h3><p>TXID: <a href="https://tronscan.org/#/transaction/${encodeURIComponent(d.txId)}" target="_blank" rel="noopener noreferrer">${esc(d.txId)}</a></p><p class="muted">Telegram ID: ${esc(d.telegramId)} · ${esc(new Date(d.createdAt).toLocaleString('ru-RU'))}</p><p class="muted">Адрес: ${esc(d.address)}</p></div><span class="task-status ${esc(d.status)}">${statusLabel(d.status)}</span></div>${d.status==='pending'?`<div class="task-actions"><button class="btn btn-primary" data-deposit="${d.id}" data-ok="true">Подтвердить зачисление</button><button class="btn btn-secondary" data-deposit="${d.id}" data-ok="false">Отклонить</button></div>`:''}</article>`).join(''):'<div class="panel empty">Заявок на пополнение пока нет.</div>';
$('admin-withdrawals').innerHTML=withdrawals.length?withdrawals.map(w=>`<article class="task-card"><div class="task-top"><div><h3>Запрошено $${Number(w.amount).toFixed(2)} · комиссия $${Number(w.fee||0).toFixed(2)} · выплатить $${Number(w.netAmount??w.amount).toFixed(2)} · ${esc(w.method)}</h3><p>${esc(w.details)}</p><p class="muted">@${esc(w.username||'без username')} · Telegram ID: ${esc(w.telegramId)}</p></div><span class="task-status ${esc(w.status)}">${w.status==='approved'?'Одобрено · ожидает отправки':statusLabel(w.status)}</span></div><div class="task-actions">${w.status==='pending'?`<div style="display:flex;gap:7px"><button class="btn btn-primary" data-with="${w.id}" data-ok="true">Одобрить</button><button class="btn btn-secondary" data-with="${w.id}" data-ok="false">Отклонить</button></div>`:w.status==='approved'?`<button class="btn btn-primary" data-paid="${w.id}">Отметить как выплаченную</button>`:''}</div></article>`).join(''):'<div class="panel empty">Заявок пока нет.</div>';
 document.querySelectorAll('[data-sub]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await call(`/api/admin/submissions/${b.dataset.sub}/review`,{method:'POST',body:JSON.stringify({approved:b.dataset.ok==='true'})});toast('Решение сохранено');await load();}catch(e){toast(e.message);b.disabled=false;}});
 document.querySelectorAll('[data-deposit]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await call(`/api/admin/deposits/${b.dataset.deposit}/review`,{method:'POST',body:JSON.stringify({approved:b.dataset.ok==='true'})});toast('Решение по депозиту сохранено');await load();}catch(e){toast(e.message);b.disabled=false;}});
 document.querySelectorAll('[data-with]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await call(`/api/admin/withdrawals/${b.dataset.with}/review`,{method:'POST',body:JSON.stringify({approved:b.dataset.ok==='true',note:''})});toast('Статус заявки обновлён');await load();}catch(e){toast(e.message);b.disabled=false;}});
 
$('advertiser-topups').innerHTML=advertisers.topups.length?advertisers.topups.map(x=>`<article class="task-card"><div class="task-top"><div><h3>${Number(x.amount).toFixed(2)} USDT · @${esc(x.username||'без username')}</h3><p>TXID: ${x.txId?`<a href="https://tronscan.org/#/transaction/${encodeURIComponent(x.txId)}" target="_blank" rel="noopener noreferrer">${esc(x.txId)}</a>`:'Старая заявка без TXID — зачисление заблокировано'}</p><p class="muted">Получатель: ${esc(x.address||'не указан')} · Telegram ID: ${esc(x.telegramId)}</p><p class="muted">${esc(new Date(x.createdAt).toLocaleString('ru-RU'))}</p></div><span class="task-status ${esc(x.status)}">${statusLabel(x.status)}</span></div>${x.status==='pending'&&x.txId?`<div class="task-actions"><button class="btn btn-primary" data-topup="${x.id}" data-ok="true">Подтвердить оплату и зачислить</button><button class="btn btn-secondary" data-topup="${x.id}" data-ok="false">Отклонить</button></div>`:''}</article>`).join(''):'<div class="panel empty">Заявок на пополнение пока нет.</div>';
$('advertiser-campaigns').innerHTML=advertisers.campaigns.length?advertisers.campaigns.map(x=>`<article class="task-card"><div class="task-top"><div><h3>${esc(x.title)} · @${esc(x.username||'без username')}</h3><p>${esc(x.description)}</p><p class="muted">Тип: ${statusLabel(x.task_type)} · $ ${Number(x.reward).toFixed(2)} за выполнение · ${x.quantity} выполнений · бюджет $ ${Number(x.total_budget).toFixed(2)} · комиссия 15% $ ${Number(x.platform_fee||0).toFixed(2)} · всего $ ${Number(x.charged_total??x.total_budget).toFixed(2)}</p><p class="muted">Telegram ID: ${esc(x.telegramId)}</p></div><span class="task-status ${esc(x.status)}">${statusLabel(x.status)}</span></div>${x.status==='pending'?`<div class="task-actions"><button class="btn btn-primary" data-campaign="${x.id}" data-ok="true">Одобрить и опубликовать</button><button class="btn btn-secondary" data-campaign="${x.id}" data-ok="false">Отклонить и вернуть бюджет</button></div>`:''}</article>`).join(''):'<div class="panel empty">Кампаний пока нет.</div>';
document.querySelectorAll('[data-topup]').forEach(b=>b.onclick=async()=>{const approved=b.dataset.ok==='true';if(approved&&!confirm('Подтверди: в TronScan проверены сеть TRC20, адрес получателя и фактически поступившая сумма? Только после проверки средства будут зачислены.'))return;b.disabled=true;try{await call(`/api/admin/advertisers/topups/${b.dataset.topup}/review`,{method:'POST',body:JSON.stringify({approved})});toast('Оплата обработана');await load();}catch(e){toast(e.message);b.disabled=false;}});
document.querySelectorAll('[data-paid]').forEach(b=>b.onclick=async()=>{if(!confirm('Подтверди: ты уже отправил деньги пользователю вручную?'))return;b.disabled=true;try{await call(`/api/admin/withdrawals/${b.dataset.paid}/mark-paid`,{method:'POST',body:JSON.stringify({})});toast('Выплата отмечена выполненной');await load();}catch(e){toast(e.message);b.disabled=false;}});
document.querySelectorAll('[data-campaign]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await call(`/api/admin/advertisers/campaigns/${b.dataset.campaign}/review`,{method:'POST',body:JSON.stringify({approved:b.dataset.ok==='true'})});toast('Кампания обработана');await load();}catch(e){toast(e.message);b.disabled=false;}});

$('admin-tasks').innerHTML=tasks.length?tasks.map(t=>`<article class="task-card"><div class="task-top"><div><h3>${esc(t.title)} · ${Number(t.reward).toFixed(2)}</h3><p>${esc(t.description)}</p><p class="muted">Тип: ${statusLabel(t.task_type)} · Выполнено: ${t.completed} · ${t.active?'Активно':'Удалено'}</p></div><span class="task-status">${t.active?'Активно':'Неактивно'}</span></div>${t.active?`<div class="task-actions"><button class="btn btn-secondary" data-delete-task="${t.id}">Удалить задание</button></div>`:''}</article>`).join(''):'<div class="panel empty">Заданий пока нет.</div>';
 document.querySelectorAll('[data-delete-task]').forEach(b=>b.onclick=async()=>{if(!confirm('Удалить задание из списка пользователей? История выполнений сохранится.'))return;b.disabled=true;try{const result=await call('/api/admin/tasks/'+b.dataset.deleteTask,{method:'DELETE'});toast(result.message||'Задание удалено');await load();}catch(e){toast(e.message);b.disabled=false;}});
 adminTickets=tickets;renderAdminSupport();
$('auth-form').classList.add('hidden');
$('admin-key').value = '';
$('admin-content').classList.remove('hidden');$('admin-message').textContent='Подключено. Проверяй данные перед одобрением.';
 } catch (error) {
   $('admin-content').classList.add('hidden');
   $('auth-form').classList.remove('hidden');
   $('admin-message').textContent = error.message;
 }
}
$('auth-form').addEventListener('submit',async e=>{e.preventDefault();adminKey=$('admin-key').value.trim();await load();});
if (telegramInitData) { $('auth-form').classList.add('hidden'); $('admin-message').textContent='Входим как администратор Telegram…'; load(); }
$('task-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const task = {
      title: $('task-title').value,
      description: $('task-description').value,
      reward: Number($('task-reward').value),
      url: $('task-url').value,
      taskType: $('task-type').value
    };
    await call('/api/admin/tasks', { method: 'POST', body: JSON.stringify(task) });
    form.reset();
    toast('Задание создано');
    await load();
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
});

const viloLabels={home:'Главная',tasks:'Задания',ads:'Реклама',wallet:'Кошелёк',menu:'Мой центр',profile:'Профиль',support:'Поддержка',history:'История',referrals:'Рефералы',bonuses:'Бонусы',achievements:'Достижения',ranking:'Рейтинг',games:'Игры',withdraw:'Вывод'};
let viloRequest=0,viloSnapshot=null;
async function loadViloAI(){
 const request=++viloRequest;
 const status=$('vilo-ai-status');status.textContent='Загрузка…';
 const button=$('vilo-ai-refresh');button.disabled=true;
 try{
   const data=await call('/api/admin/vilo-ai?days='+encodeURIComponent($('vilo-ai-period').value));
   if(request!==viloRequest)return;
   const metric=(label,value)=>'<article class="stat-card"><span class="stat-value">'+esc(value)+'</span><span class="stat-label">'+esc(label)+'</span></article>';
   viloSnapshot=data;
   renderViloModules(data);
   const t=data.totals,b=data.business;
   $('vilo-ai-metrics').innerHTML=[['Онлайн ≈',t.online],['Всего пользователей',t.total],['Новые за период',t.new_users],['Активные за период',t.active],['24 часа',t.daily],['7 дней',t.weekly],['30 дней',t.monthly],['Открытия',t.visits]].map(x=>metric(...x)).join('');
   $('vilo-ai-actions').innerHTML=[['Отправлено заданий',b.submissions],['Одобрено из них',b.approved],['Заявки на вывод',b.withdrawals],['Заявки на депозит',b.deposits],['Кампании',b.campaigns],['Обращения',b.tickets]].map(x=>metric(...x)).join('');
   $('vilo-ai-advice').innerHTML=data.advice.map(x=>'<p class="form-hint">✦ '+esc(x)+'</p>').join('');
   $('vilo-ai-pages').innerHTML=data.pages.map(x=>'<div class="history-row"><strong>'+esc(viloLabels[x.section]||x.section)+'</strong><span>'+esc(x.views)+' · '+esc(x.people)+' чел.</span></div>').join('')||'<p class="empty">Пока нет событий</p>';
   $('vilo-ai-recent').innerHTML=data.recent.map(x=>'<div class="history-row"><div><strong>№'+esc(x.userId)+' · '+esc(viloLabels[x.section]||x.section)+'</strong><small>'+esc(x.kind==='visit'?'Открытие приложения':'Переход')+'</small></div><small>'+esc(new Date(x.seenAt*1000).toLocaleString('ru-RU'))+'</small></div>').join('')||'<p class="empty">Пока нет событий</p>';
   status.textContent='Данные обновлены: '+new Date(data.generatedAt*1000).toLocaleTimeString('ru-RU');
 }catch(error){
   if(request!==viloRequest)return;
   for(const id of ['vilo-ai-metrics','vilo-ai-actions','vilo-ai-advice','vilo-ai-pages','vilo-ai-recent'])$(id).replaceChildren();
   viloSnapshot=null;
   for(const id of ['ai-diagnostics','ai-risks','ai-finance','ai-moderation','ai-support','ai-development','ai-chat-log'])$(id).replaceChildren();
   status.textContent=error.message;
 }finally{if(request===viloRequest)button.disabled=false;}
}
$('vilo-ai-refresh').addEventListener('click',loadViloAI);
$('vilo-ai-period').addEventListener('change',loadViloAI);

function selectAiModule(key){
 document.querySelectorAll('[data-ai-pane]').forEach(el=>el.classList.toggle('hidden',el.dataset.aiPane!==key));
 document.querySelectorAll('[data-ai-go]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.aiGo===key)));
}
document.querySelectorAll('[data-ai-go]').forEach(el=>el.addEventListener('click',()=>selectAiModule(el.dataset.aiGo)));
function aiRows(id,rows){
 $(id).innerHTML=rows.map(([label,value])=>'<div class="history-row"><strong>'+esc(label)+'</strong><span>'+esc(value)+'</span></div>').join('');
}
function aiMoney(n){return '$'+Number(n||0).toFixed(2);}
function renderViloModules(d){
 const x=d.diagnostics,f=d.finance,p=d.pending,u=d.support;
 aiRows('ai-diagnostics',[['База данных',x.database?'Доступна':'Ошибка'],['Токен бота',x.telegramConfigured?'Настроен':'Не настроен'],['Админ-доступ',x.adminConfigured?'Настроен':'Не настроен'],['Активные задания',x.active_tasks],['Отрицательные балансы',x.invalid_balances],['Саморефералы',x.self_referrals]]);
 aiRows('ai-finance',[['Балансы пользователей',aiMoney(f.balances)],['Рекламные балансы',aiMoney(f.ad_balances)],['Одобренные депозиты (по дате заявки)',aiMoney(f.deposits)],['Одобренные рекламные пополнения (по дате заявки)',aiMoney(f.topups)],['Отмечено выплаченным',aiMoney(f.paid)],['Комиссии выплаченных заявок',aiMoney(f.withdrawal_fees)],['Реферальные начисления',aiMoney(f.referral_costs)]]);
 aiRows('ai-moderation',[['Задания',p.submissions],['Выводы',p.withdrawals],['Депозиты',p.deposits],['Рекламные пополнения',p.topups],['Кампании',p.campaigns]]);
 aiRows('ai-support',[['Всего',u.total],['Открытые',u.open],['Без ответа более суток',u.older_day]]);
 $('ai-risks').innerHTML=d.risks.map(r=>'<div class="history-row"><strong>Пользователь №'+esc(r.userId)+'</strong><span>'+esc(r.rejected)+' отклонений</span></div>').join('')||'<p class="form-hint">По текущему правилу сигналов нет. Это не гарантия отсутствия нарушений.</p>';
 $('ai-development').innerHTML=d.development.map(r=>'<p class="form-hint">✦ '+esc(r)+'</p>').join('');
}
function answerVilo(question,d){
 const q=question.toLowerCase(),t=d.totals,p=d.pending,f=d.finance;
 if(/онлайн|посещ|пользовател|регистрац|активност/.test(q))return 'Пользователей всего: '+t.total+'. Новых за период: '+t.new_users+'. Активных за период: '+t.active+'. Онлайн приблизительно: '+t.online+'.';
 if(/финанс|баланс|вывод|депозит|комисси|деньг|доход|прибыл/.test(q))return 'Отмечено выплаченным за период: '+aiMoney(f.paid)+'. Комиссии выплаченных заявок: '+aiMoney(f.withdrawal_fees)+'. Одобренные депозиты по дате заявки: '+aiMoney(f.deposits)+'. Чистая прибыль не рассчитывается. Выводов в очереди: '+p.withdrawals+'.';
 if(/мошенн|риск|накрут|наруш/.test(q))return 'Сигналов повторных отклонений: '+d.risks.length+'. Это повод для ручной проверки, не доказательство мошенничества.';
 if(/поддерж|обращен|тикет/.test(q))return 'Открытых обращений: '+d.support.open+'. Старше суток: '+d.support.older_day+'.';
 if(/задани|модерац|реклам|кампан/.test(q))return 'Заданий на проверке: '+p.submissions+'. Кампаний на проверке: '+p.campaigns+'. Активных заданий: '+d.diagnostics.active_tasks+'.';
 if(/диагност|ошиб|сервер|бот|баз/.test(q))return 'База доступна. Токен бота '+(d.diagnostics.telegramConfigured?'настроен':'не настроен')+'. Отрицательных балансов: '+d.diagnostics.invalid_balances+'. Журналы Render в этот режим не подключены.';
 if(/развит|совет|улучш|рекоменд|рост/.test(q))return d.development.join('\n');
 return 'В бесплатном режиме отвечаю только по темам сводки: посещения, финансы, риски, модерация, поддержка, диагностика и развитие.';
}
$('ai-chat-form').addEventListener('submit',event=>{
 event.preventDefault();
 const question=$('ai-question').value.trim();if(!question)return;
 const log=$('ai-chat-log');
 for(const [who,message] of [['Ты',question],['VILO AI',viloSnapshot?answerVilo(question,viloSnapshot):'Обнови аналитику, чтобы получить данные.']]){
   const p=document.createElement('p');p.textContent=who+': '+message;log.append(p);
 }
 while(log.children.length>20)log.firstElementChild.remove();
 $('ai-question').value='';log.scrollTop=log.scrollHeight;
});
