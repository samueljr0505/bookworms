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

What the judge is sent: the words of the sentence and the topic's word list. Nothing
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
# default, and then trips over things like "She watched her." - "low" is still quick.
GEMINI_THINKING = os.environ.get("BOOKWORMS_GEMINI_THINKING", "low")
MODEL = os.environ.get("BOOKWORMS_JUDGE_MODEL") or DEFAULT_MODEL.get(PROVIDER, "claude-opus-5-5")
EFFORT = os.environ.get("BOOKWORMS_JUDGE_EFFORT", "low")
# New questions per minute, across everyone playing. Saved answers do not count.
# Gemini's free tier allows 15 a minute, so the judge stops there rather than be turned down.
PER_MINUTE = int(os.environ.get("BOOKWORMS_JUDGE_PER_MINUTE") or (15 if PROVIDER == "gemini" else 30))
MAX_WORDS = 20
# If the model declines a request, the API retries it on a model Anthropic picks for that
# kind of decline, instead of handing back no answer at all.
FALLBACK_BETA = "server-side-fallback-2026-07-01"

try:
    import anthropic
except ImportError:          # the game works without the judge; it just uses its rules
    anthropic = None

SYSTEM = """\
You are the sentence judge in Bookworms, a word game for children in grades 3 to 5. A \
child steers a worm around a board, eating word tiles to build a sentence. When they \
finish, the game checks the sentence with simple rules - a capital letter, a Noun, a \
Verb, an order it recognises - and then asks you the two questions rules cannot answer \
well.

grammatical: Does it sound right? Is it a complete sentence of standard written \
English, with a subject and a verb, the words in an order that works, nothing missing, \
nothing extra, and every word in a form that fits? "A rice is soft" does not sound \
right: rice is not something you count, so it takes "The" or "My", not "A".

makes_sense: Could it really happen, in the real world? This is the game's Real mode: a \
sentence makes sense when it describes something that could actually be true. Only people \
and animals can feel, think, want, smile, laugh or do things on purpose; a thing or a place \
cannot ("The pancake looks happy", "The pencil ran to the gym", "The castle was angry" do \
not make sense). An animal can do what that animal can really do - a dog can run but cannot \
read; only something with wings can fly. Sizes, tastes, smells and looks have to suit what \
they describe: "The apple tastes big" does not make sense (big is a size, not a taste), \
"The bread smelled soft" does not (soft is how something feels). Something small cannot \
carry something much bigger. Fantasy creatures - dragons, unicorns, wizards, elves, giants, \
trolls - can do what they do in stories: a dragon flies, a wizard waves a wand. (In Silly mode \
the game does not ask whether a sentence makes sense, so judge this the Real way always.)

Pronouns: "him", "her", "me", "them" and "us" can be the whole Object on their own, and so \
can be the end of a sentence or come before an Adverb: "She watched her." and "The dog \
followed them happily." are complete. Do not read "her" as if a Noun had to come after it \
("her cat") - that is only when a Noun really does come next. The word-by-word list says \
which kind of word each one is; trust it.

Judge only the words. The game takes care of capital letters, of choosing "a" or "an", \
and of the end mark, so ignore those three things.

Judge the way a fair, careful teacher would. Do not mark a sentence wrong for being \
short or simple, or for not being how you would put it. A sentence can be right even \
though it is not one of the game's recipe shapes ("The big brown dog ran."), and a \
sentence can follow a recipe and still be wrong.

Then write to the child:
- feedback: one or two short sentences, 25 words at most, that an eight-year-old can \
read. If something is wrong, name the word that is the problem and say why, using the \
game's names for kinds of word: Determiner, Adjective, Noun, Pronoun, Verb, Adverb, \
Preposition - and its names for the parts of a sentence: Subject, Verb, Object, \
Modifier, Complement. If it is right, praise one specific thing in it. Be warm; never \
scold.
- suggestion: if the sentence is wrong, a corrected sentence that keeps the child's \
idea and uses only the topic's word tiles, so the child could build it next. If it is \
right, an empty string.

Some sentences built from other word lists, and how to judge them:
"The tiny frog jumped." - sounds right and makes sense.
"A shiny red ball bounced." - sounds right (two Adjectives are fine) and makes sense.
"The bus slowly stopped." - sounds right (an Adverb can come before its Verb) and makes sense.
"The sleepy moon smiled." - sounds right, but does not make sense: the moon cannot be sleepy or smile.
"The pancake looks happy." - sounds right, but does not make sense: a pancake has no feelings. Try "The pancake looks warm."
"The dragon flew over the village." - sounds right and makes sense: dragons fly in stories.
"The frog green jumped." - does not sound right: the Adjective "green" goes before the Noun.
"My kite flew sang." - does not sound right: two Verbs in a row.
"A water is cold." - does not sound right: water is not something you count, so it needs "The" or "My".
"The lemon tastes tall." - sounds right but does not make sense: tall is a height, not a taste.
"She quietly watched her." - sounds right ("her" is the Object, like "him") and makes sense.
"They found him under the bridge." - sounds right and makes sense.
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "grammatical": {"type": "boolean"},
        "makes_sense": {"type": "boolean"},
        "feedback": {"type": "string"},
        "suggestion": {"type": "string"},
    },
    "required": ["grammatical", "makes_sense", "feedback", "suggestion"],
    "additionalProperties": False,
}

ABOUT = (
    "Answers from the sentence judge (tools/judge.py), filed under the sentence they are "
    "about. The game reads this file, so every sentence here gets the same answer every "
    "time - even with no server and no internet. To overrule the judge, change an answer "
    "and set \"by\" to \"teacher\": the judge never overwrites a teacher. To have the "
    "judge look at a sentence again, delete its entry."
)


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


class Store:
    """data/verdicts.json. Re-read whenever it changes on disk, so a teacher's edit counts
    straight away; never written over if a hand edit has broken it."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.mtime = None
        self.verdicts = {}
        self.broken = None
        self._load()

    def _load(self):
        try:
            mtime = os.path.getmtime(self.path)
        except OSError:
            self.verdicts, self.mtime, self.broken = {}, None, None
            return
        if mtime == self.mtime:
            return
        self.mtime = mtime
        try:
            with open(self.path, encoding="utf-8") as f:
                self.verdicts = dict(json.load(f).get("verdicts") or {})
            self.broken = None
        except (OSError, ValueError, AttributeError) as err:
            if not self.broken:
                log("%s cannot be read (%s) - new answers will not be saved until it is fixed"
                    % (os.path.relpath(self.path, ROOT), err))
            self.broken = str(err)

    def get(self, key):
        with self.lock:
            self._load()
            return self.verdicts.get(key)

    def put(self, key, verdict):
        with self.lock:
            self._load()
            if self.broken:
                return False
            old = self.verdicts.get(key)
            if old and old.get("by") == "teacher":      # a teacher's ruling stands
                return False
            self.verdicts[key] = verdict
            doc = {"about": ABOUT, "verdicts": self.verdicts}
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
        """Answer POST /api/judge. Returns (HTTP status, JSON-ready reply)."""
        try:
            topic, words = self.validate(body)
        except ValueError as err:
            return 400, {"error": str(err)}
        key = render(words)
        saved = self.store.get(key)
        if saved:
            return 200, {"key": key, "verdict": saved, "saved": True}
        if self.client is None:
            return 503, {"error": "no judge: " + (self.why or "not set up")}
        if not self.allow():
            return 429, {"error": "the judge is busy - try again in a minute"}
        try:
            verdict = self.ask(topic, words, key)
        except JudgeError as err:
            log('could not judge "%s": %s' % (key, err))
            return 502, {"error": str(err)}
        self.store.put(key, verdict)
        return 200, {"key": key, "verdict": verdict, "saved": False}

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
        return topic, words

    def allow(self):
        now = time.monotonic()
        with self.lock:
            self.recent = [t for t in self.recent if now - t < 60]
            if len(self.recent) >= PER_MINUTE:
                return False
            self.recent.append(now)
            return True

    def ask(self, topic, words, key):
        tagged = ", ".join("%s (%s)" % (w, topic["tiles"][w]) for w in words)
        bank = "\n".join("- %s: %s" % (label, ", ".join(ws)) for label, ws in topic["bank"].items())
        prompt = ("Topic: %s\nSentence: %s\nWord by word: %s\nWord tiles in this topic:\n%s"
                  % (topic["name"], key, tagged, bank))
        if isinstance(self.client, Gemini):
            text, model = self.ask_gemini(prompt)
        else:
            text, model = self.ask_claude(prompt)
        try:
            answer = json.loads(text)
        except (TypeError, ValueError):
            raise JudgeError("the answer was not the JSON that was asked for")
        if not isinstance(answer, dict):
            raise JudgeError("the answer was not the JSON that was asked for")
        return {
            "grammatical": bool(answer.get("grammatical")),
            "makes_sense": bool(answer.get("makes_sense")),
            "feedback": tidy(answer.get("feedback")),
            "suggestion": tidy(answer.get("suggestion")),
            "by": "ai",
            "model": model,
        }

    def ask_gemini(self, prompt):
        try:
            return self.client.ask(SYSTEM, prompt, gemini_schema(SCHEMA))
        except GeminiError as err:
            if err.kind in ("key", "model"):
                self.off(str(err))
            raise JudgeError(str(err))

    def ask_claude(self, prompt):
        response = self.call({
            "model": MODEL,
            "max_tokens": 4096,          # room for the model's thinking as well as the answer
            "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
            "output_config": {"effort": EFFORT,
                              "format": {"type": "json_schema", "schema": SCHEMA}},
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
    code, reply = judge.handle({"topic": argv[1], "words": argv[2:]})
    print(json.dumps(reply, indent=2, ensure_ascii=False))
    return 0 if code == 200 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
