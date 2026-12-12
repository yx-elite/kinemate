/**
 * A speech model Kinemate can download: one GGUF file on Hugging Face, pinned to one revision, so
 * the file never changes under us. `size` and `sha256` are checked after every download.
 */
export type SpeechModel = {
  id: string;
  name: string;
  /** One line on what it is good at. */
  note: string;
  repo: string;
  revision: string;
  file: string;
  /** In bytes. */
  size: number;
  sha256: string;
  /** How well it writes down English, from Fair to Excellent. */
  quality: "Fair" | "Good" | "Very good" | "Excellent";
  licence: string;
  /** It only understands English. */
  englishOnly: boolean;
};

/** Every model you can download, in the order the Voice page lists them. */
export const SPEECH_MODELS: readonly SpeechModel[] = [
  {
    id: "parakeet-tdt-0.6b-v3",
    name: "Parakeet TDT v3",
    note: "Fast. 25 European languages.",
    repo: "handy-computer/parakeet-tdt-0.6b-v3-gguf",
    revision: "85ac09ea12fc4b1112fa76810059364bc6adc9de",
    file: "parakeet-tdt-0.6b-v3-Q8_0.gguf",
    size: 739508576,
    sha256: "5859f77944efcd8eafa23a6350731960b2b55b2203df51f319665c807d802cc7",
    quality: "Very good",
    licence: "CC-BY-4.0",
    englishOnly: false,
  },
  {
    id: "parakeet-unified-en-0.6b",
    name: "Parakeet Unified EN",
    note: "English only. The best at English.",
    repo: "handy-computer/parakeet-unified-en-0.6b-gguf",
    revision: "843b1b175ace04f5a89d379c79e2518c0d065b25",
    file: "parakeet-unified-en-0.6b-Q8_0.gguf",
    size: 731357568,
    sha256: "4b50b6dd862bf6e346929aaf4f5eaacec003bfa3f56462d6c874b41ef2f38795",
    quality: "Excellent",
    licence: "NVIDIA Open Model License",
    englishOnly: true,
  },
  {
    id: "parakeet-tdt-0.6b-v2",
    name: "Parakeet TDT v2",
    note: "Fast. English only.",
    repo: "handy-computer/parakeet-tdt-0.6b-v2-gguf",
    revision: "07cee0616125a08ef619729bb47f40ef747e4bc4",
    file: "parakeet-tdt-0.6b-v2-Q8_0.gguf",
    size: 729574912,
    sha256: "f0d0e99cebb6d3b83f1f7069b82b5d3c2e39a54545b0da039cb4bafd9c4e5caa",
    quality: "Excellent",
    licence: "CC-BY-4.0",
    englishOnly: true,
  },
  {
    id: "whisper-tiny",
    name: "Whisper Tiny",
    note: "Smallest download. Good for trying voice out.",
    repo: "handy-computer/whisper-tiny-gguf",
    revision: "6687f30c99641ee265df421e582354adbc8848fc",
    file: "whisper-tiny-Q8_0.gguf",
    size: 45981088,
    sha256: "325b9c7997cd1eff81ef709d55766565e71be696130cc3a3d444713798706834",
    quality: "Fair",
    licence: "Apache-2.0",
    englishOnly: false,
  },
  {
    id: "whisper-large-v3-turbo",
    name: "Whisper Large v3 Turbo",
    note: "Most languages, about 100. Slow without a GPU.",
    repo: "handy-computer/whisper-large-v3-turbo-gguf",
    revision: "5eaf945c7978e564bae5b28a5b1639dd93c2bfb1",
    file: "whisper-large-v3-turbo-Q8_0.gguf",
    size: 886381760,
    sha256: "b2e30cc286bc9f3aba4db9099fc7403543497c05ce7100d0d83091ddfd25a183",
    quality: "Very good",
    licence: "MIT",
    englishOnly: false,
  },
  {
    id: "sense-voice",
    name: "SenseVoice",
    note: "Fast. For Chinese, Japanese and Korean.",
    repo: "handy-computer/SenseVoiceSmall-gguf",
    revision: "4a08b8e900b38a977e32eb08d5d0697d6e72ba04",
    file: "SenseVoiceSmall-Q8_0.gguf",
    size: 252684608,
    sha256: "6c759ee4c9748c9b3f7a5a60ca74f0f7e685fb9d45d1378fce7cfd62f59adf29",
    quality: "Good",
    licence: "FunASR Model License",
    englishOnly: false,
  },
  {
    id: "nemotron-3.5",
    name: "Nemotron 3.5",
    note: "27 languages, including Arabic, Hindi and Japanese.",
    repo: "handy-computer/nemotron-3.5-asr-streaming-0.6b-gguf",
    revision: "6d44e540bc31b0de1dbe174a3cea87f53a7f22fb",
    file: "nemotron-3.5-asr-streaming-0.6b-Q8_0.gguf",
    size: 751094240,
    sha256: "b94545b313b3223fda7b2857a52681da813935c2127643d1e9ff0c23d988089c",
    quality: "Very good",
    licence: "OpenMDW-1.1",
    englishOnly: false,
  },
];

/** The model with this id, if the catalog has one. */
export const speechModel = (id: string): SpeechModel | undefined => SPEECH_MODELS.find((model) => model.id === id);

/** Where a model's file is downloaded from. Tests pass their own `host`, which serves the same paths. */
export function modelUrl({ repo, revision, file }: SpeechModel, host = "https://huggingface.co"): string {
  return `${host}/${repo}/resolve/${revision}/${encodeURIComponent(file)}?download=true`;
}
