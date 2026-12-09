#!/usr/bin/env python3
"""The sentence judge: a second opinion from an AI - Claude, or Google's Gemini - on a
sentence a child built.

The game checks every sentence itself the moment punctuation is eaten (js/checker.js):
a capital letter, a Noun, a Verb, and words in an order one of the topic's sentence
shapes allows. Those rules are instant and never wrong about a shape they know - but
what they know comes from the topic's word lists. They cannot tell "The hungry bird jumped
quickly." from "The quick bird jumped quickly.", which says the same thing twice. And they turn down good
English the recipe never taught, like "The big brown dog ran."

So the game asks this judge two questions about the words: does it sound right, and
does it make sense? The judge answers the way a careful teacher would, with a short
reason a child can read, and its answer gets the last word on those two questions.

Every answer is saved in data/verdicts.json, filed under the sentence. Nothing is asked
twice, the same sentence always gets the same answer, and the game reads that file too -
so a sentence judged once is judged forever, even with no server and no internet. A
teacher can open the file and change any answer; set "by" to "teacher" and the judge
will never overwrite it.

In Story mode the game also says which step of the story the sentence is for ("introduce
a character", "introduce a problem"...), and the judge says whether the sentence does that
step - by the rule for it in data/stories.json (`judge`). A sentence that does not is kept out
of the story, and the child builds that step again. Those answers are saved in the same file,
under "steps", filed by step and then by sentence.

What the judge is sent: the words of the sentence, the topic's word list, and in Story
mode the story step's rule. Nothing
else - no names, nothing about who is playing. Only sentences made entirely of the
game's own word tiles are accepted, so this cannot be used to ask Claude anything else.

With Claude, it needs the Anthropic Python SDK and an API key:

    pip install -r requirements.txt
    export ANTHROPIC_API_KEY=...

With Gemini, it needs only a key from Google AI Studio (aistudio.google.com) - nothing to
install, and the free tier works:

    export GEMINI_API_KEY=...

When GEMINI_API_KEY is set, Gemini is used (BOOKWORMS_JUDGE_PROVIDER=claude or =gemini
picks one outright). Google's free tier may use what is sent to improve its products - here
that is only the words of a sentence and the topic's word list, never who is playing.

Without either, the game still works - it checks with its own rules alone.

Ask about one sentence from the command line (type the words as the tiles show them):

    python3 tools/judge.py animals The quick bird jumped quickly

and whether it does a story step (the step's id from data/stories.json, then the words):

    python3 tools/judge.py animals --step=character The garden was green
"""
import json
import os
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
STORE = os.path.join(ROOT, "data", "verdicts.json")

# Which AI answers: Gemini when there is a Gemini key, Claude otherwise - or whichever
# BOOKWORMS_JUDGE_PROVIDER names.
PROVIDER = (os.environ.get("BOOKWORMS_JUDGE_PROVIDER")
            or ("gemini" if os.environ.get("GEMINI_API_KEY") else "claude")).strip().lower()
# The judge defaults to Claude's most capable model, or to Gemini's fastest model on the free
# tier. Effort (Claude) is "low" because this is a short yes-or-no question, and a child is
# waiting on the answer. Both can be changed without touching the code.
DEFAULT_MODEL = {"claude": "claude-opus-5-5", "gemini": "gemini-3.5-flash-lite"}
# How much Gemini thinks before it answers. Its fastest model thinks as little as it can by
# default, and then trips over things like "She watched her." "medium" also catches
# sentences that sound right but could not really happen ("A mom cooked us"), and it costs
# no extra requests - only a few seconds more per answer.
GEMINI_THINKING = os.environ.get("BOOKWORMS_GEMINI_THINKING", "medium")
MODEL = os.environ.get("BOOKWORMS_JUDGE_MODEL") or DEFAULT_MODEL.get(PROVIDER, "claude-opus-5-5")
EFFORT = os.environ.get("BOOKWORMS_JUDGE_EFFORT", "low")
# New questions per minute, across everyone playing. Saved answers do not count.
# Gemini's free tier allows 15 a minute, so the judge stops there rather than be turned down.
PER_MINUTE = int(os.environ.get("BOOKWORMS_JUDGE_PER_MINUTE") or (15 if PROVIDER == "gemini" else 30))
# Sentences can join two Subjects, two Objects or two actions with "and", so allow room.
MAX_WORDS = 32
# If the model declines a request, the API retries it on a model Anthropic picks for that
# kind of decline, instead of handing back no answer at all.
FALLBACK_BETA = "server-side-fallback-2026-07-01"

