/* Headless check of the rules. Run with:  node tools/test.js
   It plays thousands of random games the way the game does: the worm only eats a word that
   keeps the sentence on its structure, and a punctuation mark only once the sentence is
   whole (Req 4, Req 6). It makes sure that holds up - every word eaten keeps the sentence on
   a shape, every sentence finished is correct, and every word refused comes with a reason.
   No browser and no API key needed - the judge is played by a fake. */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
global.window = global;   // the game files expect a browser-style global
global.performance = { now: () => Date.now() };
for (const f of ['js/config.js', 'js/util.js', 'js/grammar.js', 'js/sense.js', 'js/checker.js', 'js/judge.js',
                 'js/worm.js', 'js/board.js', 'js/closet.js', 'js/worm-skin.js', 'js/board-art.js',
                 'js/classroom.js', 'js/party.js', 'js/story.js', 'js/game.js', 'js/report.js']) {
  eval(fs.readFileSync(path.join(root, f), 'utf8'));
}
const NS = global.window.BW;
let pack;   // the topic under test - every topic in data/topics.json is checked in turn

const measure = text => Math.max(1, Math.ceil((text.length * 8 + 18) / NS.CONFIG.grid.cell));

let failures = 0;
function check(cond, msg) { if (!cond) { failures++; console.error('  FAIL: ' + msg); } }

/* Independent re-check: walk the pattern's tree directly (not the game's state machine) and see
   whether the eaten words can line up with it from start to finish. */
function ends(node, tokens, i) {
  switch (node.t) {
    case 'pos':  return i < tokens.length && tokens[i].pos === node.pos ? [i + 1] : [];
    case 'word': return i < tokens.length && tokens[i].word === node.word ? [i + 1] : [];
    case 'seq': {
      let at = [i];
      for (const item of node.items) at = [...new Set(at.flatMap(j => ends(item, tokens, j)))];
      return at;
    }
    case 'alt': return [...new Set(node.opts.flatMap(o => ends(o, tokens, i)))];
    case 'opt': return [...new Set([i, ...ends(node.x, tokens, i)])];
    case 'star':
    case 'plus': {
      const out = new Set(node.t === 'star' ? [i] : []);
      let frontier = ends(node.x, tokens, i);
      while (frontier.length) {
        const next = [];
        for (const j of frontier) if (!out.has(j)) { out.add(j); next.push(...ends(node.x, tokens, j)); }
        frontier = next.filter(j => j > i);
      }
      return [...out];
    }
  }
  throw new Error('unknown node ' + node.t);
}

/* Does this sentence fit some shape in the pack, start to finish? */
function fitsSomeShape(tokens) {
  return pack.patterns.some(p =>
    ends(NS.Grammar.parse(NS.Grammar.shapeOf(p), pack.rules), tokens, 0).includes(tokens.length));
}
/* ...or could it still grow into one? (This one does lean on the game's own machine.) */
function startsSomeShape(tokens) {
  const s = NS.Grammar.newSentence(pack, NS.rng);
  for (const t of tokens) s.add(t.word, t.pos);
  return s.onTrack();
}

/* A sentence the rules passed must really follow a shape, and read properly. */
function validate(tokens, text, mark) {
  if (!fitsSomeShape(tokens)) {
    return 'words ' + tokens.map(t => t.word + '/' + t.pos).join(' ') + ' do not fit any pattern';
  }
  for (const tok of tokens) {
    if (!(pack.words[tok.pos] || []).includes(tok.word)) return '"' + tok.word + '" is not a ' + tok.pos;
  }
  const seen = new Set();
  const judge = NS.Grammar.newSentence(pack, NS.rng);
  for (const tok of tokens) {
    if (judge.isContent(tok.pos)) {
      if (seen.has(tok.word)) return 'a word was used twice: ' + text;
      seen.add(tok.word);
    }
  }
  if (!/^[A-Z]/.test(text)) return 'not capitalised: ' + text;
  if (!text.endsWith(mark)) return 'missing end punctuation: ' + text;
  if (/ ,/.test(text)) return 'space before a comma: ' + text;
  if (/,(?! )/.test(text)) return 'comma not followed by a space: ' + text;
  if (/\ba [aeiou]/i.test(text)) return '"a" before a vowel: ' + text;
  if (/\ban [^aeiou]/i.test(text)) return '"an" before a consonant: ' + text;
  return null;
}

/* --- test 4: a stopped worm can turn around, a moving one cannot --- */
const w1 = new NS.Worm(20, 20, 4);
w1.moving = true;
check(w1.turn(-1, 0) === false, 'a moving worm should not be able to reverse');
w1.moving = false;
const tailBefore = w1.cells[w1.cells.length - 1];
check(w1.turn(-1, 0) === true, 'a stopped worm should be able to turn around');
check(w1.head() === tailBefore, 'turning around should make the old tail the new head');

/* --- test 6: the body spells the sentence, and gives it all back on a crash --- */
console.log('Checking that the body spells the sentence...');
const w2 = new NS.Worm(30, 20, 4);
w2.carry('the', 'determiner');
w2.carry('happy', 'adjective');
check(w2.grow === 8, 'the worm should grow one square per letter, got ' + w2.grow);

// walk the worm forward until every letter has somewhere to sit
for (let i = 0; i < 20; i++) w2.step(w2.nextHead());
check(w2.cells.length === 4 + 8, 'worm should be starting length plus every letter');

/* Read the worm the way a person looks at the screen: top to bottom, then left to right. */
function spell(worm) {
  const labels = worm.bodyLabels();
  return worm.cells
    .map((c, i) => ({ c, label: labels[i] }))
    .filter(o => o.label)
    .sort((a, b) => (a.c.y - b.c.y) || (a.c.x - b.c.x))
    .map(o => o.label.char)
    .join('');
}

check(spell(w2) === 'thehappy', 'body should spell "thehappy" on screen, got "' + spell(w2) + '"');
check(w2.bodyLabels()[0] === undefined, 'the head square should stay blank');

const dropped = w2.dropCarried();
check(dropped.map(d => d.word).join(' ') === 'the happy', 'dropCarried should hand back the words');
check(w2.cells.length === 4, 'dropping the sentence should return the worm to its start length');
check(w2.carried.length === 0 && w2.bodyLabels().length === 0, 'the body should be blank again');

w2.carry('elephant', 'noun');
w2.shrink(999);
check(w2.cells.length === 4, 'worm should never shrink past its starting length');

/* --- test 6b: the sentence reads the right way round whichever way the worm points --- */
console.log('Checking the body reads correctly in all four directions...');
for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
  const w = new NS.Worm(40, 40, 4);
  w.dir = { x: dx, y: dy };
  w.cells = [0, 1, 2, 3].map(i => ({ x: 20 - dx * i, y: 20 - dy * i }));
  w.carry('cat', 'noun');
  w.carry('ran', 'verb');
  for (let i = 0; i < 12; i++) w.step(w.nextHead());

  const facing = 'dir (' + dx + ',' + dy + ')';
  check(w.cells.length === 4 + 6, facing + ': body should be start length plus six letters');
  check(spell(w) === 'catran', facing + ': body should read "catran", got "' + spell(w) + '"');
}

/* --- test 6c: every word reads forwards, around bends and through U-turns --- */
console.log('Checking the words on the body read forwards wherever the worm goes...');
{
  // the words of one word that sit in a straight line, read the way a person reads the screen
  const wordsOnScreen = worm => {
    const labels = worm.bodyLabels();
    const byWord = new Map();
    worm.cells.forEach((c, i) => {
      const l = labels[i];
      if (!l) return;
      if (!byWord.has(l.word)) byWord.set(l.word, []);
      byWord.get(l.word).push({ c, l });
    });
    return [...byWord].map(([word, ls]) => ({
      word,
      straight: ls.every(o => o.c.y === ls[0].c.y) || ls.every(o => o.c.x === ls[0].c.x),
      reads: ls.slice().sort((a, b) => (a.c.y - b.c.y) || (a.c.x - b.c.x)).map(o => o.l.char).join('')
    }));
  };

  // a U-turn: right along the top, down, and back left along the bottom
  const u = new NS.Worm(60, 40, 4);
  const path = [{ x: 10, y: 20 }];
  for (const [dx, dy, n] of [[1, 0, 8], [0, -1, 3], [-1, 0, 7]]) {
    for (let i = 0; i < n; i++) { const p = path[path.length - 1]; path.push({ x: p.x + dx, y: p.y + dy }); }
  }
  u.cells = path;
  u.dir = { x: -1, y: 0 };
  for (const w of ['The', 'hungry', 'cat', 'ran']) u.carry(w, 'noun');
  u.writing = 0;
  const top = wordsOnScreen(u).find(o => u.carried[o.word].word === 'ran');
  check(top && top.reads === 'ran', 'the word along the top of a U-turn reads "ran", got "' + (top && top.reads) + '"');

  // a long wander, eating as it goes: no word lying straight ever reads backwards, and a
  // long sentence never flickers between reading from the head and from the tail (a short
  // one whipped round a tight corner really does change direction that fast)
  const words = ['The', 'hungry', 'brown', 'cat', 'quickly', 'ran', 'into', 'the', 'big', 'barn'];
  const w = new NS.Worm(400, 400, 4);
  w.cells = w.cells.map(c => ({ x: c.x + 200, y: c.y + 200 }));
  let backwards = 0, lastFlip = -99, flicker = 0, was = null, eaten = 0;
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let stepNo = 0; stepNo < 3000; stepNo++) {
    if (stepNo % 9 === 0 && eaten < words.length) w.carry(words[eaten++], 'noun');
    if (eaten === words.length && stepNo % 300 === 0) { w.dropCarried(); eaten = 0; }
    if (NS.rng.int(4) === 0) { const d = NS.rng.pick(dirs); w.turn(d[0], d[1]); }
    w.moving = true;
    w.step(w.nextHead());
    for (const o of wordsOnScreen(w)) {
      const word = w.carried[o.word].word;
      if (o.straight && o.reads.length > 1 && !word.startsWith(o.reads) && !word.endsWith(o.reads)) backwards++;
    }
    if (was !== null && w.headFirst !== was) {
      if (stepNo - lastFlip <= 2 && w.carriedLength() - w.writing >= 8) flicker++;
      lastFlip = stepNo;
    }
    was = w.headFirst;
  }
  check(backwards === 0, 'no straight word should ever read backwards, saw ' + backwards);
  check(flicker === 0, 'the sentence should not flip ends back and forth, saw ' + flicker + ' flickers');

  // a new word is written in one letter per step as the body grows, not all at once
  const g = new NS.Worm(40, 40, 4);
  g.carry('cat', 'noun');
  const counts = [];
  for (let i = 0; i < 4; i++) { counts.push(g.bodyLabels().filter(Boolean).length); g.step(g.nextHead()); }
  check(counts.join(',') === '0,1,2,3', 'a new word should be written in a letter a step, got ' + counts.join(','));
}

/* --- test 7: biting your own body is a crash, the tail square is not --- */
const w3 = new NS.Worm(30, 20, 5);
const neck = w3.cells[1];
check(w3.hitsSelf(neck.x, neck.y) === true, 'running into the neck should count as a crash');
const tail = w3.cells[w3.cells.length - 1];
check(w3.hitsSelf(tail.x, tail.y) === false, 'the tail square moves away, so it is safe');

/* Build a sentence from tile words - free building, exactly as the game does it - then
   check it the way eating a punctuation mark does. */
function sentenceOf(words, onPack) {
  const p = onPack || pack;
  const s = NS.Grammar.newSentence(p, NS.rng);
  for (const w of words) s.add(w, w === ',' ? 'comma' : NS.Grammar.posOfWord(p, w));
  return s;
}
function checkOf(words, mark, onPack) {
  return NS.Checker.check(onPack || pack, sentenceOf(words, onPack), mark || '.');
}
const itemOf = (report, id) => report.items.find(i => i.id === id);
const failed = report => report.items.filter(i => i.ok === false).map(i => i.id).sort().join(',');

/* What the checker must say about real sentences from each topic: the verdict, which
   checklist lines fail, and a piece of the reason the child is given. */
