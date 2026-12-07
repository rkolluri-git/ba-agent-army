# BA Agent Army — TypeScript MVP

Reusable, read-only discovery pipeline for enterprise application knowledge. No business-specific assumptions. Node 22+, Git, TypeScript. Use only approved source material and model endpoints.

## Quick start

```sh
npm install
npm test
npm run lint
cp examples/config.json config.json
# Edit paths and model settings; output must be a separate directory outside both inputs.
npm start -- config.json --inventory
npm start -- config.json
```

Inventory mode does not call a model. The default endpoint is a local OpenAI-compatible Ollama endpoint; install and run the configured model separately. For an approved remote endpoint, use HTTPS and add its exact URL to `allowedEndpoints`; supply `BA_API_KEY` via environment when needed. Remote access is denied by default. Endpoint allowlisting is not an organization policy engine: use your approved network controls, model provider and data classification rules. No model is bundled. Source text is sent to the configured endpoint. Do not use corporate material without authorization. Secret filtering is heuristic, not a DLP solution. JWTs and common token/password lines are filtered, but undetected secrets and sensitive data may remain.

## Workflow

Read committed source (including comments), local text documents and bounded Git commit messages/diffs. Analyze document, code/functional knowledge and historical evidence in batches, validate claim evidence identifiers, then reconcile by functional area. Taxonomy is configurable; inconsistent area naming remains possible. All results are drafts. Evidence IDs identify source and character offsets in redacted text (offsets can differ from the original); validation checks references, not semantic truth. Git history may be incomplete. No code is executed from the analyzed repository.

## Outputs

`AGENTS.md`, `KNOWLEDGE.md`, `EVIDENCE.md`, `GAPS.md`, `claims.json`, `gaps.json`, `publication-draft.json`, and per-area Markdown files for requirements, behavior, rules, comments, bugs, fixes, decisions, risks and questions. Evidence index points back to original source; it does not copy source contents. Keep source snapshots available for verification. Initialize a separate private Git repository in the generated output if desired. Review all Markdown before feeding it to other agents.

## Integration boundaries

This MVP uses sequential role-specific model calls and a separate challenge pass using the same configured model, not a live Paperclip deployment. Agent Markdown files are starter role definitions, not runtime configuration. GitHub input is a local clone; PR/issue/Jira ingestion, PDF/DOCX extraction, AST indexing, independent semantic QA, automatic incremental merging, token accounting and Confluence/Requirement Yogi native publishing are future work. Publication JSON is an unapproved handoff, not an API integration. No external writes are performed. The call budget is not a token or monetary budget. Each run writes a new `run-*` directory beneath the configured output directory, preserving prior runs and manual edits. Without the opt-in source cache, repeated runs rescan all inputs; compare snapshots and merge reviewed changes in Git. This is versioned regeneration, not an automatic merge into existing knowledge. Large repositories require additional indexing and batching. Tests cover local collection, schema checks and Markdown output, not live LLM accuracy or integration.

## Adapting the multi-BA workflow

The CLI coordinates document, technical/functional knowledge, historical intelligence and gap-analysis roles sequentially. Each source role receives a batch of evidence and must return structured, evidence-linked claims; the gap role compares claims within an area. The default instructions are in `src/roles.ts`. To adapt a role, add a `roles` object to your config, for example:

```json
"roles": {
  "document": "Document BA: extract requirements and policy rules using the configured area taxonomy."
}
```

Overrides replace the role's instruction; the CLI still supplies the required output schema and validates reference IDs. Only `document`, `code`, `history`, and `gap` are supported. Role instructions should describe the intended analysis without requesting external actions. Agent files in `agents/` describe additional roles for a future orchestrator; they are not automatically executed. This is a local sequential framework and does not deploy or integrate Paperclip. Review generated claims and evidence before using or publishing them. The publication draft is an integration boundary for a separately built, approved publisher; it does not publish to Confluence or Requirement Yogi.

## Limits and partial runs

