# Assistant evaluation

Measures how well a prompt and answer shape read free text for the assistant, against a real
model. Results and conclusions: `docs/dev/concepts/assistant-actions.md` §5. All people and texts
are invented. Nothing here runs in `bun run test` or in CI; `bun test scripts/assistant-eval` checks
that the runner never prints the endpoint.

```sh
bun scripts/assistant-eval/run.ts --variants product --set all --runs 3 --out /tmp/eval.json
```

The runner needs two values:

- `EVAL_URL`: the OpenAI-compatible base URL, ending in `/v1`
- `EVAL_MODEL`: the model's name

It reads each from the environment and, when unset, from `~/.config/stella/assistant-eval.env`
(`NAME=value` lines), so a build worker needs no set-up. Never print, copy or commit that file's
content, and never write the address into a file of the repo or a PR.

What the runner prints leaves out the address and the model's name, on an error too.

The runner sends one request at a time, since the household shares the model.

| Option | Meaning |
|---|---|
| `--variants a,b` | names from `VARIANTS` in `variants.ts`; default `product` (the shipped `sortItOut`: its prompt, its reader and its settling) |
| `--set` | `tuned` (default, `cases.ts`), `holdout` (`holdout.ts`) or `all` |
| `--cases` | only these case ids or categories, comma-separated; one that is not in the set is an error |
| `--runs n` | runs per case |
| `--out file` | every single result as JSON |

| File | Holds |
|---|---|
| `household.ts` | an invented household of 150 people |
| `cases.ts` | the texts the prompts were tuned on, with the changes expected |
| `holdout.ts` | texts written afterwards; fix general rules with them, never the prompt's wording for one case |
| `variants.ts` | the product and the other prompts and answer shapes compared; every one is settled by the product's rules |
| `settle.ts` | the invented household behind the shipped `sortItOut`, and its result as `score.ts` compares it; it holds no rule of its own |
| `model.ts` | the app's adapter, with the endpoint kept out of everything printed |
| `score.ts` | right, missed (something absent, nothing wrong) or wrong (anything that should not be there) |

A *plausible wrong write* is a wrong change that looks like a real one in the preview.

To add a case: put it into both languages if it is about wording, give the exact changes expected,
and list under `optional` what may be there without being wrong.
