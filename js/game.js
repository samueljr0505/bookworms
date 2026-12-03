/* The game loop and all the rules. */
window.BW = window.BW || {};

BW.Game = class Game {
  /* options.race: this is a class race (js/race.js). The class shares one clock, so there is
     no pausing and no starting over - the teacher says when it starts and when it ends - and
     everyone goes at normal speed.
     options.speed: one of the `speeds` in js/config.js, picked on the home page.
     options.goals: Story mode - build a story one objective at a time (js/story.js), with
     options.starters the topic's story ideas - both from data/stories.json. Each step
     flashes up on its own before the worm sets off for it (`cue`), instead of staying on
     screen. */
  constructor(pack, canvas, hooks, options) {
    this.pack = pack;
    this.cfg = BW.CONFIG;
    this.hooks = hooks || {};
    this.race = !!(options && options.race);
    this.speed = !this.race && options && this.cfg.speeds[options.speed] ? options.speed : 'normal';
    this.renderer = new BW.Renderer(canvas, this.cfg);
    this.board = new BW.Board(this.cfg.grid.cols, this.cfg.grid.rows,
                              text => this.renderer.measureCells(text));
    this.showHints = false;     // teachers turn the dashed outlines on with the Hints button
    this.helper = this.cfg.helper || 'bubble';   // how "Find a Noun!" is shown (js/config.js)
    this.flash = null;
    this.raf = null;
    this.checkId = 0;
    this.goals = (!this.race && this.cfg.stories && options && options.goals) || [];
    this.stories = this.goals.length > 0;
    this.starters = (options && options.starters) || [];
    this.starter = null;
    this.newGame();
  }

  newGame() {
    this.worm = new BW.Worm(this.cfg.grid.cols, this.cfg.grid.rows, 4);
    this.sentence = BW.Grammar.newSentence(this.pack, BW.rng);
    this.finished = [];
    this.startStory();
    this.score = 0;
    this.streak = 0;            // correct sentences in a row
    this.stepMs = this.cfg.stepMs * this.factor();
    this.acc = 0;
    this.last = performance.now();
    this.countdownMs = this.cfg.startDelayMs;   // Req 3
    this.crashMs = 0;
    this.mode = 'countdown';
    this.cue = this.stepCue();    // Story mode: step 1 flashes up during the countdown
    this.lastBeep = null;
    this.over = false;          // a class race whose time has run out
    this.checkId++;             // a check still waiting on the judge belongs to the old game
    this.pending = null;
    this.report = null;
    this.refusal = null;        // why the last word bumped into was not eaten, for the strip
    this.refused = null;        // that tile, while the head is still on it
    if (this.hooks.onReport) this.hooks.onReport(null);
    this.refill();
    this.notify();
    if (!this.raf) this.raf = requestAnimationFrame(t => this.frame(t));
  }

  /* ---------- input (Req 1: arrow keys and WASD) ---------- */

  static KEYS = {
    ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0]
  };

  handleKey(e) {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

    // the story screen has the keyboard (its title box takes letters), and a story on offer
    // is picked with a button, so a stray arrow key cannot skip it
    if (this.mode === 'story') return;
    if (this.mode === 'checked' && this.report && this.report.story) return;

    // a checked sentence stays on screen until the player is ready to move on
    if (this.mode === 'checked' && (key === ' ' || key === 'Enter')) {
      e.preventDefault();
      this.carryOn(null);
      return;
    }
    if (key === 'p' || key === ' ') {
      e.preventDefault();
      if (this.race) return;      // the class clock does not stop, so neither does the worm
      if (this.mode === 'playing') this.mode = 'paused';
      else if (this.mode === 'paused') { this.mode = 'playing'; this.last = performance.now(); }
      this.notify();
      return;
    }
    if (key === 'r') { e.preventDefault(); if (!this.race) this.newGame(); return; }

    const dir = BW.Game.KEYS[key];
    if (!dir) return;
    e.preventDefault();
    if (this.mode === 'checked') { this.carryOn(dir); return; }
    if (this.mode === 'countdown') return;      // steering is locked until "Go!"
    if (this.mode === 'crashed') return;        // and while the crash is on screen
    if (this.mode === 'checking') return;       // and while the sentence is being read
    if (this.mode === 'paused') return;
    if (this.mode === 'waiting' || this.mode === 'over') return;   // a class race not running
    this.worm.turn(dir[0], dir[1]);
    this.steered();
  }

  /* The player pressed a direction while playing. A class race counts these to tell a player
     who is steering from one who has stepped away (js/race.js, js/report.js). */
  steered() {
    if (this.hooks.onSteer) this.hooks.onSteer();
  }

  /* ---------- speed ---------- */

  factor() { return this.cfg.speeds[this.speed].factor; }

  /* Change speed mid-game. The worm keeps whatever it has sped up by since the start. */
  setSpeed(speed) {
    if (this.race || !this.cfg.speeds[speed]) return;
    this.stepMs = this.stepMs / this.factor() * this.cfg.speeds[speed].factor;
    this.speed = speed;
    this.notify();
  }

  attachInput(target) {
    this._onKey = e => this.handleKey(e);
    target.addEventListener('keydown', this._onKey);
  }

  /* ---------- loop ---------- */

  frame(now) {
    const dt = Math.min(100, now - this.last);
    this.last = now;

    if (this.mode === 'countdown') {
      this.countdownMs -= dt;
      const secs = Math.ceil(Math.max(0, this.countdownMs) / 1000);
      if (secs !== this.lastBeep && secs > 0) { this.lastBeep = secs; BW.Sound.tick(); }
      if (this.countdownMs <= 0) {
        this.mode = 'playing';
        this.cue = null;
        this.worm.moving = true;
        BW.Sound.go();
        this.notify();
      }
    } else if (this.mode === 'crashed') {
      this.crashMs -= dt;
      if (this.crashMs <= 0) this.scatterAfterCrash();
    } else if (this.mode === 'checking') {
      // held for at least checkMs, and until the judge has answered (or given up)
      this.checkMs -= dt;
      if (this.checkMs <= 0 && this.pending.verdict !== undefined) this.settle();
    } else if (this.mode === 'playing') {
      this.acc += dt;
      while (this.acc >= this.stepMs) {
        this.acc -= this.stepMs;
        this.step();
      }
    }

    if (this.flash) {
      this.flash.life -= dt / 300;
      if (this.flash.life <= 0) this.flash = null;
    }

    this.renderer.draw(this.viewState());
    this.raf = requestAnimationFrame(t => this.frame(t));
  }

  viewState() {
    return {
      board: this.board,
      worm: this.worm,
      pack: this.pack,
      mode: this.mode,
      countdownMs: this.countdownMs,
      cue: this.cue,
      // how far through the current step the worm is, so it can be drawn gliding
      progress: this.worm.moving ? Math.min(1, this.acc / this.stepMs) : 1,
      flash: this.flash,
      showHints: this.showHints,
      helper: this.helper,
      lookFor: this.helper === 'bubble' ? this.lookFor() : null,
      refusal: this.refusal,
      isTileValid: tile => this.isTileValid(tile)
    };
  }

  /* What to look for next, for the bubble over the worm's head (js/render.js): each kind of
     word that fits, in its tile colour, the end marks once the sentence could end, and the
     last few words so far - "the hungry ___". Worked out once per word eaten, not per frame. */
  lookFor() {
    const s = this.sentence;
    const key = s.tokens.map(t => t.word).join(' ');
    if (this.looking && this.looking.sentence === s && this.looking.key === key) return this.looking.value;
    const kinds = new Map();
    for (const m of s.wants()) {
      const pos = m.pos || BW.Grammar.posOfWord(this.pack, m.word);
      const label = this.label(pos);
      if (!kinds.has(label)) kinds.set(label, this.renderer.posColor(this.pack, pos));
    }
    const words = s.displayWords();
    const value = {
      kinds: [...kinds].map(([label, color]) => ({ label, color })),
      marks: s.canEnd() ? s.endMarks() : [],
      sofar: (words.length > 3 ? '... ' : '') + words.slice(-3).join(' ').replace(/ ,/g, ','),
      key
    };
    this.looking = { sentence: s, key, value };
    return value;
  }

  /* Would the worm eat this tile right now? The hints outline the ones it would. */
  isTileValid(tile) {
    if (tile.kind === 'punct') {
      return this.sentence.canEnd() && this.sentence.endMarks().includes(tile.word);
    }
    return this.sentence.fits(tile.word, tile.pos);
  }

  /* ---------- one move ---------- */

  step() {
    if (!this.worm.moving) return;

    const next = this.worm.nextHead();
    const { cols, rows } = this.cfg.grid;
    const offBoard = next.x < 0 || next.y < 0 || next.x >= cols || next.y >= rows;

    if (offBoard) {
      if (this.cfg.wallBehavior === 'wrap') {
        next.x = (next.x + cols) % cols;
        next.y = (next.y + rows) % rows;
      } else {
        this.crash('wall');                      // Req 5
        return;
      }
    }

    if (this.cfg.selfCollision !== 'ignore' && this.worm.hitsSelf(next.x, next.y)) {
      this.crash('self');                      // Req 5, same deal as a wall
      return;
    }

    this.worm.step(next);
    if (this.renderer.skin.trail && this.renderer.skin.trail !== 'none') {
      const tail = this.renderer.tailPoint(this.worm);
      this.renderer.fx.trail(this.renderer.skin.trail, tail.x, tail.y);
    }

    // Req 2: the head landing on any square of a tile selects that exact word.
    const tile = this.board.tileAt(next.x, next.y);
    if (tile) this.eat(tile);
    else this.refused = null;
  }

  /* Req 5: crashing into a wall - or into your own body - costs you the sentence you were
     building. It happens in two beats. First the worm stops and the crash is held on screen
     for `crashDelayMs`, so the player can see what they hit and read the sentence still
     written along the body. Only then do the words fly off the body and scatter back onto
     the board. Scattering them the same instant the worm stopped was too fast to follow. */
  crash(reason) {
    this.worm.moving = false;
    this.worm.pendingDir = null;
    this.renderer.bump();
    const h = this.worm.head();
    this.renderer.burst('dust', h.x, h.y, 10, { speed: 60, life: 600, size: 5 });
    BW.Sound.bonk();
    this.flash = { kind: 'bad', life: 0.9 };

    this.mode = 'crashed';
    this.crashMs = this.cfg.crashDelayMs;
    this.refusal = null;
    if (this.hooks.onCrash) this.hooks.onCrash();

    const bump = reason === 'self' ? 'Oops, you bit your own tail!' : 'Bonk, that was the wall!';
    this.say(this.worm.carried.length
      ? bump + ' There goes your sentence...'
      : bump + ' Pick a new direction.', 'warn');
    this.notify();
  }

  /* The second beat of a crash: the sentence is wiped, the words the body was carrying
     drop off and are scattered back across the board, and play resumes with the worm
     standing still waiting for a direction. */
  scatterAfterCrash() {
    const lost = this.sentence.reset();
    this.worm.dropCarried();
    // back to the middle of the board, so nobody is handed a worm that is
    // already jammed against the wall it just hit
    this.worm.respawn(this.cfg.grid.cols, this.cfg.grid.rows);
    this.refill(lost);

    this.mode = 'playing';
    if (lost.length) this.say('The words are back on the board. Try again!', 'warn');
    else this.say('Back to the middle. Pick a direction.', 'warn');
    this.notify();
  }

  /* The worm only eats a word that fits where the sentence is up to - the right kind of
     word for the next spot in its structure - and a punctuation mark only once the
     sentence is whole. Anything else is refused: it stays on the board, and the player is
     told why. */
  eat(tile) {
    if (tile === this.refused) return;        // still crossing a word it was told about
    const no = BW.Checker.refuse(this.pack, this.sentence, tile.word, tile.pos);
    if (no) { this.refuse(tile, no); return; }

    this.board.remove(tile);
    this.refusal = null;
    if (tile.kind === 'punct') {
      this.complete(tile.word);
      return;
    }

    this.sentence.add(tile.word, tile.pos);
    if (this.hooks.onEat) this.hooks.onEat(BW.Checker.familyId(this.pack, tile.pos));
    this.worm.carry(tile.word, tile.pos);      // the word becomes part of the body
    this.worm.gulpAt = performance.now();
    BW.Sound.eat();
    const label = this.label(tile.pos);
    const color = this.renderer.posColor(this.pack, tile.pos);
    const h = this.worm.head();
    this.renderer.burst('crumb', h.x, h.y, 12, { color, speed: 70, life: 500, size: 6 });
    this.renderer.popup(label + '!', h.x, h.y, BW.WormArt.mix(color, 0, 0.35));
    this.say('"' + tile.word + '" - ' + (/^[AEIOU]/.test(label) ? 'an ' : 'a ') + label + '.', 'info');

    // The words could already be a whole sentence: ask the judge now, so its answer is
    // usually back before the worm reaches a punctuation mark.
    // (A word party's board has the class's own words, which the judge does not know.)
    if (this.cfg.judgeEarly && !this.pack.noJudge && this.sentence.canEnd()) {
      BW.Judge.ask(this.pack, this.sentence, undefined, this.stepId());
    }

    this.refill();
    this.notify();
  }

  /* A word that does not fit is not eaten. The worm slides over it, the tile shakes, and
     the reason goes up on the strip - right at the word, while the child still has it in
     mind. It costs no points, but it does end a streak: the streak counts sentences built
     without a word bounced. A class race passes on what was tried, and where, for the
     teacher's report. */
  refuse(tile, why) {
    if (this.hooks.onRefuse) {
      const last = this.sentence.tokens[this.sentence.tokens.length - 1];
      this.hooks.onRefuse({ kind: why.kind, tried: why.tried, needed: why.needed,
                            word: tile.word, after: last ? last.word : '' });
    }
    this.refused = tile;
    this.refusal = { word: tile.word, ...why };
    tile.refusedAt = performance.now();
    this.streak = 0;
    BW.Sound.hmm();
    const h = this.worm.head();
    this.renderer.popup(why.short, h.x, h.y, '#c0563f');
    this.notify();
  }

  /* Put a fresh set of words out. The board always carries a couple of words that would
     keep the sentence on track (while it is on track), and ending marks to finish with. */
  refill(returnWords) {
    this.board.disperse(this.pack, this.sentence, this.worm, this.cfg, returnWords, this.favor);
  }

  /* ---------- the check (Req 4, Req 6) ---------- */

  /* A punctuation mark was eaten, so the sentence is complete - every word in it fitted the
     structure on the way in. The worm stops while it is read out against the checklist, and
     while the judge, if there is one, has a look too. */
  complete(mark) {
    this.worm.moving = false;
    this.worm.pendingDir = null;
    const report = BW.Checker.check(this.pack, this.sentence, mark);

    BW.Sound.tick();
    this.mode = 'checking';
    this.checkMs = this.cfg.checkMs;
    this.pending = { report, mark, verdict: undefined };
    const id = ++this.checkId;
    // in Story mode the judge is also asked whether the sentence does its story step
    const asked = this.pack.noJudge ? Promise.resolve(null)
      : BW.Judge.ask(this.pack, this.sentence, this.cfg.judgeWaitMs, this.stepId());
    asked.then(verdict => {
      if (id === this.checkId && this.pending) this.pending.verdict = verdict;
    });
    this.report = { ...report, phase: 'checking' };
    if (this.hooks.onReport) this.hooks.onReport(this.report);
    this.notify();
  }

  /* The judge has answered, or there was none to ask: fold it in and finish the sentence. */
  settle() {
    const { report, mark, verdict } = this.pending;
    this.pending = null;
    this.finishSentence(BW.Checker.decide(report, verdict), mark, verdict);
    // the class race ran out while this one was being checked - it still counted
    if (this.over) this.stop();
  }

  finishSentence(report, mark, verdict) {
    const words = this.sentence.tokens.length;
    const tokens = this.sentence.tokens.slice();
    const shape = this.sentence.tokens.map(t => BW.Checker.familyId(this.pack, t.pos));
    this.sentence.end(mark);
    const text = this.sentence.text();

    // The judge turned it down (js/checker.js decide): it does not count. The words drop
    // back onto the board, so the child can build it again the better way.
    if (report.verdict !== 'correct') {
      if (this.hooks.onSentence) this.hooks.onSentence('wrong', text, { shape, mark });
      BW.Sound.hmm();
      this.streak = 0;
      const lost = this.sentence.reset();
      this.worm.dropCarried();
      this.sentence = BW.Grammar.newSentence(this.pack, BW.rng);
      this.refill(lost);
      this.show({ ...report, points: 0, bonus: 0, streak: 0, goal: null, story: false });
      return;
    }
    // Story mode: a sentence has to do its story step to go into the story ("Introduce a
    // character" needs a character). One that does not is a good sentence, but not for this
    // step: its words drop back onto the board and the same step comes up again.
    const step = this.checkStep(tokens, verdict);
    if (step && !step.met) {
      BW.Sound.hmm();
      const lost = this.sentence.reset();
      this.worm.dropCarried();
      this.sentence = BW.Grammar.newSentence(this.pack, BW.rng);
      this.refill(lost);
      const goal = this.currentGoal();
      this.show({ ...report, headline: 'Good sentence - but it does not ' + goal.label.toLowerCase() + ' yet.',
                  praise: '', tip: '', suggestion: '', offStep: true, points: 0, bonus: 0,
                  streak: this.streak, story: false,
                  goal: { label: goal.label, met: false, why: step.why, bonus: 0,
                          number: this.storySlots.length + 1, of: this.goals.length } });
      return;
    }
    if (this.hooks.onSentence) this.hooks.onSentence('correct', text, { shape, mark });

    // In a class race a sentence already on your list scores nothing, so writing the same
    // one over and over is no way up the board. The server keeps to the same rule.
    if (this.race && this.finished.some(f => BW.Game.sameSentence(f, text))) {
      BW.Sound.hmm();
      this.worm.dropCarried();
      this.sentence = BW.Grammar.newSentence(this.pack, BW.rng);
      this.refill();
      this.show({ ...report, points: 0, bonus: 0, streak: this.streak, repeat: true });
      return;
    }

    this.finished.push(text);
    const pts = this.cfg.points;
    this.streak++;
    const bonus = pts.streak * (Math.min(this.streak, pts.maxStreak) - 1);
    const points = pts.sentence + pts.word * words + bonus;
    this.score += points;
    this.flash = { kind: 'good', life: 1 };
    BW.Sound.sentence();

    // party time
    const { cols, rows } = this.cfg.grid;
    for (let k = 0; k < 4; k++) {
      this.renderer.burst('confetti', cols * (0.2 + 0.2 * k), rows * 0.55, 22, { speed: 150, life: 1600, size: 8 });
    }
    const h = this.worm.head();
    this.renderer.popup('+' + points, h.x, h.y, '#3f8f5f', true);
    if (this.hooks.onEarn) this.hooks.onEarn(points);

    // the finished sentence leaves the body, apart from one trophy square
    this.worm.dropCarried();
    this.worm.grow += this.cfg.trophyPerSentence;

    this.stepMs = Math.max(this.cfg.minStepMs * this.factor(), this.stepMs - this.cfg.speedUpPerSentence);
    const goal = this.storyGoal(tokens, text, step);
    this.sentence = BW.Grammar.newSentence(this.pack, BW.rng);
    this.refill();
    this.show({ ...report, points, bonus, streak: this.streak, goal, story: this.storyReady() });
  }

  /* Hold the checked sentence on screen until the player moves on. */
  show(report) {
    this.mode = 'checked';
    this.report = { ...report, phase: 'done' };
    if (this.hooks.onReport) this.hooks.onReport(this.report);
    this.notify();
  }

  /* Put the report away and set off again - in the direction pressed, or straight on. */
  carryOn(dir) {
    if (this.mode !== 'checked') return;
    this.report = null;
    if (this.hooks.onReport) this.hooks.onReport(null);
    this.acc = 0;
    this.worm.prev = null;      // start gliding from where the worm stopped
    if (dir) { this.worm.turn(dir[0], dir[1]); this.steered(); }
    // Story mode: the step this next sentence is for flashes up before the worm moves -
    // the next one after a sentence that counted, the same one again after one that did not
    if (this.stories && this.currentGoal()) {
      this.cueStep(this.cfg.storyCueMs);
      return;
    }
    this.mode = 'playing';
    if (!dir) this.worm.moving = true;
    this.notify();
  }

  /* ---------- stories (js/story.js) ---------- */

  /* A new story: a new idea (not the one just used), no character yet, back to the first
     objective. */
  startStory() {
    const others = this.starters.filter(s => s !== this.starter);
    this.starter = this.stories && others.length ? BW.rng.pick(others) : null;
    this.storySlots = [];       // { goal, text, met } - the story's sentences, in order
    this.hero = null;           // the character from the first sentence
    this.aimBoard();
  }

  /* Flash up the step the next sentence is for - "Step 2 of 5: Describe the setting" - while
     a short countdown runs, so it is read before the worm moves (js/main.js draws it). */
  cueStep(ms) {
    this.cue = this.stepCue();
    this.mode = 'countdown';
    this.countdownMs = ms;
    this.lastBeep = null;
    this.acc = 0;
    this.worm.prev = null;
    this.notify();
  }

  /* What the step card says: the objective the next sentence is for, and which step it is. */
  stepCue() {
    const goal = this.stories ? this.currentGoal() : null;
    return goal ? { goal, number: this.storySlots.length + 1, of: this.goals.length } : null;
  }

  /* The objective the next sentence is for, or null when the story is whole (or off). */
  currentGoal() {
    return this.goals[this.storySlots.length] || null;
  }

  /* While an objective is up, the idea's words for it - and the story's character - come
     out on the board more often (js/board.js). */
  aimBoard() {
    this.favor = new Set(BW.Story.wordsFor(this.starter, this.currentGoal(), this.hero));
  }

  /* The id of the story step the next sentence is for, for the judge - or undefined. */
  stepId() {
    const goal = this.stories ? this.currentGoal() : null;
    return goal ? goal.id : undefined;
  }

  /* Does a finished sentence do its story step? The game's own check comes first (a
     character needs a person or animal as the subject, a setting a place), then the judge's
     answer, when it gave one: it reads every step, including the ones words alone cannot
     settle (a problem, how it ends). With no judge, those are taken on trust.
     Returns { met, why } - or null when there is no story step. */
  checkStep(tokens, verdict) {
    const goal = this.stories ? this.currentGoal() : null;
    if (!goal) return null;
    const beat = this.starter && this.starter.beats ? this.starter.beats[goal.id] : null;
    const result = BW.Story.meets(this.pack, goal, tokens, beat);
    if (!result.met) return result;
    const judged = verdict && verdict.step;
    if (judged && judged.fits === false) {
      return { met: false, why: String(judged.feedback || '').trim() || goal.ask };
    }
    return result;
  }

  /* A sentence that did its story step goes into the story, and earns a little bonus
     (points.goal). The first person or animal the story meets becomes its character, which
     the board keeps bringing back. Returns what the check card says about it. */
  storyGoal(tokens, text, result) {
    const goal = this.currentGoal();
    if (!goal || !result) return null;
    this.storySlots.push({ goal, text, met: result.met });
    if (!this.hero) {
      const who = BW.Story.subjectOf(this.pack, tokens).find(t => t.pos === 'noun');
      if (who) this.hero = who.word;
    }
    const bonus = result.met ? (this.cfg.points.goal || 0) : 0;
    if (bonus) {
      this.score += bonus;
      if (this.hooks.onEarn) this.hooks.onEarn(bonus);
    }
    this.aimBoard();
    return { label: goal.label, met: result.met, why: result.why || '', bonus,
             number: this.storySlots.length, of: this.goals.length };
  }

  /* The sentences of the story so far, each with its objective. */
  storySentences() { return this.storySlots; }

  storyReady() {
    return this.stories && this.storySlots.length >= this.goals.length;
  }

  /* The player chose to make a story: the worm waits while the story screen is up. */
  storyTime() {
    if (this.mode !== 'checked' || !this.report || !this.report.story) return;
    this.report = null;
    if (this.hooks.onReport) this.hooks.onReport(null);
    this.mode = 'story';
    this.notify();
  }

  /* The story is done (points: its bonus) or was skipped (0). The next sentences start the
     next story, with a new idea. */
  nextStory(points) {
    this.startStory();
    this.refill();
    if (points > 0) {
      this.score += points;
      if (this.hooks.onEarn) this.hooks.onEarn(points);
    }
  }

  /* Back from the story screen: the next story's first step flashes up, then the worm goes. */
  storyDone(points) {
    if (this.mode !== 'story') return;
    this.nextStory(points);
    this.cueStep(this.cfg.startDelayMs);
  }

  /* "Keep playing" instead of a story: on to the next story's first step. */
  skipStory() {
    if (this.mode !== 'checked' || !this.report || !this.report.story) return;
    this.nextStory(0);
    this.report = null;
    if (this.hooks.onReport) this.hooks.onReport(null);
    this.cueStep(this.cfg.startDelayMs);
  }

  /* ---------- a class race (js/race.js) ---------- */

  /* Stand still on the board until the teacher presses Start. */
  hold() {
    this.mode = 'waiting';
    this.worm.moving = false;
    this.notify();
  }

  /* The teacher pressed Start: count down to the moment the whole class sets off together. */
  startIn(ms) {
    if (this.mode !== 'waiting') return;
    this.mode = 'countdown';
    this.countdownMs = ms;
    this.lastBeep = null;
    this.notify();
  }

  /* The class's time is up. A sentence already being checked still counts - its ending mark
     was eaten in time - so in that case the game stops once the check is done (settle). */
  timeUp() {
    if (this.over) return;
    this.over = true;
    if (this.mode !== 'checking') this.stop();
  }

  stop() {
    this.mode = 'over';
    this.worm.moving = false;
    this.worm.pendingDir = null;
    this.report = null;
    if (this.hooks.onReport) this.hooks.onReport(null);
    this.notify();
  }

  /* The same sentence, whatever the spacing or capitals. tools/classroom.py's same_sentence
     must agree. */
  static sameSentence(a, b) {
    const norm = t => String(t).trim().split(/\s+/).join(' ').toLowerCase();
    return norm(a) === norm(b);
  }

  label(pos) {
    const info = this.pack.pos[pos];
    const fam = info && this.pack.families && this.pack.families[info.family];
    return (fam && fam.label) || (info && info.label) || pos;
  }

  say(message, kind) {
    if (this.hooks.onMessage) this.hooks.onMessage(message, kind);
  }

  notify() {
    if (this.hooks.onChange) this.hooks.onChange(this);
  }
};
