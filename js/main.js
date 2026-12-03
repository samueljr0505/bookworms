/* Loads the word packs, starts the game, and keeps the panels on screen up to date. */
window.BW = window.BW || {};

(function () {
  const $ = id => document.getElementById(id);

  /* Load the topic the player picked on the home page - or, in a class race, the one the
     teacher picked. Each topic is a set of sentences written out by hand, so everything it
     can produce has been read by a person first. */
  async function loadPack(topicId, mode, judged) {
    // a download with no answer at all fails after a while, rather than leave "Loading..." up
    const get = file => BW.Class.within(fetch('data/' + file).then(r => {
      if (!r.ok) throw new Error(file + ': HTTP ' + r.status);
      return r.json();
    }), 20000, file);
    const index = await get('topics.json');
    const topic = BW.chooseTopic(index, topicId);
    const pack = await get(topic.file);
    // Real (it has to make sense) or Silly (it only has to sound right), from the home page.
    // With the AI judge on, Real mode's rules only guide, and the judge decides (forMode).
    return BW.Grammar.forMode(pack, mode || BW.chooseMode(), { judge: judged });
  }

  /* Players only ever see the family a part of speech belongs to. The fine-grained
     tags (transitive, baseVerb, subordinator...) are for the grammar engine; showing
     a 3rd grader seventeen of them is noise, not teaching. */
  function family(pack, pos) {
    const info = pack.pos[pos];
    return (info && pack.families && pack.families[info.family]) || null;
  }

  function posLabel(pack, pos) {
    if (pos === 'punctuation') return 'Ending mark';
    const fam = family(pack, pos);
    if (fam) return fam.label;
    return (pack.pos[pos] && pack.pos[pos].label) || pos;
  }

  function posColor(pack, pos) {
    if (pos === 'punctuation') return '#f5c26b';
    const fam = family(pack, pos);
    return (fam && fam.color) || (pack.pos[pos] && pack.pos[pos].color) || '#9aa7d7';
  }

  const article = w => (/^[AEIOU]/i.test(w) ? 'an' : 'a');

  /* One row per family, not one per part of speech - a short list a child can learn. */
  function renderLegend(pack) {
    const ul = $('legend');
    ul.innerHTML = '';
    const groups = pack.families || pack.pos;
    for (const id of Object.keys(groups)) {
      const info = groups[id];
      const li = document.createElement('li');
      li.innerHTML = `<i style="background:${info.color}"></i>
                      <b>${info.label}</b><span>${info.hint}</span>`;
      ul.appendChild(li);
    }
    const end = document.createElement('li');
    end.innerHTML = `<i style="background:${posColor(pack, 'punctuation')}"></i>
                     <b>End mark</b><span>finishes the sentence: . !</span>`;
    ul.appendChild(end);
  }

  /* What each building block of a sentence answers - shown in an empty block, and on hover. */
  const ASKS = {
    Subject: 'who or what?', Verb: 'what happens?', Object: 'who or what gets it?',
    Complement: 'what is it like?', Modifier: 'how? where?'
  };

  function chip(pack, text, pos, state) {
    const el = document.createElement('span');
    el.className = 'chip ' + state;
    if (pos) el.style.borderColor = posColor(pack, pos);
    if (pos && state === 'done') el.style.background = posColor(pack, pos);
    el.textContent = text;
    return el;
  }

  function renderHud(game) {
    const pack = game.pack;
    const s = game.sentence;
    const guide = s.guide();

    $('score').textContent = game.score;
    $('count').textContent = game.finished.length;
    $('streak').textContent = game.streak;
    $('streak-box').classList.toggle('hot', game.streak >= 2);

    // the shape being built: the recipe the player was handed, or the one their words
    // have turned into instead - any shape the topic knows is a fine sentence
    const name = guide && guide.pattern.name;
    $('building-label').textContent = !guide ? 'Your sentence'
      : guide.pattern === s.pattern ? 'Build ' + article(name) + ' ' + name
      : 'Now it is ' + article(name) + ' ' + name;

    // The sentence, block by block: Subject, Verb, then an Object, a Complement or a
    // Modifier, each holding its words. A block still to come shows the kinds of word it
    // is made of; the block the next word goes in shows every kind that would fit there.
    const wanted = s.wants();
    const nextBlock = new Map(wanted.map(m => [m, s.blockOfNext(m)]));
    // every kind of word that fits, each chip in its own colour: [Adjective] or [Noun]
    const kindChips = (row, ms) => {
      const seen = new Set();
      for (const m of ms) {
        const pos = m.pos || BW.Grammar.posOfWord(pack, m.word);
        const label = posLabel(pack, pos);
        if (seen.has(label)) continue;
        if (seen.size) row.append(Object.assign(document.createElement('span'), { className: 'or', textContent: 'or' }));
        seen.add(label);
        row.append(chip(pack, label, pos, 'next'));
      }
    };
    const segments = s.segments();
    const building = $('building');
    building.textContent = '';
    let nextFound = segments.some(seg => seg.state === 'next');
    for (const seg of segments) {
      const fits = wanted.filter(m => nextBlock.get(m) === seg.block);
      // with nothing left that must be added, an optional block the next word fits is next
      const state = seg.state === 'todo' && !nextFound && fits.length ? 'next' : seg.state;
      if (state === 'next') nextFound = true;
      const box = document.createElement('div');
      box.className = 'seg ' + state + (seg.optional ? ' optional' : '');
      box.title = seg.block + ': ' + ASKS[seg.block];
      const head = document.createElement('small');
      head.textContent = seg.block + (seg.optional ? ' (optional)' : '');
      const row = document.createElement('div');
      row.className = 'seg-words';
      let asked = false;     // the first slot to fill shows every kind that fits
      for (const slot of seg.slots) {
        if (slot.state === 'done') row.append(chip(pack, slot.word, slot.pos, 'done'));
        else if (slot.state === 'next' && fits.length) {
          if (!asked) kindChips(row, fits);
          asked = true;
        } else row.append(chip(pack, posLabel(pack, slot.pos), slot.pos, slot.state));
      }
      if (!seg.slots.length) {
        if (state === 'next') kindChips(row, fits);
        else row.append(chip(pack, ASKS[seg.block], null, 'todo ask'));
      }
      box.append(head, row);
      building.append(box);
    }
    // the ending mark is the last piece of every sentence
    const end = document.createElement('div');
    end.className = 'seg end ' + (s.canEnd() ? 'next' : 'todo');
    end.title = 'Punctuation ends the sentence';
    const endHead = document.createElement('small');
    endHead.textContent = 'End';
    const endRow = document.createElement('div');
    endRow.className = 'seg-words';
    endRow.append(chip(pack, s.endMarks().join(' '), 'punctuation', s.canEnd() ? 'next' : 'todo'));
    end.append(endHead, endRow);
    building.append(end);

    // what to hunt for next: grouped by kind, and a kind where only certain words fit says
    // so ("an Adjective that goes with tasted"), since not every Adjective will do
    const marks = '<b>' + s.endMarks().join('</b> or <b>') + '</b>';
    const kinds = new Map();
    for (const m of wanted) {
      const label = posLabel(pack, m.pos || BW.Grammar.posOfWord(pack, m.word));
      kinds.set(label, (kinds.get(label) !== false) && !!m.word);
    }
    const last = s.tokens.length ? s.tokens[s.tokens.length - 1].word : null;
    const parts = [...kinds].map(([label, onlySome]) => article(label) + ' <b>' + label + '</b>' +
      (onlySome && last ? ' that goes with "' + last + '"' : ''));
    if (s.canEnd()) parts.push('a punctuation mark (' + marks + ') to finish');
    $('next-up').innerHTML = 'Find ' + parts.join(' or ');

    // the word the worm just bumped into and would not eat, and why
    const no = $('refusal');
    no.hidden = !game.refusal;
    no.textContent = game.refusal ? game.refusal.reason : '';

    renderStoryIdea(game);
    renderFindBanner(game);

    $('btn-pause').innerHTML = (game.mode === 'paused' ? 'Resume' : 'Pause') + ' <kbd>P</kbd>';
    $('btn-speed').textContent = 'Speed: ' + BW.CONFIG.speeds[game.speed].label;

    const list = $('finished');
    if (game.finished.length === 0) {
      list.innerHTML = '<li class="empty">None yet - go get a word!</li>';
    } else {
      list.innerHTML = '';
      game.finished.slice().reverse().forEach(text => {
        const li = document.createElement('li');
        li.textContent = text;
        list.appendChild(li);
      });
    }
  }

  /* Story-building: the objective for this sentence above the board, with the words that
     would help in their colours, and in the sidebar the idea and every objective - done,
     now, or still to come. The HUD is drawn on every change, so each part is only drawn
     again when it has changed. */
  function renderStoryIdea(game) {
    $('story-idea').hidden = $('story-goal').hidden = !game.stories;
    if (!game.stories) return;
    const idea = game.starter;
    const goal = game.currentGoal();
    const done = game.storySentences().length;
    const key = (idea ? idea.id : '') + '/' + done + '/' + (game.hero || '');
    if ($('story-idea').dataset.key === key) return;
    $('story-idea').dataset.key = key;

    // a ready-made idea (js/config.js storyIdeas), or no name: the child names it at the end
    $('story-idea-title').textContent = idea ? idea.emoji + ' ' + idea.title : '📖 Your story';
    $('story-idea-text').textContent = idea ? idea.idea : 'Build it one sentence at a time.';
    const list = $('story-goals');
    list.textContent = '';
    const slots = game.storySentences();
    game.goals.forEach((g, i) => {
      const li = document.createElement('li');
      // ⭐: written, and its idea met; ✓: written; ←: the one being written now
      li.className = i < done ? (slots[i].met ? 'done met' : 'done') : i === done ? 'now' : 'todo';
      li.textContent = g.label;
      list.append(li);
    });

    $('story-goal-count').textContent = goal ? 'Sentence ' + (done + 1) + ' of ' + game.goals.length : '📖';
    $('story-goal-label').textContent = goal ? 'Idea: ' + goal.label : 'Your story is ready!';
    $('story-goal-ask').textContent = goal ? goal.ask : '';
    const words = $('story-goal-words');
    words.textContent = '';
    const help = goal ? BW.Story.wordsFor(idea, goal, game.hero) : [];
    if (help.length) words.append(Object.assign(document.createElement('small'), { textContent: 'Try:' }));
    for (const w of new Set(help)) words.append(chip(game.pack, w, BW.Grammar.posOfWord(game.pack, w), 'done'));
  }

  /* The Helper button's Banner, on the top edge of the board in place of the strip: "Find a
     [Noun] or [Adjective]", each kind a chip in its tile colour, and under it the sentence
     so far with a gap - or, when a word was just refused, why. It pulses each time it changes,
     and is only drawn again then. */
  function renderFindBanner(game) {
    const box = $('find-banner');
    box.hidden = game.helper !== 'banner';
    if (box.hidden) return;
    const look = game.lookFor();
    const no = game.refusal;
    const key = look.key + '|' + (no ? no.word + no.reason : '');
    if (box.dataset.key === key) return;
    box.dataset.key = key;

    const line = $('find-line');
    line.textContent = '';
    const kinds = look.kinds.slice(0, 3);
    line.append(kinds.length ? 'Find ' + article(kinds[0].label) : 'Finish with');
    const chips = kinds.map(k => [k.label, k.color]);
    if (look.marks.length) chips.push([look.marks.join(' '), posColor(game.pack, 'punctuation')]);
    chips.forEach(([text, color], i) => {
      if (i) line.append(Object.assign(document.createElement('span'), { className: 'or', textContent: 'or' }));
      const chipEl = document.createElement('b');
      chipEl.className = 'find-chip';
      chipEl.style.background = color;
      chipEl.textContent = text;
      line.append(chipEl);
    });
    const sub = $('find-sub');
    sub.textContent = no ? no.reason : look.sofar ? look.sofar + ' ___' : 'Start a sentence!';
    box.classList.toggle('refused', !!no);
    box.classList.remove('pulse');
    void box.offsetWidth;            // restart the animation
    box.classList.add('pulse');
  }

  /* ---------- the sentence check card ---------- */

  const CHEERS = ['Great sentence!', 'You did it!', 'Super sentence!', 'Nice work!'];
  const BY = {
    rules: 'Checked by the game\'s rules.',
    judge: 'Checked by the AI judge.',
    teacher: 'Checked by the game\'s rules and your teacher\'s answer key.'
  };
  const ICONS = { ok: '✓', bad: '✗', skip: '–', wait: '•' };

  /* Everything in the card is set with textContent - the judge's words come from an AI
     and are shown as plain text, never as HTML. */
  function renderReport(game, report) {
    const card = $('report');
    if (!report) { card.hidden = true; return; }
    const checking = report.phase === 'checking';
    card.hidden = false;
    card.className = 'report ' + (checking ? 'checking' : report.verdict);

    $('report-title').textContent = checking ? 'Checking your sentence...'
      : report.repeat ? 'Already on your list!'
      : report.verdict !== 'correct' ? 'Not quite - try again!'
      : CHEERS[game.finished.length % CHEERS.length];

    const line = $('report-sentence');
    line.textContent = '';
    report.words.forEach((w, i) => {
      if (i > 0 && w !== ',') line.append(' ');
      const span = document.createElement('span');
      span.textContent = w;
      line.append(span);
    });
    line.append(report.mark);

    const items = $('report-items');
    items.textContent = '';
    report.items.forEach((item, i) => {
      const state = checking ? 'wait' : item.ok === true ? 'ok' : item.ok === false ? 'bad' : 'skip';
      const li = document.createElement('li');
      li.className = state;
      li.style.setProperty('--i', i);
      const icon = document.createElement('i');
      icon.textContent = ICONS[state];
      const title = document.createElement('b');
      title.textContent = item.title;
      const note = document.createElement('span');
      // the headline says the main problem in full, so it is not repeated in the list
      note.textContent = checking || item.note === report.headline ? '' : item.note;
      li.append(icon, title, note);
      items.append(li);
    });

    const judging = BW.Judge.status().state === 'on';
    $('report-headline').textContent = checking ? (judging ? 'The judge is reading it...' : '')
                                                : report.headline;
    // the judge's tip, when it thinks the sentence could sound better
    const tip = $('report-tip');
    tip.hidden = checking || !report.tip;
    tip.textContent = !report.tip ? ''
      : report.judged ? '💡 ' + report.tip + ' ' + report.suggestion
      : '💡 ' + report.tip + (report.suggestion ? ' Try: ' + report.suggestion : '');

    const streak = $('report-streak');
    streak.hidden = checking || report.repeat || !(report.streak >= 2);
    if (!streak.hidden) {
      streak.textContent = '🔥 ' + report.streak + ' in a row! +' + report.bonus + ' streak bonus';
    }
    // story-building: did it meet its objective? If not, it stays up for the next sentence
    const goal = $('report-goal');
    goal.hidden = checking || !report.goal;
    if (report.goal) {
      goal.className = 'report-goal ' + (report.goal.met ? 'met' : 'missed');
      // every sentence goes into the story; the idea for it is a suggestion
      goal.textContent = report.goal.met
        ? '🎯 Story sentence ' + report.goal.number + ' of ' + report.goal.of + ' - ' + report.goal.label +
          ' ✓' + (report.goal.bonus ? ' +' + report.goal.bonus : '')
        : '📖 Sentence ' + report.goal.number + ' of ' + report.goal.of + ' is in your story!' +
          (report.goal.why ? ' (The idea was: ' + report.goal.label.toLowerCase() + '. ' + report.goal.why + ')' : '');
    }
    $('report-after').textContent = checking ? ''
      : report.repeat ? 'You made this one already, so it does not count again. Try a new sentence!'
      : report.verdict !== 'correct' ? 'It does not count yet - your words are back on the board. Build it again!'
      : '+' + report.points + ' points - it is on your list, and saved for the shop!';
    $('report-go').hidden = checking || !!report.story;
    $('report-story').hidden = checking || !report.story;
    $('report-by').textContent = checking ? '' : BY[report.by] || '';
  }

  function renderJudge(status) {
    const silly = BW.game && BW.game.pack.mode === 'silly';
    $('checker-status').textContent = (status.state === 'on'
      ? 'The rules guide you while you build, and an AI judge checks every finished sentence.'
      : 'Sentences are checked by the game\'s rules.' +
        (status.saved ? ' ' + status.saved + ' saved answers from the judge are used too.' : '')) +
      (silly ? ' Silly mode: a sentence only has to sound right, not make sense.' : '');
  }

  let messageTimer = null;
  function showMessage(text, kind) {
    const el = $('message');
    el.textContent = text;
    el.className = 'message show ' + (kind || '');
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { el.className = 'message'; }, 2600);
  }

  /* The worm picked on the home page, and the shop's list of things to save up for.
     If these fail the game still runs, with the default green worm and no goal. */
  async function loadWardrobe() {
    const get = file => fetch(file).then(r => {
      if (!r.ok) throw new Error(file + ': HTTP ' + r.status);
      return r.json();
    });
    let worm = BW.DEFAULT_WORM, items = [];
    try {
      const worms = await get('data/worms.json');
      worm = BW.chooseWorm(worms);
      items = BW.colorItems(worms);
      const shop = await get('data/shop.json');
      items = items.concat(shop.items);
    } catch (err) {
      console.warn('Could not load the worm closet:', err);
    }
    return { worm, items };
  }

  /* ---------- the points bank and the thing being saved up for ---------- */

  let shopItems = [];
  let goal = null;

  function renderBank(bump) {
    $('bank-points').textContent = BW.closet.bank.toLocaleString();
    if (bump) {
      const bank = $('bank');
      bank.classList.remove('bump');
      void bank.offsetWidth;            // restart the animation
      bank.classList.add('bump');
    }
    goal = BW.closet.nextGoal(shopItems.filter(i => i.price));
    const box = $('goal');
    box.hidden = !goal;
    if (!goal) return;
    const ready = BW.closet.bank >= goal.price;
    box.classList.toggle('ready', ready);
    $('goal-label').textContent = ready ? 'You can buy it now!' : 'Saving up for';
    $('goal-name').textContent = goal.name;
    $('goal-fill').style.width = Math.min(100, 100 * BW.closet.bank / goal.price) + '%';
    $('goal-left').textContent = ready ? 'Visit the shop when you are ready'
      : (goal.price - BW.closet.bank) + ' more points';
  }

  /* What the goal worm wears: everything it has on now, plus the thing being saved up for. */
  function goalSkin(base) {
    if (!goal) return base;
    if (goal.slot === 'color') return { ...base, body: goal.body, head: goal.head };
    return { ...base, [goal.slot]: goal.id };
  }

  function earned(points) {
    const before = goal && BW.closet.bank < goal.price ? goal : null;
    BW.closet.earn(points);
    setTimeout(() => BW.Sound.coin(), 450);
    renderBank(true);
    if (before && BW.closet.bank >= before.price) {
      setTimeout(() => showMessage('🎉 You have enough points for the ' + before.name +
                                   '! Visit the shop to get it.', 'good'), 300);
    }
  }

  /* Every word of a family (noun, determiner...) in the topic, in lower case. */
  function wordsOf(pack, family) {
    return new Set(Object.keys(pack.words)
      .filter(pos => BW.Checker.familyId(pack, pos) === family)
      .flatMap(pos => pack.words[pos].map(w => w.toLowerCase())));
  }

  /* The story objectives and ideas (data/stories.json). Without them the game still runs,
     just without stories. */
  async function loadStories() {
    try {
      return await fetch('data/stories.json').then(r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
    } catch (err) {
      console.warn('Could not load the stories:', err);
      return null;
    }
  }

  async function boot() {
    // game.html?class=BCDF is a class race (js/race.js), and game.html?party=BCDF a word
    // party's build (js/party-play.js): the teacher picked the topic
    const party = BW.PartyPlay.fromUrl();
    const race = party ? null : BW.Race.fromUrl();
    const live = party || race;
    const room = live && await live.connect();
    if (live && !room) return;            // sent off to join, or told what went wrong

    // Is the AI judge on? It decides how strict Real mode's rules need to be. Asking is a
    // quick question to this computer's own server; with no judge, it says so straight away.
    const judging = await BW.Judge.start();

    let pack;
    try {
      pack = await loadPack(room && room.topic, party ? 'silly' : room && room.mode, judging.state === 'on');
      // a word party plays on the words the class wrote (js/party.js)
      if (party) pack = BW.Party.packFor(pack, room.bank);
    } catch (err) {
      // in a class game the server is clearly running: "run ./serve.sh" is no help to a student
      if (live) return stuck(err);
      $('loading').hidden = true;
      $('error').hidden = false;
      $('error-detail').textContent = String(err);
      return;
    }

    const problems = BW.Grammar.checkPack(pack);
    if (problems.length) console.warn('Word pack problems:\n  ' + problems.join('\n  '));

    $('loading').hidden = true;
    $('game').hidden = false;
    renderLegend(pack);
    document.title = 'Bookworms - ' + pack.name;
    // what is being played, in a word or two: the topic, and Real or Silly
    $('now-playing').textContent = pack.party ? '🎉 Word party \u00b7 the class\'s own words'
      : pack.emoji + ' ' + pack.name + (pack.mode === 'silly' ? ' \u00b7 🤪 Silly' : ' \u00b7 🌍 Real');
    $('now-playing').hidden = false;

    const wardrobe = await loadWardrobe();
    shopItems = wardrobe.items;
    BW.CONFIG.worm = wardrobe.worm;
    BW.CONFIG.skin = BW.skinFor(wardrobe.worm);
    document.documentElement.style.setProperty('--worm-body', BW.CONFIG.worm.body);
    document.documentElement.style.setProperty('--worm-head', BW.CONFIG.worm.head);
    BW.WormArt.mount($('brand-worm'), () => BW.CONFIG.skin, { segments: 3 });
    BW.WormArt.mount($('goal-worm'), () => goalSkin(BW.CONFIG.skin), { segments: 3 });
    renderBank(false);

    renderJudge(judging);

    // stories are for playing on your own: a class race or a word party runs on one clock
    const stories = live ? null : await loadStories();

    let game = null;
    game = new BW.Game(pack, $('board'), {
      onChange: renderHud,
      onMessage: showMessage,
      onEarn: earned,
      onReport: report => renderReport(game, report),
      // a class race sends what happens to the teacher's report (js/race.js)
      onSentence: live ? (verdict, text, info) => live.report(verdict, text, info) : null,
      onRefuse: race ? info => race.noteRefusal(info) : null,
      onEat: race ? family => race.noteEat(family) : null,
      onSteer: race ? () => race.noteSteer() : null,
      onCrash: race ? () => race.noteCrash() : null
    }, { race: !!live, speed: BW.chooseSpeed(),
         goals: BW.Story.goalsFrom(stories),
         starters: BW.CONFIG.storyIdeas ? BW.Story.startersFor(stories, pack.id) : [] });

    game.attachInput(window);
    if (live) {
      // the class shares one clock: no pausing it, and no starting over
      $('btn-new').hidden = true;
      $('btn-pause').hidden = true;
      $('btn-speed').hidden = true;      // everyone races at the same speed
      live.attach(game);
    }

    $('btn-new').addEventListener('click', () => { game.newGame(); window.focus(); });
    $('btn-pause').addEventListener('click', () => {
      game.handleKey({ key: 'p', preventDefault() {} });
    });
    // the next speed up, round to the slowest again; remembered for next time
    $('btn-speed').addEventListener('click', () => {
      const next = BW.SPEEDS[(BW.SPEEDS.indexOf(game.speed) + 1) % BW.SPEEDS.length];
      game.setSpeed(next);
      BW.saveSpeed(next);
      $('btn-speed').blur();
    });
    // how "Find a Noun!" is shown: a small tag on the worm, a big banner in place of the
    // strip, or just the strip (js/config.js `helper`) - remembered for next time
    const HELPERS = { bubble: 'Bubble', banner: 'Banner', bar: 'Bar' };
    const setHelper = mode => {
      if (mode === 'popup') mode = 'banner';      // the pop-up became the banner
      game.helper = HELPERS[mode] ? mode : 'bubble';
      document.body.classList.toggle('helper-banner', game.helper === 'banner');
      $('btn-helper').textContent = 'Helper: ' + HELPERS[game.helper];
      game.notify();
    };
    let savedHelper = null;
    try { savedHelper = localStorage.getItem('bookworms.helper'); } catch (e) { /* no storage */ }
    setHelper(savedHelper || BW.CONFIG.helper);
    $('btn-helper').addEventListener('click', () => {
      const modes = Object.keys(HELPERS);
      setHelper(modes[(modes.indexOf(game.helper) + 1) % modes.length]);
      try { localStorage.setItem('bookworms.helper', game.helper); } catch (e) { /* not important */ }
      $('btn-helper').blur();
    });
    $('btn-hints').addEventListener('click', () => {
      game.showHints = !game.showHints;
      $('btn-hints').textContent = 'Hints: ' + (game.showHints ? 'on' : 'off');
    });
    $('report-go').addEventListener('click', () => { game.carryOn(null); $('report-go').blur(); });

    // A touchscreen has no arrow keys: the arrows under the board, or a swipe on the board,
    // steer - and a tap on the board carries on after a sentence is checked.
    const press = key => game.handleKey({ key, preventDefault() {} });
    $('pad').addEventListener('pointerdown', e => {
      const button = e.target.closest('[data-key]');
      if (!button) return;
      e.preventDefault();
      press(button.dataset.key);
    });
    let swipe = null;
    $('board').addEventListener('touchstart', e => {
      const t = e.changedTouches[0];
      swipe = { x: t.clientX, y: t.clientY };
    }, { passive: true });
    $('board').addEventListener('touchend', e => {
      if (!swipe) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
      swipe = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) {        // a tap, not a swipe
        if (game.mode === 'checked') game.carryOn(null);
        return;
      }
      press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft')
                                        : (dy > 0 ? 'ArrowDown' : 'ArrowUp'));
    });
    $('report-story-skip').addEventListener('click', () => { game.skipStory(); $('report-story-skip').blur(); });
    $('report-story-make').addEventListener('click', () => {
      if (!game.storyReady()) return;
      const starter = game.starter;
      game.storyTime();
      BW.StoryView.open({
        sentences: game.storySentences(),
        title: starter ? starter.title : '',
        pack,      // for building new sentences on the story screen, by the game's rules
        // the topic's nouns, for the tips ("a duck" when the duck is already in the story),
        // and its determiners, the one kind of word that can be swapped on the story screen
        nouns: wordsOf(pack, 'noun'),
        dets: wordsOf(pack, 'determiner'),
        starter,
        points: BW.CONFIG.points.story,
        onSave: story => {
          BW.storyBook.add({ ...story, topic: pack.name });
          game.storyDone(BW.CONFIG.points.story);
          showMessage('📚 Your story "' + story.title + '" is saved in My stories!', 'good');
          window.focus();
        },
        onSkip: () => { game.storyDone(0); window.focus(); }
      });
    });

    window.BW.game = game;   // handy for poking at in the browser console
    renderJudge(BW.Judge.status());
  }

  /* Starting up went wrong in a way nobody planned for - a browser too old for some of the
     code, a server that stopped answering. Say so, rather than leave "Loading word packs..."
     up for ever: the player can try again, and whoever looks at it can see what broke. */
  function stuck(err) {
    console.error('Bookworms could not start:', err);
    if ($('loading').hidden) return;      // the game is up: this is not a start-up problem
    $('loading').hidden = true;
    $('race-error').hidden = false;
    $('race-error-title').textContent = 'The game could not start';
    $('race-error-text').textContent = 'Press Try again. If it keeps happening, tell your teacher what it says here: ' +
      (err && err.message ? err.message : String(err));
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('race-retry').addEventListener('click', () => location.reload());
    boot().catch(stuck);
  });
})();
