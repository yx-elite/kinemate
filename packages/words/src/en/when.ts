/** Times and how long something takes. min, h and s are short for minutes, hours and seconds. */
export const when = {
  justNow: "Just now",
  minutesAgo: "{{minutes}} min ago",
  hoursAgo: "{{hours}} h ago",
  today: "Today",
  yesterday: "Yesterday",
  lessThanMinute: "less than a minute",
  minutes: "{{minutes}} min",
  hours: "{{hours}} h",
  hoursMinutes: "{{hours}} h {{minutes}} min",
  seconds: "{{seconds}} s",
  // How much longer a job takes, always a guess.
  left: { almostDone: "almost done", seconds: "about {{seconds}} s left", minutes: "about {{minutes}} min left" },
} as const;