const CASES = {
  animals: [
    ['The big dog ran quickly', 'correct', ''],
    ['My cat hid', 'correct', ''],
    ['A fluffy rabbit was sleepy', 'correct', ''],
    ['The dog quickly ran into the barn', 'correct', ''],          // an Adverb before the Verb is fine
    ['The dog chased the ball across the field', 'correct', ''],    // subject, object, place
    ['The puppy brought the dog a stick', 'correct', ''],           // two objects
    ['The puppy brought a stick to the cat', 'correct', ''],
    ['The big dog', 'unfinished', 'verb', 'What happens? Add a Verb'],
    ['The', 'unfinished', 'subject,verb', '"The" what? Add a Noun'],
    ['The dog was', 'unfinished', '', 'What is the dog like? Add an Adjective'],
    ['The dog chased', 'unfinished', '', 'It needs an object: chased what?'],
    ['The dog ran into', 'unfinished', '', '"into" where?'],
    ['The dog cat ran', 'wrong', 'order', '"dog cat" is two Nouns in a row'],
    ['dog ran', 'wrong', 'capital,order', 'starts with a Determiner'],
    ['the dog ran', 'wrong', 'capital', 'use "The"'],
    ['The dog chased The cat', 'wrong', 'capital', 'needs a small letter: "the"'],
    ['The dog big', 'wrong', 'order,verb', 'It needs a verb'],
    ['The big fluffy dog ran', 'wrong', 'order', 'has room for one'],
    ['The dog ran quickly slowly', 'wrong', 'order,sense', 'was already a whole sentence'],
    ['The dog ran the barn', 'wrong', 'order', 'needs a Preposition to say where'],
    ['The dog chased quickly', 'wrong', 'order', 'needs an object first'],
    ['The happy dog was happy', 'wrong', 'sense', '"happy" is used twice'],
    ['The quick fox ran slowly', 'wrong', 'sense', '"quick" and "slowly" do not go together'],
    ['The big mouse was small', 'wrong', 'sense', 'cannot be big and small at once'],
    // Real mode: sentences that sound right but could not happen (js/sense.js)
    ['The mouse carried the horse', 'wrong', 'sense', 'a horse is too big for a mouse to carry'],
    ['The cat carried the kitten', 'correct', ''],
    ['The horse hid in the nest', 'wrong', 'sense', 'too big to fit in a nest'],
    ['The horse hid under the tree', 'correct', ''],
    ['The duck chewed the bone', 'wrong', 'sense', 'cannot chew'],
    ['The cat was a dog', 'wrong', 'sense', 'a cat cannot be a dog'],
    ['The dog found the bone in the hole', 'correct', ''],
    ['The dog dropped the ball into the hole', 'correct', ''],
    ['The quickly', 'wrong', 'order,subject,verb', 'It needs a subject'],
    // on topic: no pronouns, "the" or "a" before a place, and only the pairs that fit
    ['She ran', 'wrong', 'order,subject', 'starts with a Determiner'],
    ['The dog ran into my barn', 'wrong', 'order,sense', '"into" goes with "the" or "a", not "my"'],
    ['The cat jumped to the barn', 'wrong', 'sense', 'after "jumped", use "into" or "over"'],
    ['The cat hid behind the field', 'wrong', 'sense', 'try "the barn" or "the tree"'],
    ['The horse sat slowly', 'wrong', 'sense', '"sat" goes with "quietly"'],
    ['My fox ran', 'wrong', 'sense', 'say "the fox" or "a fox"'],
    ['The toy was small in the hole', 'wrong', 'order', 'already a whole sentence'],
    ['The dog chewed the bone in the nest', 'wrong', 'sense', 'too big to fit in a nest'],
    ['The dog buried the bone in the hole', 'correct', '']
  ],
  school: [
    ['The kind teacher smiled', 'correct', ''],
    ['A old student was busy', 'correct', ''],     // shown as "An old student"
    ['The teacher read the book in the library', 'correct', ''],
    ['The girl handed the boy a red pencil', 'correct', ''],
    ['The teacher smiled happily quietly', 'wrong', 'order', 'was already a whole sentence'],
    ['The teacher was', 'unfinished', '', 'What is the teacher like?'],
    ['The small reader was tall', 'wrong', 'sense', '"small" and "tall" do not go together'],
    ['The student waited quickly', 'wrong', 'sense', 'waiting is not something you can hurry'],
    ['The old boy smiled', 'wrong', 'sense', 'a boy is young'],
    ['The girl read the pencil', 'wrong', 'sense', 'you cannot read it'],
    ['The boy was a teacher', 'wrong', 'sense', 'a boy cannot be a teacher'],
    ['The girl was a reader', 'correct', ''],
    ['The tall pencil was red', 'wrong', 'sense', 'tall describes a person']
  ],
  food: [
    ['The apple tastes sweet', 'correct', ''],
    ['The rice looks sticky', 'correct', ''],
    ['A pie was big', 'correct', ''],
    ['The chef baked a warm pie in the kitchen', 'correct', ''],
    ['The soup tastes', 'unfinished', '', 'What is the soup like? Add an Adjective'],
    ['The soup sticky', 'wrong', 'order,verb', 'It needs a verb'],
    // the right kind of word, but not one that fits: a size is not a taste
    ['The cookie tasted big', 'wrong', 'order', '"big" does not go with "tasted". Adjectives that do: "sweet"'],
    ['The bread smelled soft', 'wrong', 'order', 'not "soft"'],
    ['The rice was big', 'wrong', 'order', '"big" does not go with "was"'],
    // rice is not something you count
    ['A rice was soft', 'wrong', 'order', '"rice" is not something you can count'],
    ['A warm bread tasted fresh', 'wrong', 'order', '"bread" is not something you can count'],
    ['The chef baked the soup', 'wrong', 'sense', 'soup is cooked, not baked'],
    ['The chef baked the sandwich', 'wrong', 'sense', 'you bake cookies'],
    ['The farmer made a carrot', 'wrong', 'sense', 'nobody makes them'],
    ['The pizza tastes sweet', 'wrong', 'sense', 'not sweet'],
    ['The mom was a chef', 'correct', '']
  ],
  fantasy: [
    ['The brave knight found the golden sword in the old cave', 'correct', ''],
    ['The princess gave the wise wizard a magic wand', 'correct', ''],
    ['The dragon quickly flew over the old castle', 'correct', ''],
    ['The elf was a brave knight', 'correct', ''],
    ['The wizard was in the tower', 'correct', ''],
    ['The knight walked the cave', 'wrong', 'order', '"walked" needs a Preposition'],
    ['The elf slept bravely', 'wrong', 'sense', 'sleeping takes no bravery'],
    ['the knight found the map', 'wrong', 'capital', 'use "The"'],
    ['The troll hid under the river', 'wrong', 'sense', 'you swim in a river'],
    ['The knight flew over the castle', 'wrong', 'sense', 'only a dragon has wings'],
    ['The unicorn held the sword', 'wrong', 'sense', 'no hands'],
    ['The elf carried the giant', 'wrong', 'sense', 'a giant is too big for an elf to carry'],
    ['The giant hid in the tower', 'wrong', 'sense', 'too big to fit in a tower'],
    ['The tiny giant slept', 'wrong', 'sense', 'never tiny'],
    ['The dragon carried the princess', 'correct', '']
  ],
  sports: [
    ['The goalie kicked the ball into the net', 'correct', ''],
    ['The coach passed the ball to the runner', 'correct', ''],
    ['The proud runner held the shiny trophy', 'correct', ''],
    ['The coach kicked the trophy', 'wrong', 'order', '"kicked" goes with "ball", not "trophy"'],
    ['The swimmer swam into the gym', 'wrong', 'sense', 'you cannot swim in a gym'],
    ['The goalie waited near the net', 'correct', ''],
    ['The goalie waited in the net', 'wrong', 'sense', 'try "the gym", "the pool" or "the stadium"'],
    ['The coach threw the runner a trophy', 'wrong', 'sense', 'you throw a ball']
  ]
};

/* Silly mode: anything that sounds right is right - only the grammar is checked. */
const SILLY_CASES = {
  animals: [
    ['The mouse carried the horse', 'correct', ''],
    ['The carrot chased the barn', 'correct', ''],
    ['The cat was a dog', 'correct', ''],
    ['The dog cat ran', 'wrong', 'order', '"dog cat" is two Nouns in a row'],
    ['the dog ran', 'wrong', 'capital', 'use "The"'],
    // Silly mode keeps the pronouns
    ['She chased the ball across the field', 'correct', ''],
    ['They were hungry', 'correct', ''],
    ['He was a dog', 'correct', ''],
    ['They was hungry', 'wrong', 'order', '"They" goes with "were", not "was"'],
    ['him found the map', 'wrong', 'capital,order', 'starts with an Adverb, a Pronoun or a Determiner'],
    // the room the judge gives: when, "with", "but", "very", an Adverb before a where-phrase
    ['Yesterday the dog ran', 'correct', ''],
    ['The cat played with the ball again', 'correct', ''],
    ['The dog ran but the cat slept', 'correct', ''],
    ['The puppy was very sleepy and happy', 'correct', ''],
    ['The dog ran quickly into the barn', 'correct', ''],
    ['Then I hid under the tree tonight', 'correct', ''],
    ['I watched me', 'wrong', 'sense', 'myself'],
    ['The happy dog was happy', 'wrong', 'sense', '"happy" is used twice']
  ],
  food: [
    ['The cookie tasted big', 'correct', ''],
    ['The pizza tastes sweet', 'correct', ''],
    ['A rice was soft', 'wrong', 'order', 'not something you can count'],
    ['The soup ate the chef', 'correct', '']
  ],
  fantasy: [
    ['The knight flew over the castle', 'correct', ''],
    ['The tiny giant slept', 'correct', ''],
    ['The castle gave the dragon a sword', 'correct', '']
  ],
  sports: [
    ['The coach kicked the trophy', 'correct', ''],
    ['The whistle swam into the gym', 'correct', '']
  ]
};

/* Why a word is refused, in sentences being built: the words so far, the word bumped into,
   and a piece of the reason the child is given - or null when the worm should eat it. */
const REFUSALS = {
  animals: [
    ['', 'dog', '"dog" is a Noun. A sentence here starts with a Determiner'],
    ['', 'the', 'look for "The"'],
    ['', '.', 'Eat some words first'],
    ['The', 'ran', '"ran" is a Verb. After "The", the sentence needs'],
    ['The', 'big', null],
    ['The dog', 'big', 'An Adjective goes before the Noun it describes'],
    ['The dog', '.', 'What happens? Add a Verb'],
    ['The dog chased', 'The', 'look for "the"'],
    ['The dog chased', 'cat', 'It needs a Determiner in front of it first, like "the cat"'],
    ['The dog chased', 'quickly', '"chased" needs an object first'],
    ['The dog ran', 'the', 'needs a Preposition to say where, like "ran into the'],
    ['The dog ran', 'cat', 'like "ran into the barn"'],
    ['The dog ran quickly', 'slowly', 'is already a whole sentence'],
    ['The dog ran', '.', null],
    ['The happy dog was', 'happy', '"happy" is already in your sentence'],
    ['The small dog was', 'big', '"small" and "big" do not go together'],
    ['The dog jumped', 'to', 'after "jumped", use "into" or "over"'],
    ['The dog ran into', 'my', '"into" goes with "the" or "a", not "my"'],
    ['My', 'fox', 'say "the fox" or "a fox"'],
    ['The horse sat', 'slowly', '"sat" goes with "quietly"'],
    ['The dog ran into', '.', '"into" where?'],
    ['The mouse carried the', 'horse', 'a horse is too big for a mouse to carry'],
    ['The cat carried the', 'kitten', null],
    ['A', 'in', 'After "A", the sentence needs']
  ],
  food: [
    ['The cookie tasted', 'big', '"big" does not go with "tasted"'],
    ['The cookie tasted', 'girl', 'an Adjective ("sweet", "fresh", "warm" or "cold")'],
    ['The chef baked the', 'soup', 'soup is cooked, not baked'],
    ['The chef ate', 'rice', 'like "the rice" or "my rice"']
  ],
  school: [
    ['The teacher read the', 'busy', '"busy" does not go with "read"'],
    ['The girl was', 'paper', '"paper" is a Noun. After "The girl was", the sentence needs']
  ]
};
const SILLY_REFUSALS = {
  animals: [
    ['The mouse carried the', 'horse', null],
    ['The dog', 'big', 'An Adjective goes before the Noun it describes'],
    ['I watched', 'me', '"I" and "me" do not go together'],
    ['They', 'was', '"They" goes with "were"'],
    ['They were', '.', 'What were they like?']
  ]
};

const REFUSAL_KINDS = ['order', 'capital', 'repeat', 'clash', 'sense', 'deadend', 'empty', 'unfinished', 'mark'];

/* What the class report is told about a refused word: [words before, word, kind, tried, needed]. */
const REFUSAL_REPORTS = [
  ['The', 'ran', 'order', 'verb', ['noun', 'adjective']],
  ['', 'dog', 'order', 'noun', ['determiner']],
  ['The dog ran', 'the', 'order', 'determiner', ['adverb', 'preposition', 'end']],
  ['', 'the', 'capital', 'determiner', []],
  ['The dog chased', 'The', 'capital', 'determiner', []],
  ['The happy dog was', 'happy', 'repeat', 'adjective', []],
  ['The small dog was', 'big', 'clash', 'adjective', []],
  ['The mouse carried the', 'horse', 'sense', 'noun', []],
  ['', '.', 'empty', 'end', []],
  ['The dog', '.', 'unfinished', 'end', []],
  ['The dog ran', '?', 'mark', 'end', []]
];

function checkRefusalReports() {
  console.log('\n=== What a refused word tells the class report ===');
  const was = pack;
  pack = loadTopic('animals');
  for (const [before, word, kind, tried, needed] of REFUSAL_REPORTS) {
    const s = sentenceOf(before ? before.split(' ') : []);
    const no = NS.Checker.refuse(pack, s, word, /^[.!?]$/.test(word) ? 'punctuation' : NS.Grammar.posOfWord(pack, word));
    const name = '"' + before + '" + "' + word + '"';
    check(no && no.kind === kind && no.tried === tried && JSON.stringify(no.needed) === JSON.stringify(needed),
          name + ' should be ' + JSON.stringify([kind, tried, needed]) + ', got ' +
          JSON.stringify(no && [no.kind, no.tried, no.needed]));
  }
  check(NS.Checker.familyId(pack, 'place') === 'noun' && NS.Checker.familyId(pack, 'motionPrep') === 'preposition',
        'a part of speech is counted under its family');
  pack = was;
}

