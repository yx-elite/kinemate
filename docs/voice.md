# Voice

You can talk to Kinora instead of typing. Press the microphone in the chat's bar, or ⌘E (Ctrl+E
on Windows), and say what you want. When you stop, a speech model writes down what you said, and
the words go at the end of what you typed. Nothing is sent until you press Send.

The code lives in `packages/speech` (`@kinemate/speech`). Only the local helper uses it, never a
screen: it loads native code and reads the keychain. The shapes it hands to screens
(`SpeechState`, `Transcript`) are in `packages/schema/src/speech.ts`, and your choices
(`VoiceSettings`) are in `packages/schema/src/settings.ts`.

## How it works

1. The chat's bar opens the microphone with echo and noise taken out, as for a call.
2. A small sound program (`apps/web/public/voice-capture.js`) runs in the browser's sound thread.
   It makes the sound 16,000 samples a second, one channel, which every speech model takes, and
   hands the page a tenth of a second at a time. A browser that won't record at that rate records
   at its own, and the sound program averages it down.
3. While you talk, the wave shows how loud you are. After the quiet you chose in **Stop after
   silence**, the recording ends by itself.
4. The page sends the recording to the helper, `POST /api/speech/transcribe`, as raw 32-bit
   samples. Ten minutes at most.
5. The helper writes it down with the chosen model, leaves out um and uh if you asked, and writes
   your own words as you spell them (see **Words**). While it works, the bar shows "Writing down
   what you said…".

**Mode** says how the key and the button work:

- **Auto**: a short tap starts, and another tap stops. Hold for longer and it records while you
  hold, and stops when you let go.
- **Hold**: it records only while you hold.
- **Toggle**: a tap starts, and another tap stops.

When no speech model is ready, the microphone says so, with a link to Settings › Voice. When the
browser blocks the microphone, the bar says how to allow it.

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
`packages/speech/src/catalog.ts`, with its size and SHA-256. A download goes to `<file>.part`, is
hashed while it comes in, and is checked for size and hash before it gets its real name. A failed
or cancelled download deletes its `.part`, so a model file is always whole. **Delete** lets go of
the model if it is loaded, then deletes its folder.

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
`$KINEMATE_HOME/speech-models`. The Voice page shows the folder.

### Windows

The engine needs the Microsoft Visual C++ 2015–2022 Redistributable (x64), version 14.40 or newer.
An older one makes the model fail to load; the bar then says to install the newest one.

## Cloud

- **GPT Transcribe**: OpenAI's speech service (`gpt-transcribe`). Add your OpenAI API key; it is
  kept in this computer's keychain, never in a file. OpenAI charges your account.
- **OpenAI-compatible**: any service that answers like OpenAI's, such as one you run yourself.
  Give its address (such as `https://api.groq.com/openai/v1`; Kinemate adds
  `/audio/transcriptions`), the model's name and, if it needs one, a key. The address must start
  with `https://` or `http://`, and must not hold a name and password.

Each recording goes to the service as a 16-bit WAV file, with the language if you picked one and
your words as a hint. Keys never leave the helper and are never written to the log.

## Privacy

A model on this computer never sends your voice anywhere: the recording goes from the browser to
the helper on this computer, and is gone once written down. Nothing is saved. Only the cloud
choices send audio, and the Voice page says so on each of them.

## Words

- **Remove filler words** leaves out um, uh, erm and the like. A model that can do it itself is
  asked to; for the others the helper takes them out after.
- **Vocabulary**: words the model should know, such as part names. Models that take a word list
  get them. If a model writes a word wrong, add what it writes in **Heard as**, and the helper
  changes it to your word each time.
- **Use workspace and module names as a hint** adds the names of the workspace and module you are
  in to the words.

## Tests

- The speech stand-in: with `KINEMATE_SPEECH_FAKE` set, the helper "hears" that text from any
  recording and loads no engine, like the stand-in Claude Code. The browser tests set it, and use
  Chromium's pretend microphone.
- Downloads are tested against a small web server on the computer, with a file of known size and
  hash, also a wrong one. No test downloads a real model.
- `KINEMATE_SPEECH_TEST_MODEL=/path/to/whisper-tiny-Q8_0.gguf pnpm exec vitest run packages/speech`
  also runs the real engine with Whisper Tiny. A `hello.wav` (16 kHz, 16-bit, one channel) beside
  the file is written down too.
