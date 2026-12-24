/** Talking to Kinora: the page Settings › Voice, and the microphone in the chat. Model and maker names stay as they are. */
export const voice = {
  talk: {
    title: "Voice",
    about: "Say what you want {{agent}} to do.",
    on: { name: "Voice input", about: "Talk to {{agent}} instead of typing." },
    shortcut: { name: "Shortcut", about: "Works while the chat's bar is on screen." },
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
      auto: "Tap to start and tap again to stop, or hold and talk.",
      hold: "Talks while you hold the key or the button.",
      toggle: "Tap to start, tap again to stop.",
    },
  },
  // A speech model writes down what you say.
  model: {
    title: "Speech model",
    about: "Writes down what you say. Models on this computer never send your voice anywhere. Each model has its own licence.",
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
      about: "Sends your audio to OpenAI, with your words and names as a hint.",
      add: "Add API key",
      title: "OpenAI API key",
      cost: "GPT Transcribe sends each recording to OpenAI, with your words and names as a hint. OpenAI charges your account for it.",
      key: "API key",
      remove: { name: "Remove the OpenAI key", title: "Remove the OpenAI key?", about: "It leaves this computer's keychain.", after: "Voice then needs another speech model.", done: "Key removed" },
    },
    // Any service that works the way OpenAI's does, such as one a company runs itself.
    service: {
      name: "OpenAI-compatible",
      about: "Sends your audio to the service you set up, with your words and names as a hint.",
      // Which model is used at which web address.
      at: "{{model}} at {{address}}",
      setUp: "Set up",
      title: "OpenAI-compatible service",
      titleAbout: "Any speech service that answers like OpenAI's. Each recording is sent to it, with your words and names as a hint.",
      address: "Address",
      addressAbout: "Kinemate adds /audio/transcriptions to it.",
      model: "Model",
      modelExample: "For example: {{model}}",
      key: "API key (optional)",
      keepKey: "Leave empty to keep the saved key",
      noKey: "Leave empty if it needs none",
      // Shown once you typed another address.
      dropsKey: "The saved key is for the old address. Saving removes it.",
      remove: { name: "Remove the service", title: "Remove the speech service?", about: "Its address, model and key leave this computer.", after: "You can set it up again at any time.", done: "Service removed" },
    },
  },
  // The language you speak. Not the language of the app.
  language: {
    name: "Language",
    about: "Auto-detect suits most speech. Pick a language if it guesses wrong.",
    englishOnly: "{{model}} only understands English.",
    // The model finds out by itself which language it hears.
    auto: "Auto-detect",
  },
  microphone: {
    title: "Microphone",
    about: "What records your voice. Echo and background noise are taken out.",
    input: { name: "Input", choice: "Microphone", system: "System default", unknown: "Press Test to let Kinemate see your microphones." },
    // A microphone whose name the browser doesn't say, by its place in the list.
    unnamed: "Microphone {{number}}",
    test: { name: "Test", button: "Test", about: "Speak for a few seconds and watch the bar move.", listening: "Listening… say something.", level: "Microphone level" },
    silence: { name: "Stop after silence", about: "A recording ends by itself after this much quiet.", off: "Off" },
    // "Settings › Voice" is the page of that name in this app.
    nothingHeard: "Nothing was heard. Check your microphone in Settings › Voice.",
    // Shown in a browser and in the desktop app, which has no address.
    blocked: "The microphone is blocked. Turn it on in your computer's privacy settings, or in a browser with the icon left of the address, then try again.",
    notFound: "No microphone was found. Plug one in, or pick another in Settings › Voice.",
    busy: "Another app is using the microphone. Close it, then try again.",
    cannotStart: "Kinemate couldn't start the microphone. Try again.",
  },
  // The words you say, and how they are written.
  words: {
    title: "Words",
    about: "Make what you say read well in the chat.",
    // The sounds people make while they think, as English writes them.
    fillers: { name: "Remove filler words", about: "Leaves out uh and hmm. With the language set to English, also um." },
    vocabulary: {
      name: "Vocabulary",
      about: "Names and words the model should know, such as part names. If it writes one wrong, add what it writes, and it is changed each time.",
      word: "Word",
      // What the model wrongly writes for the word.
      heard: "Heard as (optional)",
      add: "Add",
      yours: "Your words",
      // Beside a word of yours: what the model writes for it.
      heardAs: "heard as “{{words}}”",
      remove: "Remove {{word}}",
    },
    namesHint: { name: "Use workspace and module names as a hint", about: "Helps the model spell them. A cloud service gets them too." },
  },
} as const;