function checkRefusals() {
  for (const [before, word, says] of (pack.mode === 'silly' ? SILLY_REFUSALS : REFUSALS)[pack.id] || []) {
    const s = sentenceOf(before ? before.split(' ') : []);
    const name = '[' + pack.id + '] "' + before + '" + "' + word + '"';
    check(s.onTrack() && s.tokens.every((t, i) => sentenceOf(before.split(' ').slice(0, i)).fits(t.word, t.pos)),
          name + ': the words before it should all have been eaten');
    const pos = /^[.!?]$/.test(word) ? 'punctuation' : NS.Grammar.posOfWord(pack, word);
    const no = NS.Checker.refuse(pack, s, word, pos);
    if (says === null) { check(!no, name + ' should be eaten, but: ' + (no && no.reason)); continue; }
    check(!!no, name + ' should be refused');
    if (no) check(no.reason.includes(says), name + ' should say "' + says + '", said "' + no.reason + '"');
  }
}

function checkTopicCases() {
  for (const [words, verdict, fails, says] of (pack.mode === 'silly' ? SILLY_CASES : CASES)[pack.id] || []) {
    const r = checkOf(words.split(' '));
    const name = '[' + pack.id + '] "' + words + '"';
    check(r.verdict === verdict, name + ' should be ' + verdict + ', got ' + r.verdict + ' (' + r.headline + ')');
    if (verdict !== 'unfinished') check(failed(r) === fails, name + ' should fail [' + fails + '], failed [' + failed(r) + ']');
    if (verdict === 'unfinished' && fails) {
      for (const id of fails.split(',')) check(itemOf(r, id).ok === false, name + ' should be missing ' + id);
    }
    if (says) check(r.headline.includes(says), name + ' should say "' + says + '", said "' + r.headline + '"');
    check(r.headline.length > 0, name + ' needs a headline');
    for (const item of r.items) {
      check(item.ok === null || item.note.length > 0, name + ': line "' + item.id + '" needs a note');
    }
  }
}

function checkThisPack() {
  /* --- test 0: the pack itself is sound --- */
  console.log('Checking the word pack...');
  for (const p of NS.Grammar.checkPack(pack)) check(false, 'pack: ' + p);

  console.log('Checking sentences the checker must get right...');
  checkTopicCases();

  /* --- test 1: play well - eat only words that keep the sentence on track --- */
  let deadEnds = 0;
  console.log('Playing 2000 sentences with good picks...');
  const samples = [];
  const seenPatterns = new Set();
  for (let n = 0; n < 2000; n++) {
    const worm = new NS.Worm(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, 4);
    const board = new NS.Board(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, measure);
    const sentence = NS.Grammar.newSentence(pack, NS.rng);
    let guard = 0;

    while (!sentence.isComplete() && guard++ < 80) {
      board.disperse(pack, sentence, worm, NS.CONFIG);
      const legal = board.tiles.filter(t =>
        t.kind === 'punct' ? sentence.canEnd() && sentence.endMarks().includes(t.word)
                           : sentence.fits(t.word, t.pos));
      if (!legal.length) { deadEnds++; break; }
      const pick = NS.rng.pick(legal);
      if (pick.kind === 'punct') {
        const r = NS.Checker.check(pack, sentence, pick.word);
        check(r.verdict === 'correct', 'a sentence built from good picks was marked ' + r.verdict + ': ' +
              r.text + ' (' + r.headline + ')');
        sentence.end(pick.word);
      } else {
        sentence.add(pick.word, pick.pos);
      }
    }

    if (sentence.isComplete()) {
      const err = validate(sentence.tokens, sentence.text(), sentence.punctuation);
      check(!err, err + '  ->  ' + sentence.text());
      const shape = sentence.complete()[0].pattern;
      if (!seenPatterns.has(shape.id)) { seenPatterns.add(shape.id); samples.push(sentence.text()); }
    }
  }
  for (const p of pack.patterns) check(seenPatterns.has(p.id), 'pattern "' + p.id + '" never finished a sentence');
  // The board always carries words that keep a sentence on track, so good play never strands.
  check(deadEnds === 0, 'good play should never run out of moves, got ' + deadEnds + ' dead ends');

  /* --- test 2: mash buttons - drive into whatever is on the board. The worm only eats what
         fits; everything else is refused with a reason, and the sentence is left as it was --- */
  console.log('Playing 2000 sentences with random (often wrong) picks...');
  const refused = { word: 0, mark: 0 };
  let ended = 0;
  for (let n = 0; n < 2000; n++) {
    const worm = new NS.Worm(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, 4);
    const board = new NS.Board(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, measure);
    const sentence = NS.Grammar.newSentence(pack, NS.rng);

    for (let k = 0; k < 60 && !sentence.isComplete(); k++) {
      board.disperse(pack, sentence, worm, NS.CONFIG);
      const pick = NS.rng.pick(board.tiles);
      const before = sentence.text();
      const no = NS.Checker.refuse(pack, sentence, pick.word, pick.pos);
      if (no) {
        refused[pick.kind === 'punct' ? 'mark' : 'word']++;
        const name = '"' + before + '" + "' + pick.word + '"';
        check(no.short && no.reason, 'a refused word needs a reason: ' + name);
        check(!/does not fit\. The sentence needed/.test(no.reason), 'a refusal should say what to find instead: ' + name);
        check(sentence.text() === before, 'a refused word must leave the sentence as it was: ' + name);
        if (pick.kind === 'word') check(!sentence.fits(pick.word, pick.pos), 'a word that fits was refused: ' + name);
        // ...and says what went wrong in a form the class report can count
        check(REFUSAL_KINDS.includes(no.kind) && typeof no.tried === 'string' && Array.isArray(no.needed),
              'a refusal needs a kind, what was tried and what was needed: ' + name + ' ' + JSON.stringify(no));
        if (no.kind === 'order') check(no.needed.length > 0 && no.needed.every(f => typeof f === 'string'),
                                       'a wrong kind of word says which kinds would have fitted: ' + name);
        continue;
      }
      if (pick.kind === 'punct') {
        // a mark is only eaten once the sentence is whole, and then the sentence is right
        const r = NS.Checker.check(pack, sentence, pick.word);
        check(r.verdict === 'correct', 'a sentence the worm finished was marked ' + r.verdict + ': ' +
              r.text + ' (' + r.headline + ')');
        const err = validate(sentence.tokens, r.text, pick.word);
        check(!err, 'a bad sentence got past the structure: ' + err);
        sentence.end(pick.word);
        ended++;
      } else {
        sentence.add(pick.word, pick.pos);
        check(startsSomeShape(sentence.tokens), 'an eaten word took the sentence off its structure: ' + sentence.text());
      }
    }
  }
  check(refused.word > 0 && refused.mark > 0 && ended > 0,
        'random play should meet refused words, refused marks and finished sentences, got ' +
        JSON.stringify({ ...refused, ended }));

  /* --- test 2b: the reason a word is refused, for words a child is likely to try --- */
  console.log('Checking why words are refused...');
  checkRefusals();

  /* --- test 3: tiles never overlap each other or the worm --- */
  console.log('Checking tile placement...');
  for (let n = 0; n < 500; n++) {
    const worm = new NS.Worm(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, 4);
    const board = new NS.Board(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, measure);
    const sentence = NS.Grammar.newSentence(pack, NS.rng);
    board.disperse(pack, sentence, worm, NS.CONFIG);
    const seen = new Map();
    for (const t of board.tiles) {
      check(t.x >= 0 && t.y >= 0 && t.x + t.w <= NS.CONFIG.grid.cols && t.y < NS.CONFIG.grid.rows,
            'tile "' + t.word + '" fell off the board');
      for (let i = 0; i < t.w; i++) {
        const key = (t.x + i) + ',' + t.y;
        check(!seen.has(key), 'tiles "' + t.word + '" and "' + seen.get(key) + '" overlap');
        seen.set(key, t.word);
        check(!worm.occupies(t.x + i, t.y), 'tile "' + t.word + '" landed on the worm');
      }
    }
    // every square of a tile must select that tile (Req 2)
    for (const t of board.tiles) {
      for (let i = 0; i < t.w; i++) check(board.tileAt(t.x + i, t.y) === t, 'tileAt missed a square');
    }
  }

  /* --- test 5: a crash, or a wrong sentence, returns every eaten word to the board (Req 5) --- */
  console.log('Checking that lost words go back on the board...');
  for (let n = 0; n < 500; n++) {
    const worm = new NS.Worm(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, 4);
    const board = new NS.Board(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, measure);
    const sentence = NS.Grammar.newSentence(pack, NS.rng);

    // eat a few words
    const eaten = [];
    for (let k = 0; k < 3; k++) {
      board.disperse(pack, sentence, worm, NS.CONFIG);
      const words = board.tiles.filter(t => t.kind === 'word' && sentence.fits(t.word, t.pos));
      const pick = NS.rng.pick(words);
      sentence.add(pick.word, pick.pos);
      worm.carry(pick.word, pick.pos);
      eaten.push(pick.word);
    }

    const pattern = sentence.pattern;
    const lost = sentence.reset();
    const fromBody = worm.dropCarried();

    check(lost.length === eaten.length, 'reset should hand back every word that was eaten');
    check(fromBody.map(w => w.word).join(' ') === eaten.join(' '),
          'the body should be carrying exactly the words the sentence had');
    check(sentence.tokens.length === 0 && !sentence.canEnd() && sentence.onTrack(), 'reset should clear the sentence');
    check(sentence.pattern === pattern, 'reset should keep the same pattern to retry');

    board.disperse(pack, sentence, worm, NS.CONFIG, lost);
    const onBoard = board.tiles.map(t => t.word);
    for (const w of eaten) check(onBoard.includes(w), 'lost word "' + w + '" is not back on the board');
    const validOnBoard = board.tiles.filter(t => sentence.fits(t.word, t.pos));
    check(validOnBoard.length > 0, 'no word on the board can start the sentence again');
  }

  /* --- test 8: punctuation is always on the board, and suits the sentence once it is done --- */
  console.log('Checking that ending marks are always there to finish with...');
  for (let n = 0; n < 400; n++) {
    const worm = new NS.Worm(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, 4);
    const board = new NS.Board(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, measure);
    const sentence = NS.Grammar.newSentence(pack, NS.rng);
    check(sentence.end('.') === false, 'an empty sentence must not take an ending mark');

    let guard = 0;
    while (guard++ < 40) {
      board.disperse(pack, sentence, worm, NS.CONFIG);
      const marks = board.tiles.filter(t => t.kind === 'punct');
      check(marks.length > 0, 'there should always be an ending mark on the board');
      if (sentence.canEnd()) {
        check(marks.some(m => sentence.endMarks().includes(m.word)),
              'a mark that suits the sentence must be out once it can end');
        break;
      }
      const legal = board.tiles.filter(t => t.kind === 'word' && sentence.fits(t.word, t.pos));
      if (!legal.length) break;
      const pick = NS.rng.pick(legal);
      sentence.add(pick.word, pick.pos);
    }
  }

  console.log('\nSample sentences:');
  samples.forEach(s => console.log('  ' + s));
}

/* --- the judge's say: decide() adds a second reader's note to a finished sentence --- */
function checkDecide() {
  console.log('\n=== The judge\'s second opinion ===');
  const animals = loadTopic('animals');
  const food = loadTopic('food');
  const yes = { grammatical: true, makes_sense: true, feedback: 'Lovely describing!', suggestion: '', by: 'ai' };

  // no judge: the rules stand, and "Makes sense" is left for the child to read aloud
  let r = NS.Checker.decide(checkOf(['The', 'dog', 'ran'], '.', animals), null);
  check(r.verdict === 'correct' && r.by === 'rules', 'with no judge the rules should decide');
  check(itemOf(r, 'sense').ok === null, 'with no judge, "Makes sense" is not marked either way');

  // the judge agrees: it ticks "Makes sense" and its praise is the headline
  r = NS.Checker.decide(checkOf(['The', 'dog', 'ran'], '.', animals), yes);
  check(r.verdict === 'correct' && r.by === 'judge' && itemOf(r, 'sense').ok === true, 'judge agreeing should pass');
  check(r.headline === 'Lovely describing!' && !r.tip, 'a passing sentence should show the judge\'s praise');

  // the judge has the last word: a sentence it says makes no sense does not count, with its reason
  const quick = { grammatical: true, makes_sense: false, feedback: 'Quick and quickly say the same thing twice.',
                  suggestion: 'The hungry bird jumped quickly.', by: 'ai' };
  r = NS.Checker.decide(checkOf(['The', 'quick', 'bird', 'jumped', 'quickly'], '.', animals), quick);
  check(r.verdict === 'wrong' && r.judged, 'the judge saying it makes no sense makes it wrong, got ' + r.verdict);
  check(itemOf(r, 'sense').ok === false && r.headline === quick.feedback, 'its reason is the headline: ' + r.headline);
  check(r.suggestion === '' && !r.tip, 'and its own fix is not shown - only why it is wrong');
  r = NS.Checker.decide(checkOf(['A', 'pie', 'was', 'soft'], '.', food),
    { grammatical: false, makes_sense: true, feedback: 'Pretend that sounds odd.', suggestion: 'A pie was soft.', by: 'ai' });
  check(r.verdict === 'wrong' && itemOf(r, 'order').ok === false && r.headline === 'Pretend that sounds odd.',
        'the judge saying it does not sound right makes it wrong too');
  check(r.suggestion === '', 'no fix is shown when it does not sound right either');

  // judgeDecides: false - the judge only advises, and the structure's sentence counts
  NS.CONFIG.judgeDecides = false;
  r = NS.Checker.decide(checkOf(['The', 'quick', 'bird', 'jumped', 'quickly'], '.', animals), quick);
  check(r.verdict === 'correct' && r.tip === quick.feedback && itemOf(r, 'sense').ok === null,
        'with judgeDecides off, a judge\'s doubt is only a tip');
  NS.CONFIG.judgeDecides = true;

  // Silly mode does not have to make sense, so the judge saying so is no tip
  r = NS.Checker.decide(checkOf(['The', 'mouse', 'carried', 'the', 'horse'], '.', loadTopic('animals', 'silly')),
    { grammatical: true, makes_sense: false, feedback: 'A mouse cannot carry a horse.', suggestion: '', by: 'ai' });
  check(r.verdict === 'correct' && !r.tip && r.headline === 'That is a complete sentence!',
        'in Silly mode the judge\'s word on meaning is neither a tip nor praise');

  // an unkind sentence is wrong in every mode - Silly mode too - with the judge's gentle reason
  const unkind = { grammatical: true, makes_sense: false, appropriate: false, feedback: 'That is not a kind idea.', by: 'ai' };
  r = NS.Checker.decide(checkOf(['The', 'dog', 'ran'], '.', animals), unkind);
  check(r.verdict === 'wrong' && r.judged && itemOf(r, 'sense').ok === false, 'an unkind sentence is wrong in Real mode');
  r = NS.Checker.decide(checkOf(['The', 'mouse', 'carried', 'the', 'horse'], '.', loadTopic('animals', 'silly')),
    { grammatical: true, appropriate: false, feedback: 'That is not a kind idea.', by: 'ai' });
  check(r.verdict === 'wrong' && r.judged && r.headline === 'That is not a kind idea.' && !r.praise,
        'and in Silly mode, where only grammar is otherwise checked: ' + r.verdict + ' ' + r.headline);
  r = NS.Checker.decide(checkOf(['The', 'dog', 'ran'], '.', animals), { ...yes, appropriate: true });
  check(r.verdict === 'correct', 'a kind sentence still passes');

  // a teacher's ruling is credited to the teacher
  r = NS.Checker.decide(checkOf(['The', 'apple', 'tastes', 'sweet'], '.', food), { ...yes, by: 'teacher' });
  check(r.verdict === 'correct' && r.by === 'teacher', 'a teacher\'s answer should be credited to the teacher');

  // only finished, correct sentences are judged
  const half = checkOf(['The', 'big'], '.', animals);
  check(NS.Checker.decide(half, yes) === half, 'an unfinished sentence is not judged');
  const wrong = checkOf(['The', 'dog', 'cat', 'ran'], '.', animals);
  check(NS.Checker.decide(wrong, yes) === wrong, 'the judge does not rescue a sentence off the structure');
}

