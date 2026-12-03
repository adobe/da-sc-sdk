# da-sc-sdk

A headless SDK for working with **DA Structured Content** — schema-constrained JSON documents serialized as a defined HTML wire format. It exposes a small, focused API covering the operations supported today.

The SDK is pure ESM and ships with no DOM dependencies and no I/O. UI rendering, transport, and persistence are intentionally left to the consuming application.

In exchange, every tool built on the SDK shares the same DA Structured Content behavior — defined here once and used across all consumers, instead of being re-implemented (and inevitably drifting) in each tool.

## Status

`0.x` — the public API may change before `1.0.0`.

## Install

```bash
npm install @adobe/da-sc-sdk
```

```js
import {
  createEngine,
  convertJsonToHtml,
} from "@adobe/da-sc-sdk";
```

## Quick start

```js
import { createEngine, convertJsonToHtml } from "@adobe/da-sc-sdk";

const schema = {
  type: "object",
  title: "Project",
  required: ["name"],
  properties: {
    name: { type: "string", title: "Name" },
    tags: {
      type: "array",
      title: "Tags",
      items: { type: "string", title: "Tag" },
    },
  },
};

const engine = createEngine({
  schema,
  document: { metadata: { schemaName: "project" }, data: {} },
  onChange: () => {
    /* state changed — read engine.getState() */
  },
});

engine.setField("/data/name", "Alice");
engine.addItem("/data/tags");
engine.setField("/data/tags/0", "demo");

const { document, model } = engine.getState();
const { html } = convertJsonToHtml({ json: document, model });
// `html` is ready to POST. Persistence is your job.
```

Runnable scripts in [examples/](./examples/).

## API

Top-level functions:

| Function            | Purpose                                              | Returns                           |
| ------------------- | ---------------------------------------------------- | --------------------------------- |
| `createEngine`      | Stateful editing (UI editors, agents holding state). | `Engine`                          |
| `validateSchema`    | Lint a schema before binding to it.                  | `{ valid, schemaIssues }`         |
| `validateData`      | Check data, or a document file, against a schema.    | `{ valid, errors, schemaIssues }` |
| `convertJsonToHtml` | Convert JSON → DA wire-format HTML.                  | `{ html } \| { error }`           |
| `convertHtmlToJson` | Convert DA HTML → JSON.                              | `{ json } \| { error }`           |
| `getSharedSchema`   | Get a shared schema by name and version.             | `{ schema } \| { error }`         |
| `toDocumentSchema`  | Wrap a data schema in a document schema.             | `schema \| null`                  |

`createEngine` compiles a schema + initial document into a stateful, mutable handle.

**What it offers:**

- Pointer-addressed mutations (`setField`, `addItem`, `insertItem`, `removeItem`, `moveItem`) that update immutably and re-validate atomically.
- Schema defaults materialized into the initial document.
- `onChange` fires exactly once per real mutation. Setting a field to its current value is a no-op and does not fire `onChange`.

**Use it when** you edit a document over time — interactive editors, agents holding state across turns, anything where the document survives between operations.

The handle exposes six methods. All synchronous, all addressed by RFC 6901 JSON Pointer:

| Method                        | Purpose                              |
| ----------------------------- | ------------------------------------ |
| `getState()`                  | Read the current state snapshot.     |
| `setField(pointer, value)`    | Set a primitive value at `pointer`.  |
| `addItem(pointer)`            | Append to the array at `pointer`.    |
| `insertItem(pointer)`         | Insert before the item at `pointer`. |
| `removeItem(pointer)`         | Remove the item at `pointer`.        |
| `moveItem(pointer, from, to)` | Reorder an array item.               |

Every real mutation triggers `onChange`; the return value is the engine's current state after the call. `onChange` does **not** fire at construction — read the initial state via `getState()`. To start over with a different `(schema, document)`, create a new engine.

## Usage

### Validate

```js
import { validateSchema, validateData } from "@adobe/da-sc-sdk";

validateSchema({ schema });
// → { valid, schemaIssues }

validateData({ schema, data });
// → { valid, errors, schemaIssues }
```

`errors` is a pointer-keyed map; `errors[pointer]?.message` is O(1). Each entry exposes `keyword`, `instancePath`, `params`, and `message` fields. `valid` is `true` only when `errors` is empty and no entry in `schemaIssues` is an error — you can't claim a document is valid against a broken schema. Each schema issue has a `severity`, `error` or `warning`; warnings keep `valid` true. A data schema not wrapped in a document schema gets a `missing-document-schema` warning, so older schemas keep working while they are upgraded with `toDocumentSchema`.

### Document schemas

