# Voice

You can talk to Kinora instead of typing. Press the microphone in the chat's bar, or ⌘E (Ctrl+E
on Windows), and say what you want. A speech model writes down what you say while you speak: the
words show in the box after what you typed, the last few in grey while they may still change.
Press the check (or ⌘E again) and they stay; throw the recording away and the box is as it was.
Nothing is sent until you press Send.

You can speak into a message that waits for Kinora too, while you edit it. Both boxes are `SpokenField`, `MicButton`
and `VoiceStrip` in `apps/web/src/components/voice/voice-parts.tsx`. The keys talk into the newest box on screen, and two never
record at once: starting one ends the other with its words kept.

The code lives in `packages/speech` (`@kinemate/speech`). Only the local helper uses it, never a
screen: it loads native code and reads the keychain. The shapes it hands to screens
(`SpeechState`, `LiveText`, `Transcript`) are in `packages/schema/src/speech.ts`, and your choices
(`VoiceSettings`) are in `packages/schema/src/settings.ts`.

## How it works

1. The chat's bar opens the microphone with echo and noise taken out, as for a call.
2. A small sound program (`apps/web/public/voice-capture.js`) runs in the browser's sound thread.
   It makes the sound 16,000 samples a second, one channel, which every speech model takes, and
   hands the page a tenth of a second at a time. A browser that won't record at that rate records
   at its own, and the sound program averages it down.
3. While you talk, the wave and the red dot show how loud you are. Loudness follows decibels
   (-55 dB is a quiet room, -15 dB is speaking up close), so soft speech moves them too. With less
   motion asked for, they stay still. After the quiet you chose in **Stop after silence**, the
   recording ends by itself.
4. When the microphone opens, the page starts a dictation at the helper, `POST /api/speech/live`,
   which loads the model meanwhile. Then it sends the sound to `POST /api/speech/live/<id>` as raw
   32-bit samples, about every 0.3 s, one request at a time: sound that comes while one is on its
   way waits and goes with the next. Each answer is the words so far, `{ committed, tentative }`.
5. When you are done, `POST /api/speech/live/<id>/end` writes down the rest and answers all of it.
   Only this short last step shows "Transcribing…". Discarding it sends `DELETE`.
6. The helper keeps one dictation at a time: a new one ends the one before, and one that gets no
   sound for a minute ends by itself, such as when its page was closed.

**When something goes wrong**, what you said is kept:

- At ten minutes the recording stops as if you pressed the check, and the bar says so.
- When a recording ends badly, such as when another window starts one, the words you saw so far go into
  the box, and the bar says what went wrong.
- When there are no words yet, such as with a cloud service that can't be reached, the page keeps the
  sound and offers **Try again**, which sends all of it as a new dictation. The sound is only in the
  page's memory. It is gone once it is written down, when you start a new recording or leave the page.

How the words come while you speak depends on the model:

- **Models that write as you speak** (such as Parakeet Unified EN): each piece of sound goes
  straight in, and the words come back as they are heard. Parakeet Unified EN hears 0.4 s at a
  time with 0.4 s after it (`live` in `catalog.ts`), so a word shows about half a second after you
  say it.
- **Other models on this computer**: a small pause finder (Silero VAD, 1.2 MB, MIT licence) hears
  where you pause. A pause of a quarter of a second ends a phrase, and the phrase is written down
  at once. A phrase is written down after 30 s even if you don't pause. The pause finder comes
  with the first model you download, or before the first dictation if it is missing, and runs on
  the processor. If it can't be downloaded or loaded, the words come at the end, and the terminal
  says why.
- **Cloud services**: the words come at the end, all at once.

Leaving out filler words, your **Heard as** words and numbers as digits apply to the words while you speak, too.

**Mode** says how the key and the button work:

- **Auto**: a short tap starts, and another tap stops. Hold for longer and it records while you
  hold, and stops when you let go.
- **Hold**: it records only while you hold.
- **Toggle**: a tap starts, and another tap stops.

When no speech model is ready, the microphone says so, with a link to Settings › Voice. When the
microphone is blocked, by the computer or by the browser, the bar says where to allow it.

## Models on this computer

Kinemate runs these with `transcribe-cpp`, a speech engine that ships ready-made for each system
(Metal on a Mac with Apple silicon, Vulkan or the processor on Windows and Linux). One model stays
loaded, so the next recording is written down at once. The first load on a Mac takes a few seconds
while the graphics chip gets ready; after that it takes a moment.

| Model | Good for | Quality | Download | Licence |
| --- | --- | --- | --- | --- |
| Parakeet TDT v3 | Fast. 25 European languages. | Very good | 740 MB | CC-BY-4.0 |
| Parakeet Unified EN | English only. The best at English. | Excellent | 731 MB | NVIDIA Open Model License |
| Parakeet TDT v2 | Fast. English only. | Excellent | 730 MB | CC-BY-4.0 |
| Whisper Tiny | Smallest download. Good for trying voice out. | Fair | 46 MB | Apache-2.0 |
| Whisper Large v3 Turbo | Most languages, about 100. Slow without a GPU. | Very good | 886 MB | MIT |
| SenseVoice | Fast. For Chinese, Japanese and Korean. | Good | 253 MB | FunASR Model License |
| Nemotron 3.5 | 27 languages, including Arabic, Hindi and Japanese. | Very good | 751 MB | OpenMDW-1.1 |

