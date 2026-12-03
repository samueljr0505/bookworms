/* Which worm the player picked on the home page.
   Shared by the home page and the game, so both agree on the colours. */
window.BW = window.BW || {};

BW.WORM_KEY = 'bookworms.worm';
BW.DEFAULT_WORM = { id: 'garden', name: 'Garden Green', body: '#6eb478', head: '#4f8a5b' };

/* localStorage is not always available (private windows, blocked site data),
   and both pages have to work either way - so every use is wrapped. */
BW.savedWorm = function () {
  try { return localStorage.getItem(BW.WORM_KEY); } catch (e) { return null; }
};

BW.saveWorm = function (id) {
  try { localStorage.setItem(BW.WORM_KEY, id); } catch (e) { /* not important */ }
};

/* The worm asked for in the address, as in  game.html?worm=tangerine
   The home page puts it there so the choice survives even when localStorage
   does not - a private window, blocked site data, or the game being opened
   on a different port (storage is per port, so :8000 and :8001 do not share). */
BW.urlWorm = function () {
  try {
    return new URLSearchParams(location.search).get('worm');
  } catch (e) {
    return null;
  }
};

/* Find the worm that was picked. The address wins, then the remembered
   choice, then whatever the file says is the default. */
BW.chooseWorm = function (data, id) {
  const wanted = id || BW.urlWorm() || BW.savedWorm() || data.defaultWorm;
  // a shop colour only counts once it has been bought (see js/closet.js)
  const owned = w => !w.price || !BW.closet || BW.closet.owns({ slot: 'color', id: w.id, price: w.price });
  return data.worms.find(w => w.id === wanted && owned(w)) ||
         data.worms.find(w => w.id === data.defaultWorm) || data.worms[0] || BW.DEFAULT_WORM;
};

/* ---------- which topic the player picked ---------- */

BW.TOPIC_KEY = 'bookworms.topic';

BW.savedTopic = function () {
  try { return localStorage.getItem(BW.TOPIC_KEY); } catch (e) { return null; }
};

BW.saveTopic = function (id) {
  try { localStorage.setItem(BW.TOPIC_KEY, id); } catch (e) { /* not important */ }
};

BW.urlTopic = function () {
  try { return new URLSearchParams(location.search).get('topic'); } catch (e) { return null; }
};

/* The address wins, then the remembered choice, then the file's default. */
BW.chooseTopic = function (index, id) {
  const wanted = id || BW.urlTopic() || BW.savedTopic() || index.defaultTopic;
  return index.topics.find(t => t.id === wanted) || index.topics[0];
};

/* ---------- Real or Silly sentences ---------- */

/* Real: the sentence has to make sense - "The mouse carried the horse." is wrong.
   Silly: it only has to sound right - "The pencil ate the gym." is fine. */
BW.MODES = ['real', 'silly'];
BW.MODE_KEY = 'bookworms.mode';

BW.saveMode = function (mode) {
  try { localStorage.setItem(BW.MODE_KEY, mode); } catch (e) { /* not important */ }
};

/* The address wins, then the remembered choice, then Real. */
BW.chooseMode = function () {
  let url = null, saved = null;
  try { url = new URLSearchParams(location.search).get('mode'); } catch (e) { /* no address */ }
  try { saved = localStorage.getItem(BW.MODE_KEY); } catch (e) { /* no storage */ }
  return [url, saved].find(m => BW.MODES.includes(m)) || 'real';
};

/* Freeplay, or Story mode (sentences that build a story, one step each) - Real or Silly
   either way. Remembered like the mode, and carried in the game's address as play=story. */
BW.PLAYS = ['free', 'story'];
BW.PLAY_KEY = 'bookworms.play';

BW.savePlay = function (play) {
  try { localStorage.setItem(BW.PLAY_KEY, play); } catch (e) { /* not important */ }
};

BW.choosePlay = function () {
  let url = null, saved = null;
  try { url = new URLSearchParams(location.search).get('play'); } catch (e) { /* no address */ }
  try { saved = localStorage.getItem(BW.PLAY_KEY); } catch (e) { /* no storage */ }
  return [url, saved].find(p => BW.PLAYS.includes(p)) || 'free';
};

/* ---------- how fast the worm goes ---------- */

/* How much quicker each speed is lives in js/config.js (`speeds`); these are just the names,
   slowest first, so the home page can offer them without loading the game's settings. */
BW.SPEEDS = ['slow', 'normal', 'fast', 'zoom'];
BW.SPEED_KEY = 'bookworms.speed';

BW.saveSpeed = function (speed) {
  try { localStorage.setItem(BW.SPEED_KEY, speed); } catch (e) { /* not important */ }
};

/* The address wins, then the remembered choice, then Normal. */
BW.chooseSpeed = function () {
  let url = null, saved = null;
  try { url = new URLSearchParams(location.search).get('speed'); } catch (e) { /* no address */ }
  try { saved = localStorage.getItem(BW.SPEED_KEY); } catch (e) { /* no storage */ }
  return [url, saved].find(s => BW.SPEEDS.includes(s)) || 'normal';
};
