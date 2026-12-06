/* Bookworms - tweakable settings.
   This is the safest file to experiment in. Change a number, reload, see what happens. */
window.BW = window.BW || {};

BW.CONFIG = {
  grid: { cols: 34, rows: 22, cell: 26 },   // board size in squares, and how big a square is

  startDelayMs: 3000,      // Req 3: countdown before the worm starts moving
  // Pace. The worm is deliberately unhurried: a player needs time to read the
  // sentence forming along its body and to spot the word they want before they
  // have to turn. Smaller numbers mean a faster worm.
  stepMs: 240,             // milliseconds between worm steps
  minStepMs: 165,          // the fastest the worm is ever allowed to get
  speedUpPerSentence: 3,   // shave this many ms off stepMs after each finished sentence
  // The speeds a player can pick (on the home page, or the Speed button in the game): each
  // one multiplies stepMs and minStepMs, so smaller is faster. A class race always goes at
  // normal, so everyone in the class has the same worm.
  speeds: {
    slow:   { label: 'Slow',   factor: 1.35 },
    normal: { label: 'Normal', factor: 1 },
    fast:   { label: 'Fast',   factor: 0.75 },
    zoom:   { label: 'Zoom',   factor: 0.55 }
  },

  wordsOnBoard: 9,         // how many word tiles float around at once
  minValidWords: 4,        // always keep at least this many tiles the worm would eat next (a fifth, sometimes)

  // The worm's body spells out the sentence: one letter per body square. So eating a long
  // word makes you a lot longer. Each finished sentence leaves this many squares behind
  // as a trophy, which is the only way the worm grows permanently.
  trophyPerSentence: 1,

  // How long the crash is held on screen before the words scatter, so a player can see
  // what happened and read their sentence one last time. Steering is locked during it.
  crashDelayMs: 900,

  // Req 5: what happens on a crash. 'reset' drops the sentence you were building and
  // scatters those words back onto the board. 'wrap' lets the worm slide out one wall and
  // in the other side; 'ignore' lets the worm pass through itself.
  wallBehavior: 'reset',       // 'reset' or 'wrap'
  selfCollision: 'reset',      // 'reset' or 'ignore'

  // Req 6: a punctuation mark completes the sentence (the worm only eats one once the
  // sentence is whole). The worm stops while the sentence is read out against the checklist,
  // for at least this long.
  checkMs: 900,
  // How long to wait for the judge's note (tools/judge.py) before going on without it.
  // Gemini's free model takes about 7 to 10 seconds to answer, so this leaves it room. It
  // stays under a class race's grace time (GRACE_MS in tools/classroom.py, 15 seconds), so
  // a sentence finished just before the bell still counts.
  judgeWaitMs: 12000,
  // The judge has the last word: a sentence it says does not sound right - or, in Real mode,
  // does not make sense - does not count, and the child is told why. The rules still guide
  // the worm word by word, and decide alone whenever the judge cannot answer (no key, no
  // internet, a free limit reached, too slow). false: the judge only adds tips and praise.
  judgeDecides: true,
  // The judge verifies a sentence once it is finished - when a punctuation mark is eaten - so
  // each sentence is one question, and the rules do the guiding while it is built. true asks
  // as soon as the words could be a whole sentence instead, so the answer is usually back
  // before the worm reaches the end mark - but that costs a question for every place the
  // sentence could have stopped ("The dog ran", then "The dog ran quickly").
  judgeEarly: false,

  // Points come when a sentence is complete: `sentence` for every one, plus `word` for each
  // word in it (0, so every sentence is worth the same - raise it to reward longer ones).
  // Sentences in a row built without a word bounced earn `streak` extra for each one after
  // the first, up to `maxStreak` in a row. A bounced word costs no points, only the streak.
  // Points are also saved up to spend in the shop (js/closet.js).
  points: { word: 0, sentence: 20, streak: 5, maxStreak: 5, story: 50, goal: 5 },

  // Story mode (picked on the setup page): the sentences build a story, one objective each
  // (data/stories.json), and a finished story is worth `points.story` (js/story.js). false
  // turns Story mode off.
  stories: true,
  // In Story mode, how long the next step of the story is flashed up after each sentence is
  // checked, before the worm sets off again.
  storyCueMs: 2500,
  // A ready-made story idea for each story (data/stories.json starters: "The Lost Ball"...).
  // Off, the story is the child's own: its first person or animal becomes the story.
  storyIdeas: false,

  // How the game shows what to look for next - children watch the board, not the strip above
  // it. The Helper button in the game switches between them, and remembers. Neither covers
  // the board.
  //   'bubble' - the strip, and a small [Noun] tag riding along with the worm's head
  //   'banner' - in place of the strip, a big "Find a [Noun]" banner on the top edge of the
  //              board, with the sentence so far under it (js/main.js)
  //   'bar'    - just the strip above the board
  helper: 'bubble',

  sound: true
};
