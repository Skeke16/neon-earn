// Keep the original SVG artwork available until the high-density sprites decode.
(() => {
  const page = document.documentElement;
  for (const sheet of ['hero','actions','rewards']) {
    const image = new Image();
    image.onload = () => page.classList.add('ready-' + sheet);
    image.onerror = () => page.classList.add('missing-' + sheet);
    image.src = '/art/' + sheet + '.webp?v=1';
  }
  // Give the chosen action a short tactile response, even when a pane is reused.
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('click', event => {
    if (motion.matches || document.hidden) return;
    const control = event.target.closest?.('button, summary, a');
    const icon = control?.querySelector('.gem, .ev-line, [data-gem]');
    if (!icon?.animate || control.closest('#bottom-nav')) return;
    const spin = icon.classList.contains('line-refresh');
    const rise = icon.matches('.gem-withdraw,.gem-rocket,.line-up,.line-send');
    icon.animate(spin ? [{transform:'rotate(0)'},{transform:'rotate(360deg)'}] :
      [{transform:'none'},{transform:rise?'translateY(-4px)':'rotate(-8deg) scale(1.12)',offset:.42},
       {transform:'none'}],{duration:spin?500:330,easing:'ease-out'});
  });
})();