/* --- end marks, literal words and pack checks, on a small pack made for the purpose --- */
function checkSyntheticPack() {
  console.log('\n=== A made-up pack with questions ===');
  const fam = (label, role, color) => ({ label, hint: '', color, role });
  const q = {
    id: 'test', name: 'Test',
    families: { determiner: fam('Determiner', 'other'), noun: fam('Noun', 'naming'), verb: fam('Verb', 'action'),
                adjective: fam('Adjective', 'describing') },
    pos: { determiner: { family: 'determiner' }, noun: { family: 'noun' }, verb: { family: 'verb' },
           be: { family: 'verb' }, question: { family: 'determiner' }, adjective: { family: 'adjective' } },
    words: { determiner: ['The', 'the'], noun: ['cat', 'dog'], verb: ['ran'], be: ['Is'], question: ['Did'],
             adjective: ['big'] },
    patterns: [
      { id: 'statement', name: 'Telling sentence', shape: 'determiner noun verb' },
      { id: 'yes-no', name: 'Asking sentence', end: ['?'], shape: "be determiner noun adjective" }
    ],
    punctuation: [{ mark: '.' }, { mark: '!' }, { mark: '?' }]
  };
  check(NS.Grammar.checkPack(q).length === 0, 'the made-up pack should be sound: ' + NS.Grammar.checkPack(q).join('; '));
  let r = checkOf(['Is', 'the', 'cat', 'big'], '?', q);
  check(r.verdict === 'correct', 'a question ending in "?" should pass, got ' + r.headline);
  r = checkOf(['Is', 'the', 'cat', 'big'], '.', q);
  check(r.verdict === 'wrong' && failed(r) === 'end' && r.headline.includes('A question ends with'),
        'a question ending in "." should fail on its end mark: ' + r.headline);
  r = checkOf(['The', 'cat', 'ran'], '?', q);
  check(r.verdict === 'wrong' && failed(r) === 'end', 'a statement ending in "?" should fail on its end mark');

  // a shape that can open with a lower-case tile could never pass the capital-letter check
  const bad = { ...q, patterns: [{ id: 'lower', name: 'Lower', shape: 'noun verb' }] };
  check(NS.Grammar.checkPack(bad).some(p => p.includes('no capital letter')),
        'checkPack should flag a shape that starts with a lower-case word');

  // the strip lists every slot left, optional ones included
  const opt = { ...q, patterns: [{ id: 'o', name: 'O', shape: 'determiner adjective? noun verb' }] };
  const s = sentenceOf(['The'], opt);
  const rest = s.outline().filter(o => o.state !== 'done');
  check(rest.map(o => o.pos + (o.optional ? '?' : '')).join(' ') === 'adjective? noun verb',
        'the outline should show optional slots, got ' + rest.map(o => o.pos).join(' '));
  check(rest[0].state === 'next' && rest[1].state === 'next' && rest[2].state === 'todo',
        'an optional slot and the slot after it could both come next');
  check(sentenceOf(['The', 'cat'], opt).outline().filter(o => o.state !== 'done').map(o => o.pos).join() === 'verb',
        'skipping an optional slot should drop it from the outline');
}

/* --- the judge, from the game's side: answers come from the file, the session, or the server --- */
async function checkJudgeClient() {
  console.log('\n=== Asking the judge ===');
  const animals = loadTopic('animals');
  const calls = [];
  let serverAnswer = { grammatical: true, makes_sense: true, feedback: 'ok', suggestion: '', by: 'ai' };
  let serverDelay = 0;
  let judgeOn = true;
  let serverStep = null;
  const respond = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const fakeFetch = async (url, init) => {
    calls.push(url + (init && init.body ? ' ' + init.body : ''));
    if (url === 'data/verdicts.json') {
      return respond(200, { verdicts: { 'The cat hid': { grammatical: true, makes_sense: true, by: 'teacher', feedback: 'From the file' } },
                            steps: { character: { 'The cat hid': { fits: true, feedback: 'Step from the file', by: 'teacher' } } } });
    }
    if (url === 'api/judge' && !init) return respond(200, { available: judgeOn, model: 'test-model' });
    if (url === 'api/judge') {
      if (serverDelay) await new Promise(r => setTimeout(r, serverDelay));
      return serverAnswer ? respond(200, { verdict: serverAnswer, step: serverStep }) : respond(502, { error: 'no' });
    }
    return respond(404, {});
  };

  const st = await NS.Judge.start({ fetch: fakeFetch });
  check(st.state === 'on' && st.saved === 1, 'the judge should be on with one saved answer: ' + JSON.stringify(st));

  let v = await NS.Judge.ask(animals, sentenceOf(['The', 'cat', 'hid'], animals), 1000);
  check(v && v.feedback === 'From the file', 'a saved answer should come from the file');
  check(!calls.some(c => c.startsWith('api/judge {')), 'a saved answer should not ask the server');

  v = await NS.Judge.ask(animals, sentenceOf(['The', 'dog', 'ran'], animals), 1000);
  check(v && v.feedback === 'ok', 'a new sentence should be asked of the server');
  const posted = calls.find(c => c.startsWith('api/judge {'));
  check(posted === 'api/judge {"topic":"animals","words":["The","dog","ran"]}', 'only the topic and words are sent: ' + posted);

  const before = calls.length;
  await NS.Judge.ask(animals, sentenceOf(['The', 'dog', 'ran'], animals), 1000);
  check(calls.length === before, 'the same sentence should not be asked twice');

  // too slow: give up on time, but the answer still lands for next time
  serverDelay = 120;
  serverAnswer = { grammatical: true, makes_sense: false, feedback: 'slow', suggestion: '', by: 'ai' };
  v = await NS.Judge.ask(animals, sentenceOf(['My', 'fox', 'ran'], animals), 20);
  check(v === null, 'an answer that takes too long should be given up on');
  await new Promise(r => setTimeout(r, 200));
  v = await NS.Judge.ask(animals, sentenceOf(['My', 'fox', 'ran'], animals), 20);
  check(v && v.feedback === 'slow', 'a slow answer should still be kept for next time');

  // a server error is nobody's answer, and may be asked again later
  serverDelay = 0;
  serverAnswer = null;
  v = await NS.Judge.ask(animals, sentenceOf(['A', 'duck', 'ran'], animals), 1000);
  check(v === null, 'a server error should give null');
  serverAnswer = { grammatical: true, makes_sense: true, feedback: 'second try', suggestion: '', by: 'ai' };
  v = await NS.Judge.ask(animals, sentenceOf(['A', 'duck', 'ran'], animals), 1000);
  check(v && v.feedback === 'second try', 'a failed question should be asked again');

  // Story mode: the judge is also asked whether the sentence does its story step
  v = await NS.Judge.ask(animals, sentenceOf(['The', 'cat', 'hid'], animals), 1000, 'character');
  check(v && v.feedback === 'From the file' && v.step && v.step.feedback === 'Step from the file',
        'a saved step answer comes from the file too: ' + JSON.stringify(v));
  let m = calls.length;
  serverStep = { fits: false, feedback: 'Nothing goes wrong yet.', by: 'ai' };
  v = await NS.Judge.ask(animals, sentenceOf(['The', 'cat', 'hid'], animals), 1000, 'problem');
  check(v && v.step && v.step.fits === false && calls.length === m + 1 &&
        calls[m] === 'api/judge {"topic":"animals","words":["The","cat","hid"],"step":"problem"}',
        'a step with no saved answer is asked of the server, naming the step: ' + calls[m]);
  m = calls.length;
  await NS.Judge.ask(animals, sentenceOf(['The', 'cat', 'hid'], animals), 1000, 'problem');
  check(calls.length === m, 'the same step is not asked twice');
  serverStep = null;
  v = await NS.Judge.ask(animals, sentenceOf(['The', 'duck', 'ran'], animals), 1000, 'develop');
  check(v && !v.step, 'no word on the step is no step answer - the game\'s rules decide it');
  serverStep = null;

  // Silly mode asks its own question: it says so, and does not take Real mode's answers
  serverAnswer = { grammatical: true, feedback: 'Silly and well built!', by: 'ai' };
  const silly = loadTopic('animals', 'silly');
  m = calls.length;
  v = await NS.Judge.ask(silly, sentenceOf(['The', 'cat', 'hid'], silly), 1000);
  check(v && v.feedback === 'Silly and well built!' && calls.length === m + 1 &&
        calls[m] === 'api/judge {"topic":"animals","words":["The","cat","hid"],"mode":"silly"}',
        'a Silly board asks the server in Silly mode, not with Real mode\'s saved answer: ' + calls[m]);
  v = await NS.Judge.ask(animals, sentenceOf(['The', 'dog', 'ran'], animals), 1000);
  check(v && v.feedback === 'ok', 'and Real mode keeps its own answer for the same words');
  const r = NS.Checker.decide(checkOf(['The', 'cat', 'hid'], '.', silly), { grammatical: true, feedback: 'Silly and well built!', by: 'ai' });
  check(r.verdict === 'correct' && r.praise === 'Silly and well built!',
        'a Silly mode answer, which has no makes_sense, is praise: ' + r.verdict + ' ' + r.praise);

  // no judge: no questions at all
  judgeOn = false;
  await NS.Judge.start({ fetch: fakeFetch });
  const n = calls.length;
  v = await NS.Judge.ask(animals, sentenceOf(['A', 'puppy', 'hid'], animals), 1000);
  check(v === null && calls.length === n, 'with the judge off nothing should be asked');

  // the browser cannot reach anything: still no error, just the rules
  await NS.Judge.start({ fetch: async () => { throw new Error('offline'); } });
  check(NS.Judge.status().state === 'off', 'an unreachable server means no judge');
  v = await NS.Judge.ask(animals, sentenceOf(['A', 'puppy', 'hid'], animals), 1000);
  check(v === null, 'with no network the judge should quietly give null');
}

function loadTopic(id, mode) {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'data/topics.json'), 'utf8'));
  const entry = index.topics.find(t => t.id === id);
  return NS.Grammar.forMode(JSON.parse(fs.readFileSync(path.join(root, 'data', entry.file), 'utf8')), mode || 'real');
}

/* The shop's closet: points only go up by playing, only go down by buying, things cost what
   they say, and nothing is bought twice or worn before it is owned. */
