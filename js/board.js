/* The board keeps track of the word tiles: which words are out there and where they sit.
   A tile is one grid row tall and however many squares wide the word needs. */
window.BW = window.BW || {};

BW.Board = class Board {
  constructor(cols, rows, measureCells) {
    this.cols = cols;
    this.rows = rows;
    this.measureCells = measureCells;   // (text) -> how many grid squares wide
    this.tiles = [];
  }

  /* Every square that is already spoken for, plus a ring of padding so tiles stay readable. */
  blockedSet(worm, pad) {
    const set = new Set();
    const add = (x, y) => set.add(x + ',' + y);
    if (worm) worm.cells.forEach(c => add(c.x, c.y));
    for (const t of this.tiles) {
      for (let x = t.x - pad; x < t.x + t.w + pad; x++) {
        for (let y = t.y - pad; y <= t.y + pad; y++) add(x, y);
      }
    }
    return set;
  }

  /* Find somewhere a tile of this width fits. Gives up politely rather than looping forever. */
  findSpot(w, worm, pad) {
    const blocked = this.blockedSet(worm, pad);
    const margin = 1;
    for (let tries = 0; tries < 400; tries++) {
      const x = margin + BW.rng.int(Math.max(1, this.cols - w - margin * 2));
      const y = margin + BW.rng.int(Math.max(1, this.rows - margin * 2));
      let ok = true;
      for (let i = 0; i < w && ok; i++) if (blocked.has((x + i) + ',' + y)) ok = false;
      // keep a little breathing room in front of the worm's head so tiles are not unavoidable
      if (ok && worm) {
        const h = worm.head();
        if (y === h.y && Math.abs(x - h.x) < 3) ok = false;
        // and the squares just ahead, whichever way it is heading (up, on a phone's board)
        for (let k = 1; k <= 3 && ok && worm.dir.x === 0; k++) {
          const ay = h.y + worm.dir.y * k;
          if (y === ay && h.x >= x && h.x < x + w) ok = false;
        }
      }
      if (ok) return { x, y };
    }
    return null;
  }

  place(word, pos, kind, worm) {
    const w = this.measureCells(word);
    let spot = this.findSpot(w, worm, 1) || this.findSpot(w, worm, 0);
    if (!spot) return null;
    const tile = { word, pos, kind, x: spot.x, y: spot.y, w, born: performance.now() };
    this.tiles.push(tile);
    return tile;
  }

  clear() { this.tiles = []; }

  tileAt(x, y) {
    return this.tiles.find(t => t.y === y && x >= t.x && x < t.x + t.w) || null;
  }

  remove(tile) {
    const i = this.tiles.indexOf(tile);
    if (i >= 0) this.tiles.splice(i, 1);
  }

  /* Throw a fresh set of words onto the board for the slot the player needs next.
     Any word can be eaten, but the board always carries a few that would keep the
     sentence on track, alongside others that would not, so finishing is always possible.
     `returnWords` are words the player already ate and then lost on a wall bonk or a
     wrong sentence - those always go back out so the sentence can be rebuilt.
     `favor` is the story idea's words (js/story.js): one of the right answers is one of
     them whenever one fits, and one of the others is too, so they turn up more often. */
  disperse(pack, sentence, worm, cfg, returnWords, favor) {
    this.clear();

    const valid = [];
    const wrong = [];
    const isValid = item => sentence.fits(item.word, item.pos);
    // A capital letter only ever starts a sentence, so once it has begun the board carries
    // no capitalised tiles ("The", "Yesterday", "He") - only "I" and names, which keep theirs.
    const started = sentence.tokens.length > 0;
    const capitalOk = item => !started || sentence.capitalFits(item.word, item.pos, sentence.tokens.length);
    for (const pos of Object.keys(pack.words)) {
      for (const word of pack.words[pos]) {
        const item = { word, pos };
        if (isValid(item)) valid.push(item);
        else if (capitalOk(item)) wrong.push(item);
      }
    }

    const chosen = [];
    const used = new Set();
    const add = item => {
      if (used.has(item.word)) return false;
      used.add(item.word);
      chosen.push(item);
      return true;
    };

    // the words handed back after a bonk go out first, no matter what
    const returned = (returnWords || []).map(t => ({ word: t.word, pos: t.pos }));
    returned.forEach(add);

    const total = Math.max(cfg.wordsOnBoard, chosen.length + cfg.minValidWords);
    const wantValid = cfg.minValidWords + BW.rng.int(2);   // four right answers, sometimes five

    const take = (list, n) => {
      for (const item of BW.rng.shuffle(list)) {
        if (n <= 0 || chosen.length >= total) break;
        if (add(item)) n--;
      }
    };

    if (favor && favor.size) {
      take(valid.filter(item => favor.has(item.word)), 1);
      take(wrong.filter(item => favor.has(item.word)), 1);
    }
    // Real mode with the judge on: the shapes let anything through and the judge turns down
    // nonsense, so most of the right answers are ones that also make sense (js/sense.js, the
    // topic's own meaning list), where there are any - a silly one or two can still turn up.
    if (pack.loose && pack.strictMeaning && BW.Sense) {
      const strict = { ...pack, meaning: pack.strictMeaning };
      const sensible = valid.filter(item => BW.Sense.fits(strict, sentence.tokens, item.word, item.pos));
      take(sensible, wantValid - 1 - chosen.filter(isValid).length);
    }
    take(valid, wantValid - chosen.filter(isValid).length);
    take(wrong, total - chosen.length);
    take(valid, total - chosen.length);   // tiny word banks: top up with more correct options

    for (const item of BW.rng.shuffle(chosen)) this.place(item.word, item.pos, 'word', worm);

    // Req 6: ending marks are on the board the whole time, so a player can finish - and
    // have the sentence checked - whenever they think it is done. Eating one too early
    // does not end anything: the check says what is still missing. Once the sentence
    // really can end, a mark that suits it is guaranteed to be out there.
    const marks = [];
    const suits = pack.punctuation.filter(p => sentence.endMarks().includes(p.mark));
    if (sentence.canEnd() && suits.length) {
      marks.push(BW.rng.pick(suits));
    }
    for (const m of BW.rng.shuffle(pack.punctuation)) {
      if (marks.length >= 2) break;
      if (!marks.includes(m)) marks.push(m);
    }
    for (const m of marks) this.place(m.mark, 'punctuation', 'punct', worm);
  }
};
