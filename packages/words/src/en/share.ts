/** The Share window: a machine as one file or as a video. */
export const share = {
  // On the button that opens the window: to give this machine to someone.
  button: "Share",
  window: {
    title: "Share",
    // The title once the file is there.
    fileSaved: "File saved",
    videoSaved: "Video saved",
    saveFile: "Save file",
    saveVideo: "Save video",
    // On the main button while it works.
    saving: "Saving…",
    recording: "Recording…",
    // Where the picture stands, for a machine that can't be shared now. Why stands under it.
    noPicture: "No picture yet",
  },
  // What the machine goes out as.
  format: {
    name: "Share as",
    html: "HTML file",
    video: "Video",
    // Planned. A bucket is a place for files on the internet, such as Amazon's S3 or Cloudflare's R2.
    bucket: "Your bucket",
    bucketAbout: "A link from your own S3 or R2 storage",
  },
  // The settings most people never change, folded away. The count is how many of them you changed.
  advanced: { name: "Advanced", changed_one: "{{count}} changed", changed_other: "{{count}} changed", reset: "Reset" },
  // What never leaves this computer. "Chat" is what you and Kinora said to each other.
  private: {
    html: "STEP file, chat and part names are not included",
    video: "STEP file, 3D shapes and part names are not included",
    // Names the button that shows one of the two notes under it, after the word "About".
    info: "what is in the file",
    htmlInfo: "Recipients can extract the 3D geometry.",
    videoInfo: "A video contains images only.",
  },
  file: {
    name: "File name",
    // Beside the file's size.
    tooBig: "too large for most email",
    writing: "Writing the file",
    // Beside the file's size: it is saved now.
    saved: "Saved",
  },
  // `version` is a saved version of the machine, such as "v002".
  version: { name: "Version", current: "Current", currentSameAs: "Current, same as {{version}}" },
  // Which of the machine's cycles goes out, such as the normal one or one for bad parts. `names` is the note under "All 3 cycles", and `deleted` stands for a chosen one that is gone.
  cycle: { name: "Cycle", all: "All {{count}} cycles", names: "The file shows their names.", deleted: "Deleted cycle" },
  // Bolts, nuts and washers.
  fasteners: "Fasteners",
  // Which parts stay out of an HTML file: none, those the main tour hides in all its shots, or those you hid for yourself in the 3D view. "None" stands beside one of these that hides no part. `key` is the key on the keyboard that hides a part.
  leaveOut: {
    name: "Leave out",
    nothing: "Nothing",
    tour: "Hidden in main tour",
    mine: "Hidden in 3D view",
    none: "None",
    info: "Removes hidden parts from the file. Parts hidden in only one shot are still included.",
  },
  watermark: "Watermark",
  // Beside one of the visual styles, such as Outline: the machine has it on the Look page.
  ownStyle: "Look page",
  // What stands behind the machine. "Look" is the page of that name.
  background: { name: "Background", look: "From Look page", plain: "Plain" },
  // The choices for an HTML file.
  html: {
    // The view the file opens on.
    firstView: { name: "First view", whole: "Whole machine" },
    motion: "Motion",
    views: "Saved views",
    // The motion starts when the file opens.
    plays: "Autoplay",
    // How fine the 3D model is.
    detail: { name: "Detail", full: "Full", smaller: "Smaller file" },
    // The page's light or dark colours. "Viewer's system" follows the computer of who opens it.
    colours: { name: "Colours", own: "Viewer's system", light: "Always light", dark: "Always dark" },
    preview: "Customer preview",
  },
  // The choices for a video, and the film in the window.
  video: {
    // How wide it is for how high.
    shape: "Shape",
    // What the camera does: it goes through a tour, or stands still at a view.
    camera: { name: "Camera", start: "Start view" },
    speed: { name: "Tour speed", slow: "Slow", normal: "Normal", fast: "Fast" },
    // Parts of the time, not of the machine: those the tour's camera has no shot of.
    skips: { name: "Skip gaps", whole: "Skip time without a shot", about: "Skips time without a shot" },
    // How long the video is: how often the cycle plays in it. A cycle is all the machine does once, from start to end.
    length: { name: "Length", cycles_one: "{{count}} loop", cycles_other: "{{count}} loops" },
    // How many pixels the video has: 1080p or 4K.
    resolution: "Resolution",
    // How many pictures a second.
    frameRate: "Frame rate",
    // How finely a ray traced video is traced.
    raysQuality: { name: "Quality", info: "More rays per pixel for less noise. Takes longer.", good: "Good", best: "Best" },
    // Under the disabled Ray traced option in the Visual style menu.
    raysNoChip: "Needs WebGPU and a newer graphics chip",
    // While 3 test pictures measure how long the video will take on this computer.
    estimating: "Estimating time ({{done}} of {{all}})…",
    // One-click hints under the foot when a ray traced video takes over 30 minutes.
    hint24fps: "Use 24 fps: {{time}}",
    hint1080p: "Use 1080p: {{time}}",
    hintGood: "Use Good: {{time}}",
    // Asking before throwing away a long recording.
    stopTitle: "Stop recording?",
    stopBody: "{{spent}} of progress will be lost.",
    keepGoing: "Keep going",
    stopConfirm: "Stop recording",
    keepVisible: "Keep this page visible while ray tracing.",
    colours: { name: "Colours", light: "Light", dark: "Dark" },
    // The most the file will be, such as "up to 60 MB".
    upTo: "up to {{size}}",
    film: "The video",
    filmToFrame: "The video: drag to rotate, right-drag to pan, scroll to zoom",
    // To choose what the camera shows. Not the frames, or pictures, of the video.
    toFrame: "Drag to frame, scroll to zoom",
    resetFraming: "Reset framing",
    // Written into the video, in a corner.
    madeWith: "Made with Kinemate",
    opening: "Opening the machine",
    no3d: "This browser can't show 3D.",
    cannotShow: "The machine can't be shown.",
    brokeOff: "The recording stopped. Try again",
    raysLost: "The graphics chip stopped. Try again",
    // `quality` is "4K" or "1080p", and `frames` is how many pictures a second. On one computer, one browser can and another can't.
    tooMuch: "This browser can't make {{quality}} at {{frames}} fps",
    noVideo: "This browser can't make videos. Try Chrome or Edge",
    // While the video is made, picture by picture.
    recording: "Recording the video",
    gettingReady: "Getting ready",
    frame: "Frame {{made}} of {{all}}",
    safari: "Safari records only while this page is visible.",
  },
  // The page in a shared file, which your customer opens. It only shows the machine.
  page: {
    // `name` is the machine's.
    machine: "{{name}} in 3D: drag to rotate, right-drag to pan, scroll or pinch to zoom",
    opening: "Opening the machine",
    no3d: "This browser can't show 3D. Try another one.",
    // The reader's program opened the file but doesn't run it, such as the preview of a mail program.
    noProgram: "Open this file in a browser to see the machine move.",
    // The file is newer than the player in it can read.
    newer: "This file was made with a newer Kinemate. Ask for it again.",
    // The bar with the buttons that change how you see the machine.
    view: "View",
    fit: "Fit to screen",
    fullScreen: "Full screen",
    leaveFullScreen: "Leave full screen",
    // The views saved for this machine, and the one the file opened on.
    views: "Views",
    startView: "Start view",
    madeWith: "Made with Kinemate",
    // The bar that plays the machine's motion.
    player: "Player",
    play: "Play",
    pause: "Pause",
    time: "Time in the cycle",
    // Both are numbers of seconds, such as "3.5 of 12.0 seconds".
    timeOf: "{{time}} of {{cycle}} seconds",
    // How fast the motion plays.
    speed: "Speed",
    // The choice of the machine's cycles, such as "Normal cycle".
    cycles: "Cycles",
  },
} as const;