function checkCloset() {
  console.log('\n=== The shop ===');
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  const shop = JSON.parse(fs.readFileSync(path.join(root, 'data/shop.json'), 'utf8'));
  const worms = JSON.parse(fs.readFileSync(path.join(root, 'data/worms.json'), 'utf8'));
  const items = NS.colorItems(worms).concat(shop.items);
  const crown = items.find(i => i.slot === 'hat' && i.id === 'crown');
  const party = items.find(i => i.slot === 'hat' && i.id === 'party');

  const c = new NS.Closet(store);
  check(c.bank === 0, 'a new closet starts with no points');
  check(c.wearing('hat') === 'none', 'a new worm wears no hat');
  check(c.nextGoal(items) === party, 'the first thing to save up for is the cheapest');

  check(!c.equip(crown), 'a crown cannot be worn before it is bought');
  let r = c.buy(crown);
  check(!r.ok && r.reason === 'short' && r.need === crown.price, 'cannot buy what you cannot afford');

  c.earn(-50);
  c.earn(NaN);
  check(c.bank === 0, 'a wrong sentence never takes away saved points');
  c.earn(crown.price + 30);
  r = c.buy(crown);
  check(r.ok && c.bank === 30, 'buying costs exactly the price');
  check(c.buy(crown).reason === 'owned' && c.bank === 30, 'nothing is bought twice');
  check(c.equip(crown) && c.wearing('hat') === 'crown', 'what you own, you can wear');
  check(c.state.lifetime === crown.price + 30, 'lifetime points never go down');

  const again = new NS.Closet(store);
  check(again.bank === 30 && again.owns(crown) && again.wearing('hat') === 'crown',
        'the closet is still there next time');

  // another tab (the shop) spends points while the game is open: neither undoes the other
  const otherTab = new NS.Closet(store);
  otherTab.earn(party.price);
  otherTab.buy(party);
  c.earn(10);
  check(c.bank === 40 && c.owns(party), 'two tabs never undo each other');

  const blocked = new NS.Closet({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
  blocked.earn(5);
  check(blocked.bank === 0 || blocked.bank === 5, 'blocked storage does not crash the closet');

  // every item has something to draw, a name and a sensible price; one free item per slot
  for (const slotInfo of shop.slots) {
    const inSlot = items.filter(i => i.slot === slotInfo.id);
    check(inSlot.length > 1, slotInfo.id + ' has things to buy');
    check(inSlot.some(i => !i.price), slotInfo.id + ' has something free to start with');
  }
  const seen = new Set();
  for (const i of items) {
    check(i.name && i.id, 'every item has an id and a name');
    check(!seen.has(i.slot + ':' + i.id), 'item ids are unique: ' + i.slot + ':' + i.id);
    seen.add(i.slot + ':' + i.id);
    check(!i.price || (Number.isInteger(i.price) && i.price > 0), i.id + ' has a whole-number price');
  }

  // every board the shop sells has a drawing, and every drawing is for sale
  const boards = items.filter(i => i.slot === 'board').map(i => i.id).sort();
  check(boards.join() === NS.BoardArt.ids.slice().sort().join(),
        'the boards in the shop and in js/board-art.js should match: ' + boards.join() + ' / ' + NS.BoardArt.ids.join());
  check(new NS.Closet(null).wearing('board') === 'garden', 'every worm starts on the garden lawn');

  // a colour from the shop is only picked once it is owned
  const royal = worms.worms.find(w => w.id === 'royal');
  NS.closet = new NS.Closet({ data: {}, getItem() { return null; }, setItem() {} });
  check(NS.chooseWorm(worms, 'royal').id === worms.defaultWorm, 'an unbought colour falls back to the default');
  NS.closet.earn(royal.price);
  NS.closet.buy({ slot: 'color', id: 'royal', price: royal.price });
  check(NS.chooseWorm(worms, 'royal').id === 'royal', 'a bought colour can be picked');
  console.log('  closet checks done');
}

/* The class report (js/report.js), from made-up classes: each student below plays one way,
   and the report has to say so - and must not guess at grammar from random steering. */
function checkReport() {
  console.log('\n=== The class report ===');
  const R = NS.Report;
  const said = (text, shape, more) => ({ text, ok: true, repeat: false, at: 0, shape, mark: '.', ...more });
  const DNV = ['determiner', 'noun', 'verb'];
  const LONG = ['determiner', 'adjective', 'noun', 'verb', 'preposition', 'determiner', 'noun'];
  const order = (tried, needed, word, after) => ({ kind: 'order', tried, needed, word: word || 'x', after: after || 'y', at: 0 });
  const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  const allSlots = many(8, i => i);
  const base = { topic: 'animals', mode: 'real', minutes: 2, round: 1, playedMs: 120000, slotMs: 15000 };
  const mixedUp = name => ({
    name, correct: 3, rank: 2, slots: allSlots, steers: 40,
    sentences: ['The dog ran.', 'A cat hid.', 'The fox ran.'].map(t => said(t, DNV)),
    ate: { determiner: 6, noun: 6, verb: 3 },
    refusals: many(6, () => order('verb', ['noun', 'adjective'], 'ran', 'The'))
  });
  const view = { ...base, board: [
    { name: 'Ana', correct: 6, rank: 1, slots: allSlots, steers: 80, crashes: 1,
      sentences: many(6, i => said('The big dog ran into the pond ' + i + '.', LONG, { mark: i === 0 ? '!' : '.' })),
      ate: { determiner: 12, adjective: 6, noun: 12, verb: 6, preposition: 6 },
      refusals: [order('verb', ['noun'])] },
    mixedUp('Ben'),
    { name: 'Cal', correct: 1, rank: 5, slots: [0], steers: 3, sentences: [said('The cat hid.', DNV)],
      ate: { determiner: 1, noun: 1, verb: 1 }, refusals: [] },
    { name: 'Dee', correct: 1, rank: 5, slots: allSlots, steers: 60,
      sentences: many(5, i => said('The cat ran.', DNV, { repeat: i > 0 })),
      ate: { determiner: 5, noun: 5, verb: 5 }, refusals: [] },
    { name: 'Eli', correct: 0, rank: 7, slots: allSlots, steers: 200, sentences: [], ate: { determiner: 4, noun: 4 },
      refusals: many(30, i => order(['noun', 'verb', 'adjective', 'adverb', 'preposition', 'determiner'][i % 6],
                                    [['noun'], ['verb'], ['determiner']][i % 3])) },
    mixedUp('Fay'),
    { name: 'Gus', correct: 0, rank: 7 }      // joined, and nothing else: no data must not break it
  ] };
  const r = R.build(view);
  const who = name => r.students.find(s => s.name === name);

  check(r.students.map(s => s.name).join() === 'Ana,Ben,Cal,Dee,Eli,Fay,Gus', 'students are listed by name, not by score');
  check(r.columns.map(c => c.id).join() === 'determiner,adjective,noun,verb,adverb,preposition,end,capital,sense',
        'Real mode shows every kind of word but pronouns, and making sense: ' + r.columns.map(c => c.id).join());
  check(R.build({ ...base, mode: 'silly', board: [] }).columns.map(c => c.id).join() ===
        'determiner,adjective,noun,pronoun,verb,adverb,preposition,end,capital', 'Silly mode has pronouns, and no making sense');

  const ana = who('Ana');
  check(ana.engagement.level === 'active' && !ana.flags.length, 'Ana played the whole race: ' + JSON.stringify(ana.flags));
  check(ana.skills.noun.level === 'strong' && ana.skills.verb.level === 'strong' && ana.skills.verb.errors === 1,
        'one slip in seven tries is still strong: ' + JSON.stringify(ana.skills.verb));
  check(ana.skills.adverb.level === 'few', 'a kind of word hardly tried is not judged');
  check(ana.skills.capital.level === 'noslips' && ana.skills.sense.level === 'noslips',
        'no capital or sense slips, when the board seldom offers them, is "no slips seen", not Strong');
  const slips = R.build({ ...base, board: [{ name: 'Al', correct: 5, rank: 1, sentences: many(5, i => said('s' + i, DNV)),
                                             refusals: many(4, () => ({ kind: 'capital', tried: 'determiner', needed: [] })) }] });
  check(slips.students[0].skills.capital.level === 'practice' &&
        slips.students[0].working.some(w => w.startsWith('Mixed up capital letters (4 times)')),
        'capital slips that do happen are still counted: ' + JSON.stringify(slips.students[0].skills.capital));
  check(ana.strengths.some(t => t.startsWith('Puts Nouns in the right spot (12 of 12)')) &&
        ana.strengths.some(t => t.includes('describing words')), 'Ana\'s strengths: ' + ana.strengths.join(' | '));
  check(ana.best.words === 7 && Math.abs(ana.wordsPer - 7) < 1e-9, 'Ana\'s sentences are 7 words long');
  check(ana.working.length === 0, 'one slip is nothing to work on: ' + ana.working.join(' | '));

  const ben = who('Ben');
  check(ben.skills.verb.level === 'practice' && ben.skills.verb.tries === 9 && ben.skills.verb.errors === 6,
        'six misplaced verbs in nine tries needs practice: ' + JSON.stringify(ben.skills.verb));
  check(ben.working[0] === 'Put a Verb where a Noun or an Adjective was needed (6 times) - like "ran" right after "The".',
        'Ben\'s mix-up is spelled out with an example: ' + ben.working[0]);
  check(ben.next === R.KINDS.verb.tip, 'Ben\'s next step is about where Verbs go: ' + ben.next);

  const cal = who('Cal');
  check(cal.engagement.level === 'quiet' && cal.flags.some(f => f.id === 'quiet' && f.text.includes('1 of 8')),
        'Cal steered in one quarter-minute of eight: ' + JSON.stringify(cal.flags));

  const dee = who('Dee');
  check(dee.counted === 1 && dee.repeats === 4, 'Dee wrote one sentence, and then repeats');
  check(dee.flags.some(f => f.id === 'repeats' && f.text.startsWith('Wrote "The cat ran." 5 times')),
        'the repeats are shown: ' + JSON.stringify(dee.flags));
  check(!dee.strengths.some(t => t.startsWith('Puts')), 'placing the same words again and again is not a strength');
  // the mistake made most comes first, and the next step is about it
  const ender = R.build({ ...base, board: [{ name: 'Sy', correct: 5, rank: 1, slots: allSlots, sentences: many(5, i => said('s' + i, DNV)),
    ate: { determiner: 10, noun: 10, verb: 5 },
    refusals: many(2, () => order('noun', ['determiner'], 'cat', '')).concat(
              many(9, () => ({ kind: 'unfinished', tried: 'end', needed: [] }))) }] }).students[0];
  check(ender.working[0] === 'Tried to end a sentence before it was finished (9 times).' && ender.next === R.KINDS.end.tip,
        'the most common mistake leads: ' + ender.working.join(' | '));
  check(dee.next === R.REPEAT_TIP, 'Dee\'s next step is a new sentence every time: ' + dee.next);

  const eli = who('Eli');
  check(eli.random && eli.flags.some(f => f.id === 'random'), 'Eli steered at random');
  check(Object.values(eli.skills).every(k => k.level === 'unclear') && !eli.strengths.length && !eli.working.length,
        'random steering says nothing about grammar, so nothing is judged from it');

  const gus = who('Gus');
  check(gus.counted === 0 && gus.engagement.level === 'quiet' && Object.values(gus.skills).every(k => k.level === 'few'),
        'a student with no data is quiet, with nothing judged');

  check(r.findings.some(f => f === '2 students more than once put a Verb where a Noun or an Adjective was needed. ' +
                             'A quick whole-class look at where Verbs go could help.'),
        'the class finding names the shared mix-up: ' + r.findings.join(' | '));
  check(r.findings.some(f => f.startsWith('Worth a check-in:') && f.includes('Cal (quiet)') &&
                             f.includes('Dee (repeats)') && f.includes('Eli (random steering)') && !f.includes('Ana')),
        'the check-ins name who and why: ' + r.findings.join(' | '));
  check(!r.findings.join().includes('Eli') || r.findings.filter(f => f.includes('Eli')).length === 1,
        'Eli only comes up as a check-in');

  // a student who joined a minute late is judged on the minute they were there
  const late = R.build({ ...base, board: [{ name: 'Lou', correct: 2, rank: 1, since: 60000, slots: [4, 5, 6, 7],
                                            sentences: [said('The dog ran.', DNV)] }] }).students[0];
  check(late.engagement.level === 'active' && late.engagement.totalSlots === 4, 'a late joiner is not marked quiet for it');
  const half = R.build({ ...base, board: [{ name: 'Mo', correct: 1, rank: 1, slots: [0, 1, 2, 3], sentences: [] }] });
  check(half.students[0].engagement.level === 'partly' && half.findings.some(f => f.includes('Mo (partly active)')),
        'half a race is partly active, and the check-in says so: ' + half.findings.join(' | '));

  check(R.build({ ...base, board: [] }).findings.join() === 'Nobody was in this race.', 'an empty race says so');
  console.log('  report checks done');
}

/* A class race. js/race.js drives the game from the class clock; here the clock is played by
   hand. The game must wait for Start, count down, report every sentence it checks, refuse to
   pause or start over, and stop when the time is up - except that a sentence already being
   checked at the bell still counts. The drawing is swapped for a stand-in. */
async function checkRace() {
  console.log('\n=== A class race ===');
  NS.Renderer = class {
    constructor() { this.skin = {}; this.fx = { trail() {} }; }
    measureCells(text) { return measure(text); }
    draw() {} burst() {} popup() {} bump() {}
    posColor() { return '#000'; }
    tailPoint() { return { x: 0, y: 0 }; }
  };
  global.requestAnimationFrame = () => 0;

  const animals = loadTopic('animals');
  const said = [], shapes = [], refusals = [], ate = [];
  let steers = 0, crashes = 0;
  const game = new NS.Game(animals, null, {
    onSentence: (verdict, text, info) => { said.push(verdict + ': ' + text); shapes.push(info); },
    onRefuse: info => refusals.push(info),
    onEat: family => ate.push(family),
    onSteer: () => steers++,
    onCrash: () => crashes++
  }, { race: true });
  let t = performance.now();
  const run = ms => { for (let i = 0; i < ms; i += 50) game.frame(t += 50); };
  const key = k => game.handleKey({ key: k, preventDefault() {} });
  NS.WormArt = { mix: c => c };
  const eat = word => game.eat(/^[.!?]$/.test(word) ? { word, pos: 'punctuation', kind: 'punct' }
                                                  : { word, pos: NS.Grammar.posOfWord(animals, word), kind: 'word' });
  const write = words => words.forEach(eat);
  const checkIt = async mark => {
    eat(mark);
    await new Promise(done => setTimeout(done, 0));     // the judge (off here) answers
    run(NS.CONFIG.checkMs + 100);
  };

  game.hold();
  const worm = game.worm;
  run(5000);
  key('ArrowUp');
  key('r');
  key('p');
  check(game.mode === 'waiting' && game.worm === worm, 'the worm waits for the teacher, whatever is pressed');
  check(steers === 0, 'keys pressed before the start are not steering');

  game.startIn(1500);
  check(game.mode === 'countdown', 'Start begins a countdown');
  run(1600);
  check(game.mode === 'playing', 'the race starts when the countdown ends');
  key('p');
  check(game.mode === 'playing', 'there is no pausing a class race');

  write(['The', 'dog', 'ran']);
  await checkIt('.');
  check(game.mode === 'checked' && said[0] === 'correct: The dog ran.',
        'a correct sentence is reported with its words: ' + said[0]);
  check(JSON.stringify(shapes[0]) === JSON.stringify({ shape: ['determiner', 'noun', 'verb'], mark: '.' }),
        'and with its shape, for the class report: ' + JSON.stringify(shapes[0]));
  check(ate.join() === 'determiner,noun,verb', 'every word eaten is reported by its kind: ' + ate.join());
  key('ArrowRight');
  check(game.streak === 1, 'one sentence in a row');
  check(steers === 1, 'carrying on with an arrow key is steering');

  // a word that does not fit is not eaten: nothing is reported, and the streak ends
  write(['The', 'mouse', 'carried', 'the', 'horse']);
  check(game.sentence.text() === 'The mouse carried the', 'the horse is left on the board: ' + game.sentence.text());
  check(game.worm.carried.length === 4, 'the worm carries only the words it ate');
  check(game.refusal && game.refusal.reason.includes('too big'), 'the strip says why: ' + (game.refusal && game.refusal.reason));
  check(game.streak === 0, 'a refused word ends the streak');
  check(refusals.length === 1 && refusals[0].kind === 'sense' && refusals[0].tried === 'noun' &&
        refusals[0].word === 'horse' && refusals[0].after === 'the',
        'a refused word is reported with what was tried and where: ' + JSON.stringify(refusals[0]));
  game.eat(game.refused);
  check(refusals.length === 1, 'still crossing the same word reports it once');
  eat('.');
  check(game.mode === 'playing' && said.length === 1, 'an unfinished sentence cannot be ended');
  check(refusals[1] && refusals[1].kind === 'unfinished' && refusals[1].tried === 'end', 'and that is reported too');
  eat('bone');
  check(!game.refusal, 'eating a word that fits clears the reason');
  game.crash('wall');
  run(NS.CONFIG.crashDelayMs + 100);
  check(game.sentence.tokens.length === 0 && game.mode === 'playing', 'a crash still drops the sentence');
  check(crashes === 1, 'a crash is reported');
  key('ArrowUp');
  check(steers === 2, 'steering while playing is reported');

  // the same sentence again scores nothing in a race: it is still reported, so the teacher
  // sees it, but there are no points and it is not added to the list again
  write(['The', 'dog', 'ran']);
  await checkIt('!');
  check(game.mode === 'checked' && !game.report.repeat && game.report.points > 0 && game.finished.length === 2,
        '"The dog ran!" is a different sentence from "The dog ran.", so it counts');
  key('ArrowRight');
  const score = game.score, streak = game.streak;
  write(['The', 'dog', 'ran']);
  await checkIt('.');
  check(game.report.repeat === true && game.report.points === 0, 'a repeat is shown as one, for no points');
  check(game.score === score && game.finished.length === 2 && game.streak === streak,
        'a repeat adds no points, is not listed again, and leaves the streak where it was');
  check(said.length === 3 && said[2] === 'correct: The dog ran.', 'a repeat is still reported to the teacher');
  key('ArrowRight');

  write(['A', 'cat', 'hid']);
  eat('.');
  game.timeUp();
  check(game.mode === 'checking', 'the bell waits for a sentence that is already being checked');
  await new Promise(done => setTimeout(done, 0));
  run(NS.CONFIG.checkMs + 100);
  check(game.mode === 'over' && said[3] === 'correct: A cat hid.', 'it still counts, and then the game stops');
  key('ArrowUp');
  run(1000);
  check(game.mode === 'over' && !game.worm.moving, 'after the bell the worm stays still');
  check(said.length === 4, 'every finished sentence was reported once');

  game.newGame();
  game.hold();
  game.startIn(0);
  run(100);
  game.timeUp();
  check(game.mode === 'over', 'the bell stops a worm that is out playing');

  const solo = new NS.Game(animals, null, {});
  solo.countdownMs = 0;
  solo.frame(performance.now() + 50);
  solo.handleKey({ key: 'p', preventDefault() {} });
  check(solo.mode === 'paused', 'an ordinary game can still be paused');

  // on your own, writing a sentence again still scores: the repeat rule is for races
  solo.handleKey({ key: 'p', preventDefault() {} });
  const scores = [];
  for (let k = 0; k < 2; k++) {
    for (const w of ['The', 'dog', 'ran', '.']) {
      solo.eat(w === '.' ? { word: w, pos: 'punctuation', kind: 'punct' }
                         : { word: w, pos: NS.Grammar.posOfWord(animals, w), kind: 'word' });
    }
    await new Promise(done => setTimeout(done, 0));
    for (let i = 0; i < NS.CONFIG.checkMs + 100; i += 50) solo.frame(t += 50);
    scores.push(solo.score);
    solo.carryOn(null);
  }
  check(solo.finished.length === 2 && scores[0] > 0 && scores[1] > scores[0],
        'a repeat counts in an ordinary game: ' + solo.finished.join(' | ') + ' ' + scores.join());

  // the helpers the race pages share (js/classroom.js)
  const C = NS.Class;
  check([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(C.ordinal).join() ===
        '1st,2nd,3rd,4th,11th,12th,13th,21st,22nd,101st,111th', 'places read 1st, 2nd, 3rd... 11th');
  check(C.clock(65000) === '1:05' && C.clock(59001) === '1:00' && C.clock(-5) === '0:00', 'the clock reads m:ss');
  check(C.place({ correct: 0, rank: 1 }) === '\u2013' && C.place({ correct: 2, rank: 3 }) === '3rd',
        'nobody is 1st with no sentences');
  check(C.cleanCode(' zc-cx9 ') === 'ZCCX', 'a code is tidied as it is typed');
  const board = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Sam', 'Fay'].map((name, i) =>
    ({ name, correct: 7 - i, rank: i + 1, you: name === 'Sam' }));
  check(C.nearTop(board, 5).map(r => r.gap ? '...' : r.name).join() === 'Ana,Ben,Cal,Dee,Eli,...,Sam',
        'the mini leaderboard shows the top five, then you');
  check(C.nearTop(board, 6).length === 6, 'with you in the top rows, there is no gap');

  let sent = null;
  C.setFetch(async (url, init) => {
    sent = { url, init };
    return { ok: true, status: 200, json: async () => ({ now: Date.now() + 60000 }) };
  });
  await C.call('/BCDF/join', { name: 'Sam' });
  check(sent.url === 'api/class/BCDF/join' && sent.init.method === 'POST' &&
        sent.init.headers['Content-Type'] === 'application/json', 'answers go to the server as JSON');
  check(Math.abs(C.now() - (Date.now() + 60000)) < 1000, 'every computer keeps to the server\'s clock');
  C.setFetch(async () => ({ ok: false, status: 404, json: async () => { throw new Error('not JSON'); } }));
  const r = await C.call('/BCDF');
  check(!r.ok && r.status === 404 && typeof r.data === 'object', 'no class server is an answer, not a crash');
  console.log('  class race checks done');
}

/* With the AI judge on, Real mode's rules only guide (BW.Grammar.forMode): it takes the looser
   shapes - two Adjectives, pronouns, any Preposition after a verb - and the judge decides
   whether the finished sentence makes sense. Without the judge, Real mode stays strict. */
function checkLooseReal() {
  console.log('\n=== Real mode with the AI judge on ===');
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'data/topics/animals.json'), 'utf8'));
  const build = (p, words) => {
    const s = NS.Grammar.newSentence(p, NS.rng);
    for (const w of words) {
      const pos = NS.Grammar.posOfWord(p, w);
      const no = pos ? NS.Checker.refuse(p, s, w, pos) : { reason: 'not a word' };
      if (no) return { refused: w, reason: no.reason };
      s.add(w, pos);
    }
    return { report: NS.Checker.check(p, s, '!') };
  };
  const loose = NS.Grammar.forMode(raw, 'real', { judge: true });
  const strict = NS.Grammar.forMode(raw, 'real');
  check(loose.mode === 'real' && loose.loose && loose.meaning === null, 'with the judge, Real mode is still Real, without the meaning list');
  check(strict.mode === 'real' && !strict.loose && strict.meaning, 'without the judge, Real mode keeps its meaning list');
  const puppy = ['My', 'big', 'fluffy', 'puppy', 'carried', 'a', 'leaf', 'behind', 'me'];
  let r = build(loose, puppy);
  check(r.report && r.report.verdict === 'correct', '"My big fluffy puppy carried a leaf behind me!" can be built: ' + JSON.stringify(r.reason || ''));
  check(r.report && r.report.items.find(i => i.id === 'sense').ok === null, 'and whether it makes sense is left to the judge');
  r = build(strict, puppy);
  check(r.refused === 'fluffy', 'without the judge, two Adjectives are still refused: ' + r.refused);
  r = build(loose, ['The', 'big', 'big', 'dog', 'ran']);
  check(r.refused === 'big', 'a word said twice is still refused');
  r = build(loose, ['The', 'big', 'fluffy', 'happy', 'dog', 'ran']);
  check(r.refused === 'happy', 'three Adjectives is too many: ' + r.refused);
  r = build(loose, ['The', 'dog', 'the']);
  check(r.refused === 'the', 'the rules still guide the order of the words');
  // when the judge cannot answer (busy, offline), Real mode's own meaning rules decide
  r = build(loose, ['The', 'mouse', 'carried', 'the', 'horse']);
  check(r.report && r.report.verdict === 'correct' && /horse|mouse/.test(r.report.fallback),
        'a sentence the meaning list knows is wrong is built, with a fallback reason: ' + JSON.stringify(r.report && r.report.fallback));
  const noAnswer = NS.Checker.decide(r.report, null);
  check(noAnswer.verdict === 'wrong' && noAnswer.headline === r.report.fallback && noAnswer.by === 'rules',
        'with no answer from the judge, it does not count: ' + noAnswer.headline);
  const judgeSaysYes = NS.Checker.decide(r.report, { grammatical: true, makes_sense: true, feedback: 'ok', suggestion: '', by: 'ai' });
  check(judgeSaysYes.verdict === 'correct', 'with an answer, the judge has the last word');
  r = build(loose, puppy);
  check(r.report && !r.report.fallback && NS.Checker.decide(r.report, null).verdict === 'correct',
        'and a good sentence still counts with no answer from the judge');
  check(!build(strict, ['The', 'dog', 'ran']).report.fallback, 'strict Real mode needs no fallback');
  console.log('  loose Real mode checks done');
}

