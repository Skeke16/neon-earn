(() => {
'use strict';
function initMiniGames() {
 const section=document.getElementById('games-section'), stage=document.getElementById('game-stage'), grid=section?.querySelector('.games-grid');
 if(!section||!stage||!grid)return;
 const questions=[
  {q:'Сколько будет 7 × 8?',a:['54','56','64','48'],correct:1},
  {q:'Какая планета известна как Красная планета?',a:['Венера','Марс','Юпитер','Меркурий'],correct:1},
  {q:'Сколько сторон у шестиугольника?',a:['5','6','7','8'],correct:1},
  {q:'Какое число является простым?',a:['9','15','17','21'],correct:2},
  {q:'Сколько минут в двух часах?',a:['100','110','120','130'],correct:2},
  {q:'Как называется столица Японии?',a:['Сеул','Пекин','Токио','Осака'],correct:2}
 ];
 let active=null;
 const back='<button class="btn btn-secondary" type="button" data-game-back>← Все игры</button>';
 function menu(){active=null;stage.classList.add('hidden');stage.replaceChildren();grid.classList.remove('hidden');}
 function render(html){grid.classList.add('hidden');stage.classList.remove('hidden');stage.innerHTML=html;}
 function quiz(){
  active='quiz';const selected=[...questions].sort(()=>Math.random()-.5).slice(0,5);let i=0,score=0;
  const draw=()=>{
   if(i>=5){render('<div class="game-topline"><span class="eyebrow">ВИКТОРИНА ЗАВЕРШЕНА</span><strong>'+score+' / 5</strong></div><h3>'+(score===5?'Идеально! 🏆':score>=3?'Отличный результат! ⚡':'Хорошая попытка! 💪')+'</h3><p>Правильных ответов: '+score+' из 5.</p><div class="game-controls"><button class="btn btn-primary" type="button" data-game-start="quiz">Ещё раз</button>'+back+'</div>');return;}
   const q=selected[i];render('<div class="game-topline"><span class="eyebrow">ВОПРОС '+(i+1)+' ИЗ 5</span><strong id="quiz-score" aria-live="polite">'+score+' очк.</strong></div><div class="game-progress"><span style="width:'+(i/5*100)+'%"></span></div><h3>'+q.q+'</h3><div class="game-options">'+q.a.map((v,n)=>'<button class="btn btn-secondary game-option" type="button" data-quiz-answer="'+n+'">'+v+'</button>').join('')+'</div><p class="game-feedback" id="quiz-feedback"></p>'+back);
  };
  draw();
  stage.onclick=e=>{const answer=e.target.closest('[data-quiz-answer]');if(!answer||active!=='quiz'||answer.disabled)return;const q=selected[i],n=Number(answer.dataset.quizAnswer),ok=n===q.correct;if(ok){
    score++;
    stage.querySelector('#quiz-score').textContent=score+' очк.';
  }
  stage.querySelectorAll('[data-quiz-answer]').forEach(b=>{b.disabled=true;if(Number(b.dataset.quizAnswer)===q.correct)b.classList.add('game-correct');else if(b===answer)b.classList.add('game-wrong');});const feedback=stage.querySelector('#quiz-feedback');feedback.textContent=ok?'Верно! ✅':'Не совсем. Правильный ответ: '+q.a[q.correct];const next=document.createElement('button');next.className='btn btn-primary';next.type='button';next.textContent=i===4?'Результат':'Следующий вопрос';next.onclick=()=>{i++;draw();};feedback.after(next);};
 }
 function guess(){
  active='guess';const secret=Math.floor(Math.random()*100)+1;let attempts=7;
  render('<span class="eyebrow">УГАДАЙ ЧИСЛО</span><h3>Я загадал число от 1 до 100</h3><p>У тебя 7 попыток. После каждой я подскажу направление.</p><div class="guess-row"><input id="guess-input" type="number" min="1" max="100" placeholder="Твоё число"><button class="btn btn-primary" id="guess-submit" type="button">Проверить</button></div><p id="guess-feedback" class="game-feedback">Удачи! 🍀</p><p id="guess-attempts">Осталось попыток: 7</p>'+back);
  stage.querySelector('#guess-submit').onclick=()=>{const input=stage.querySelector('#guess-input'),v=Number(input.value),feedback=stage.querySelector('#guess-feedback');if(!Number.isInteger(v)||v<1||v>100){feedback.textContent='Введи целое число от 1 до 100.';return;}attempts--;input.value='';const won=v===secret,lost=!won&&attempts===0;feedback.textContent=won?'Ты угадал! 🎉':lost?'Попытки закончились. Было загадано число '+secret+'.':v<secret?'Моё число больше ⬆️':'Моё число меньше ⬇️';stage.querySelector('#guess-attempts').textContent='Осталось попыток: '+attempts;if(won||lost){stage.querySelector('#guess-submit').disabled=true;input.disabled=true;const again=document.createElement('button');again.className='btn btn-primary';again.type='button';again.textContent='Играть ещё';again.onclick=guess;stage.querySelector('#guess-attempts').after(again);}};
 }
 function memory(){
  active='memory';const symbols=['rocket','pad','crystal','bolt'],deck=[...symbols,...symbols].sort(()=>Math.random()-.5);let first=null,locked=false,matched=0,moves=0;
  render('<span class="eyebrow">НАЙДИ ПАРУ</span><h3>Открой все одинаковые карточки</h3><p id="memory-stats">Ходы: 0 · Найдено пар: 0 из 4</p><div class="memory-grid">'+deck.map((s,i)=>'<button class="memory-card" type="button" data-memory="'+i+'" aria-label="Закрытая карточка">?</button>').join('')+'</div><p id="memory-feedback" class="game-feedback">Запоминай расположение символов.</p>'+back);
  stage.onclick=e=>{const card=e.target.closest('[data-memory]');if(!card||locked||card.classList.contains('flipped')||card.classList.contains('matched')||active!=='memory')return;const i=Number(card.dataset.memory);const image=document.createElement("span");image.className="gem gem-"+deck[i];card.replaceChildren(image);card.classList.add('flipped');card.setAttribute('aria-label',({rocket:'Ракета',pad:'Геймпад',crystal:'Кристалл',bolt:'Молния'})[deck[i]]);if(!first){first=card;return;}moves++;const second=card;if(deck[Number(first.dataset.memory)]===deck[i]){first.classList.add('matched');second.classList.add('matched');first=null;matched++;stage.querySelector('#memory-stats').textContent='Ходы: '+moves+' · Найдено пар: '+matched+' из 4';if(matched===4)stage.querySelector('#memory-feedback').textContent='Победа! Все пары найдены за '+moves+' ходов. 🏆';}else{locked=true;stage.querySelector('#memory-stats').textContent='Ходы: '+moves+' · Найдено пар: '+matched+' из 4';const firstCard=first;setTimeout(()=>{firstCard.textContent='?';second.textContent='?';firstCard.classList.remove('flipped');second.classList.remove('flipped');firstCard.setAttribute('aria-label','Закрытая карточка');second.setAttribute('aria-label','Закрытая карточка');first=null;locked=false;},750);}};
 }
 document.addEventListener('click',e=>{
  const target=e.target instanceof Element?e.target:e.target?.parentElement;
  const start=target?.closest('#games-section [data-game-start]');
  if(start){e.preventDefault();e.stopImmediatePropagation();const type=start.dataset.gameStart;if(type==='quiz')quiz();else if(type==='guess')guess();else if(type==='memory')memory();return;}
  if(target?.closest('#games-section [data-game-back]')){e.preventDefault();e.stopImmediatePropagation();menu();}
 },true);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initMiniGames,{once:true});else initMiniGames();
})();