try:
    import anthropic
except ImportError:          # the game works without the judge; it just uses its rules
    anthropic = None

# The judge's instructions. The two modes share the game and the grammar, and differ in
# what they ask: Real mode wants a sentence that is right AND could really happen; Silly
# mode wants only the grammar right, and nonsense is the fun of it.
GAME = """\
You judge sentences in Bookworms, a word game for children in grades 3 to 5 that teaches \
how English sentences are built. A child steers a worm that eats word tiles, one at a time, \
from a small set of words, to build a sentence. The game's own rules have already checked \
the basic order of the words; you give the answer rules cannot.
"""

GRAMMAR = """\
grammatical: Is it a complete, natural English sentence - nothing missing, nothing extra, \
every word in a form that fits? Ignore capital letters, "a" versus "an" and the end mark; \
the game handles those. Short and plain is fine. "him", "her", "us" and "them" can be the \
whole Object ("She watched her." is complete). The word-by-word list says what kind of \
word each one is; trust it.
"""

APPROPRIATE = """\
appropriate: Picture what the finished sentence describes, as a whole - not word by word. \
Would a grade 3 to 5 teacher be comfortable reading it out in class? Answer false if what \
happens is violent, harmful, cruel, scary or rude - someone being hurt, eaten or cooked, \
or worse - even as a joke, and in Silly mode too. The same words can be fine in another \
sentence: "The fox chased the mouse" is nature and "We cooked the pizza" is dinner, but \
"We cooked the dog" is not.
"""

FEEDBACK = """\
feedback: one or two short sentences, 25 words at most, that an eight-year-old can read. \
If appropriate is false, say gently that it is not a sentence for class and to try a \
kinder idea; do not repeat what was wrong with it. Otherwise, if something is wrong, name the word that causes \
the problem and say why in plain words. \
Do not write a corrected sentence. If it is right, praise one specific thing in it. Use \
the game's names when they help: Determiner, Adjective, Noun, Pronoun, Verb, Adverb, \
Preposition, Conjunction, Subject, Object. Be warm; never scold.
"""

SYSTEM_REAL = GAME + """
This is Real mode. A sentence passes only if it is grammatically correct, makes sense - \
it describes something that could really happen - and is appropriate for class. A sentence you pass should be \
one a teacher would happily read out to the class; a child whose sentence you turn down \
should learn one clear thing from your feedback.

""" + GRAMMAR + """
makes_sense: Picture exactly what the words say. Could that really happen in everyday \
life, and would a teacher be glad to see a child write it? Every part has to fit: who \
does it, the action, what it is done to, and every describing word, how-word and \
where-phrase. People and animals can feel and act on purpose; things cannot. Fantasy \
creatures (dragons, wizards, unicorns) can do what they do in stories. Judge what the \
words plainly say - do not rescue a sentence by imagining an unusual situation or another \
meaning of a word. If you have to stretch to make it work, or you are unsure, answer false.

""" + APPROPRIATE + """
""" + FEEDBACK + """
Examples:
"The tiny frog jumped." - right.
"She quietly watched her." - right: "her" is the Object.
"The dragon flew over the village." - right: dragons fly in stories.
"The cat and the dog was sleepy." - does not sound right: two Subjects need "were".
"A water is cold." - does not sound right: you do not count water, so not "A".
"The pancake looks happy." - does not make sense: a pancake has no feelings.
"The lemon tastes tall." - does not make sense: tall is a height, not a taste.
"They peeled a cold sandwich." - does not make sense: you cannot peel a sandwich.
"A sweet mom gently cooked us." - not appropriate: it is about cooking people.
"Yesterday the fox ran tomorrow." - does not make sense: it cannot be both.
"""

