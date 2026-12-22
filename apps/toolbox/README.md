# kinemate-toolbox

The tool box Kinora uses in an AI run: an MCP server, over standard input and output, that lets
Kinora look at one machine module through its part list, ask the engineer, hand in a proposal of
what moves and change it. The AI program you picked, such as Claude Code, starts it for one run, as
the only MCP server. See [docs/ai-runs.md](../../docs/ai-runs.md).

```bash
uv run python -m kinemate_toolbox <run folder>
```

The run folder holds `request.json`: full paths to the module's `tree.json` and `parts.json`, and
which axis is up. Test it with `uv run pytest apps/toolbox`, which builds the test machines.
