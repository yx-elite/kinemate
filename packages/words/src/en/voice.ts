/** Talking to Kinora: the page Settings › Voice, and the microphone in the chat. Model and maker names stay as they are. */
export const voice = {
  talk: {
    title: "Voice",
    on: { name: "Voice input", about: "Talk to {{agent}} instead of typing." },
    shortcut: { name: "Shortcut", about: "Works while the chat bar is visible." },
  },
  // What a press of the microphone's button or its keys does.
  mode: {
    name: "Mode",
    auto: "Auto",
    // To keep it pressed.
    hold: "Hold",
    // One press starts, the next one stops.
    toggle: "Toggle",
    about: {
      auto: "Tap to start and stop, or hold to talk.",
      hold: "Records while you hold the key or button.",
      toggle: "Tap to start, tap again to stop.",
    },
  },
  // A speech model writes down what you say.
  model: {
    title: "Speech model",
    about: "Converts speech to text. Models on this computer never send your voice anywhere.",
    where: { name: "Where the model runs", here: "On this computer", cloud: "Cloud" },
    // The table's columns.
    columns: { model: "Model", quality: "Quality", size: "Size", action: "Action" },
    // `model` is a name in all of these, such as "Whisper Tiny".
    inUse: "In use",
    use: "Use",
    useNamed: "Use {{model}}",
    download: "Download",
    downloadNamed: "Download {{model}}",
    downloading: "Downloading {{model}}",
    cancel: "Cancel the download",
    cancelNamed: "Cancel the download of {{model}}",
    licence: "Licence: {{licence}}",
    delete: {
      name: "Delete {{model}}",
      title: "Delete {{model}}?",
      // `size` is room on the disk, such as "46 MB".
      about: "It frees {{size}} on this computer.",
      again: "You can download it again at any time.",
      done: "Model deleted",
    },
  },
  // The names of the two tables of models.
  tables: { here: "Speech models on this computer", cloud: "Speech services in the cloud" },
  // A speech service on the internet, used instead of a model on this computer. It also gets your
  // words from the list "Vocabulary", and the names of the workspace and the module you are in.
  cloud: {
    // In the column Quality.
    notMeasured: "Not measured",
    // In the column Size: there is nothing to download.
    noSize: "None",
    keyKept: "Kept in this computer's keychain, never in a file.",
    openAi: {
      about: "Sends your audio, vocabulary and names to OpenAI.",
      add: "Add API key",
      title: "OpenAI API key",
      cost: "Sends each recording, your vocabulary and names to OpenAI, which charges your account.",
      key: "API key",
      remove: { name: "Remove the OpenAI key", title: "Remove the OpenAI key?", about: "Deletes it from this computer's keychain.", after: "Voice then needs another speech model.", done: "Key removed" },
    },
    // Any service that works the way OpenAI's does, such as one a company runs itself.
    service: {
      name: "OpenAI-compatible",
      about: "Sends your audio, vocabulary and names to this service.",
      // Which model is used at which web address.
      at: "{{model}} at {{address}}",
      setUp: "Set up",
      title: "OpenAI-compatible service",
      titleAbout: "Each recording, your vocabulary and names are sent to it.",
      address: "Address",
      addressAbout: "Kinemate adds /audio/transcriptions to it.",
      model: "Model",
      modelExample: "For example: {{model}}",
      key: "API key (optional)",
      keepKey: "Leave empty to keep the saved key",
      noKey: "Leave empty if it needs none",
      // Shown once you typed another address.
      dropsKey: "The saved key is for the old address. Saving removes it.",
      remove: { name: "Remove the service", title: "Remove the speech service?", about: "Deletes its address, model and key from this computer.", after: "You can set it up again at any time.", done: "Service removed" },
    },
  },
  // The language you speak. Not the language of the app.
  language: {
    name: "Language",
    about: "Choose a language if Auto-detect is wrong.",
    englishOnly: "{{model}} only understands English.",
    // The model finds out by itself which language it hears.
    auto: "Auto-detect",
  },
  microphone: {
    title: "Microphone",
    about: "Echo and background noise are removed.",
    input: { name: "Input", choice: "Microphone", system: "System default", unknown: "Press Test to let Kinemate see your microphones." },
    // A microphone whose name the browser doesn't say, by its place in the list.
    unnamed: "Microphone {{number}}",
    test: { name: "Test", button: "Test", about: "Speak and watch the level bar.", listening: "Listening… say something.", level: "Microphone level" },
    silence: { name: "Stop after silence", about: "Ends the recording after this much silence.", off: "Off" },
    // "Settings › Voice" is the page of that name in this app.
    nothingHeard: "Nothing was heard. Check your microphone in Settings › Voice.",
    // Shown in a browser and in the desktop app, which has no address.
    blocked: "The microphone is blocked. Allow it in your computer's privacy settings or your browser, then try again.",
    notFound: "No microphone was found. Plug one in, or pick another in Settings › Voice.",
    busy: "Another app is using the microphone. Close it, then try again.",
    cannotStart: "Kinemate couldn't start the microphone. Try again.",
  },
  // The words you say, and how they are written.
  words: {
    title: "Words",
    // The sounds people make while they think, as English writes them.
    fillers: { name: "Remove filler words", about: "Removes uh and hmm, and um in English." },
    vocabulary: {
      name: "Vocabulary",
      about: "Names and terms to recognise, and corrections for wrong spellings.",
      word: "Word",
      // What the model wrongly writes for the word.
      heard: "Heard as (optional)",
      add: "Add",
      yours: "Your words",
      // Beside a word of yours: what the model writes for it.
      heardAs: "heard as “{{words}}”",
      remove: "Remove {{word}}",
    },
    namesHint: { name: "Use workspace and module names", about: "Improves their spelling. Cloud services receive them too." },
  },
} as const;