The default is one 3,000-character evidence chunk per request and a maximum of 150 calls divided into extraction (90), gap analysis (22), and challenge (38); `batchSize`, `chunkChars`, and `maxCalls` can be adjusted. The split scales with `maxCalls` (60%, 15%, remainder); unused calls are not transferred between stages. Character counts are not token counts, and model context limits vary. Inventory mode shows the evidence count before making calls. Invalid individual claims are omitted with a warning; failed model calls and exhausted budgets produce a partial draft with coverage warnings. Review `KNOWLEDGE.md` before relying on any run. Duplicate claims retain all evidence; differing certainty labels become uncertain. Redaction covers common key formats and credential assignments but can miss secrets and sensitive information, including unusual formats and personal data. Scan and approve sources separately before sending them to any model endpoint.

## Local change intelligence and review

Every analysis run creates a new run directory with a task log (`run.json`), crash-time checkpoint (`checkpoint.json`), claim-to-evidence graph (`knowledge-graph.json`), candidate change report (`IMPACT.md` and `impact-report.json`), historical bug/fix/risk catalog (`defect-memory.json`), and same-model challenge results (`challenges.json`). These are drafts, not verified facts. Tasks run sequentially in this implementation; the log is a local integration boundary, not a Paperclip integration or distributed task queue. Checkpoints aid inspection but cannot yet resume an interrupted run. Usage tracks calls, not token or dollar costs.

To reuse unchanged analysis, set `previousRun` in the config to the name of a completed prior run directory under the same output root (for example `"previousRun": "run-abc123"`). Single-item batches from the same model, endpoint, roles, taxonomy, chunk settings, system prompt, extraction prompt and extraction schema version are reused when source and redacted content match. Batches with rejected claims or failures are not cached. Gap analysis and challenge calls are rerun. The impact report compares the two runs; incomplete coverage can look like removed knowledge. Prior human edits are preserved in their original run, not automatically merged into the new run. Run selection is explicit; no latest pointer is modified.

Review the generated claims, evidence, gaps, challenges and coverage warnings. Record a decision for each claim locally (a reviewer label is required):

```sh
npm run review -- decide /path/to/output/run-abc123 C-CLAIMID approved "Reviewer name"
npm run review -- decide /path/to/output/run-abc123 C-OTHERID rejected "Reviewer name"
npm run review -- export /path/to/output/run-abc123
```

Approval and export require exactly one supported challenge result for each claim; missing, uncertain or unsupported assessments are blocked, even when a claim is marked approved. A changed or missing challenge file invalidates the review. Export writes a new local JSON handoff with approved claims and their challenge results; it does not publish anywhere. Older runs without a challenge-bound review manifest must be rerun. Review decisions are local files, not authenticated identities or a tamper-proof audit system. An export is blocked when the graph or its evidence metadata changes after the review manifest was created. The challenge is a separate call to the same model, not an independent model or proof of correctness. The human remains responsible for examining source material and challenge results. Optional external publication, Paperclip integration, verified release status, automatic three-way merging, durable resumption, and token/cost metering are not implemented.

## Source caching and chunk boundaries

Set `"sourceCache": true` on a run and on a later run set `"previousRun"` to the first run directory name. The later run reuses cached redacted text when a Git blob ID or historical commit and selected file list match. Documents are still read and hashed on every run to detect changes, but matching documents skip redaction. The collector still enumerates files and Git metadata and rechunks cached text; this is not a watcher or zero-scan index. Cache hits are recorded in `checkpoint.json`. Disabling the setting leaves source caching off.

**The optional `source-cache.json` contains redacted source text, not just fingerprints.** Redaction can miss credentials and confidential content. Store outputs in an approved restricted location, do not commit or publish them, and remove caches according to your organization's retention rules. Cache files are created with restricted permissions where the operating system supports them. Cache data is local and assumes a trusted, unmodified prior run.

TypeScript and JavaScript sources are split at top-level syntax boundaries when possible. An oversized declaration still must be split, falling back to line boundaries or character limits. Other languages use line-based splitting; these chunks do not guarantee complete functions. Offset references are into redacted text. Changes to redaction or chunking invalidate model-result reuse.