/* Word parties (js/party.js): a topic's Silly mode with the class's own words in it. The pack
   has to be sound, every topic has to keep its three shapes, and good play has to finish
   correct sentences that use the class's words. */
function checkPartyPacks(index) {
  console.log('\n=== Word party boards ===');
  const banks = {
    'a full bank': { adjective: ['sneaky', 'giant', 'Purple'], noun: ['principal', 'taco', 'pizza', 'unicorn'],
                     move: ['danced', 'wiggled'], take: ['chased', 'ate'], adverb: ['loudly', 'secretly'] },
    // a word in two lists, a word that is one of the topic's little words, a word that is not one
    'a messy bank': { adjective: ['sneaky'], noun: ['sneaky', 'him', 'taco'], move: ['the'], take: ['ate'],
                      adverb: ['two words', ''] },
    'an empty bank': {}
  };
  for (const entry of index.topics) {
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', entry.file), 'utf8'));
    const silly = NS.Grammar.forMode(raw, 'silly');
    for (const [what, bank] of Object.entries(banks)) {
      pack = NS.Party.packFor(silly, bank);
      const label = entry.id + ' with ' + what;
      for (const p of NS.Grammar.checkPack(pack)) check(false, label + ': ' + p);
      check(pack.patterns.length === 3, label + ': expected 3 shapes, got ' + pack.patterns.map(p => p.id));
      check(pack.noJudge && pack.party && pack.mode === 'silly', label + ': not marked as a party board');
      for (const list of ['adjective', 'noun', 'move', 'take', 'adverb']) {
        check(pack.words[list].length >= 2, label + ': only ' + pack.words[list].length + ' ' + list + ' words');
      }
      const all = Object.values(pack.words).flat();
      check(new Set(all).size === all.length, label + ': a word is in two lists');
      check(!all.includes('two words') && !all.includes('Purple'), label + ': a word that is not one got in');
      for (const w of pack.classWords) check(all.includes(w), label + ': class word "' + w + '" is not on the board');

      let finished = 0, usedClass = 0;
      for (let n = 0; n < 300; n++) {
        const worm = new NS.Worm(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, 4);
        const board = new NS.Board(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, measure);
        const sentence = NS.Grammar.newSentence(pack, NS.rng);
        for (let guard = 0; !sentence.isComplete() && guard < 40; guard++) {
          board.disperse(pack, sentence, worm, NS.CONFIG);
          const legal = board.tiles.filter(t => t.kind === 'punct'
            ? sentence.canEnd() && sentence.endMarks().includes(t.word) : sentence.fits(t.word, t.pos));
          if (!legal.length) break;
          const pick = NS.rng.pick(legal);
          if (pick.kind === 'punct') {
            const r = NS.Checker.check(pack, sentence, pick.word);
            check(r.verdict === 'correct', label + ': good picks marked ' + r.verdict + ': ' + r.text);
            sentence.end(pick.word);
          } else sentence.add(pick.word, pick.pos);
        }
        if (sentence.isComplete()) {
          finished++;
          if (sentence.tokens.some(t => pack.classWords.includes(t.word))) usedClass++;
        }
      }
      check(finished === 300, label + ': good play finished only ' + finished + ' of 300 sentences');
      if (pack.classWords.length >= 5) check(usedClass > 150, label + ': only ' + usedClass + ' sentences used a class word');
    }
  }
  // the frame read out, the way the student's page and the teacher's cards show it
  check(NS.Party.sentenceOf({ adjective: 'Sneaky', noun: 'cat', verb: 'chased', object: 'pizza', adverb: 'loudly' }) ===
        'The sneaky cat chased the pizza loudly.', 'a whole frame reads as a sentence');
  check(NS.Party.sentenceOf({ adjective: 'big', noun: '', verb: 'ran' }, { blank: true }) === 'The big ___ ran.',
        'a missing box shows as a blank, and "the" only comes with a second noun');
  check(NS.Party.sentenceOf({ adjective: 'big', noun: 'dog', verb: 'ate', object: 'cake' }, { struck: ['object'] }) ===
        'The big dog ate.', 'a struck word is left out, and its "the" with it');
  console.log('  word party checks done');
}

