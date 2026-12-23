/* Photos travel between two lines of a sentence and push the letters apart.
   Position follows scroll. Own implementation, no dependencies.

   <div data-drift>                   tall track
     <div class="drift-stage">        sticky, one screen high
       <p class="drift-text"><span class="drift-line">…</span><span class="drift-line">…</span></p>
       <button class="drift-photo" data-full><img width height …></button>…

   With prefers-reduced-motion, or without JS, the CSS shows a plain photo grid.
*/
(function () {
  'use strict';

  var OVERLAP = 0.8;        // photo n+1 starts when photo n is this far along
  var FOLLOW = 0.16;        // photo easing per 60 fps frame
  var SETTLE = 0.13;        // letters react slower than photos, so they trail behind
  var REST = 0.05;          // px or progress below which nothing visibly moves
  var NARROW = 600;         // px; small stages get larger photos relative to the text

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  /* Screen readers get the plain sentence; the split letters are decorative. */
  function splitLines(text) {
    var plain = document.createElement('span');
    plain.className = 'drift-sr';
    var lines = Array.from(text.querySelectorAll('.drift-line'));
    plain.textContent = lines.map(function (l) { return l.textContent.trim(); }).join(' ');
    var letters = [];
    lines.forEach(function (line, row) {
      var chars = Array.from(line.textContent.trim());
      line.textContent = '';
      line.setAttribute('aria-hidden', 'true');
      chars.forEach(function (ch) {
        var el = document.createElement('span');
        el.className = 'drift-char';
        el.textContent = ch === ' ' ? '\u00a0' : ch;
        line.appendChild(el);
        letters.push({ el: el, dir: row === 0 ? -1 : 1, x: 0, y: 0 });
      });
    });
    text.prepend(plain);
    return letters;
  }

  function init(root) {
    var stage = root.querySelector('.drift-stage');
    var text = root.querySelector('.drift-text');
    root.classList.add('is-ready');
    var letters = splitLines(text);
    var photos = Array.from(root.querySelectorAll('.drift-photo')).map(function (el) {
      var img = el.querySelector('img');
      return { el: el, ratio: img.getAttribute('width') / img.getAttribute('height') };
    });
    var box = null;
    var progress = null;
    var frame = 0;
    var last = 0;
    var visible = false;
    var viewHeight = window.innerHeight;

    function measure() {
      var s = stage.getBoundingClientRect();
      var lines = Array.from(text.querySelectorAll('.drift-line')).map(function (l) { return l.getBoundingClientRect(); });
      var fs = parseFloat(getComputedStyle(text).fontSize);
      box = {
        fs: fs,
        left: Math.min(lines[0].left, lines[1].left) - s.left,
        right: Math.max(lines[0].right, lines[1].right) - s.left,
        mid: (lines[0].bottom + lines[1].top) / 2 - s.top,
        size: fs * (s.width < NARROW ? 6.6 : 4.6)
      };
      letters.forEach(function (l) {
        // Horizontal position is never animated, so this is safe mid-motion.
        var r = l.el.getBoundingClientRect();
        l.x = r.left + r.width / 2 - s.left;
      });
      photos.forEach(function (p) {
        p.w = box.size * Math.sqrt(p.ratio);
        p.h = box.size / Math.sqrt(p.ratio);
        p.el.style.width = p.w + 'px';
        p.el.style.height = p.h + 'px';
      });
    }

    function targetProgress() {
      var vh = window.innerHeight;
      var r = root.getBoundingClientRect();
      return clamp(-r.top / Math.max(1, r.height - vh), 0, 1);
    }

    function draw(follow) {
      // Starts and ends on a clean, readable sentence.
      var clock = progress * ((photos.length - 1) * OVERLAP + 1);
      var fs = box.fs;
      var moving = false;

      photos.forEach(function (p, i) {
        var t = clamp(clock - i * OVERLAP, 0, 1);
        p.s = Math.pow(Math.sin(Math.PI * t), 0.6);
        if (t === 0 || t === 1) p.s = 0;
        p.x = box.right + fs * 0.4 - t * (box.right - box.left + fs * 0.8);
        p.el.style.transform = 'translate(' + (p.x - p.w / 2).toFixed(1) + 'px,' + (box.mid - p.h / 2).toFixed(1) + 'px) scale(' + p.s.toFixed(3) + ')';
        p.el.style.visibility = p.s > 0.01 ? 'visible' : 'hidden';
      });

      letters.forEach(function (l) {
        var push = 0;
        photos.forEach(function (p) {
          if (p.s <= 0.01) return;
          var beyond = Math.abs(l.x - p.x) - p.w * p.s / 2;
          var near = 1 - smooth((beyond - fs * 0.2) / (fs * 1.4));
          var clear = Math.max(0, p.h * p.s / 2 + fs * 0.02);
          push = Math.max(push, near * clear);
        });
        var goal = l.dir * push;
        l.y += (goal - l.y) * follow;
        if (Math.abs(goal - l.y) > REST) moving = true; else l.y = goal;
        l.el.style.transform = 'translateY(' + l.y.toFixed(2) + 'px)';
      });
      return moving;
    }

    function tick(now) {
      frame = 0;
      var frames = last ? clamp((now - last) / 16.67, 0.25, 4) : 1;
      last = now;
      var goal = targetProgress();
      progress += (goal - progress) * (1 - Math.pow(1 - FOLLOW, frames));
      var travelling = Math.abs(goal - progress) > 0.0002;
      if (!travelling) progress = goal;
      var settling = draw(1 - Math.pow(1 - SETTLE, frames));
      if ((travelling || settling) && visible) wake(); else last = 0;
    }

    function wake() { if (!frame) frame = requestAnimationFrame(tick); }

    function reset() {
      measure();
      progress = targetProgress();
      draw(1);
    }

    /* Rotating a phone changes the track height; stay at the same photo. */
    function onResize() {
      var height = window.innerHeight;
      var rotated = height !== viewHeight && progress > 0 && progress < 1;
      viewHeight = height;
      if (rotated) {
        var top = root.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top + progress * (root.offsetHeight - height), behavior: 'instant' });
      }
      reset();
    }

    reset();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(reset);
    new ResizeObserver(onResize).observe(stage);
    new IntersectionObserver(function (entries) {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) wake();
    }).observe(root);
    window.addEventListener('scroll', function () { if (visible) wake(); }, { passive: true });
  }

  if (!reduced.matches) document.querySelectorAll('[data-drift]').forEach(init);

  // The site's own lightbox (script.js)
  document.querySelectorAll('.drift-photo').forEach(function (button) {
    button.addEventListener('click', function () {
      if (!window.openLightbox) return;
      window.openLightbox(button.dataset.full, '');   // no visible caption
      document.querySelector('#lightbox img').alt = button.querySelector('img').alt;
    });
  });
})();