A document schema describes the whole stored file, `{ metadata, data }`: its root
`metadata` references the `metadata` shared schema and its `data` is the data
schema. See [Document schemas](docs/schema-spec.md#2-document-schema).

```js
import { toDocumentSchema, validateData } from "@adobe/da-sc-sdk";

const schema = toDocumentSchema({ schema: dataSchema });
validateData({ schema, data: { metadata: { schemaName: "book" }, data: {} } });
// → errors of `metadata` first, such as `/metadata/schemaName`, then of `data`
```

With a document schema, `data` is the whole file, as the schema describes it.
Passing only the content reports `metadata` and `data` as missing.

### Convert (JSON ↔ HTML)

```js
import { convertJsonToHtml, convertHtmlToJson } from "@adobe/da-sc-sdk";

const { html } = convertJsonToHtml({
  json: { metadata: { schemaName: "project" }, data: { name: "Alice" } },
});

const { json } = convertHtmlToJson({ html });
```

`convertHtmlToJson` returns `{ error: "<reason>" }` on empty or malformed input.

Pass the document's model (`engine.getState().model`) so each value is written the way its field declares. Without a model, every value is written as text. A model of another schema or of other data returns `{ error }`.

```js
const { document, model } = engine.getState();
const { html } = convertJsonToHtml({ json: document, model });
```

Without an editor, build the model from the schema:

```js
const { document, model } = createEngine({ schema, document: json }).getState();
const { html } = convertJsonToHtml({ json: document, model });
```

The model writes values with an `x-semantic-type` in the stored form of their type, which [schema-spec.md](docs/schema-spec.md#x-semantic-type) describes. Reading them back needs only the HTML.

#### Images and files

A field that references the `image` or `file` shared schema holds an object with a `src`. An image also has an `alt`. [schema-spec.md](docs/schema-spec.md#shared-schemas) lists the shared schemas.

With the model, `convertJsonToHtml` writes the `src` of an image file in an image field as `<img>`, with its `alt`. It writes all other sources as links.

`convertJsonToHtml` takes an optional `config`:

```js
// Write images from other hosts, such as AEM Assets, as links.
// Write media bus paths and uploads to DA as images.
convertJsonToHtml({ json: document, model, config: { externalImagesAsLinks: true } });
```

### Edit (with persistence)

The engine has no transport and no save status. Wire your own persistence on top of `onChange`:

```js
let engine;
let lastValues;
engine = createEngine({
  schema,
  document,
  onChange: () => {
    const { document: next, model } = engine.getState();
    if (next === lastValues) return; // skip non-mutation transitions
    lastValues = next;
    // convert via convertJsonToHtml({ json: next, model }), POST, IndexedDB-cache — whatever fits
  },
});
lastValues = engine.getState().document; // onChange does NOT fire at init
```

[docs/headless-consumer.md](docs/headless-consumer.md) has a ~40-line single-flight save pattern with status tracking.

### Shared schemas

Shared schemas describe common shapes, such as an image or a file. Each version
is published at its `$id` and never changes.
[docs/shared-schemas.md](docs/shared-schemas.md) describes the versions.

Look a schema up by its name and version. A server that serves the schemas,
such as da-sc, reads both from its route, such as
`/schemas/shared/image/versions/1.0.0`:

```js
import { getSharedSchema } from "@adobe/da-sc-sdk";

const result = getSharedSchema({ name: "image", version: "1.0.0" });
if ("error" in result) {
  return notFound();
}
return new Response(JSON.stringify(result.schema), { status: 200, headers: SCHEMA_HEADERS });
```

## Error handling

The SDK reports validation, conversion, and mutation failures through return values rather than exceptions. Truly invalid arguments (wrong types, malformed pointers) may still surface as runtime errors.

- **Validators** (`validateSchema`, `validateData`) — check `result.valid`. When `false`, inspect `result.schemaIssues` for schema-level problems and `result.errors` for data-level problems (the latter is a `{ [pointer]: ValidationError }` map).
- **Converters and lookup** (`convertJsonToHtml`, `convertHtmlToJson`, `getSharedSchema`). Destructure with a fallback: `const { html, error } = convertJsonToHtml(...)`. The `error` field is set on empty or malformed input; otherwise the success field (`html` or `json`) is set.
- **Engine** — if the schema is malformed, `createEngine` still returns a handle but `getState().schemaIssues` will be non-empty and mutations no-op. Check that no schema issue has `severity: 'error'` before relying on the engine; a `warning` (such as `missing-document-schema`) doesn't stop editing.

## TypeScript

Type declarations ship in `index.d.ts` — no separate `@types/*` install needed.

```ts
import type {
  Engine,
  EditorState,
  Document,
  JsonPointer,
  SchemaIssue,
  ErrorsByPointer,
  ValidationError,
  SharedSchema,
} from "@adobe/da-sc-sdk";
```

## Runtime support

- ES2022 + ESM. No Node built-ins, no DOM.
- Node ≥18 and modern browsers.
- Two runtime dependencies: [hast-util-from-html](https://www.npmjs.com/package/hast-util-from-html) to parse HTML and [hast-util-sanitize](https://www.npmjs.com/package/hast-util-sanitize) to sanitize rich text.

## Design

- **Headless.** No UI, no DOM, no rendering. UIs subscribe to `onChange`.
- **No I/O.** No fetch, no file system, no DA endpoints. Callers wire their own transport.
- **Named exports only.** The `package.json` `exports` map blocks deep imports. The exports in the API table are the entire public API and the intended semver boundary.
- **Strict schema subset.** A strict subset of JSON Schema 2020-12 — see [docs/schema-spec.md](docs/schema-spec.md). Anything outside that contract surfaces in `schemaIssues`.
- **Not** for general JSON Schema validation.

## Development

Inside the repo:

- `npm install` — install dev dependencies
- `npm test` — run the test suite (Web Test Runner)
- `npm run lint` / `npm run lint:fix` — lint
- `npm run build` — produce `dist/index.js`

## Internals

For contributors and anyone going deeper than the public API — layout, lifecycle, schema/model builders, and the headless consumer pattern — see [docs/](./docs/).

## License

Apache-2.0 © Adobe Inc.
