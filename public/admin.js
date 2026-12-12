let adminKey = '';
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
let telegramInitData = tg?.initData || '';
try { if (!telegramInitData) telegramInitData = sessionStorage.getItem('neonTelegramInitData') || ''; } catch {}
const $ = id => document.getElementById(id);
const statusLabel = value => ({pending:'На проверке',approved:'Одобрено',paid:'Выплачено',rejected:'Отклонено',closed:'Завершена',subscribe:'Подписка',like:'Лайк',repost:'Репост',comment:'Комментарий',other:'Другое действие'}[value] || 'Неизвестно');
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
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
 $('support-tickets').innerHTML=tickets.length?tickets.map(t=>`<article class="task-card"><div class="task-top"><div><h3>№${t.id} · ${esc(t.subject)}</h3><p>${esc(t.message)}</p><p class="muted">${esc(t.firstName||'Пользователь')} · @${esc(t.username||'без username')} · Telegram ID: ${esc(t.telegramId)}</p></div><span class="task-status">${t.status==='answered'?'Есть ответ':'Ожидает ответа'}</span></div>${t.adminReply?`<p><strong>Текущий ответ:</strong> ${esc(t.adminReply)}</p>`:''}<form data-reply-form="${t.id}" class="form-panel"><label>Ответ пользователю</label><textarea name="reply" rows="2" maxlength="2000" required placeholder="Напиши ответ…"></textarea><button class="btn btn-primary" type="submit">Отправить ответ</button></form></article>`).join(''):'<div class="panel empty">Обращений пока нет.</div>';
document.querySelectorAll('[data-reply-form]').forEach(form=>form.addEventListener('submit',async e=>{e.preventDefault();const b=form.querySelector('button');b.disabled=true;try{await call('/api/admin/support/'+form.dataset.replyForm+'/reply',{method:'POST',body:JSON.stringify({reply:form.elements.reply.value.trim()})});toast('Ответ отправлен пользователю');await load();}catch(err){toast(err.message);b.disabled=false;}}));
$('auth-form').classList.add('hidden');
$('admin-key').value = '';
$('admin-content').classList.remove('hidden');$('admin-message').textContent='Подключено. Проверяй данные перед одобрением.';
 } catch (error) {
   $('admin-content').classList.add('hidden');
   $('auth-form').classList.remove('hidden');
   $('admin-message').textContent = error.message;
 }
}
$('auth-form').addEventListener('submit',async e=>{e.preventDefault();adminKey=$('admin-key').value.trim();await load();});$('reload').addEventListener('click',load);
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
