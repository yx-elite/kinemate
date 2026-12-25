/** The Usage page: what Kinora's runs cost. A run is one time Kinora works for you, on an AI you pay for. */
export const usage = {
  // The stretch of time the page shows, up to today.
  range: { name: "Time", "7d": "7 days", "30d": "30 days", "12m": "12 months" },
  // Each filter has a name, and a word for "no filter".
  filters: {
    // The AI a run was on, such as Claude Code or Codex.
    provider: "Provider",
    allProviders: "All providers",
    workspace: "Workspace",
    allWorkspaces: "All workspaces",
    model: "Model",
    allModels: "All models",
    // How a run ended.
    result: "Result",
    anyResult: "Any result",
  },
  // The numbers on the page don't belong to what you just chose. `why` is a whole sentence.
  notRead: "These are still the numbers from before. {{why}}",
  totals: {
    name: "Totals",
    cost: "Cost",
    runs: "Runs",
    inWorkspaces_one: "In {{count}} workspace",
    inWorkspaces_other: "In {{count}} workspaces",
    // What an AI reads and writes is counted in tokens. `tokens` is a count in short, such as "12.4k".
    tokens: "Tokens",
    fromCache: "{{tokens}} read from the cache",
    average: "Average run",
    // `time` is how long a run took on average, such as "42 s" or "1:42".
    perRun: "{{time}} per run",
    noRuns: "No runs yet",
    byProvider: "By provider",
    // The spoken name of a bar.
    share: "{{provider}}, share of the cost",
  },
  chart: {
    title: "Activity",
    about: {
      "7d": "The last 7 days.",
      "30d": "The last 30 days. A stronger square is a busier day.",
      "12m": "The last 12 months.",
    },
    // What the chart counts: a choice of three.
    count: "Count",
    metrics: { runs: "Runs", usd: "Cost", tokens: "Tokens" },
    byDay: "Runs by day",
    byMonth: "Runs by month",
    // After a date, such as "Thu, Dec 24 · no runs".
    noRuns: "no runs",
    busiest: "Busiest day",
    noneYet: "None yet",
    // How many days had a run, out of all the days shown.
    activeDays: "Days with runs",
    activeOf: "{{active}} of {{days}}",
    // At the two ends of a row of squares that get darker: fewer runs, and more.
    less: "Less",
    more: "More",
    // Under a bar, such as "Thu 24": the short name of the weekday and the day of the month.
    weekday: "{{weekday}} {{day}}",
  },
  runs: {
    title: "Runs",
    about: "Newest first. A plan run shows its value at API prices. ≈ marks a cost estimated from the tokens.",
    none: "No runs in this time.",
    columns: {
      when: "When",
      where: "Where, and what you asked",
      model: "Provider and model",
      // Tokens the AI read, and tokens it wrote.
      in: "In",
      out: "Out",
      cacheRead: "Cache read",
      cost: "Cost",
      // How long the run took.
      took: "Took",
      // How the run ended.
      result: "Result",
    },
    // Under the table: which runs this page shows, such as "26–50 of 120".
    shown: "{{first}}–{{last}} of {{all}}",
    noneShown: "No runs",
    newer: "Newer runs",
    older: "Older runs",
    defaultModel: "Default model",
    // In the Cost column: Kinemate has no price for the model.
    costUnknown: "Unknown",
  },
} as const;
