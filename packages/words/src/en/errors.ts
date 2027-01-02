/** Why something could not be done. Most say what to do next. A name in quotes is the person's own: a module, a file or a version. */
export const errors = {
  // `file` is a file's whole address, and `problem` what is wrong with it.
  invalidFile: "{{file}}: {{problem}}",
  // `field` is a name inside the file, never translated.
  invalidField: '{{file}}: "{{field}}" {{problem}}',
  fileTooBig: "is {{size}} MB, too big to be a Kinemate file",
  notJson: "is not valid JSON",
  newerFormat: "{{file}} uses format {{found}}, but this Kinemate reads up to format {{known}}. Update Kinemate.",
  // Shown when an older Kinemate is asked to change it.
  newerModule: "A newer Kinemate saved this module. Update Kinemate to change it.",
  // The same, when it did so while you were changing the module.
  newerMeanwhile: "Your change was not saved. A newer Kinemate saved this module. Update Kinemate to change it.",
  // `file` is what Kinemate called the damaged file, which it keeps beside the new one.
  designDamaged: "This design's file is damaged, so it can't be shown. If you start again, the old file stays as {{file}}.",
  designNotSaved: "This design is not saved. {{why}}",
  kinoraBusy: "{{agent}} is still working. Wait until it is done, or stop it, then send your message again.",
  fileBusy: "Another program is still using the file. Close it and try again.",
  notAllowed: "You don't have permission for this folder. Ask its owner, then try again.",
  // On Windows, which gives one answer for both.
  notAllowedOrBusy: "A file here is in use, or you don't have permission for this folder. Close the other program or ask the folder's owner, then try again.",
  diskFull: "The disk is full. Free up some space, then try again.",
  readOnlyDrive: "This drive is read-only. Choose a folder on another drive.",
  driveGone: "The drive stopped answering. Check its connection, then try again.",
  workspaceExists: '"{{name}}" already exists in this folder. Choose another name or another folder.',
  moduleExists: 'This workspace already has a module called "{{name}}". Upper and lower case count as the same.',
  workspaceRenamed: 'Someone renamed this workspace to "{{name}}". Save again to rename it anyway.',
  moduleRenamed: 'Someone renamed this module to "{{name}}". Save again to rename it anyway.',
  notAWorkspace: "{{folder}} is not a Kinemate workspace: it has no workspace.json.",
  notAModule: "It has no module.json.",
  workspaceNotFound: "This workspace is not on your recent list. Open its folder again to see it.",
  moduleNotFound: "This workspace has no such module. Someone may have moved or removed its folder.",
  folderNotFound: "{{folder}} doesn't exist, or it isn't a folder.",
  folderNotReadable: "Kinemate has no permission to read {{folder}}.",
  // Building: only one person at a time can change a module. `who` is one of the two under `builder`.
  lockHeld: "{{who}} is building this module.",
  workspaceInUse: "{{who}} is building {{module}}. Ask them to stop building, then delete the workspace. Nothing was deleted.",
  builder: { known: "{{person}} on {{computer}}", unknown: "Someone" },
  lockLost: "Someone took over this module, so your change was not saved.",
  workspaceAway: "Kinemate can't reach this workspace's folder right now, so nothing was changed. Try again once its drive is back.",
  // Kinora was asked about a change that needs no answer any more.
  questionGone: "This change needs no answer any more.",
  notBuilding: "Start building this module in this window to change it.",
  notDeletable: "{{folder}} is no longer the workspace folder Kinemate knows. Nothing was deleted.",
  deleteUnfinished: "Some files couldn't be deleted. Close any program that uses them, then delete {{folder}} manually.",
  trashUnavailableTrash: "{{folder}} couldn't be moved to the Trash. Nothing was deleted.",
  trashUnavailableRecycleBin: "{{folder}} couldn't be moved to the Recycle Bin. Nothing was deleted.",
  notAStepFile: '"{{file}}" is not a STEP file. Export the model from your CAD program as STEP (.step or .stp).',
  importCancelled: "The import was cancelled. Nothing was saved.",
  // `version` is a version's number, such as "v003".
  versionNotFound: "There is no version {{version}}. Someone may have deleted it already.",
  proposalNotFound: "Proposal {{proposal}} was not found. Run Detect motion again.",
  motionChanged: "The motion was changed in another window, so your change was not saved. The current motion is shown.",
  cycleNotFound: "This cycle is not in this module any more. Nothing was saved.",
  chatNotFound: "This chat isn't on this computer. Chats stay on the computer that ran them.",
  checkpointGone: "What Kinemate kept of the machine at this message is missing or damaged. Nothing changed.",
  sampleNotFound: "This sample is no longer offered. Restart Kinemate and try again.",
  noPage: "There is no such page.",
  noRecording: "The recording is not on this computer. Start the guide again.",
  partListMissing: "Kinemate is still reading the STEP file. Run Detect motion once it is done.",
  modelNotReady: "Kinemate hasn't finished this STEP file's 3D model. Try again once the 3D view shows it.",
  // Someone hid every part of the machine and leaves the hidden ones out.
  nothingToShare: "Every part is left out, so the file would be empty.",
  sharedCycleGone: "The chosen cycle was deleted. Choose a cycle again.",
  exportNotFound: "This file isn't in the exports folder any more.",
  stillChanging: "This module is being changed right now. Try again in a moment.",
  // A version was restored, or the module was updated to another STEP file, since the page was opened.
  moduleSwitched: "This module has changed to another version or STEP file. Reload the page to continue.",
  noSourceRevision: "Import a STEP file before you save a version.",
  revisionNotFound: "This module has no such STEP file.",
  stepChanged: "This STEP file is missing from the workspace, or someone changed it after the import. Import the file again.",
  partNotFound: "This revision has no such part. Process the STEP file first.",
  modelFileNotFound: "This STEP file has no such 3D file yet.",
  processing: "Processing is running on this computer. Clear the local copies when it ends.",
  noFileManager: "Kinemate couldn't open the folder. The file is saved there.",
  // Between this window and Kinemate's own program on this computer.
  wrongAddress: "Kinemate answers only at its own address.",
  otherWebsite: "Only Kinemate itself can make changes.",
  stopped: "Stopped.",
  crashed: "An unexpected error occurred. Try again, or restart Kinemate.",
  noAnswer: "Kinemate isn't answering. Check that it is running, then try again.",
  // The answer has a shape this page doesn't know, such as after an update of Kinemate.
  badAnswer: "Kinemate's answer couldn't be read. Reload the page, then try again.",
  uploadCut: "Kinemate stopped answering during the upload. Check that it is running, then import the file again.",
  uploadCancelled: "The upload was cancelled.",
  // A file that Kinemate downloads, such as a speech model or a sample machine.
  download: {
    cannotReach: "Kinemate can't reach the download. Check your internet connection, then try again.",
    serverAnswered: "The download server answered {{status}}. Try again later.",
    // Both are numbers of bytes.
    stoppedShort: "The download stopped short: {{done}} of {{size}} bytes came. Try again.",
    failed: "The download failed. Try again.",
    // Both are sizes, such as "80 MB".
    noRoom: "Not enough space on the disk. It needs {{needs}}, and {{free}} is free.",
    wrongFile: "The downloaded file is not the one Kinemate expects, so it was deleted. Try again.",
  },
} as const;
