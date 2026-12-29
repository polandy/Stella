# Assistant evaluation

Measures how well a prompt and answer shape read free text for the assistant, against a real
model. Results and conclusions: `docs/dev/concepts/assistant-actions.md` §5. All people and texts
are invented. No model is asked in `bun run test` or in CI.

Two tests cover the evaluation itself:

- `src/lib/server/domain/assistant/evaluation.test.ts` runs every case through the product variant with
  a scripted model and fails when the product reads something the evaluation does not supply.
  `bun run test` runs it, and the type check covers the files it imports.
- `model.test.ts` checks that the runner never prints the endpoint. It runs only with
  `bun test scripts/assistant-eval`.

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
| `household.ts` | an invented household of 150 people, their links, and the gifts, to-dos, outings, notes, moments and yearly dates on record |
| `records.ts` | those records as the product reads them |
| `cases.ts` | the texts the prompts were tuned on, with the changes expected |
| `holdout.ts` | texts written afterwards; fix general rules with them, never the prompt's wording for one case |
| `variants.ts` | the product and the other prompts and answer shapes compared; every one is settled by the product's rules |
| `settle.ts` | the invented household behind the shipped `sortItOut`, and its result as `score.ts` compares it; it holds no rule of its own |
| `model.ts` | the app's adapter, with the endpoint kept out of everything printed |
| `score.ts` | right, missed (something absent, nothing wrong) or wrong (anything that should not be there) |

Every change to a record in the cases of `gift`, `records`, `removal` and `slice15`, a given gift included, fits
exactly one open record of its person. Other people hold some of the same titles, and some records are
already bought or done. A new wish is not on record unless another case needs it. The score does not
look at which record was found, so the numbers stay comparable with those from before the records.

A *plausible wrong write* is a wrong change that looks like a real one in the preview.

To add a case: put it into both languages if it is about wording, give the exact changes expected,
and list under `optional` what may be there without being wrong. If it changes a record, add that record
to `household.ts`.

## The rewrite of a description

`uniform.ts` measures the rewrite of a gift stock description (docs/dev/02 §2.28.17) over invented
texts and prints one table per default form; it reads the two values from the environment alone.

```sh
EVAL_URL=… EVAL_MODEL=… bun scripts/assistant-eval/uniform.ts
```

## Suggestions from the gift stock

`stock.ts` measures the suggestions from the gift stock (docs/dev/02 §2.28.18): per case which pairs came,
which were wanted, and which must not come. It reads the two values from the environment alone.

```sh
EVAL_URL=… EVAL_MODEL=… bun scripts/assistant-eval/stock.ts
```
