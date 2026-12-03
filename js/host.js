/* Bookworms lives on Render (https://bookworms-5wv6.onrender.com, see render.yaml), where
   tools/serve.py runs the AI judge, class races and word parties. GitHub Pages
   (https://samueljr0505.github.io/bookworms/) has no server behind it - no judge - so it only
   forwards: any page opened there goes to the same page on Render, and a link already handed
   out keeps working.

   Everywhere else (this computer, the class link, Render itself) this does nothing. Every page
   loads it first, in the <head>, so a forwarded page never starts up on GitHub Pages. */
(function () {
  const SERVER = 'https://bookworms-5wv6.onrender.com';     // the Render server's address
  if (!/\.github\.io$/i.test(location.hostname)) return;
  const last = location.pathname.split('/').pop();
  const page = /\.html$/i.test(last) ? last : '';            // '' for the home page
  location.replace(SERVER + '/' + page + location.search + location.hash);
})();
