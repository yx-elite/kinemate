/** Voice input: you speak, and a speech model writes it down. Model names, such as "Whisper Tiny", stay as they are. */
export const speech = {
  // One line on what each speech model is good at.
  models: {
    parakeetV3: "Fast. 25 European languages.",
    parakeetUnified: "English only. The best at English.",
    parakeetV2: "Fast. English only.",
    whisperTiny: "Smallest download. Good for trying voice out.",
    whisperLarge: "Most languages, about 100. Slow without a GPU.",
    senseVoice: "Fast. For Chinese, Japanese and Korean.",
    nemotron: "27 languages, including Arabic, Hindi and Japanese.",
  },
  // How well a model writes down English.
  quality: { fair: "Fair", good: "Good", veryGood: "Very good", excellent: "Excellent" },
  // "Settings › Voice" is the page of that name in this app.
  errors: {
    off: "Voice input is off. Turn it on in Settings › Voice.",
    pickModel: "Pick a speech model in Settings › Voice first.",
    unknownModel: "Kinemate doesn't know this speech model.",
    ended: "This recording has ended. Speak again.",
    // What was said up to then is written down.
    tooLong: "The recording stopped at 10 minutes. Say the rest in a new one.",
    notWhole: "The sound is not whole samples.",
    cannotLoad: "Kinemate couldn't load {{model}}.",
    windowsNeeds: "On Windows, install the latest Microsoft Visual C++ Redistributable (2015–2022, x64), then restart Kinemate.",
    cannotStart: "{{model}} couldn't start listening. Try again.",
    cannotWrite: "{{model}} couldn't write down what you said. Try a shorter recording.",
    // A speech service on the internet, used instead of a model on this computer.
    addKey: "Add your OpenAI API key in Settings › Voice first.",
    setUpService: "Set up the speech service in Settings › Voice first.",
    wholeAddress: "Write the whole address, starting with https://.",
    addressStart: "The address must start with https:// or http://.",
    addressHoldsKey: "Leave the name and password out of the address. Put a key in the API key box instead.",
    cannotReach: "Kinemate can't reach {{host}}. Check your internet connection, then try again.",
    keyRefused: "The speech service refused the API key. Check it in Settings › Voice.",
    // `status` is a web error number, such as 500.
    serviceAnswered: "The speech service answered {{status}}.",
    serviceSaid: "It said: {{words}}",
    noText: "The speech service answered, but without any text.",
  },
  download: {
    cannotReach: "Kinemate can't reach the download. Check your internet connection, then try again.",
    serverAnswered: "The download server answered {{status}}. Try again later.",
    // Both are numbers of bytes.
    stoppedShort: "The download stopped short: {{done}} of {{size}} bytes came. Try again.",
    wrongFile: "The downloaded file is not the one Kinemate expects, so it was deleted. Try again.",
    failed: "The download failed. Try again.",
  },
} as const;
