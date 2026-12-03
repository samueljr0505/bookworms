# Bookworms

A Google-Snake-style game that teaches 3rd-5th graders how sentences are built. You steer a worm
around a board covered in words, and build a sentence one block at a time.

Every sentence follows real grammar: a **Subject**, a **Verb**, and if you like an **Object**, a
**Complement** or **Modifiers**, each made of the right kinds of word (*The* + *hungry* + *fox*).
**The worm only eats a word that fits the next spot.** Drive into one that does not and it stays
on the board, and the game says why, right at that word: *"ran" is a Verb. After "The", the
sentence needs a Noun or an Adjective.* Once the sentence is whole, eat a punctuation mark
(**.** or **!**) and it is complete.

The structure keeps the game's world small enough to get right - every sentence a topic allows
can be counted (Animals has about 4.5 billion) - while the creativity comes from five topics
(Animals, School, Food, Fantasy and Sports) and from longer sentences: *The dragon flew.*, *The
dragon quickly flew over the old castle.* and *She gave the knight a golden sword.* are all
sentences of the Fantasy topic. A short [grammar review](review.html) goes over the kinds of word
and the blocks, with a quick check at the end.

Press **Start** and the game asks three questions, one at a time: the **topic**, **Real** or
**Silly**, and how fast the worm goes - then **Play**. Real or Silly means:

- **Real** - the sentence has to make sense, and be about the topic. Every Subject and Object is
  one of the topic's own nouns (no pronouns: *The rabbit jumped into the pond.*, never *They
  jumped to the field.*), a place takes *the* or *a*, and the words have to suit each other.
  After "The mouse carried the", the worm will not eat "horse": *a horse is too big for a mouse to
  carry.* After "The cat jumped", it will not eat "to": *after "jumped", use "into" or "over".*