Each model is one GGUF file on Hugging Face, pinned to one revision in
`packages/speech/src/catalog.ts`, with its size and SHA-256. A download goes to `<file>.<helper>-<id>.part`, is
hashed while it comes in, and is checked for size and hash before it gets its real name. A failed
or cancelled download deletes its `.part`, so a model file is always whole. When Kinemate is closed in
the middle of a download, the next start deletes the `.part`, but never one of another Kinemate that is
open: the name says whose it is (see [Two copies of Kinemate](ai-runs.md#if-the-app-closes-mid-run)).
Two copies can download the same model at once, each into its own `.part`. **Delete** lets go of the model if it is
loaded, then deletes its folder.

The first model you download, or the first cloud service you set up, is used at once. Each model
has its own licence, shown under its name on the Voice page.

Spoken numbers are written as digits where the model can do it, such as "twenty five millimetres"
as "25 mm". It is always on for models on this computer.

### Where the models are kept

One folder per model: `speech-models/<model id>/<file>`.

| System | Folder |
| --- | --- |
| Mac | `~/Library/Application Support/Kinemate/speech-models` |
| Windows | `%LOCALAPPDATA%\Kinemate\speech-models` |
| Linux | `$XDG_DATA_HOME/Kinemate/speech-models`, or `~/.local/share/Kinemate/speech-models` |

On Windows the models go in Local, not Roaming: a 700 MB file must never be copied to every
computer you sign in to. Tests and trials set `KINEMATE_HOME`, which puts them in
`$KINEMATE_HOME/speech-models`.

### Windows

The engine needs the Microsoft Visual C++ 2015–2022 Redistributable (x64), version 14.40 or newer.
The desktop app brings its own copy, so this is only for Kinemate run from its source.
An older one makes the model fail to load; the bar then says to install the newest one.

## Cloud

- **GPT Transcribe**: OpenAI's speech service (`gpt-transcribe`). Add your OpenAI API key; it is
  kept in this computer's keychain, never in a file. OpenAI charges your account.
- **OpenAI-compatible**: any service that answers like OpenAI's, such as one you run yourself.
  Give its address (such as `https://api.groq.com/openai/v1`; Kinemate adds
  `/audio/transcriptions`), the model's name and, if it needs one, a key. The address must start
  with `https://` or `http://`, and must not hold a name and password. When you change the address to
  another server, the saved key is removed, so it never goes there. The dialog says so.

Each recording goes to the service as a 16-bit WAV file, with the language if you picked one. As a
hint it also gets your **Vocabulary**, and the names of the workspace and module you are in while
**Use workspace and module names** is on. A key goes only to its own service, and is never
written to the log.

## Privacy

A model on this computer never sends your voice anywhere: the recording goes from the browser to
the helper on this computer, and is gone once written down. Nothing is saved. Only the cloud
choices send your audio, words and names, and the Voice page says so on each of them.

## Words

- **Remove filler words** leaves out the sounds people make while they think. A model that can do it
  itself is asked to; for the others the helper takes them out after (`removeFillers` in `words.ts`).
  In every language uh, uhm, hmm, mhm and mmm go: they are a word in none. Um, er, erm and eh go only in
  English, because "um" and "er" are words in German, Portuguese, Danish and others. The language is
  English when you picked it, when the model only knows English, or when a model on this computer says it
  heard English, as Whisper does. With **Auto-detect** and a model that doesn't say it, such as a cloud
  service, um stays: pick English to leave it out. Units stay in every language: mm, and um right after a number.
- **Vocabulary**: words the model should know, such as part names. Models that take a word list
  get them. If a model writes a word wrong, add what it writes in **Heard as**, and the helper
  changes it to your word each time.
- **Use workspace and module names** adds the names of the workspace and module you are
  in to the words.

## Tests

- The speech stand-in: with `KINEMATE_SPEECH_FAKE` set, the helper "hears" that text from any
  recording and loads no engine, like the stand-in Claude Code. The browser tests set it, and use
  Chromium's pretend microphone.
- Downloads are tested against a small web server on the computer, with a file of known size and
  hash, also a wrong one. No test downloads a real model.
- The stand-in "hears" one more word of its text for each piece of sound, the last one in grey, so
  the browser tests see the words grow before the check is pressed.
- `KINEMATE_SPEECH_TEST_MODEL=/path/to/whisper-tiny-Q8_0.gguf pnpm exec vitest run packages/speech`
  also runs the real engine with Whisper Tiny. A `hello.wav` (16 kHz, 16-bit, one channel) beside
  the file is streamed in quarter seconds, with `silero-vad-v6.2-F32.gguf` beside it to find the
  pauses. `KINEMATE_SPEECH_TEST_STREAMING=/path/to/parakeet-unified-en-0.6b-Q8_0.gguf` adds a model
  that writes as you speak.
