/** A run is one time Kinora works for you, on an AI you pay for. */
export const runs = {
  // How a run ended, as a whole line.
  end: {
    done: "Done",
    stopped: "You stopped it",
    "spending-limit": "Stopped at the spending limit",
    "time-limit": "Stopped: {{agent}} did nothing for 10 minutes",
    "plan-limit": "Your plan's usage limit is reached",
    "lock-lost": "Stopped: this window doesn't build the module any more",
    failed: "Something went wrong",
    "app-closed": "Stopped when Kinemate closed",
  },
  // The same in a word or two, for a table.
  endShort: {
    done: "Done",
    stopped: "Stopped by you",
    "spending-limit": "Spending limit",
    "time-limit": "Went quiet",
    "plan-limit": "Plan limit",
    "lock-lost": "Lock lost",
    failed: "Failed",
    "app-closed": "Kinemate closed",
  },
  cost: {
    // `usd` is a price, such as "$0.31". It is a guess from the tokens.
    about: "about {{usd}}",
    unknown: "Cost unknown",
    unpriced_one: "{{count}} run with no price, not counted",
    unpriced_other: "{{count}} runs with no price, not counted",
    // Where the price comes from: each AI said it, at the prices its maker asks for API keys.
    asSaid: "As each AI said, at API prices",
    none: "No runs yet",
    estimated: "Estimated from the tokens",
    partly: "Partly estimated from the tokens",
  },
} as const;