- **With the AI judge on** (see [The sentence checker](#the-sentence-checker)), Real mode's rules
  only *guide*: it builds with Silly mode's looser shapes - two Adjectives (*my big fluffy
  puppy*), pronouns (*behind me*), any Preposition after a verb - and the judge decides whether
  the finished sentence makes sense. Without the judge, Real mode keeps the strict rules above,
  so nonsense cannot get through.
- **Silly** - the sentence only has to sound right. Any Adjective goes with any Noun, anything
  can do anything, and pronouns are back, so "The pencil ate the gym." and "They gave him the
  pond." are fine sentences. Capitals, word order, *a* / *the* and repeated words still count.

And a **speed**: Slow, Normal, Fast or Zoom. The worm still speeds up a little with every
sentence. The **Speed** button in the game changes it mid-game; a class race always goes at
Normal, so everyone has the same worm.

**The worm's body is the sentence.** Every word you eat is written along the body, one letter per
square, coloured by its part of speech, with a little gap between words. Whichever way the worm
goes, the words read the normal way round - left to right, or top to bottom - and a new word slides
in a letter at a time as the body grows. Long words make you long. Crash into a wall or into yourself and those words fall off
the body and scatter back onto the board for you to collect again.

There is no game over. Nobody gets eliminated.

**Every finished sentence is checked by AI, with the game's rules as the backup.** Bookworms runs
on Google's Gemini on its **free tier** (see [The sentence checker](#the-sentence-checker)). Gemini
reads each finished sentence the way a careful teacher would and has the last word. The free tier
allows **15 new questions a minute** for everyone playing at once, so when that runs out - a whole
class finishing sentences in the same minute - or Gemini is slow or offline, the game's own rules
check the sentence instead, and it still has to make sense. Nobody waits and nothing breaks: the
card under each sentence says which one checked it (*Checked by the AI judge.* or *Checked by the
game's rules.*), and the limit fills up again a minute later. Answers Gemini has already given are
saved and reused, and do not count towards the limit.

Play it at **<https://bookworms-5wv6.onrender.com>** - see [Put it on the internet](#put-it-on-the-internet-free).


## Run it

```bash
./serve.sh
```

Then open <http://localhost:8000>.

You need the little web server because Bookworms reads its words from JSON files, and browsers
refuse to read local files when you just double-click `index.html`. `serve.sh` starts
`tools/serve.py`, a small Python server (Python is already on every Mac), which also answers the
optional sentence judge - see [The sentence checker](#the-sentence-checker) - and keeps the score
for [class races](#class-races).

## Put it on the internet (free)

Bookworms lives at **<https://bookworms-5wv6.onrender.com>**, on [Render](https://render.com)'s free
plan. Render runs `tools/serve.py` there just as `./serve.sh` does here, so everything works:
playing on your own, Story mode, class races, word parties - and the Gemini judge on every
sentence, with the game's rules taking over once the free limit is used up. It updates by itself a
few minutes after every push to `main`.

**<https://samueljr0505.github.io/bookworms/>** (GitHub Pages) still works, but only forwards: any
page opened there goes straight to the same page on Render (`js/host.js`). GitHub Pages has no
server behind it, so it could not ask the judge.

Things to know about the free plan:

- **It sleeps** after about 15 minutes with nobody on it. The next visit wakes it, which takes up
  to a minute - so open the class page a minute before you need it. (A free monitor such as
  UptimeRobot visiting every 10 minutes keeps it awake; that uses about 744 of Render's 750 free
  hours a month.)
- **Class races and word parties are kept in memory.** One that is open when the server sleeps, or
  when a push restarts it, is gone - so do not push to `main` during a class.
- **The judge's saved answers** (`data/verdicts.json`) are lost on every restart. To keep one, copy
  it into the file here and push.
- **Points, worms and stories are kept in each browser**, on that computer - not on the server.

### Setting it up (once)

1. Sign up at <https://render.com> with your GitHub account. Choose **New > Blueprint**, pick the
   `bookworms` repo, and Render reads `render.yaml`. When it asks for `GEMINI_API_KEY`, paste your
   free key from Google AI Studio - it stays on Render, never in the repo. Press **Apply**.
2. If Render gives the server an address other than `https://bookworms-5wv6.onrender.com`, put the
   address it gives into `SERVER` in `js/host.js` (for the GitHub Pages forwarding), and push.
3. GitHub Pages (optional, for the forwarding): the repo's **Settings > Pages**, **Deploy from a
   branch**, branch **main**, folder **/ (root)**, **Save**.

On Render the server knows it is hosted from `RENDER_EXTERNAL_URL`, which Render sets: it then
listens to the internet, and the server's own address is the class link - teachers see
`bookworms-5wv6.onrender.com/join.html` in place of the cloudflared one. On any other host, set
`BOOKWORMS_PUBLIC_URL` to the site's address for the same thing.

## Run the tests

```bash
node tools/test.js
python3 tools/test_judge.py
python3 tools/test_classroom.py
python3 tools/test_party.py
```

`test.js` plays several thousand games with no browser involved and checks the rules hold - most
importantly that the worm never eats a word that takes the sentence off its structure, even when
the player drives into words at random, that every sentence it finishes is correct, and that
every word it refuses comes with a reason.
`test_judge.py` checks the judge's server side with a stand-in for the AI, so it needs no API key
and costs nothing. `test_classroom.py` plays class races against the server with a pretend clock,
so a five-minute race takes no time, and `test_party.py` does the same for [word
parties](#word-parties). `test.js` also builds [class reports](#the-class-report)
from made-up classes - a student who mixes up verbs, one who stops playing, one who repeats a
sentence, one who steers at random - and checks the report says so. See [Docs/How-Requirements-Are-Met.md](Docs/How-Requirements-Are-Met.md) for
what each test proves.

## How to play

| Key | What it does |
| --- | --- |
| Arrow keys or `W` `A` `S` `D` | Steer |
| On a touchscreen: swipe on the board, or the arrows under it | Steer (tap the board to carry on) |
| `P` or `Space` | Pause |
| `R` | New game |

- The strip above the board is the sentence **block by block**: Subject, Verb, then an Object,
  a Complement or a Modifier, each box holding its words in their part-of-speech colours. The box
  the next word goes in has a green border and names the kinds of word that fit there ("Adjective
  or Noun"); boxes still to come show the kinds of word they are built from, and optional ones are
  dashed. If your words turn into a different sentence shape the topic knows, it switches to that one.
- **What to look for, where children are looking.** The **Helper** button switches between:
  - **Bubble** (the default): a small tag by the worm's head - just *[Noun]*, in the colour of
    the Noun tiles ("find a green tile"), or *[. !]* once the sentence could end. It is about the
    size of one word tile, hangs on the side away from where the worm is heading, and pops each
    time it changes.
  - **Banner**: in place of the strip, a big *Find a [Noun]* on the top edge of the board, with
    the sentence so far under it (*The hungry ___*) - or, when a word was refused, why. It pulses
    each time it changes.
  - **Bar**: just the strip.

  Nothing is drawn over the board but the little tag. The game remembers the choice, and
  `helper` in `js/config.js` sets where a new player starts.
- **The worm only eats a word that fits the next spot** - the right kind of word, with the right
  capital letter, not used already, and (in Real mode) making sense with the words before it.
  Drive into any other word and it is **not eaten**: the tile shakes, a pop-up over the worm says
  what was wrong ("Need a Noun!"), and the strip gives the whole reason until the next word is
  eaten. It costs no points, but it ends a streak.
- **Speed** goes round Slow, Normal, Fast and Zoom, and the game remembers it for next time.
- Hints start off. Turn them on with the **Hints** button and the words the worm would eat get a
  dashed white outline.
- **Once the sentence is whole, eat a punctuation mark and it is complete.** A mark eaten too
  early is refused like any other word ("Not finished yet! What happens? Add a Verb."). The worm
  stops while the sentence is read back against the checklist - capital letter, subject, verb,
  sounds right, makes sense, end mark - then it goes up on your list and scores 20 points. Press
  an arrow key to carry on.
- After a crash the game holds still for a moment so you can see what you hit, *then* the words
  scatter. Steering is locked during that pause, so you cannot drive into the same wall twice.
- Sentences **in a row** built without a refused word earn a streak bonus, shown with a 🔥 in the
  sidebar.

## The worm shop

Every correct sentence's points are also **saved up** (the ⭐ in the top corner) to spend in the
shop, `shop.html`, on things for the worm to wear:

| Slot | What there is |
| --- | --- |
| Colors | the eight original colours are free; six more (Cotton Candy, Lava, Royal...) are bought |
| Hats | party hat, flower, cap, bow, beanie, top hat, viking helmet, crown, wizard hat |
| Glasses | reading glasses, 3-D, sunglasses, monocle, heart and star glasses |
| Neckwear | bow tie, bandana, scarf, gold medal |
| Patterns | stripes, spots, rainbow, shiny gold, galaxy |
| Trails | sparkles, bubbles, hearts, music notes, confetti puffing out behind the worm |
| Boards | the garden lawn is free; notebook, chalkboard, candy shop, beach, cozy cabin, snow day (with falling snow) and outer space (with twinkling stars) are bought |

- Tap anything to **try it on** in the dressing room before buying. Buying takes two taps, so
  nothing is bought by accident, and the worm puts it on straight away.
- Saved points only go up by playing and down by buying. Prices run from 100 to 1000; a
  sentence is worth 20 (more on a streak).
- The game's sidebar shows the cheapest thing not bought yet, with the worm already wearing it,
  and says when you can afford it.
- The words written on the body always keep their part-of-speech colours. Patterns show on the
  head, on the plain squares, and as a rim around each letter.
- Everything is saved in the browser (`localStorage`), so it belongs to that browser on that
  computer. To give a player points for testing, run this in the browser console:
  `BW.closet.earn(500)`.

## Stories

Playing on your own, the sentences build a **story**, one sentence at a time. Each sentence of
the story has a **step** it must do, shown in the purple bar above the board (*Sentence 3 of 5 -
Introduce a problem*) and as a checklist in the sidebar:

| Sentence | Step | Checked by |
| --- | --- | --- |
| 1 | Introduce a character | the game - the subject is a person or an animal (*The fox...*, not *A stick...* or *She...*) - and the judge |
| 2 | Describe the setting | the game - it has a place word (*barn*, *castle*, *kitchen*...) - and the judge |
| 3 | Introduce a problem | the judge - something goes wrong |
| 4 | Develop the story - what does the character do about it? | the judge - a character does something |
| 5 | Resolve the problem | the judge - it is solved, or ends well |

**A sentence goes into the story only when it does its step.** One that does not is turned down
for the story - its words drop back onto the board and the same step comes up again, with the
reason on the check card (*Step 1 of 5: Introduce a character. A character is a person or an
animal...*). Doing the step earns a small bonus (`points.goal`, 5) and a ⭐ on the checklist. The
rule the judge holds each step to is the step's `judge` text in `data/stories.json`, and its
answers are saved under `steps` in `data/verdicts.json` (a teacher can overrule them there, like
any other answer). With no judge (the free GitHub Pages version), the game checks steps 1 and 2
itself and takes steps 3 to 5 on trust.

**The story is the child's own.** No story is picked in advance and none is named - the child
gives it a title at the end. The first person or animal the story meets becomes its character,
and the board keeps bringing that character back, so the story stays about them. (Ready-made story ideas - *The Lost Crown*, with a
few of the topic's words for each sentence - are still in `data/stories.json`; `storyIdeas: true`
in `js/config.js` turns them back on.)

After 5 sentences, the check card offers **Make a story** or **Keep playing** (a
stray arrow key does not skip it). The story screen has the sentences already in the
**Beginning** (character, setting), the **Middle** (problem, developing) and the
**End** (resolution), each tagged with its objective. The player can drag them into a different
order - or tap one, then tap where it goes - move one to *Left out*, and give each a **joining
word** (*Once upon a time, One day, First...* / *Then, Suddenly, Meanwhile, Luckily...* /
*Finally, In the end, From then on...*, or one of their own); the sentence then carries on in small letters: *Suddenly, the
dragon roared.* **Read my story** shows it as three paragraphs, and saving it earns 50 points and
puts it in **My stories** (`stories.html`, linked from the start page and the game). Then the
game counts down 3-2-1, and the next story starts with a new idea.

The words on the story screen are the ones the player built with the worm, and they stay -
the point is building the sentences in the game. The one kind of word that can be changed is a
**determiner**: each *the*, *a* (or *an*) and *my* on a card is a little menu, so *"A duck waited
in a field!"* can become *"The duck waited in a field!"* once the duck is already in the story
(*a* turns into *an* before a vowel by itself, and ↺ puts the worm's word back). 💡 **Tips**
under the cards point out what makes a story of separate sentences sound awkward:

- meeting someone twice - *"A duck..."* when the duck is already in the story: *You already met
  the duck, so now it is "the duck" - "a" is for something new.* with a **Fix it** button;
- the same joining word twice (*After that... After that...*).

Any sentence can be **changed**, too: ✏️ on a card opens the same builder with that sentence's
words already in it - ⌫ takes words back, new tiles go on, an end mark finishes it - and the new
version takes its place, tagged *✏️ changed*; ↺ undoes it. Whatever is built on the story screen
is checked the way the game checks every sentence: by the rules, and by the AI judge when it is
on - if the judge turns it down, the builder stays open with its reason.

Sometimes a story needs a sentence the worm never made - something to get from one event to
the next. **＋** on a card (or **＋ Add a sentence** under a part) opens a little **sentence
builder** right there: the topic's words as tiles in their part-of-speech colours, tapped in
order and finished with an end mark. It plays by the game's rules - a word that does not fit is
refused with the game's own reason (*"the" is a Determiner. After "The dog", the sentence needs an
Adverb, a Verb or the word "was".*), Real mode still has to make sense, and **Hints** outline the
words that fit. So every sentence in a story is still built word by word. A built sentence is
tagged *✨ Your own sentence*; it can be moved and left out like the rest, and earns no points of
its own.

When the topic's words are not enough, **＋ My own word** adds one to the builder's word bank:
the player types the word (one word, letters only, not one the bank has) and picks what kind it
is - *Noun - a person or animal*, *a thing*, *a place*, *Adjective*, *Verb - an action*, *Verb -
done to something*, *Adverb*. It joins that kind's list, so the game's shapes decide where it can
go like any other word: *A goose waddled to the pond.* works, *The waddled...* is refused. The
words go into a copy of the topic, for this story only - the game's board never changes. (Real
mode's makes-sense rules leave words they do not know alone, so a new word is never blocked for
not being in the topic's meaning section.)

Joining words: each part has a longer list (*Long ago*, *Meanwhile*, *Luckily*, *Just then*, *The
next day*, *From then on*...), and **✏️ My own...** at the bottom of the menu takes a typed one -
up to five words, letters only; it gets its capital letter and its comma by itself.

The story is saved as the player left it.

To add an idea, add an entry to a topic's list with words for every objective; `node
tools/test.js` checks every word is a word of that topic and that each idea offers a character
and a place. To change the objectives, edit `goals` - `check` is `character`, `setting` or
left out. Stories are for playing on your own: class races and word parties run on one shared
clock, so they never have one. `stories: false` in `js/config.js` turns them off, and
`points.story` is what a story is worth. Stories are saved in the browser, like the shop's points.

## Class races

A whole class plays at once, every child on their own board, racing to build the most correct
sentences before the time runs out. The teacher puts the leaderboard up on the board.

1. **The teacher** starts the server (`./serve.sh`) on their computer, clicks **Run one
   (teachers)** at the bottom of the home page (`teacher.html`), and picks a topic, Real or
   Silly, and how long the race lasts (2, 3, 5 or 10 minutes). Opening the class makes a
   **link** for it, and the page shows the link and a four-letter code.
2. **Each student** goes to the link on their own computer - something like
   `butler-wrist-sisters-soft.trycloudflare.com` - and types the code and their first name. Their
   game opens and waits, and their name pops up on the teacher's screen.
3. The teacher presses **Start the race**. Every game counts down together, then the clock runs.
   Nobody can pause it or start over.
4. Each student plays on their own board, exactly as in an ordinary game. Every sentence the
   checker passes moves them up the board. The sidebar shows the time left and a **mini
   leaderboard**: the top five, and the student's own place if they are further down.
5. The teacher's screen shows the **class leaderboard** live, biggest score first, with a bar for
   each student. Click a name to see every sentence that student wrote. A 💤 by a name means that
   student has not steered for over a minute - stepped away, stuck, or lost the connection.
6. When the time is up every game stops. A sentence whose ending mark was eaten before the bell
   still counts. The teacher sees the top three on a podium and can **print what the class
   wrote**, open the **[class report](#the-class-report)**, then **race again** (same class,
   everyone back to nought) or change the topic or time.

The rules:

- The leaderboard counts **finished sentences** (the worm only finishes correct ones). Two
  students on the same score share the place, and the one who got there first is listed first.
  Nobody has a place until they have a correct sentence.
- Students on the board are shown by first name only. Names are cut to 16 letters, and two
  students cannot have the same one ("Add the first letter of your last name").
- The teacher can take a student out of the class with the **✕** next to their name, before the
  race starts (press it twice - the first press asks). That student can join again. **End the
  race now** and **Close this class** also ask with a second press, not a pop-up box, because
  some browsers never show pop-ups and just answer "no".
- Points a student earns in a race also go into their shop savings, as in an ordinary game.
- **A sentence a student has already written in this race scores nothing** - no place on the
  board, no points. The game says so ("Already on your list!"), and the teacher still sees it,
  marked as a repeat. Writing the same easy sentence over and over is no way to win. (In an
  ordinary game repeats still score.)


**The link.** Students reach the teacher's computer through a link, because school Wi-Fi often
will not let one computer reach another - but it lets everyone reach the internet. Cloudflare's
free `cloudflared` program makes the link; the teacher's computer needs it once:
`brew install cloudflared`. (If it is missing, the teacher's page says so and has a **Try
again** button - no restart needed after installing it.)

- The link opens when the teacher opens a class. It is new and random every time, so nobody can
  find it unless the teacher gives it out, and on its own it opens the join page.
- It closes when the teacher presses **Close this class**, or stops the server. After that it
  never works again; the next class gets a new one.
- Only the computer running Bookworms can open or close it. Nobody using the link can.
- The server itself only listens to the teacher's computer. Nothing on the Wi-Fi can reach it
  directly - only through the link.

While a link is open, **anyone who has it can open the game** - the repository being private on
GitHub has nothing to do with it - and anyone who also has the code can join that class. What
they cannot do:

- see anything but the game itself. The server only hands out the pages, `css/`, `js/` and
  `data/`. The `.git` history, `tools/`, `Docs/` and anything else in the folder get "not
  found". (The game's own files are visible to every player - a browser has to download a page
  to show it.)
- see the API key. It is read from `ANTHROPIC_API_KEY` on the teacher's computer and never sent
  anywhere but Anthropic. If the AI judge is on, though, sentences from the link use it (at most
  30 new questions a minute).
- run the race. Only the browser that made the class can start it, end it or remove students.
- score for someone else. Each student's browser has its own secret seat.

So the risk is someone who has the link joining a class they should not, for example with a
silly name. The teacher sees every name as it arrives and can remove it.

**What is kept, and where.** The server keeps each class in memory: the code, the settings, the
students' first names, their sentences, and - for the class report - the words each student's
worm refused and why, how many of each kind of word it ate, crashes, and which quarter-minutes
they were steering in. Only the teacher's browser is ever sent any of it; students see names and
scores. Nothing is written to disk. Racing again starts it all afresh, and a class disappears
when the server stops, or after 12 hours without anyone looking at it - so print the report to
keep it. Each browser remembers its own seat (or, for the teacher, the class's key) so a reload
carries on where it was.

**Cheating.** Each student's browser reports its own sentences, so a student who knows how to
use the browser's console could send made-up ones. The teacher would see them: every sentence on
the board can be read by clicking the student's name. The same goes for what the class report is
made from, so read it as a guide, not a record.

### The class report

Once the time is up, **📊 Class report** shows how each student did - for planning the next
lesson, and for one-to-ones. **🖨️ Print the report** prints it (or saves it as a PDF from the
print box), with every sentence each student wrote under their card.

- **What stands out** - a few findings in plain words: the mix-up the most students made ("3
  students more than once put a Verb where a Noun or an Adjective was needed. A quick whole-class
  look at where Verbs go could help."), a skill many are still practising, one most have down,
  how long sentences were, and who is worth a check-in.
- **Skills at a glance** - a grid: each student down the side; across the top each kind of word
  (Determiners, Adjectives, Nouns, Verbs, Adverbs, Prepositions, and Pronouns in Silly mode),
  then Ending, Capitals and, in Real mode, Making sense. Each box is **Strong**, **Okay**,
  **Practice**, **–** (too few tries to say) or **?** (not enough focused play to judge). Capitals
  and Making sense can also be **✓** (no slips seen): the board seldom offers those mistakes, so
  a student with none may never have met one, and that is not called Strong. Hover over a box
  for the numbers behind it.
- **A card for each student** - strengths, what they are working on (each mix-up with an example,
  like *"ran" right after "The"*), one **next step** to try with them, their best sentence, their
  pace next to the class's, and everything they wrote.

How a box is worked out, so it can be explained to anyone: every word the worm ate counts as
*placed right*; every word it refused for being the wrong kind for that spot counts as *in the
wrong spot*. Right nearly every time (at most 1 in 5 wrong) is Strong; more than 2 in 5 wrong,
at least three times, is Practice; in between is Okay; fewer than 4 tries is "–". Ending counts
trying to end a sentence before it was finished; Capitals counts "the" to start or "The" in the
middle; Making sense counts words that do not go together. The rules are at the top of
`js/report.js`.

**How engaged each student was is kept apart from their skills**, under **Worth a look** on
their card:

- **Mostly quiet / partly active** - the game notes which quarter-minutes of the race a student
  pressed a key in. Steering in under 70% of them is "partly active"; under 35% is "mostly
  quiet". A student who joined late is only timed from when they joined.
- **Repeats** - "Wrote "The cat ran." 6 times". Repeating the same sentence does not count as a
  strength either.
- **Random steering** - lots of refused words, spread evenly over every kind of word, and few
  eaten. A real mix-up is narrow ("always a Verb after "the""); random driving is the same
  everywhere. Then that student's skills are all **?**: random steering says nothing about
  grammar, so the report does not guess.

None of this is proof - a slow computer or a bad day looks the same - and nothing is shown to
the student. It is there so the teacher knows who to sit with.

**What it cannot tell.** The worm never stops, so some refused words are accidents rather than
choices; that is why a skill needs several tries and a mix-up needs to happen at least twice
before it is mentioned. And it is ten minutes of a game, not a test: the report says so at the
top.

**Try it on your own.** `tools/demo-class.js` fills a class with eight pretend students who each
play a different way (one strong, one who mixes up verbs, one who misplaces describing words, one who ends sentences too early, one
who repeats, one who stops after twenty seconds, one who steers at random...):

1. `./serve.sh`, open the teacher's page and open a class - 2 minutes is plenty.
2. In another terminal: `node tools/demo-class.js BCDF` (your class's code).
3. Press **Start the race**, wait for the bell, and press **📊 Class report**.

They play through the game's real rules and talk to the server exactly as a browser does. You can
join and play alongside them.

## Word parties

A class game in rounds, where **the students' own words become the board**. The teacher clicks
**Run a word party (teachers)** on the home page (`party-teacher.html`), picks a topic and opens
the class; students join with the link and the code on the same join page as a race.

1. **Write.** The teacher puts up a prompt - *"Something strange happened in the library. What
   was it?"* - and each student fills in a sentence frame on their own computer:
   **The** [Adjective] [Noun] [Verb] **the** [Noun] [Adverb]. The second Noun and the Adverb are
   optional. Each box says what kind of word goes in it, so every word arrives already labelled.
2. **Approve.** The answers pop up on the teacher's screen as cards. **✓ Yes** puts the words in
   the class word bank; **↩ Send back** lets the student change them and send them again.
   Clicking one word strikes just that word out. Students never see each other's words here.
3. **Build.** The teacher puts up a new prompt - *"What did the substitute teacher find?"* - and
   a time, and the approved words are chopped up into the **word bank**. Every student plays the
   snake game on a board of the class's words, with the topic's little words (*the, into, him,
   was*) to hold them together. It plays like Silly mode: the worm only eats a word that fits the
   sentence's structure, and *"danced"* will not take an object while *"chased"* needs one
   (a Verb goes in the bank as one or the other, depending on whether its student filled in the
   second Noun). When a kind of word is thin - nobody wrote an Adverb - the board tops it up
   with the topic's own words, so a sentence can always be finished.
4. **Vote.** When the time is up each student picks the sentence they want the class to see
   (their last one, if they do not pick). The teacher opens the vote: the sentences go up
   without names, lettered A, B, C... on the big screen, and everyone votes on their own
   computer - but not for their own. They can change their vote until the results.
5. **Results.** The names come out, the winner gets a 🏆, and every vote is a point on a score
   kept across rounds. Then **New round** (new words) or **Build again** with the same bank.

The rules that keep it classroom-safe: every word on the class screen was approved by the
teacher or is one of the topic's own words, and the server turns down a sentence with any other
word in it. A word party and a class race never share a code. Like a race, a party lives in the
server's memory.

## The sentence checker

A sentence is checked **word by word, as it is built** (`js/checker.js`, on the grammar engine in
`js/grammar.js`). Before the worm eats a word, the game asks whether it fits the next spot of a
sentence shape the topic knows - the same list a teacher uses for a complete sentence, one word at
a time:

- **Sounds right** - is it the right kind of word for the next spot? *"ran" is a Verb. After
  "The", the sentence needs a Noun or an Adjective.* *An Adjective goes before the Noun it
  describes: "big dog", not "dog big".* *"chased" needs an object first: chased what?*
- **Capital letter** - *"The" has a capital letter, so it starts a sentence. In the middle of one,
  look for "the".*
- **Makes sense** - is it new, and does it go with the words before it? *"happy" is already in
  your sentence.* *"small" and "tall" do not go together: someone cannot be tall and small at
  once.* *"big" does not go with "tasted". Adjectives that do: "sweet", "fresh", "warm" or "cold".*
- **Subject, Verb and End mark** - a punctuation mark is only eaten once the sentence is whole,
  and only one that suits it: *Not finished yet! What happens? Add a Verb.*

A word that fails is refused with that reason, pinned to the word, and the sentence is left as it
was. `refuse()` in `js/checker.js` works out the reason; `tools/test.js` drives into thousands of
random words and checks that every refusal has one, that every word eaten keeps the sentence on
its structure, and that every sentence finished is correct.

Each topic says which words fit where and which words cannot share a sentence, so the rules catch
nonsense too. In Real mode the topic's `meaning` section catches sentences that sound right but
could not happen (see [Real mode: what makes sense](#real-mode-what-makes-sense)):

- "The mouse carried the horse." - *a horse is too big for a mouse to carry.*
- "The knight flew over the castle." - *only a dragon has wings to fly.*
- "The boy was a teacher." - *a boy cannot be a teacher.*

When punctuation completes a sentence, `check()` reads it back as a checklist on the card, so the
child sees why it is a complete sentence. "Makes sense" is left for the child to check by reading
it out loud - unless the judge has looked at it.

**The structure is the point.** A sentence the topic's shapes do not include is refused, even when
it is good English - "The big fluffy dog ran." has room for one Adjective - and the creativity
comes from the topics and from longer sentences instead. That keeps every sentence the game can
make countable and checkable without an internet connection.

**The judge (`tools/judge.py`)** - on for the live site, with a free Gemini key (it can also
run on Claude, and the game works without it). An AI reads each
finished sentence the way a careful teacher would, and **has the last word**: the rules guide the
worm word by word, and the judge decides whether the finished sentence counts. It asks two
questions, matching the two modes:

- **Does it sound right?** Both modes. A sentence that does not is wrong, with the judge's reason
  and a fix.
- **Could it really happen?** Real mode only. Only people and animals feel, think or do things on
  purpose, an animal only does what it really can, and words have to suit what they describe -
  *"The pancake looks happy."* and *"The apple tastes big."* are turned down, with a tip (*"The
  pancake looks warm."*). Fantasy creatures do what they do in stories. Silly mode never asks:
  there, *"The pancake looks happy!"* is a fine sentence.

Without the judge the game works as it always did: Real mode's strict rules check meaning instead.
**And when the judge is on but cannot answer a sentence** - a class has used up Gemini's free limit
of 15 a minute, the internet drops, it is too slow - that sentence still has to pass Real mode's own
meaning rules (*a horse is too big for a mouse to carry*), so nonsense never gets through just
because the judge was busy. (Their wording rules - which Preposition after a verb - are left out
there: those are the judge's call.)

### Turning the judge on

1. Get an API key from the Claude Developer Platform (<https://platform.claude.com>). You add a
   payment method there, and you can set a spending limit.
2. Install the one package the judge needs, and give it the key:

   ```bash
   pip install -r requirements.txt
   export ANTHROPIC_API_KEY=your-key-here
   ./serve.sh
   ```

3. The terminal prints `judge: on`, and the game's sidebar says sentences are checked by the rules
   *and* an AI judge. If something is wrong, the terminal says what (no key, key not accepted, and
   so on) and the game carries on with its rules.

Try one sentence from the command line first:

```bash
python3 tools/judge.py animals The quick bird jumped quickly
```

### Using a free Gemini key instead

The judge can also ask Google's Gemini. A key from Google AI Studio
(<https://aistudio.google.com>) works on the free tier, and nothing has to be installed - the
judge talks to Gemini with Python's own standard library:

```bash
export GEMINI_API_KEY=your-gemini-key-here
./serve.sh
```

`export` only lasts as long as that terminal window. To have the key there every time, put it in
a file called `.env` in the project folder instead - one line, `GEMINI_API_KEY=your-gemini-key-here`
- and `./serve.sh` reads it whenever it starts. Git ignores `.env`, so the key is never committed.

The terminal prints `judge: on, using gemini-3.5-flash-lite (Gemini)`. When `GEMINI_API_KEY` is
set, Gemini is used; `BOOKWORMS_JUDGE_PROVIDER=claude` (or `=gemini`) picks one outright, and
`BOOKWORMS_JUDGE_MODEL` picks a different Gemini model.

Two things to know about the free tier:

- **Limits.** Google caps free requests per minute and per day (see your project's limits in AI
  Studio - 15 a minute and 500 a day for Gemini 3.5 Flash-Lite when this was written). The judge
  asks Gemini at most 15 new questions a minute (`BOOKWORMS_JUDGE_PER_MINUTE` changes it). When the cap is hit, that sentence is checked by the rules alone and the judge keeps
  going; sentences it has answered before cost nothing, because answers are saved.
- **Data.** Google's terms say free-tier requests may be used to improve its products and may be
  read by human reviewers. The judge only ever sends the words of a sentence and the topic's word
  list - never a name or anything about who is playing - but check with your school before using
  the free tier with a class. Paid Gemini usage is not used that way.

Try one sentence from the command line:

```bash
python3 tools/judge.py animals The quick bird jumped quickly
```

### What it costs

The judge uses the Claude API, which is pay-as-you-go and billed separately from any Claude.ai
subscription. Each question is small (a short sentence, the topic's word list, and instructions
that are cached between questions), so the estimate is **about half a cent to a cent per new
sentence** with the default model, Claude Opus 5.5 - roughly $3-13 per 1,000 new sentences. That
is an estimate, not a measurement: check the usage page on the platform after your first few
tries. Things that keep it down:

- **Every answer is saved** in `data/verdicts.json` and never asked for again, so a sentence costs
  something only the first time anyone in the class writes it.
- **A cheaper model** is one setting away: `export BOOKWORMS_JUDGE_MODEL=claude-haiku-5-5` before
  `./serve.sh` is roughly 30 times cheaper (well under a dollar per 1,000 sentences). It may make
  more mistakes on subtle meaning calls, so try it on a handful of sentences first.
- The server asks at most 30 new questions a minute (`BOOKWORMS_JUDGE_PER_MINUTE`), and only about
  sentences made of the game's own word tiles, so nobody can use it to ask anything else.
- The judge verifies a sentence once it is finished - when a punctuation mark is eaten - so each
  new sentence is one question; the card says "The judge is reading it..." for a second or two.
  `judgeEarly: true` in `js/config.js` asks as soon as the words could be a whole sentence
  instead, so the answer is usually ready at the end mark, but it costs a question for every place
  the sentence could have stopped ("The dog ran", then "The dog ran quickly").

### No API key? Two free options

- **A teacher's answer key.** `data/verdicts.json` is a plain file of sentences and verdicts, and
  the game reads it with no server and no internet. Add a sentence by hand, and from then on every
  child who writes it gets that answer and reason:

  ```json
  "The quick bird jumped quickly": {
    "grammatical": true, "makes_sense": false, "by": "teacher",
    "feedback": "Quick and quickly say the same thing twice. Try a different Adjective!",
    "suggestion": "The hungry bird jumped quickly."
  }
  ```

  The same file is where the judge saves its answers, so a teacher can read through what it said
  and overrule any of it. The judge never overwrites an entry marked `"by": "teacher"`. Like the
  judge's, a teacher's answer adds a note to the card; it does not fail a sentence the worm built.
- **Tighter word lists.** In `tools/build-topics.py` a topic can say which words fit where (in
  Food, "tastes" only takes taste words and rice never takes "A") and list `clashes`: pairs of
  words that cannot share a sentence, with the reason the child is told -
  `["waited", "quickly", "waiting is not something you can hurry"]`. The worm then refuses the
  second word with that reason. Run `python3 tools/build-topics.py`, then read a sample with
  `python3 tools/list-sentences.py school` and add a clash for anything that reads wrong.

### What is sent to the AI

Only the words of the sentence and the topic's word list. No names, no class, nothing about who
is playing. The API key stays in the terminal running `serve.sh` and is never sent to a browser.

## Files

```
bookworms/
  index.html            the start page: your worm, and Start
  setup.html            the game's settings, one question at a time: topic, Real or Silly, speed
  game.html             the game itself (game.html?class=BCDF is a class race, ?party=BCDF a word party's build)
  shop.html             the worm shop: spend points on hats, glasses, colours and more
  join.html             a student joins a class race or a word party with the teacher's code
  teacher.html          the teacher runs a class race: the code, Start, the leaderboard
  party.html            a word party on a student's computer: write words, vote, see the results
  party-teacher.html    the teacher runs a word party: prompts, approving words, the vote
  how-to-play.html      how to play, for the players
  review.html           a short grammar review: kinds of word, the blocks, little rules, a quick check
  stories.html          My stories: every story saved in this browser
  serve.sh              starts the local web server
  render.yaml           how Render runs the server online (see Put it on the internet)
  requirements.txt      the one Python package the (optional) judge needs
  Docs/
    Requirements.md              what the game has to do
    How-Requirements-Are-Met.md  how each one was built
    Design-Patterns.md           the patterns used, where, and what was left out
  css/home.css          styling for the start page and the settings page
  css/style.css         styling for the game
  css/how.css           styling for the how-to-play page (and the base of the grammar review)
  css/review.css        styling for the grammar review
  css/shop.css          styling for the shop
  css/class.css         styling for the join page and the teacher's page
  css/party.css         styling for the word party's pages, on top of class.css
  css/story.css         styling for stories: the sidebar idea, the story screen, My stories
  data/
    topics.json         the topics offered on the settings page
    topics/*.json       THE WORDS AND SENTENCE SHAPES, one file per topic (from tools/build-topics.py)
    verdicts.json       the judge's saved answers, and the teacher's answer key
    worms.json          the worm colours - the ones with a price are bought in the shop
    shop.json           everything else the shop sells, and what it costs
    stories.json        story objectives, and story ideas for each topic with words for each objective
  js/
    home.js             the start page: your worm and the points bank
    setup.js            the settings page: one question at a time, then Play
    shop.js             the shop page: trying on, buying, wearing
    closet.js           saved points, what has been bought, what is being worn
    worm-skin.js        which worm and topic were picked (shared by every page)
    host.js             on GitHub Pages, forwards every page to the Render server
    worm-art.js         draws the worm and everything it wears, plus particles (shared by every page)
    board-art.js        draws the boards from the shop (shared by the game and the shop)
    config.js           tweakable numbers: speed, board size, rules, points
    util.js             random-number helpers and the sound effects
    grammar.js          sentence-shape language: which shapes the words fit, what could come next,
                        and which block (Subject, Verb, Object...) each word is in
    sense.js            Real mode: does the sentence make sense (sizes, who can do what)
    checker.js          why a word cannot be eaten; reads back a finished sentence; adds the judge's note
    judge.js            asks the judge: saved answers first, then the server
    review.js           the grammar review's quick check
    worm.js             the worm: its squares, turning, growing, shrinking
    board.js            word tiles: choosing them and finding space for them
    render.js           the game board: tiles, the gliding worm, pop-ups and confetti
    game.js             the game loop and all the rules
    main.js             loads the JSON, starts the game, updates the panels and the check card
    classroom.js        class races: talking to the server, the class clock, remembering your seat
    race.js             a class race in the game: waits for Start, sends sentences and moves, the mini leaderboard
    party.js            word parties: the sentence frame, prompts, and the board made of the class's words
    party-play.js       a word party's build in the game: the class clock, sending sentences, picking one
    party-student.js    the word party page on a student's computer
    party-teacher.js    the word party page on the teacher's computer
    join.js             the join page
    teacher.js          the teacher's page: setup, who is here, the leaderboard, the podium, printing
    report.js           the class report: each student's skills, mix-ups, strengths, next step, engagement
    report-view.js      draws the class report on the teacher's page
    story.js            stories: the objectives and their checks, joining words, the shelf of saved stories
    story-view.js       the story screen: drag sentences into a Beginning, a Middle and an End
    stories.js          the My stories page
  tools/
    serve.py            the local web server: the judge at /api/judge, class races at /api/class,
                        word parties at /api/party
    judge.py            the sentence judge: asks Claude, saves the answers
    classroom.py        class races: codes, who has joined, the clock, the leaderboard, the report's data
    test.js             headless checks of the game, no browser needed
    test_judge.py       checks of the judge, no API key needed
    party.py            word parties: the rounds, approving words, the word bank, sentences, votes
    test_classroom.py   checks of class races, with a pretend clock
    test_party.py       checks of word parties, with a pretend clock
    demo-class.js       pretend students, for trying a class race and its report on your own
    build-topics.py     writes the topic files
    list-sentences.py   prints a sample of a topic's sentences for a person to read
```

Files load as plain `<script>` tags in that order and share one global called `BW`. No build
step, no npm install, no framework - open a file, change it, reload the page. The judge is the
only part that needs anything installed, and the game runs without it.

## Growing it

### How a sentence is built

Every topic shares one grammar, made from the building blocks of a sentence:

| Block | What it is | Examples |
| --- | --- | --- |
| **Subject** | who or what the sentence is about: a Determiner + (Adjective) + Noun, or (Silly mode) a Pronoun | *The brave knight*, *She* |
| **Verb** | what happens, or *was* / *were* | *flew*, *found*, *was* |
| **Object** (optional) | who or what gets the action; giving verbs take two | *found **the map***, *gave **him** **a sword*** |
| **Modifiers & Complements** (optional) | an Adverb before or after the verb, a Preposition and a place, or a complement after *was* | *quickly*, *into the dark cave*, *was **a wise wizard*** |

So there is never one recipe to follow: *The dragon flew.*, *The dragon quickly flew over the old
castle.* and *She gave the knight a golden sword.* are all sentences of the Fantasy topic. The
shapes live in `grammar()` in `tools/build-topics.py`. A capital letter is part of the lesson:
**The** and **the** are both tiles, and only one fits at the start of a sentence.

The strip shows each word in its block. `blocksOf()` in `js/grammar.js` reads the block off the
kinds of word and where they sit, the way a teacher marks up a sentence: everything before the
Verb is the Subject, an Adverb is a Modifier, the first phrase after *was* or *tastes* is the
Complement, a Noun or Pronoun phrase after any other verb is an Object, and any other Preposition
starts a Modifier. A shape's `blocks` list (`["Subject", "Verb", "Object", "Modifier?"]`) adds the
optional blocks it has room for.

### Add words, or a topic

Topics are made by `tools/build-topics.py` - edit the `TOPICS` table there, never the JSON files
it writes - then run:

```bash
python3 tools/build-topics.py
python3 tools/list-sentences.py fantasy
node tools/test.js
```

A topic is just word lists. Which list a word goes in decides where it may go:

| List | Holds | Goes |
| --- | --- | --- |
| `noun` | beings - people, animals, creatures | subject or object |
| `thing` | things you can carry, find and give | object |
| `mass` | things you cannot count - rice, soup | with *the* / *my*, never *a* |
| `place` | places | after a Preposition, or seen / found |
| `adjective` | describes anything - big, old | before any noun |
| `mood` / `quality` | describes beings only / things only | brave knight / shiny sword |
| `move` / `stay` | verbs that go somewhere / stay put | *ran into the cave* / *slept in the cave* |
| `take`, `push`, `see`, `use`, `give` | verbs that take an object - of the right kind | *carried him*, *kicked the ball*, *found the cave*, *ate the pie*, *gave him a map* |
| `motionPrep` / `placePrep` | where something went / where it was | *into*, *toward* / *in*, *near* |

Determiners, pronouns and *was* / *were* are shared by every topic. A topic can narrow what one
kind of verb takes (in Sports, *kicked*, *hit* and *caught* only take a ball) and add shapes of its
own (Food's *The soup tastes warm.*).

Then read the sample from `list-sentences.py`. Anything that reads wrong is usually two words
that cannot share a sentence - add them to the topic's `clashes` with the reason a child should
hear:

```python
["swam", "gym", "you cannot swim in a gym"],
```

The worm refuses the second word with that reason, the hints never lead to it, and the tests
check that a correct sentence can still always be finished.

### Real mode: what makes sense

The word lists already keep beings, things and places apart. The `MEANING` table in
`tools/build-topics.py` says which of them go together, and `js/sense.js` checks it as each word
is eaten - so the hints never lead to nonsense, and a wrong word gets a reason pinned to it:

| Field | Says | Example |
| --- | --- | --- |
| `tags` | names groups of words | `"flyer": ["dragon"]` |
| `size` | how big something is: 0 you hold it, 1 a mouse, 3 a person, 5 a giant | `"horse": 5` |
| `holds` | the biggest size that fits in / into / inside / through / under a place | `"nest": 1` |
| `verbs` | `who` can do it, `what` it is done to, `bigger` for carry-like verbs, and the `why` | `"flew": {"who": ["flyer"], "why": "only a dragon has wings to fly"}` |
| `adjectives` | what an Adjective can describe | `"tall": {"what": ["being"]}` |
| `canBe` | "The boy was a ___" | `"teacher": ["friend", "reader"]` |

Clashes and the fields above list what does *not* fit. Most awkward sentences, though, come from
pairs nobody thought to list - "hid under the pond", "jumped to the field", "raced slowly", "my
girl" - so the `FITS` table next to `MEANING` lists what *does* fit, and anything it leaves out is
refused:

| Field | Says | Example |
| --- | --- | --- |
| `where` | the Prepositions each place takes | `"pond": "into toward to in near"` |
| `after` | the Prepositions that can follow a verb (a verb not listed takes any) | `"jumped": "into over"` |
| `adverbs` | the verbs each Adverb goes with | `"slowly": "walked crawled hopped ..."` |
| `my` | the nouns *my* goes with: pets, family and things | `"cat dog rabbit ... thing"` |

A verb in `MEANING` can also say `"puts": True`: after "buried the bone", only the bone goes into
the hole, not the dog.

A list names words or tags, and `"!"` rules one out (`"who": ["!horse"]`). A word the table does
not mention is never blocked. `build-topics.py` refuses to build if the table names a word the
topic does not have.

To see what a topic really produces, play a few sentences in Real mode, or let the engine build
some: `node tools/test.js` prints a sample for every topic.

Silly mode uses a looser copy of the sentence shapes, and every word including the pronouns, that
`build-topics.py` writes into each topic file under `"silly"`, and ignores the meaning table and
the meaning clashes.

`tools/list-sentences.py` still samples by shape and clashes only, so it can show sentences that
Real mode's meaning table would turn down.

### Add a worm colour

Add an entry to `data/worms.json` and it appears in the shop's Colors, free to wear, immediately:

```json
{ "id": "coral", "name": "Coral", "body": "#f2857a", "head": "#c9524a" }
```

Give it a `"price"` and it has to be bought before it can be worn. `body` colours the worm's plain squares (lightening towards the tail) and `head` colours
its head. The squares carrying letters keep their part-of-speech colours, with the worm colour
as a rim around them.

### Add something to the shop

Add an entry to `data/shop.json` - `slot`, `id`, `name` and `price` - then draw it in
`js/worm-art.js`: hats in `hat()`, glasses in `glasses()`, neckwear in `neckwear()`, patterns in
`bodyFill()` / `patternMarks()`, trails as a particle kind in `Particles`, and boards in
`js/board-art.js` (a `paint` for the still part, an optional `move` for what moves, and a `frame`
colour). Boards are only ever background: tiles and letters keep their colours on all of them. Each drawing is sized as
a fraction of one body square, so it works on the board and in the shop alike. `node tools/test.js`
checks that every slot has a free starting item and every price is sensible.

### Change how it feels

Everything tunable is in `js/config.js` with a comment: board size, worm speed (and the four
`speeds` a player can pick), how much the worm grows, how many words are on the board at once, points, sound on or off, and what a crash does.

## Ideas for the next version

- Questions: a shape like *Was the dog happy?* that ends with **?** (the engine already supports
  a shape that only takes `?`; no topic has one yet).
- Two players on one board.
- Keep a class's results after the server stops, so a teacher can look back over the week.

## Documentation

- [Docs/Requirements.md](Docs/Requirements.md) - the requirement list.
- [Docs/How-Requirements-Are-Met.md](Docs/How-Requirements-Are-Met.md) - requirement by
  requirement: what was built, which lines do it, and how to verify it.
- [Docs/Design-Patterns.md](Docs/Design-Patterns.md) - the design patterns used, where each one
  lives, why it earns its place, and which ones were deliberately left out.
- Every `.js` file opens with a comment saying what it is for, and the rules themselves are
  commented in place.