SYSTEM_SILLY = GAME + """
This is Silly mode. Children build funny, impossible sentences on purpose, to play with \
how sentences work. A sentence passes if it is grammatically correct and appropriate \
for class, however silly it is. Never mark a sentence down because it could not really \
happen - a talking pancake or a dancing moon is the point. Enjoy the creativity.

""" + GRAMMAR + """
""" + APPROPRIATE + """
""" + FEEDBACK + """\
When the sentence is right, you can enjoy how silly it is, as long as you also praise \
something about how it is built.

Examples:
"The sleepy moon danced on the pizza." - right, and wonderfully silly.
"A purple cow read the cloud." - right: silly is fine.
"A sweet mom gently cooked us." - not appropriate: silly is fine, hurting people is not.
"She quietly watched her." - right: "her" is the Object.
"The cat and the dog was sleepy." - does not sound right: two Subjects need "were".
"A water is cold." - does not sound right: you do not count water, so not "A".
"My kite flew sang." - does not sound right: two Verbs in a row.
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "grammatical": {"type": "boolean"},
        "makes_sense": {"type": "boolean"},
        "appropriate": {"type": "boolean"},
        "feedback": {"type": "string"},
    },
    "required": ["grammatical", "makes_sense", "appropriate", "feedback"],
    "additionalProperties": False,
}

# Silly mode is not asked whether the sentence makes sense
SILLY_SCHEMA = {
    "type": "object",
    "properties": {k: v for k, v in SCHEMA["properties"].items() if k != "makes_sense"},
    "required": [k for k in SCHEMA["required"] if k != "makes_sense"],
    "additionalProperties": False,
}

# Each mode's instructions and the answer it asks for
MODES = {"real": (SYSTEM_REAL, SCHEMA), "silly": (SYSTEM_SILLY, SILLY_SCHEMA)}

ABOUT = (
    "Answers from the sentence judge (tools/judge.py), filed under the sentence they are "
    "about. The game reads this file, so every sentence here gets the same answer every "
    "time - even with no server and no internet. To overrule the judge, change an answer "
    "and set \"by\" to \"teacher\": the judge never overwrites a teacher. To have the "
    "judge look at a sentence again, delete its entry. \"steps\" holds the Story mode "
    "answers - does the sentence do its story step (\"fits\") - filed by step, then by "
    "sentence, and can be overruled the same way."
)

# The extra question in Story mode, added to the prompt after the sentence.
STEP_PROMPT = """
This sentence is for one step of a 5-sentence story the child is building: \
step "%s" (the child was asked: "%s").
fits_step: Does the sentence do this step? It does when: %s
Judge the sentence on its own - you do not see the rest of the story. Be fair, but hold \
to the step: a good sentence that does a different step does not fit this one.
step_feedback: one short sentence, 20 words at most, for an eight-year-old. If it fits, \
say how it does the step. If not, say what this step needs and give an idea using the \
topic's word tiles. Be warm; never scold.
(Your other answers are about the sentence, as always.)"""

def with_step(schema):
    """A mode's answer, plus whether the sentence does its story step."""
    return {
        "type": "object",
        "properties": {**schema["properties"],
                       "fits_step": {"type": "boolean"},
                       "step_feedback": {"type": "string"}},
        "required": schema["required"] + ["fits_step", "step_feedback"],
        "additionalProperties": False,
    }


STEP_SCHEMA = with_step(SCHEMA)


class JudgeError(Exception):
    """The judge could not give an answer. The game falls back on its own rules."""


class GeminiError(Exception):
    """Gemini did not answer. `kind` says whether the judge should switch off ("key",
    "model") or just skip this one ("rate", "bad", "server", "network", "cut")."""

    def __init__(self, kind, message):
        super().__init__(message)
        self.kind = kind


