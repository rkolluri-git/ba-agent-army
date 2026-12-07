# BA Agent Army — TypeScript MVP

Reusable, read-only discovery pipeline for enterprise application knowledge. No business-specific assumptions. Node 22+, Git, TypeScript. Use only approved source material and model endpoints.

## Quick start

```sh
npm install
npm test
cp examples/config.json config.json
# Edit paths and model settings; output must be a new directory outside both inputs.
npm start -- config.json --inventory
npm start -- config.json
```

Inventory mode does not call a model. The default endpoint is a local OpenAI-compatible Ollama endpoint; install and run the configured model separately. For approved remote endpoints set `allowRemote: true`, use HTTPS and supply `BA_API_KEY` via environment. No model is bundled. Source text is sent to the configured endpoint. Do not use corporate material without authorization. Secret filtering is heuristic, not a DLP solution.

## Workflow

Read committed source (including comments), local text documents and bounded Git commit messages/diffs. Analyze document, code/functional knowledge and historical evidence in batches, validate claim evidence identifiers, then reconcile by functional area. Taxonomy is configurable; inconsistent area naming remains possible. All results are drafts. Evidence IDs identify source and character offsets; validation checks references, not semantic truth. Git history may be incomplete. No code is executed from the analyzed repository.

## Outputs

`AGENTS.md`, `KNOWLEDGE.md`, `EVIDENCE.md`, `GAPS.md`, `claims.json`, `gaps.json`, `publication-draft.json`, and per-area Markdown files for requirements, behavior, rules, comments, bugs, fixes, decisions, risks and questions. Evidence index points back to original source; it does not copy source contents. Keep source snapshots available for verification. Initialize a separate private Git repository in the generated output if desired. Review all Markdown before feeding it to other agents.

## Integration boundaries

This MVP uses sequential role-specific model calls, not a live Paperclip deployment. Agent Markdown files are starter role definitions, not runtime configuration. GitHub input is a local clone; PR/issue/Jira ingestion, PDF/DOCX extraction, AST indexing, independent semantic QA, incremental updates, token accounting and Confluence/Requirement Yogi native publishing are future work. Publication JSON is an unapproved handoff, not an API integration. No external writes are performed. The call budget is not a token or monetary budget. Use a new output directory for each run; compare and merge reviewed changes in Git. Large repositories require additional indexing and batching. Tests cover local collection, schema checks and Markdown output, not live LLM accuracy or integration.

## Adapting the multi-BA workflow

The CLI coordinates document, technical/functional knowledge, historical intelligence and gap-analysis roles sequentially. Each source role receives a batch of evidence and must return structured, evidence-linked claims; the gap role compares claims within an area. The default instructions are in `src/roles.ts`. To adapt a role, add a `roles` object to your config, for example:

```json
"roles": {
  "document": "Document BA: extract requirements and policy rules using the configured area taxonomy."
}
```

Overrides replace the role's instruction; the CLI still supplies the required output schema and validates reference IDs. Only `document`, `code`, `history`, and `gap` are supported. Role instructions should describe the intended analysis without requesting external actions. Agent files in `agents/` describe additional roles for a future orchestrator; they are not automatically executed. This is a local sequential framework and does not deploy or integrate Paperclip. Review generated claims and evidence before using or publishing them. The publication draft is an integration boundary for a separately built, approved publisher; it does not publish to Confluence or Requirement Yogi.
