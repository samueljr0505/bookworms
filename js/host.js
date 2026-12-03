/* Bookworms on GitHub Pages (https://samueljr0505.github.io/bookworms/) is pages only: there
   is no Python server behind it, so playing on your own works there, but class races and word
   parties do not - they need tools/serve.py, which runs on Render (render.yaml).

   So on GitHub Pages, a page that needs the server - joining a class, running a race or a word
   party, or a class game - sends the browser to the same page on the Render server instead.
   Everywhere else (this computer, the class link, Render itself) this does nothing.

   It runs first, in the <head>, before the page starts asking a server that is not there. */
(function () {
  const SERVER = 'https://bookworms-5wv6.onrender.com';     // the Render server's address
  if (!/\.github\.io$/i.test(location.hostname)) return;
  const page = location.pathname.split('/').pop();
  const classPage = /^(join|teacher|party|party-teacher)\.html$/.test(page);
  const classGame = page === 'game.html' && /[?&](class|party)=/.test(location.search);
  if (classPage || classGame) location.replace(SERVER + '/' + page + location.search + location.hash);
})();
