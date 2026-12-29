/** The guide on the sample machine: a small card that points at the next button, and its list of steps. */
export const guide = {
  // Names the guide: in your menu, at the foot of the side panel and over the list of its steps.
  name: "Getting started",
  about: "Learn Kinemate on a sample machine.",
  // How far you are, such as "2 of 6".
  progress: "{{done}} of {{all}}",
  hide: "Hide guide",
  skip: "Skip",
  next: "Next",
  startOver: "Start over",
  // Ends a lesson: it was the last place of it.
  finish: "Done",
  // Closes a lesson before its end.
  close: "Close",
  // After the six steps.
  done: { title: "You are ready", text: "Open your own machine, or pick a lesson." },
  // Over the short lessons in the list, and on the card of one.
  lessons: "More lessons",
  lesson: "Lesson",
  // The steps, as their list names them.
  names: {
    look: "Look round the machine",
    motion: "See {{agent}} work",
    play: "Play the cycle",
    time: "Approve a step",
    update: "Try the second gripper",
    share: "Share the machine",
    style: "Change the look",
    hand: "Add motion by hand",
    tour: "Edit the showcase tour",
    video: "Export a video",
    version: "Save a version",
    section: "Look inside",
    ask: "Ask {{agent}} for a change",
  },
  steps: {
    look: { text: "Drag to turn it. Scroll to zoom. Click a part to see its name and size." },
    motion: {
      openPage: "Open **Motion**.",
      build: "Select this button to make changes. One person at a time can build.",
      // A recording plays only on the sample machine.
      detect: "Select **Detect motion**. A recording plays here, so your AI plan is not used.",
      detectOwn: "Select **Detect motion**. It takes a few minutes and uses your AI plan.",
      // On your own machine with no AI connected yet.
      connect: "{{agent}} needs an AI to find the motion. Connect one, or skip this step.",
      question: "{{agent}} asks what the drawing does not show. Choose an answer.",
      accept: "Check the draft in the timeline. Then select **Accept all**.",
    },
    play: { text: "Select **Play**." },
    time: {
      choose: "Times marked **est.** are estimates. Click this step.",
      // For a machine with no estimates in its motion.
      any: "Click a step to check its time.",
      approve: "Is the time right? Change it, or approve it. {{agent}} then asks before changing it.",
    },
    update: {
      versions: "A newer STEP file is ready. Open this menu.",
      compare: "Compare the two files.",
      update: "What changed is in colour. Select **Update to rev02**. Your motion carries over.",
      confirm: "The version from before is saved first.",
    },
    share: { text: "Send one file. It opens in any browser." },
    style: {
      openPage: "Open **Look**.",
      style: "Choose a style. **Realistic** adds real light and shadows.",
      background: "Choose where the machine stands, such as **Factory**.",
    },
    hand: {
      parts: "Right-click a part that should move, such as a cabinet door.",
      add: "Select **Add motion**.",
      make: "Choose slide, turn or belt, the axis and how far. Then select **Add**.",
    },
    tour: {
      view: "Select **Camera view** to see what the camera sees.",
      play: "Select **Play**. The tour is made from the motion.",
      shot: "Each picture is one shot. Click one.",
      move: "Choose how the camera moves. Drag the end of the shot to change its length.",
    },
    video: {
      open: "Open **Share**.",
      choose: "Select **Video**.",
      save: "Choose the tour, size and style. **Save video** makes an MP4 file.",
    },
    version: {
      menu: "Open this menu.",
      save: "Select **Save version…**",
      note: "Add a short note, then select **Save**. You find every version in the same menu.",
    },
    section: {
      openPage: "Open **Model**.",
      start: "Select this button, then click a face of the machine.",
      cut: "Drag the arrow to move the cut, or type its place.",
    },
    ask: { text: "Say what to change, such as “Open the gripper sooner”. This uses your AI plan." },
    // For a lesson on a machine with no motion yet.
    needsMotion: "This lesson needs a motion. Select **Detect motion** first.",
    needsAi: "This lesson needs a motion. Connect an AI, or select **Add motion**.",
  },
  sample: {
    noFile: "No file at hand?",
    try: "Try the sample machine",
    // `size` is how much there is to download, such as "35 MB".
    detail: "Palletizing cell with a guide · {{size}}",
    detailHere: "Palletizing cell with a guide",
    // How much of the download came, such as "12 MB of 35 MB".
    downloading: "Downloading {{done}} of {{size}}",
    opening: "Opening the machine…",
    offline: "Connect to the internet to download it.",
  },
  start: {
    text: "Six short steps on a sample machine. Your own work stays as it is.",
    size: "{{size}} to download",
    submit: "Start guide",
  },
  // A real run of Kinora's, played again.
  recording: {
    name: "Recording",
    // `count` is how long the real run took.
    about_one: "A real run of {{count}} minute. No AI is used.",
    about_other: "A real run of {{count}} minutes. No AI is used.",
    skip: "Skip to end",
  },
} as const;