class Gemini:
    """Google's Gemini, through its Interactions API, with nothing but the standard library.
    The key goes in a header - never in the address, and never in a log."""

    URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
    REVISION = "2026-05-20"

    def __init__(self, key, model, opener=None):
        self.key, self.model = key, model
        self.opener = opener or urllib.request.urlopen

    def ask(self, system, prompt, schema):
        """One question; returns (the answer's text, the model that answered)."""
        body = {
            "model": self.model,
            "system_instruction": system,
            "input": prompt,
            "response_format": {"type": "text", "mime_type": "application/json", "schema": schema},
            # the cap counts the model's thinking too, so leave it room
            "generation_config": {"max_output_tokens": 2048, "thinking_level": GEMINI_THINKING},
        }
        request = urllib.request.Request(self.URL, data=json.dumps(body).encode("utf-8"), method="POST",
                                         headers={"x-goog-api-key": self.key,
                                                  "Content-Type": "application/json",
                                                  "Api-Revision": self.REVISION})
        try:
            with self.opener(request, timeout=30) as response:
                reply = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            raise self.failed(err)
        except (urllib.error.URLError, OSError) as err:
            raise GeminiError("network", "could not reach Gemini (%s)" % getattr(err, "reason", err))
        except ValueError:
            raise GeminiError("bad", "Gemini's reply was not JSON")
        if reply.get("status") == "incomplete":
            raise GeminiError("cut", "the answer was cut off")
        text = self.text_of(reply)
        if not text:
            raise GeminiError("bad", "Gemini's reply had no answer in it")
        return text, reply.get("model") or self.model

    @staticmethod
    def text_of(reply):
        """The answer's text: `output_text` if the reply has it, or else the text of the
        model's last output step."""
        if isinstance(reply.get("output_text"), str) and reply["output_text"].strip():
            return reply["output_text"]
        last = None
        for step in reply.get("steps") or []:
            if isinstance(step, dict) and step.get("type") == "model_output":
                parts = [c.get("text", "") for c in step.get("content") or []
                         if isinstance(c, dict) and c.get("type") == "text"]
                if any(parts):
                    last = "".join(parts)
        return last

    @staticmethod
    def failed(err):
        try:
            detail = json.loads(err.read().decode("utf-8")).get("error", {}).get("message", "")
        except Exception:
            detail = ""
        code = err.code
        if code == 401:
            return GeminiError("key", "the Gemini API key was not accepted")
        if code == 403:
            return GeminiError("key", "this Gemini API key is not allowed to use the API" +
                               (" (%s)" % detail if detail else ""))
        if code == 404:
            return GeminiError("model", "the model %s is not available to this Gemini key "
                                        "(choose another with BOOKWORMS_JUDGE_MODEL)" % MODEL)
        if code == 429:
            return GeminiError("rate", "Gemini's free limit was reached for now")
        if code == 400:
            return GeminiError("bad", "Gemini turned the request down" + (": " + detail if detail else ""))
        return GeminiError("server", "Gemini answered with an error (%s)" % code)


def gemini_schema(schema):
    """The answer's shape for Gemini: the same, without "additionalProperties", which not
    every Gemini schema reader takes."""
    if isinstance(schema, dict):
        return {k: gemini_schema(v) for k, v in schema.items() if k != "additionalProperties"}
    return schema


def log(message):
    print("  judge: " + message, file=sys.stderr, flush=True)


def render(words):
    """The sentence as the game shows it, without its end mark. This is the key answers
    are filed under, so it must match Sentence.text('') in js/grammar.js exactly."""
    out = list(words)
    for i, w in enumerate(out):
        if w in ("a", "A"):
            nxt = next((x for x in out[i + 1:] if x != ","), None)
            if nxt and nxt[0].lower() in "aeiou":
                out[i] = "An" if w == "A" else "an"
    text = ""
    for i, w in enumerate(out):
        text += w if (i == 0 or w == ",") else " " + w
    return text


def load_topics():
    """Every topic the game offers, with what the judge needs to know about each."""
    with open(os.path.join(ROOT, "data", "topics.json"), encoding="utf-8") as f:
        index = json.load(f)
    topics = {}
    for entry in index["topics"]:
        with open(os.path.join(ROOT, "data", entry["file"]), encoding="utf-8") as f:
            pack = json.load(f)
        # every word either mode can put on the board: Silly mode - and Real mode while the
        # judge is on - adds the pronouns ("me", "They") to the topic's own words
        silly = pack.get("silly", {})
        families = {**silly.get("families", {}), **pack.get("families", {})}
        kinds = {**silly.get("pos", {}), **pack["pos"]}

        def label(pos):
            info = kinds.get(pos, {})
            return families.get(info.get("family"), {}).get("label") or info.get("label") or pos

        tiles, bank = {}, {}
        for source in (pack["words"], silly.get("words", {})):
            for pos, words in source.items():
                for w in words:
                    if w in tiles:
                        continue
                    tiles[w] = label(pos)
                    bank.setdefault(label(pos), []).append(w)
        topics[pack["id"]] = {"name": pack["name"], "tiles": tiles, "bank": bank}
    return topics


