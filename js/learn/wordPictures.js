// Optional picture cues: request only when the word is actually shown.
'use strict';
(function (root) {
  const words = new Set((
    'sun map dog fan leg bug pig top net web cat bus hop bed can mud jet fox pen bag hat bat mat man pan'
    + ' wig dig big van kit yak jam wet him log bud zip run pet red ten hen tap rat sit cup pot win hot bit'
    + ' mop nut pin lip fix box crab flag frog ship chip fish duck nest hand gift pond shop shed bath chin stamp stump cake'
    + ' lake gate kite bike rose bone nose rain boat coat goat road moon seed leaf feet'
  ).split(' '));
  const cache = new Map();

  function pathFor(word) {
    return words.has(word) ? `assets/words/${word}.webp` : null;
  }

  function fallbackFor(word) {
    for (const stage of typeof PHONICS_DATA === "undefined" ? [] : PHONICS_DATA.stageList) {
      const entry = stage.words.find(item => item.word === word);
      if (entry) return entry.hint || '';
    }
    return '';
  }

  // Decorative: the adjacent printed word or audio provides the label.
  function insert(parent, word, emoji, { hideEmpty = false } = {}) {
    const src = pathFor(word);
    const cue = document.createElement('span');
    cue.className = 'word-picture';
    cue.setAttribute('aria-hidden', 'true');
    const fallback = () => {
      cue.textContent = emoji || '';
      cue.hidden = !emoji;
      if (hideEmpty) parent.hidden = !emoji;
    };
    if (!src) {
      if (emoji) parent.prepend(cue);
      fallback();
      return;
    }
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', fallback, { once: true });
    img.src = src;
    cue.append(img);
    parent.prepend(cue);
  }

  function draw(ctx, word, emoji, x, y, size) {
    const src = pathFor(word);
    if (src && !cache.has(word) && typeof Image !== 'undefined') {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      cache.set(word, img);
    }
    const img = cache.get(word);
    if (img?.complete && img.naturalWidth) {
      ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
    } else if (emoji) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(size * 0.66)}px system-ui`;
      ctx.fillText(emoji, x, y);
      ctx.restore();
    }
  }

  function listeningCue(pattern, skill, world) {
    return world === 1 && ((pattern === 'sound-strike' && ['first', 'middle', 'last'].includes(skill))
      || (pattern === 'echo-duel' && skill === 'rhyme'));
  }

  const api = { pathFor, fallbackFor, insert, draw, listeningCue };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WordPictures = api;
})(typeof window !== 'undefined' ? window : globalThis);
