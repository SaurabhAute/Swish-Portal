import { useLayoutEffect } from 'react';

export default function useHomeMotion(root) {
  useLayoutEffect(() => {
    const home = root.current;
    const masthead = home.querySelector('header');
    const intro = home.querySelector('.intro');
    const letters = intro.querySelectorAll('h1 span');
    const pin = home.querySelector('#how');
    const stage = pin.firstElementChild;
    const track = pin.querySelector('.story');
    const meter = pin.querySelector('.progress i');
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    const wide = matchMedia('(min-width: 900px) and (min-height: 600px) and (hover: hover)');
    const clamp = (n) => Math.min(1, Math.max(0, n));
    let distance = 0,
      top = 0,
      frame = 0;

    function paint() {
      frame = 0;
      if (!motion.matches) return;
      const split = clamp(scrollY / (innerHeight * 0.9));
      const progress = distance
        ? clamp((top - pin.getBoundingClientRect().top) / (distance * 1.1))
        : 0;
      letters.forEach((letter, index) => {
        const k = index - 2;
        letter.style.transform =
          'translate3d(' +
          k * split * 60 +
          'px,' +
          -split * (40 + Math.abs(k) * 30) +
          'px,0) rotate(' +
          k * split * 6 +
          'deg)';
      });
      track.style.transform = distance ? 'translate3d(' + -progress * distance + 'px,0,0)' : '';
      meter.style.transform = 'scaleX(' + progress + ')';
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function measure() {
      top = masthead.offsetHeight;
      home.style.setProperty('--masthead', top + 'px');
      const available = innerHeight - top;
      pin.classList.toggle('pinned', motion.matches && wide.matches);
      // Allow the document to grow normally if a demo or enlarged text no longer fits.
      distance =
        pin.classList.contains('pinned') && stage.scrollHeight <= available + 1
          ? Math.max(0, track.scrollWidth - stage.clientWidth)
          : 0;
      pin.classList.toggle('pinned', distance > 0);
      pin.style.height = distance ? available + distance * 1.1 + 'px' : '';
      if (!motion.matches) letters.forEach((letter) => letter.style.removeProperty('transform'));
      track.style.removeProperty('transform');
      schedule();
    }
    function revealFocusedCard(event) {
      const card = event.target.closest('article');
      if (!distance || !card) return;
      const bounds = card.getBoundingClientRect();
      if (
        bounds.left >= 0 &&
        bounds.right <= stage.clientWidth &&
        bounds.top >= top &&
        bounds.bottom <= innerHeight
      )
        return;
      const offset = card.offsetLeft - (stage.clientWidth - card.offsetWidth) / 2;
      window.scrollTo({
        top:
          scrollY +
          pin.getBoundingClientRect().top -
          top +
          clamp(offset / distance) * distance * 1.1,
        behavior: 'instant',
      });
      schedule();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(masthead);
    observer.observe(track);
    measure();
    window.addEventListener('resize', measure);
    motion.addEventListener('change', measure);
    wide.addEventListener('change', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    track.addEventListener('focusin', revealFocusedCard);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      motion.removeEventListener('change', measure);
      wide.removeEventListener('change', measure);
      window.removeEventListener('scroll', schedule);
      track.removeEventListener('focusin', revealFocusedCard);
    };
  }, [root]);
}