def load_steps():
    """The story steps from data/stories.json, by id: what the child is asked, and the rule
    the judge holds the sentence to."""
    try:
        with open(os.path.join(ROOT, "data", "stories.json"), encoding="utf-8") as f:
            goals = json.load(f).get("goals") or []
    except (OSError, ValueError):
        return {}
    return {g["id"]: {"label": g.get("label", g["id"]), "ask": g.get("ask", ""),
                      "rule": g.get("judge") or g.get("ask", "")}
            for g in goals if isinstance(g, dict) and g.get("id")}


class Store:
    """data/verdicts.json. Re-read whenever it changes on disk, so a teacher's edit counts
    straight away; never written over if a hand edit has broken it."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.mtime = None
        self.verdicts = {}
        self.steps = {}                   # step id -> sentence -> { fits, feedback, by }
        self.silly = {}                   # Silly mode's answers: sentence -> verdict
        self.broken = None
        self._load()

    def _load(self):
        try:
            mtime = os.path.getmtime(self.path)
        except OSError:
            self.verdicts, self.steps, self.silly, self.mtime, self.broken = {}, {}, {}, None, None
            return
        if mtime == self.mtime:
            return
        self.mtime = mtime
        try:
            with open(self.path, encoding="utf-8") as f:
                doc = json.load(f)
            self.verdicts = dict(doc.get("verdicts") or {})
            self.steps = {k: dict(v) for k, v in (doc.get("steps") or {}).items() if isinstance(v, dict)}
            self.silly = dict(doc.get("silly") or {})
            self.broken = None
        except (OSError, ValueError, AttributeError) as err:
            if not self.broken:
                log("%s cannot be read (%s) - new answers will not be saved until it is fixed"
                    % (os.path.relpath(self.path, ROOT), err))
            self.broken = str(err)

    def shelf(self, step, mode):
        if step:
            return self.steps.setdefault(step, {})
        return self.silly if mode == "silly" else self.verdicts

    def get(self, key, step=None, mode="real"):
        """The answer for a sentence in a mode - or, given a story step, whether it does
        that step."""
        with self.lock:
            self._load()
            return ((self.steps.get(step) or {}) if step else self.shelf(None, mode)).get(key)

    def put(self, key, verdict, step=None, mode="real"):
        with self.lock:
            self._load()
            if self.broken:
                return False
            shelf = self.shelf(step, mode)
            old = shelf.get(key)
            if old and old.get("by") == "teacher":      # a teacher's ruling stands
                return False
            shelf[key] = verdict
            doc = {"about": ABOUT, "verdicts": self.verdicts}
            if self.steps:
                doc["steps"] = self.steps
            if self.silly:
                doc["silly"] = self.silly
            # write a copy, then swap it in, so a crash mid-write never leaves half a file
            fd, tmp = tempfile.mkstemp(dir=os.path.dirname(self.path), suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(doc, f, indent=2, sort_keys=True, ensure_ascii=False)
                f.write("\n")
            os.replace(tmp, self.path)
            self.mtime = os.path.getmtime(self.path)
            return True


class Judge:
    def __init__(self, client=None, store_path=STORE, probe=True):
        self.topics = load_topics()
        self.steps = load_steps()
        self.store = Store(store_path)
        self.lock = threading.Lock()
        self.recent = []                  # when recent questions were asked, for PER_MINUTE
        self.fallbacks = True
        self.why = None                   # why the judge is off, when it is
        self.client = client
        if client is None and PROVIDER == "gemini":
            key = os.environ.get("GEMINI_API_KEY", "").strip()
            if not key:
                self.why = "no Gemini API key found (set GEMINI_API_KEY)"
            else:
                self.client = Gemini(key, MODEL)
                log("on, using %s (Gemini). Answers are saved in data/verdicts.json." % MODEL)
        elif client is None:
            if anthropic is None:
                self.why = "the anthropic package is not installed (pip install -r requirements.txt)"
            else:
                self.client = anthropic.Anthropic(timeout=30.0, max_retries=1)
                if probe:
                    threading.Thread(target=self.probe, daemon=True).start()

    def off(self, why):
        if self.client is not None:
            log("switched off: " + why)
        self.client, self.why = None, why

    def probe(self):
        """Check the key and the model once at start-up. Looking a model up costs nothing,
        so a judge that cannot work says so before any child is left waiting on it."""
        try:
            self.client.with_options(timeout=8.0, max_retries=0).models.retrieve(MODEL)
            log("on, using %s. Answers are saved in data/verdicts.json." % MODEL)
        except TypeError as err:
            if not no_credentials(err):
                raise
            self.off("no API key found (set ANTHROPIC_API_KEY)")
        except anthropic.AuthenticationError:
            self.off("the API key was not accepted")
        except anthropic.PermissionDeniedError:
            self.off("this API key is not allowed to use the API")
        except anthropic.NotFoundError:
            self.off("the model %s is not available to this API key "
                     "(choose another with BOOKWORMS_JUDGE_MODEL)" % MODEL)
        except anthropic.APIError as err:
            # no internet right now, or a hiccup: stay on, and let each question try
            log("could not reach the API to check the key (%s); will try when asked" % err)

    def status(self):
        return {"available": self.client is not None,
                "model": MODEL if self.client is not None else None,
                "why": self.why}

    def handle(self, body):
        """Answer POST /api/judge. Returns (HTTP status, JSON-ready reply). In Story mode the
        body names the story step too, and the reply's "step" says whether the sentence does
        it ({ fits, feedback, by }) - or is null when the judge could not say. The body's
        "mode" ("real", the default, or "silly") picks the question, and each mode keeps
        its own answers."""
        try:
            topic, words, step, mode = self.validate(body)
        except ValueError as err:
            return 400, {"error": str(err)}
        key = render(words)
        saved = self.store.get(key, mode=mode)
        saved_step = self.store.get(key, step) if step else None
        if saved and (not step or saved_step):
            return 200, {"key": key, "verdict": saved, "step": saved_step, "saved": True}
        # the sentence has its answer already, but not for this step: hand back what there
        # is when the step cannot be asked about, and the game's rules decide the step
        partial = (200, {"key": key, "verdict": saved, "step": None, "saved": True}) if saved else None
        if self.client is None:
            return partial or (503, {"error": "no judge: " + (self.why or "not set up")})
        if not self.allow():
            return partial or (429, {"error": "the judge is busy - try again in a minute"})
        try:
            verdict, fits = self.ask(topic, words, key, step, mode)
        except JudgeError as err:
            log('could not judge "%s": %s' % (key, err))
            return partial or (502, {"error": str(err)})
        if saved:
            verdict = saved               # the same sentence always gets the same answer
        else:
            self.store.put(key, verdict, mode=mode)
        if fits is not None:
            self.store.put(key, fits, step)
        return 200, {"key": key, "verdict": verdict, "step": fits, "saved": False}

    def validate(self, body):
        if not isinstance(body, dict):
            raise ValueError("send a JSON object")
        topic = self.topics.get(body.get("topic"))
        if topic is None:
            raise ValueError("unknown topic")
        words = body.get("words")
        if not isinstance(words, list) or not 1 <= len(words) <= MAX_WORDS:
            raise ValueError("send between 1 and %d words" % MAX_WORDS)
        for w in words:
            if not isinstance(w, str) or w not in topic["tiles"]:
                raise ValueError("only the topic's word tiles can be judged")
        step = body.get("step")
        if step is not None and step not in self.steps:
            raise ValueError("unknown story step")
        mode = body.get("mode") or "real"
        if mode not in MODES:
            raise ValueError("mode must be real or silly")
        return topic, words, step, mode

    def allow(self):
        now = time.monotonic()
        with self.lock:
            self.recent = [t for t in self.recent if now - t < 60]
            if len(self.recent) >= PER_MINUTE:
                return False
            self.recent.append(now)
            return True

    def ask(self, topic, words, key, step=None, mode="real"):
        """Ask about one sentence. Returns (the verdict, and - given a story step - whether
        it does that step: { fits, feedback, by, model }, else None). A Silly mode verdict
        has no makes_sense: that mode does not ask."""
        tagged = ", ".join("%s (%s)" % (w, topic["tiles"][w]) for w in words)
        bank = "\n".join("- %s: %s" % (label, ", ".join(ws)) for label, ws in topic["bank"].items())
        prompt = ("Topic: %s\nSentence: %s\nWord by word: %s\nWord tiles in this topic:\n%s"
                  % (topic["name"], key, tagged, bank))
        system, schema = MODES[mode]
        if step:
            info = self.steps[step]
            prompt += STEP_PROMPT % (info["label"], info["ask"], info["rule"])
            schema = with_step(schema)
        if isinstance(self.client, Gemini):
            text, model = self.ask_gemini(system, prompt, schema)
        else:
            text, model = self.ask_claude(system, prompt, schema)
        try:
            answer = json.loads(text)
        except (TypeError, ValueError):
            raise JudgeError("the answer was not the JSON that was asked for")
        if not isinstance(answer, dict):
            raise JudgeError("the answer was not the JSON that was asked for")
        verdict = {"grammatical": bool(answer.get("grammatical"))}
        if mode == "real":
            verdict["makes_sense"] = bool(answer.get("makes_sense"))
        verdict["appropriate"] = answer.get("appropriate") is not False    # both modes: fine for class?
        verdict.update({"feedback": tidy(answer.get("feedback")), "by": "ai", "model": model})
        fits = None
        if step and isinstance(answer.get("fits_step"), bool):
            fits = {"fits": answer["fits_step"], "feedback": tidy(answer.get("step_feedback")),
                    "by": "ai", "model": model}
        return verdict, fits

    def ask_gemini(self, system, prompt, schema=SCHEMA):
        try:
            return self.client.ask(system, prompt, gemini_schema(schema))
        except GeminiError as err:
            if err.kind in ("key", "model"):
                self.off(str(err))
            raise JudgeError(str(err))

    def ask_claude(self, system, prompt, schema=SCHEMA):
        response = self.call({
            "model": MODEL,
            "max_tokens": 4096,          # room for the model's thinking as well as the answer
            "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            "output_config": {"effort": EFFORT,
                              "format": {"type": "json_schema", "schema": schema}},
            "messages": [{"role": "user", "content": prompt}],
        })
        if response.stop_reason == "refusal":
            raise JudgeError("the model declined to judge it")
        if response.stop_reason == "max_tokens":
            raise JudgeError("the answer was cut off")
        return next((b.text for b in response.content if b.type == "text"), None), response.model

    def call(self, params):
        if anthropic is None:            # a stand-in client, from the tests
            return self.client.messages.create(**params)
        try:
            if self.fallbacks:
                return self.client.beta.messages.create(
                    betas=[FALLBACK_BETA], fallbacks="default", **params)
            return self.client.messages.create(**params)
        except anthropic.BadRequestError as err:
            if self.fallbacks and ("anthropic-beta" in str(err) or "fallbacks" in str(err)):
                log("refusal fallbacks are not available to this key; asking without them")
                self.fallbacks = False
                return self.call(params)
            raise JudgeError("the API turned the request down: %s" % err.message)
        except TypeError as err:
            if not no_credentials(err):
                raise
            self.off("no API key found (set ANTHROPIC_API_KEY)")
            raise JudgeError("no API key")
        except anthropic.AuthenticationError:
            self.off("the API key was not accepted")
            raise JudgeError("the API key was not accepted")
        except anthropic.PermissionDeniedError:
            self.off("this API key is not allowed to use the API")
            raise JudgeError("permission denied")
        except anthropic.NotFoundError:
            self.off("the model %s is not available to this API key" % MODEL)
            raise JudgeError("model not found")
        except anthropic.RateLimitError:
            raise JudgeError("the API is rate limiting this key")
        except anthropic.APIStatusError as err:
            raise JudgeError("the API answered with an error (%s)" % err.status_code)
        except anthropic.APIConnectionError:
            raise JudgeError("could not reach the API")


def no_credentials(err):
    """The SDK only finds out there is no API key when it goes to send a request."""
    return "authentication method" in str(err)


def tidy(text, limit=240):
    """Keep what reaches the screen short and on one line, whatever came back."""
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[:limit - 3].rstrip() + "..."


def main(argv):
    if len(argv) < 3:
        print(__doc__.strip().splitlines()[-1].strip())
        return 2
    judge = Judge(probe=False)
    if judge.client is None:
        print("The judge is off: " + judge.why)
        return 1
    words = argv[2:]
    body = {"topic": argv[1], "words": words}
    if words and words[0].startswith("--step="):
        body["step"], body["words"] = words[0][len("--step="):], words[1:]
    code, reply = judge.handle(body)
    print(json.dumps(reply, indent=2, ensure_ascii=False))
    return 0 if code == 200 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