/* Story-building (js/story.js): every story has an objective for each sentence, every topic
   has story ideas with words of its own for each objective, those words (and the story's
   character) come out on the board more often, a sentence that misses a checkable objective
   stays out of the story, the story is offered once every objective is met - never in a
   class race - and the shelf of saved stories survives bad storage. Runs after checkRace,
   which stands in for the drawing. */
async function checkStories(index) {
  console.log('\n=== Stories ===');
  const S = NS.Story;
  const data = JSON.parse(fs.readFileSync(path.join(root, 'data/stories.json'), 'utf8'));
  const goals = S.goalsFrom(data);
  check(goals.map(g => g.id).join() === 'character,setting,problem,develop,resolve',
        'a story runs character, setting, problem, develop, resolve: ' + goals.map(g => g.id).join());
  check(goals.every(g => g.label && g.ask && ['beginning', 'middle', 'end'].includes(g.part)),
        'every objective has a label, a question and a part of the story');
  const beats = [...new Set(goals.map(g => g.id))];
  for (const entry of index.topics) {
    const starters = S.startersFor(data, entry.id);
    check(starters.length >= 3, entry.name + ': only ' + starters.length + ' story ideas');
    check(new Set(starters.map(s => s.id)).size === starters.length, entry.name + ': two story ideas share an id');
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', entry.file), 'utf8'));
    for (const mode of ['real', 'silly']) {
      const p = NS.Grammar.forMode(raw, mode);
      const all = new Set(Object.values(p.words).flat());
      for (const st of starters) {
        check(st.title && st.idea && st.emoji, entry.name + ': story idea "' + st.id + '" is missing a part');
        for (const b of beats) {
          const words = (st.beats || {})[b] || [];
          check(words.length >= 2, entry.name + ': story idea "' + st.id + '" has no words for "' + b + '"');
          for (const w of words) check(all.has(w), entry.name + ' (' + mode + '): story word "' + w + '" is not a word of the topic');
        }
        check(st.beats.character.some(w => (p.words.noun || []).includes(w)),
              entry.name + ': story idea "' + st.id + '" offers no character');
        check(st.beats.setting.some(w => (p.words.place || []).includes(w)),
              entry.name + ': story idea "' + st.id + '" offers no place for the setting');
      }
    }
  }
  check(S.startersFor(data, 'no-such-topic').length === 0 && S.startersFor(null, 'animals').length === 0 &&
        S.goalsFrom(null).length === 0, 'missing story data is none, rather than a crash');

  // the objective's words come out more often - and good play still finishes every sentence
  const fantasy = loadTopic('fantasy');
  const idea = S.startersFor(data, 'fantasy')[0];
  const favor = new Set(S.wordsFor(idea, goals[2], 'knight'));
  const usage = withFavor => {
    let used = 0, finished = 0;
    for (let n = 0; n < 400; n++) {
      const worm = new NS.Worm(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, 4);
      const board = new NS.Board(NS.CONFIG.grid.cols, NS.CONFIG.grid.rows, measure);
      const sentence = NS.Grammar.newSentence(fantasy, NS.rng);
      for (let guard = 0; !sentence.isComplete() && guard < 40; guard++) {
        board.disperse(fantasy, sentence, worm, NS.CONFIG, null, withFavor ? favor : null);
        const legal = board.tiles.filter(t => t.kind === 'punct'
          ? sentence.canEnd() && sentence.endMarks().includes(t.word) : sentence.fits(t.word, t.pos));
        if (!legal.length) break;
        const pick = NS.rng.pick(legal);
        if (pick.kind === 'punct') sentence.end(pick.word); else sentence.add(pick.word, pick.pos);
      }
      if (sentence.isComplete()) finished++;
      if (sentence.tokens.some(t => favor.has(t.word))) used++;
    }
    return { used, finished };
  };
  const plain = usage(false), nudged = usage(true);
  check(nudged.finished === 400, 'with a story objective, good play finished only ' + nudged.finished + ' of 400 sentences');
  check(nudged.used > plain.used * 1.2, 'the objective\'s words should turn up more often: ' +
        nudged.used + ' sentences with them, against ' + plain.used + ' without');
  check(favor.has('knight') && favor.has('dragon'), 'the board brings back the character along with the objective\'s words');

  // which objectives a sentence meets
  const animals = loadTopic('animals');
  const toks = words => words.map(word => ({ word, pos: NS.Grammar.posOfWord(animals, word) }));
  const [character, setting, problem, develop] = goals;
  let r = S.meets(animals, character, toks(['The', 'dog', 'ran']));
  check(r.met && r.hero === 'dog', 'a person or animal as the subject introduces a character: ' + JSON.stringify(r));
  r = S.meets(animals, character, toks(['A', 'stick', 'was', 'near', 'the', 'tree']), ['puppy', 'fluffy']);
  check(!r.met && /"The puppy/.test(r.why), 'a thing as the subject is no character, and the hint uses the idea\'s word: ' + r.why);
  r = S.meets(animals, character, toks(['The', 'cat', 'chased', 'the', 'dog']));
  check(r.hero === 'cat', 'the character is the subject, not the object: ' + r.hero);
  check(S.meets(animals, setting, toks(['A', 'stick', 'was', 'near', 'the', 'tree'])).met, 'a place word describes the setting');
  r = S.meets(animals, setting, toks(['A', 'dog', 'was', 'noisy']), ['garden']);
  check(!r.met && /"garden"/.test(r.why), 'no place, no setting - with a hint: ' + r.why);
  check(S.meets(animals, problem, toks(['A', 'dog', 'was', 'noisy'])).met, 'a problem is the player\'s call');

  // joining words
  check(S.join('Then', 'The dragon flew.') === 'Then, the dragon flew.', 'a joining word takes the capital letter');
  check(S.join('Suddenly', 'I ran!') === 'Suddenly, I ran!', '"I" keeps its capital');
  check(S.join('', 'My dog sat.') === 'My dog sat.', 'no joining word leaves the sentence alone');
  check(Object.values(S.JOINERS).flat().every(j => j[0] === j[0].toUpperCase()), 'every joining word starts with a capital');
  const story = {
    beginning: [{ text: 'The knight walked.', joiner: 'One day' }],
    middle: [{ text: 'The dragon roared.', joiner: 'Suddenly' }, { text: 'The knight ran.', joiner: '' }],
    end: []
  };
  check(S.missing(story).join() === 'End', 'a story with no End is not finished: ' + S.missing(story).join());
  check(S.missing({}).join() === 'Beginning,Middle,End', 'an empty story needs every part');
  story.end.push({ text: 'The knight was brave.', joiner: 'In the end' });
  check(S.missing(story).length === 0, 'a sentence in every part makes a whole story');
  check(JSON.stringify(S.paragraphs(story)) === JSON.stringify([
    'One day, the knight walked.', 'Suddenly, the dragon roared. The knight ran.', 'In the end, the knight was brave.']),
    'a story reads as one paragraph per part: ' + JSON.stringify(S.paragraphs(story)));

  // on the story screen only a determiner can be swapped - the rest are the worm's words
  const dets = new Set(['the', 'a', 'my']);
  check(S.determinersIn('The duck carried a big carrot.', dets).join() === '0,3', 'the determiners in a sentence are found');
  check(S.determinersIn('An apple fell.', dets).join() === '0', '"an" counts as "a"');
  check(S.determinersIn('They gave him the pond.', dets).join() === '3', 'a pronoun is not a determiner');
  check(S.setDeterminer('A duck waited in a field!', 0, 'the') === 'The duck waited in a field!', 'a capital stays a capital');
  check(S.setDeterminer('The duck carried a big carrot.', 3, 'my') === 'The duck carried my big carrot.', 'a word mid-sentence stays small');
  check(S.setDeterminer('The chef cut the apple.', 3, 'a') === 'The chef cut an apple.', '"a" becomes "an" before a vowel');
  check(S.setDeterminer('An apple fell.', 0, 'the') === 'The apple fell.', '"An" becomes "The"');
  check(S.setDeterminer('An apple fell.', 0, 'a') === 'An apple fell.', 'and back again');

  // joining words: plenty to pick from, and the player's own
  check(Object.values(S.JOINERS).every(list => list.length >= 6 && new Set(list).size === list.length),
        'every part has plenty of joining words, none twice');
  check(S.checkJoiner('  luckily,, ').text === 'Luckily' && S.checkJoiner('luckily').why === '',
        'a typed joining word gets its capital, and loses the comma (that comes by itself)');
  check(S.checkJoiner('The next morning').text === 'The next morning', 'a joining word can be a few words');
  check(S.checkJoiner('').why && S.checkJoiner('Then!!').why && S.checkJoiner('one two three four five six').why,
        'an empty, odd or long joining word is turned down');
  check(S.join(S.checkJoiner('luckily').text, 'The dog found the ball.') === 'Luckily, the dog found the ball.',
        'a typed joining word reads like any other');

  // words of the player's own, in a copy of the topic: the game's shapes decide where they go
  const mine = S.copyPack(animals);
  check(S.ownKinds(mine).map(k => k.pos).join() === 'noun,thing,place,adjective,move,take,adverb',
        'every kind of word can be added in Animals: ' + S.ownKinds(mine).map(k => k.pos).join());
  for (const entry of index.topics) {
    const t = loadTopic(entry.id);
    check(S.ownKinds(t).length === S.OWN_KINDS.length, entry.name + ': not every kind of word can be added');
  }
  check(S.checkOwnWord(mine, ' Goose ').word === 'goose' && S.checkOwnWord(mine, 'goose').why === '', 'a new word is tidied and taken');
  check(/already/.test(S.checkOwnWord(mine, 'Dog').why), 'a word the bank has already is turned down');
  check(S.checkOwnWord(mine, 'big goose').why && S.checkOwnWord(mine, '').why && S.checkOwnWord(mine, 'g00se').why,
        'two words, nothing, or numbers are turned down');
  mine.words.noun.push('goose');
  mine.words.move.push('waddled');
  mine.words.place.push('meadow');
  check(!animals.words.noun.includes('goose'), 'the game\'s own words never change');
  for (const [m, raw] of [['real', loadTopic('animals')], ['silly', loadTopic('animals', 'silly')]]) {
    const p = S.copyPack(raw);
    p.words.noun.push('goose'); p.words.move.push('waddled'); p.words.place.push('meadow');
    const built = NS.Grammar.newSentence(p, NS.rng);
    let refused = null;
    for (const [w, pos] of [['The', 'determiner'], ['goose', 'noun'], ['waddled', 'move'], ['to', 'motionPrep'],
                            ['the', 'determiner'], ['meadow', 'place']]) {
      refused = refused || NS.Checker.refuse(p, built, w, pos);
      if (!refused) built.add(w, pos);
    }
    check(!refused && NS.Checker.check(p, built, '.').verdict === 'correct',
          m + ' mode: a sentence of the player\'s own words is built by the same rules: ' + (refused ? refused.reason : built.text('.')));
    const wrong = NS.Grammar.newSentence(p, NS.rng);
    wrong.add('The', 'determiner');
    check(NS.Checker.refuse(p, wrong, 'waddled', 'move'), m + ' mode: and an own word that does not fit is refused');
  }

  // tips, on the story that started all this: "a duck", again and again
  const nouns = new Set(['duck', 'horse', 'bird', 'carrot', 'field', 'barn']);
  const awkward = [
    { id: 1, text: 'The duck carried a big carrot.', joiner: 'One day' },
    { id: 2, text: 'A duck waited in a field!', joiner: 'After that' },
    { id: 3, text: 'The horse chased a duck.', joiner: 'Suddenly' },
    { id: 4, text: 'A bird chased the duck!', joiner: 'Then' },
    { id: 5, text: 'The duck walked through the barn!', joiner: 'After that' },
    { id: 6, text: 'A duck rested in the brown barn.', joiner: 'At last' }
  ];
  const tips = S.tips(awkward, nouns);
  const tipFor = id => tips.find(t => t.id === id);
  check(!tipFor(1) && !tipFor(4), 'no tip where "a" brings in something new (a carrot, a bird)');
  check(tipFor(2) && tipFor(2).kind === 'the' && tipFor(2).fix === 'The duck waited in a field!',
        'meeting the duck again: "A duck" becomes "The duck" - ' + JSON.stringify(tipFor(2)));
  check(tipFor(3) && tipFor(3).fix === 'The horse chased the duck.', '"chased a duck" becomes "chased the duck"');
  check(tipFor(5) && tipFor(5).kind === 'joiner', 'the same joining word twice gets a tip');
  check(tipFor(6) && tipFor(6).fix === 'The duck rested in the brown barn.', 'the last "a duck" gets fixed too');
  check(S.tips([{ id: 1, text: 'A big brown duck swam.' }, { id: 2, text: 'An old duck sat.' }], nouns)[0].fix === 'The old duck sat.',
        '"an" before an adjective becomes "the" too');
  check(S.tips(['The duck ran.', 'The duck sat.', 'The duck hid.'].map((text, id) => ({ id, text })), nouns).length === 0,
        'no tip asks for a change the story screen cannot make');
  check(S.tips(awkward, new Set()).every(t => t.kind !== 'the'),
        'without the topic\'s nouns, there is no "the" tip to guess at');

  // the shelf of saved stories
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  const book = new NS.StoryBook(store);
  check(book.stories.length === 0, 'a new shelf is empty');
  const first = book.add({ title: 'The Lost Crown', paragraphs: ['a', 'b', 'c'], topic: 'Fantasy' });
  book.add({ title: 'Second', paragraphs: ['x'] });
  check(new NS.StoryBook(store).stories.map(s => s.title).join() === 'Second,The Lost Crown',
        'stories are kept, newest first');
  book.remove(first.id);
  check(new NS.StoryBook(store).stories.length === 1, 'a removed story is gone');
  for (let i = 0; i < NS.StoryBook.MAX + 5; i++) book.add({ title: 'S' + i, paragraphs: ['p'] });
  check(book.stories.length === NS.StoryBook.MAX, 'the shelf keeps at most ' + NS.StoryBook.MAX);
  store.data[NS.StoryBook.KEY] = '{not json';
  check(new NS.StoryBook(store).stories.length === 0, 'a broken shelf starts empty instead of crashing');
  const blocked = new NS.StoryBook({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
  blocked.add({ title: 'Still works', paragraphs: ['p'] });
  check(blocked.stories.length === 1, 'with storage blocked, a story still lasts as long as the page');

  // a game builds the story one sentence at a time; each sentence has to do its step
  const starters = S.startersFor(data, 'animals');
  let earned = 0;
  const game = new NS.Game(animals, null, { onEarn: p => { earned += p; } }, { goals, starters });
  check(starters.includes(game.starter) && game.currentGoal() === character,
        'a game starts with one of the topic\'s story ideas, on its first objective');
  check([...game.favor].every(w => game.starter.beats.character.includes(w)),
        'the board brings out the idea\'s words for a character');
  let t = performance.now();
  const run = ms => { for (let i = 0; i < ms; i += 50) game.frame(t += 50); };
  const write = async words => {
    for (const w of words.concat('.')) {
      game.eat(w === '.' ? { word: w, pos: 'punctuation', kind: 'punct' }
                         : { word: w, pos: NS.Grammar.posOfWord(animals, w), kind: 'word' });
    }
    await new Promise(done => setTimeout(done, 0));
    run(NS.CONFIG.checkMs + 100);
    check(game.mode === 'checked', 'the sentence was finished: ' + words.join(' '));
  };
  check(game.mode === 'countdown' && game.cue && game.cue.goal === character && game.cue.number === 1 &&
        game.cue.of === goals.length, 'Story mode flashes up step 1 during the countdown: ' + JSON.stringify(game.cue && game.cue.number));
  run(NS.CONFIG.startDelayMs + 100);
  check(game.mode === 'playing' && game.cue === null, 'then the step goes away and the worm sets off');
  await write(['The', 'dog', 'ran']);
  check(game.report.goal.met && game.report.goal.bonus === NS.CONFIG.points.goal &&
        game.hero === 'dog' && game.currentGoal() === setting,
        'introducing a character earns the bonus and moves on: ' + JSON.stringify(game.report.goal));
  check(game.favor.has('dog'), 'and the character keeps coming back on the board');
  game.carryOn(null);
  check(game.mode === 'countdown' && game.cue.goal === setting && game.cue.number === 2,
        'after the check, the next step flashes up before the worm moves');
  run(NS.CONFIG.storyCueMs + 100);
  check(game.mode === 'playing' && game.cue === null, 'and goes away again');
  const beforeMiss = game.score;
  await write(['The', 'dog', 'ran']);
  check(!game.report.goal.met && game.report.goal.why && game.report.offStep && game.currentGoal() === setting &&
        game.storySentences().length === 1,
        'a sentence that misses its step is kept out of the story, and the step stays: ' + JSON.stringify(game.report.goal));
  check(game.score === beforeMiss && game.report.points === 0, 'it scores nothing for the story');
  check(['The', 'dog', 'ran'].every(w => game.board.tiles.some(t => t.word === w)) && game.sentence.tokens.length === 0,
        'its words are back on the board, to build the step again');
  game.carryOn(null);
  check(game.mode === 'countdown' && game.cue.goal === setting && game.cue.number === 2,
        'the same step flashes up again');
  run(NS.CONFIG.storyCueMs + 100);
  await write(['The', 'dog', 'hid', 'in', 'the', 'barn']);
  check(game.report.goal.met && game.currentGoal() === problem, 'with a place, the setting is done');
  for (let k = 2; k < goals.length; k++) {
    check(!game.report.story, 'no story before ' + goals.length + ' sentences (' + k + ')');
    game.carryOn(null);
    await write(['The', 'dog', 'ran']);
  }
  check(game.report.story && game.currentGoal() === null, 'the story is offered after ' + goals.length + ' sentences');
  check(game.storySentences().map(s => s.goal.id).join() === goals.map(g => g.id).join() &&
        game.storySentences()[1].text === 'The dog hid in the barn.' && game.storySentences().every(s => s.met),
        'each sentence comes with its step, in the order written');
  game.handleKey({ key: 'ArrowUp', preventDefault() {} });
  game.handleKey({ key: 'Enter', preventDefault() {} });
  check(game.mode === 'checked' && game.report.story, 'a stray key does not skip the story offer');
  const before = game.starter;
  game.storyTime();
  check(game.mode === 'story', 'the story screen is up');
  game.handleKey({ key: 'r', preventDefault() {} });
  game.handleKey({ key: 'p', preventDefault() {} });
  check(game.mode === 'story' && game.finished.length === goals.length, 'typing a title does not pause or restart the game');
  const score = game.score;
  earned = 0;
  game.storyDone(NS.CONFIG.points.story);
  check(game.mode === 'countdown' && game.cue && game.cue.number === 1,
        'back from the story, the next story\'s first step flashes up');
  check(game.score === score + NS.CONFIG.points.story && earned === NS.CONFIG.points.story,
        'a saved story earns its bonus, for the shop too');
  check(game.storySentences().length === 0 && game.hero === null && game.currentGoal() === character &&
        game.starter !== before && starters.includes(game.starter),
        'the next story starts fresh: a new idea, no character, the first objective');
  run(NS.CONFIG.startDelayMs + 100);
  await write(['The', 'cat', 'hid', 'in', 'the', 'barn']);
  check(game.storySentences().length === 1 && game.hero === 'cat' && game.currentGoal() === setting,
        'one sentence is one sentence of the story, even if it would fit the next idea too');
  for (let k = 1; k < goals.length; k++) {
    game.carryOn(null);
    await write(k === 1 ? ['The', 'cat', 'sat', 'in', 'the', 'barn'] : ['The', 'cat', 'ran']);
  }
  check(game.report.story, 'the second story is offered after ' + goals.length + ' more sentences');
  game.skipStory();
  check(game.mode === 'countdown' && game.cue && game.cue.number === 1 && game.storySentences().length === 0,
        '"Keep playing" skips the story and flashes up the next one\'s first step');

  check(new NS.Game(animals, null, {}, {}).cue === null, 'Freeplay has no story steps');

  // a sentence the judge turns down does not count: no points, not in the story, and its
  // words go back on the board to be built again
  const said = [];
  const judged = new NS.Game(animals, null, { onSentence: (v, text) => said.push(v + ': ' + text) }, { goals, starters });
  for (const w of ['The', 'dog', 'ran']) judged.eat({ word: w, pos: NS.Grammar.posOfWord(animals, w), kind: 'word' });
  const no = NS.Checker.decide(NS.Checker.check(animals, judged.sentence, '.'),
    { grammatical: true, makes_sense: false, feedback: 'Pretend that makes no sense.', suggestion: 'The dog sat.', by: 'ai' });
  judged.finishSentence(no, '.');
  check(judged.mode === 'checked' && judged.report.verdict === 'wrong' && judged.score === 0 && judged.streak === 0,
        'a turned-down sentence scores nothing');
  check(judged.finished.length === 0 && judged.storySentences().length === 0 && judged.currentGoal() === goals[0],
        'and is not on the list or in the story');
  check(['The', 'dog', 'ran'].every(w => judged.board.tiles.some(t => t.word === w)) && judged.sentence.tokens.length === 0,
        'its words are back on the board, and the sentence starts again');
  check(said.join() === 'wrong: The dog ran.', 'a class race hears it was wrong: ' + said.join());

  const race = new NS.Game(animals, null, {}, { race: true, goals, starters });
  check(!race.stories && race.starter === null && race.currentGoal() === null, 'a class race has no stories');
  const none = new NS.Game(animals, null, {}, { goals, starters: [] });
  check(none.stories && none.starter === null && none.favor.size === 0, 'without story ideas, the objectives still work');
  for (const w of ['A', 'stick', 'was', 'near', 'the', 'tree']) none.eat({ word: w, pos: NS.Grammar.posOfWord(animals, w), kind: 'word' });
  none.finishSentence(NS.Checker.check(animals, none.sentence, '.'), '.');
  check(none.hero === null && none.storySentences().length === 0 && none.currentGoal() === character &&
        none.report.offStep && /character/.test(none.report.headline), 'a stick is no character, so step 1 comes again');
  none.carryOn(null);
  for (const w of ['The', 'big', 'fox', 'hid']) none.eat({ word: w, pos: NS.Grammar.posOfWord(animals, w), kind: 'word' });
  none.finishSentence(NS.Checker.check(animals, none.sentence, '.'), '.');
  check(none.hero === 'fox' && none.favor.has('fox'), 'the first person or animal in the story becomes its character');

  // the judge reads every step - also the ones words alone cannot settle, like a problem
  const stepper = new NS.Game(animals, null, {}, { goals, starters: [] });
  const finish = (words, step) => {
    stepper.carryOn(null);              // put the last check card away first
    for (const w of words) stepper.eat({ word: w, pos: NS.Grammar.posOfWord(animals, w), kind: 'word' });
    const verdict = { grammatical: true, makes_sense: true, feedback: 'Nice.', suggestion: '', by: 'ai', step };
    stepper.finishSentence(NS.Checker.decide(NS.Checker.check(animals, stepper.sentence, '.'), verdict), '.', verdict);
  };
  finish(['The', 'fox', 'ran'], { fits: true, feedback: 'You met the fox!' });
  check(stepper.currentGoal() === setting, 'the judge agreeing with the game moves the story on');
  finish(['The', 'fox', 'hid', 'in', 'the', 'barn'], { fits: true, feedback: '' });
  finish(['The', 'fox', 'ran'], { fits: false, feedback: 'Nothing goes wrong yet - maybe the fox lost something?' });
  check(stepper.currentGoal() === problem && stepper.storySentences().length === 2 &&
        stepper.report.goal.why === 'Nothing goes wrong yet - maybe the fox lost something?',
        'a sentence the judge says does not do its step stays out, with the judge\'s reason');
  finish(['The', 'fox', 'ran'], undefined);
  check(stepper.currentGoal() === develop, 'with no word from the judge on a step words cannot settle, it is taken on trust');
  stepper.storySlots.length = 0;
  stepper.aimBoard();
  finish(['A', 'stick', 'was', 'near', 'the', 'tree'], { fits: true, feedback: '' });
  check(stepper.currentGoal() === character, 'the judge cannot let in a character the game\'s own check turned down');
  console.log('  story checks done');
}

(async function main() {
  /* Every topic the game offers gets the full run. Whether its sentences MAKE SENSE is
     the judge's job (tools/judge.py) - or a person's, reading the output of
     tools/list-sentences.py. */
  const index = JSON.parse(fs.readFileSync(path.join(root, 'data/topics.json'), 'utf8'));
  for (const entry of index.topics) {
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', entry.file), 'utf8'));
    for (const mode of ['real', 'silly']) {
      pack = NS.Grammar.forMode(raw, mode);
      console.log('\n=== ' + pack.name + ', ' + mode + ' mode (' + pack.sentenceCount + ' sentences) ===');
      checkThisPack();
    }
  }
  checkLooseReal();
  checkPartyPacks(index);
  checkRefusalReports();
  checkReport();
  checkDecide();
  checkSyntheticPack();
  checkCloset();
  await checkJudgeClient();
  await checkRace();
  await checkStories(index);

  console.log(failures === 0 ? '\nAll checks passed.' : '\n' + failures + ' CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})();
