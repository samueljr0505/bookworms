/* The judge, from the game's side.

   Once the checker's rules (js/checker.js) have looked at a sentence, the judge gets a say
   on the two things rules cannot settle: does it sound right, and does it make sense. The
   judge itself runs on the server (tools/judge.py), because it needs a secret API key that
   must never be sent to a browser. This file only asks it.

   Answers come from three places, best first:
     1. data/verdicts.json - every sentence a judge or a teacher has already ruled on. It
        ships with the game, so these answers work with no server and no internet.
     2. this session - nothing is asked twice.
     3. the server at api/judge - if it is running, has an API key, and answers in time.
   When none of them has an answer the rules decide on their own. A missing judge is never
   an error, so this file swallows every failure and hands back null.

   No DOM in here either: tools/test.js drives it with a pretend fetch. */
window.BW = window.BW || {};

BW.Judge = (function () {
  let state = 'off';          // 'on' once the server says it can judge
  let model = null;
  let saved = {};             // sentence -> verdict, from data/verdicts.json (Real mode)
  let savedSilly = {};        // the same for Silly mode, which is asked a different question
  let savedSteps = {};        // story step -> sentence -> { fits, feedback, by }, from the same file
  const asked = new Map();    // sentence -> Promise of a verdict or null, this session
  let fetchFn = (...args) => fetch(...args);
  const START_MS = 6000;      // how long start() waits for each of its answers

  async function getJson(url, init) {
    const r = await fetchFn(url, init);
    if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
    return r.json();
  }

  /* Read the answer key and ask whether there is a judge. Until this has run, ask() just
     hands back null and the rules decide - so the game never has to wait for it. */
  async function start(options) {
    if (options && options.fetch) fetchFn = options.fetch;
    asked.clear();
    // The game waits for this before it starts, so neither question may hold it up for long:
    // one with no answer in START_MS counts as no answer (no saved answers, no judge).
    const quick = url => Promise.race([getJson(url), new Promise((_, fail) =>
      setTimeout(() => fail(new Error(url + ' did not answer in time')), START_MS))]);
    const [key, judge] = await Promise.all([
      quick('data/verdicts.json').catch(() => null),
      quick('api/judge').catch(() => null)          // plain http.server, a static host, or no network
    ]);
    saved = (key && key.verdicts) || {};
    savedSteps = (key && key.steps) || {};
    savedSilly = (key && key.silly) || {};
    state = judge && judge.available ? 'on' : 'off';
    model = (judge && judge.model) || null;
    return status();
  }

  function status() { return { state, model, saved: Object.keys(saved).length }; }

  /* How an answer is filed: the sentence without its end mark. The mark does not change
     whether the words sound right or make sense, and the checker checks the mark itself. */
  function keyOf(sentence) { return sentence.text(''); }

  /* Resolve to null if the answer takes longer than ms. The question itself carries on, so
     a slow answer still lands in this session's memory (and the server's file) for later. */
  function within(promise, ms) {
    if (!(ms > 0) || ms === Infinity) return promise;
    return Promise.race([promise, new Promise(done => setTimeout(() => done(null), ms))]);
  }

  /* A verdict with the answer about its story step, if there is one, as `step`. */
  function withStep(verdict, step) {
    return verdict && step ? { ...verdict, step } : verdict || null;
  }

  /* What the judge says about this sentence: { grammatical, makes_sense, feedback, by } -
     or null when there is nobody to ask or no answer in time. The pack's mode picks the
     question: Real mode asks "does it sound right AND make sense", Silly mode only "does it
     sound right" (so its verdicts have no makes_sense), and each mode keeps its own answers.
     In Story mode `step` is the id of the story step the sentence is for (data/stories.json),
     and the verdict also says whether the sentence does that step: `step` is
     { fits, feedback, by }, or missing when the judge could not say.
     The words are read straight away, so the sentence can carry on changing after. */
  function ask(pack, sentence, ms, step) {
    const key = keyOf(sentence);
    const silly = pack.mode === 'silly';
    const shelf = silly ? savedSilly : saved;
    const stepSaved = step ? (savedSteps[step] || {})[key] : null;
    if (shelf[key] && (!step || stepSaved)) return Promise.resolve(withStep(shelf[key], stepSaved));
    const id = (silly ? 'silly|' : '') + (step ? step + '|' + key : key);
    if (asked.has(id)) return within(asked.get(id), ms);
    if (state !== 'on') return Promise.resolve(shelf[key] || null);

    const words = sentence.tokens.map(t => t.word);
    const body = { topic: pack.id, words };
    if (step) body.step = step;
    if (silly) body.mode = 'silly';
    const answer = getJson('api/judge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(r => withStep(r.verdict || shelf[key], r.step), () => shelf[key] || null);
    asked.set(id, answer);
    // a failed question may be worth asking again later; a real answer is kept
    answer.then(v => { if (!v || (step && !v.step)) asked.delete(id); });
    return within(answer, ms);
  }

  return { start, status, ask, keyOf };
})();
