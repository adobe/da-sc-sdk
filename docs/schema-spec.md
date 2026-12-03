# JSON Schema support

Reference specification for JSON Schemas consumed by this SDK. Defines the complete set of allowed keywords and forms.

- **Dialect:** JSON Schema 2020-12 (subset — see rules and supported keywords below)
- **Audience:** schema authors and code-generation agents

The key words MUST, MUST NOT, SHOULD and MAY are to be read as described in
[RFC 2119](https://www.rfc-editor.org/rfc/rfc2119).

> A conformant schema is a [document schema](#2-document-schema). It follows every
> rule in this specification and uses only the constructs documented here.
> This specification is an allowlist: anything it doesn't document MUST NOT be
> used (see [§7](#7-scope)).

The SDK reports the rules it can check as schema issues (`schemaIssues`):

- A broken SHOULD rule is a `warning`. The schema stays valid and editable.
- A broken MUST rule is an `error`, with three exceptions that are `warning`s so
  that older schemas keep working. Still treat them as MUST rules:
  - a schema that isn't a document schema (R11, see
    [Data schemas](#data-schemas));
  - an `x-semantic-type` on a non-string or with an unknown value (see
    [§4](#4-supported-annotations)), which is ignored;
  - `definitions` instead of `$defs` (R8, see
    [§6](#6-supported-structural-keywords)).

The only warnings are `missing-title`, `invalid-key`,
`missing-document-schema`, `unsupported-semantic-type` and
`deprecated-definitions`. Every other issue named in this specification is an
error.

An error makes the schema invalid: `validateSchema` returns `valid: false`, and
no document validates against it. Fix every error. Don't rely on what the SDK
does with the construct that caused it.

---

## 1. Authoring rules

A conformant schema satisfies every rule below.

The **Issue** column names the schema issue the SDK reports when a rule is
broken. A dash means the SDK doesn't check the rule.

| # | Rule | Issue |
| - | ---- | ----- |
| R1 | Every node MUST declare `type`, except a node with a `$ref`, which takes its type from the target (see [§6](#6-supported-structural-keywords)). | `missing-type` |
| R2 | `type` MUST be one of `"string"`, `"number"`, `"integer"`, `"boolean"`, `"object"` or `"array"`. | `unsupported-type` |
| R3 | `type` MUST NOT be an array, such as `["string", "null"]`. There is no `null` value: to let a value be unknown, leave its key out of `required` (see [§8](#8-empty-value-semantics)). | `type-as-array` |
| R4 | Every node SHOULD have a `title`. For a shared schema, set it next to the `$ref`. A local `$ref` (`#/$defs/...`) takes the `title` of its target; set one next to the `$ref` to replace it. Without a title, forms show the property key. | `missing-title` (warning) |
| R5 | Every `object` node MUST list its fields in `properties`. | — |
| R6 | Every `array` node MUST define its item schema in `items`, as one schema object, not an array. | — |
| R7 | A shape that repeats SHOULD be defined once in `$defs` and referenced with `$ref`. | — |
| R8 | A `$ref` MUST point to an entry of `$defs` (`#/$defs/<name>`) or be the `$id` of a shared schema (see [Shared schemas](#shared-schemas)). | `external-ref`, `unresolved-ref`, `unsupported-ref`, `deprecated-definitions` (warning) |
| R9 | A property key SHOULD start with a letter (`a–z`, `A–Z`) and contain only letters, digits (`0–9`) and hyphens (`-`). | `invalid-key` (warning) |
| R10 | Withdrawn. It reserved the property keys `metadata` and `section-metadata`, which are now allowed (see [Property key rules](#property-key-rules)). | — |
| R11 | The schema MUST be a [document schema](#2-document-schema), and its `data` MUST be `type: "object"` or `type: "array"`. | `missing-document-schema` (warning for now), `invalid-document-schema` |

---

## 2. Document schema

A schema describes the whole stored file, `{ "metadata": …, "data": … }`. Its root
has two properties:

- `metadata` references the `metadata` shared schema. The SDK defines its shape.
- `data` is the data schema: the fields that authors edit. Sections 3 to 6
  describe what it can contain, and their examples show `data` or a part of it.

Because the schema describes the whole file, any JSON Schema validator can check
the structure of a stored file against it. The SDK also treats empty values, such
as `""`, as absent (§8). So it reports a missing required value where a plain
validator may accept an empty one.

A stored file MUST contain `data`. An empty `data`, such as `{}` or `[]`, is valid
unless the data schema requires content, for example with `required` or
`minItems`.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Book",
  "type": "object",
  "properties": {
    "metadata": {
      "title": "Metadata",
      "$ref": "https://headless.adobe.net/schemas/shared/metadata/versions/1.0.0"
    },
    "data": {
      "title": "Book",
      "type": "object",
      "required": ["name"],
      "properties": {
        "name":   { "type": "string", "title": "Name" },
        "author": { "$ref": "#/$defs/Author" }
      }
    }
  },
  "required": ["metadata", "data"],
  "additionalProperties": false,
  "$defs": {
    "Author": {
      "type": "object",
      "title": "Author",
      "properties": { "name": { "type": "string", "title": "Name" } }
    }
  }
}
```

A schema is a document schema when its root `properties.metadata.$ref` is the
`$id` of a version of the `metadata` shared schema.

### Root rules

The root of a document schema MUST follow these rules. The SDK reports each
broken rule as an `invalid-document-schema` error. `details.problem` names the
rule.

| Rule | `details.problem` |
| ---- | ----------------- |
| The root is `type: "object"`. | `root-type` |
| The root has no `$ref`, `allOf`, `oneOf` or `anyOf`. | `root-keyword` |
| `properties` has only `metadata` and `data`. | `extra-property` |
| `required` lists `metadata` and `data`. | `required` |
| `additionalProperties` is `false` or left out. | `additional-properties` |
| `data` is present. | `missing-data` |
| `data` is `type: "object"` or `type: "array"`. | `data-type` |

- Put `$schema`, `$id` and `$defs` on the root, not on `data`. A `$ref` such as
  `#/$defs/Author` then resolves from anywhere in the schema. `$schema` and
  `$id` are optional, and the SDK doesn't check them.
- `data` MAY be a `$ref` to an object or array schema in `$defs`.
- Set `title` on `data` (R4). The root `title` names the schema.

### Metadata

In the schema, `metadata` holds a `title` and a `$ref` to the newest version of
the `metadata` shared schema, as in the example above.

The stored `metadata` follows that shared schema. Version 1.0.0 has these
properties:

| Property | Required | Value |
| -------- | -------- | ----- |
| `schemaName` | Yes | The name of the document's schema. In DA, this is the file name of the schema without its extension, such as `book`. It also names the block that holds `data`, so it MUST NOT be `metadata` or `section-metadata`. |
| `title` | No | The title of the document. The root `title` of the schema is the name of the content type, not of one document. |

Version 1.0.0 also allows other properties, so later versions can add more.

A `$ref` to the `metadata` shared schema anywhere else, also through `$defs`, is a
`misplaced-metadata` error.

### Data schemas

A schema without the root `metadata` reference is a data schema. This is the
older format, where the root is the data itself. The SDK still compiles and
validates a data schema, and reports a `missing-document-schema` warning. Don't
write new data schemas. To convert one, call `toDocumentSchema` (see the
[README](../README.md#document-schemas)).

---

## 3. Supported types

### `string`

```json
{ "type": "string", "title": "Name" }
```

When `enum` is present, the field renders as a select dropdown (see §5).

### `number`

```json
{ "type": "number", "title": "Score" }
```

Accepts any finite number.

### `integer`

```json
{ "type": "integer", "title": "Age" }
```

Rejects fractional values.

### `boolean`

```json
{ "type": "boolean", "title": "Subscribed" }
```

Defaults to `false` when not specified by `default`.

### `object`

```json
{
  "type": "object",
  "title": "Contact",
  "required": ["name"],
  "properties": {
    "name":  { "type": "string", "title": "Name" },
    "email": { "type": "string", "title": "Email" }
  }
}
```

Fields are declared in `properties`. `required` is an array of property names.

#### Property key rules

A property key SHOULD start with a letter (`a–z`, `A–Z`) and contain only
letters, digits (`0–9`) and hyphens (`-`) (R9).

```
valid:   name  firstName  first-name  My-Field  field1  h1
invalid: _name  my.field  123abc
```

The keys `metadata` and `section-metadata` are allowed. In DA HTML, the SDK
stores a nested value as an EDS block named after its key. EDS reads blocks
with these two names as page and section metadata, so the SDK writes them as
`x-metadata` and `x-section-metadata`. The key itself is stored unchanged and
reads back as it was.

### `array`

The element schema is a single object under `items`. It may be any supported type — a primitive, an object, or another array.

Array of primitives (`string`, `number`, `integer`, `boolean`):

```json
{
  "type": "array",
  "title": "Tags",
  "items": { "type": "string", "title": "Tag" }
}
```

Array of objects:

```json
{
  "type": "array",
  "title": "Contacts",
  "items": {
    "type": "object",
    "title": "Contact",
    "required": ["name"],
    "properties": {
      "name":  { "type": "string", "title": "Name" },
      "email": { "type": "string", "title": "Email" }
    }
  }
}
```

Array of arrays (the inner array must declare its own `items`):

```json
{
  "type": "array",
  "title": "Matrix",
  "items": {
    "type": "array",
    "title": "Row",
    "items": { "type": "number", "title": "Cell" }
  }
}
```

### Nesting

Any supported type may appear inside `properties` or `items`. Objects can contain objects and arrays; arrays can contain objects, primitives, or other arrays. Nesting depth is not limited by the schema rules — keep nesting shallow for readability (see §9).

```json
{
  "type": "object",
  "title": "Order",
  "properties": {
    "customer": {
      "type": "object",
      "title": "Customer",
      "properties": {
        "address": {
          "type": "object",
          "title": "Address",
          "properties": {
            "city":    { "type": "string", "title": "City" },
            "country": { "type": "string", "title": "Country" }
          }
        }
      }
    },
    "lineItems": {
      "type": "array",
      "title": "Line items",
      "items": {
        "type": "object",
        "title": "Line item",
        "properties": {
          "sku":      { "type": "string",  "title": "SKU" },
          "quantity": { "type": "integer", "title": "Quantity", "minimum": 1 }
        }
      }
    }
  }
}
```

---

## 4. Supported annotations

`title`, `description`, `default` and `readOnly` describe presentation and
don't constrain the value. `required` makes the named properties mandatory.

| Keyword     | Type      | Applies to | Effect |
| ----------- | --------- | ---------- | ------ |
| `title`     | string    | any        | Label shown above the input. **Set it on every node** (R4). |
| `description` | string  | any        | Help text shown with the field (above the input). Does not constrain the value. |
| `default`   | matches type | any     | Pre-fills the field when the document has no value. |
| `readOnly`  | boolean   | any        | Disables the input. The value remains visible. |
| `required`  | string[]  | object     | Names properties that must hold a non-empty value. The message depends on the control: `"This field is required."` (field), `"This section is required."` (object), or the item count (array). |

`required` is declared on the parent `object`, not on the child property.

```json
{
  "type": "object",
  "title": "Article",
  "required": ["title"],
  "properties": {
    "title": { "type": "string", "title": "Title" }
  }
}
```

### Vendor annotations

Vendor extensions are keywords outside standard JSON Schema, prefixed `x-`. They carry presentation
intent and do not constrain the value. Only the keywords and values defined below may be used.

| Keyword | Type | Applies to | Effect |
| ------- | ---- | ---------- | ------ |
| `x-semantic-type` | string | `string` | Declares the semantic kind of a `string` value. Defined values: `long-text` (long-form, multi-line text) and `rich-text` (formatted HTML subset). |

#### `x-semantic-type`

`long-text` declares that the string holds long-form, multi-line text rather than a short
single-line value.

```json
{ "type": "string", "title": "Summary", "maxLength": 2000, "x-semantic-type": "long-text" }
```

- It MUST be used only on `string`, with the value `long-text` or `rich-text`. Otherwise it is ignored and reported as an `unsupported-semantic-type` warning.
- If `enum` or a supported `format` is also present, that keyword applies and `x-semantic-type` has no effect (it is vendor glue; the standard keyword wins).
- `long-text` and `rich-text` are the only values.
- Does not affect validation — `minLength`, `maxLength`, and `pattern` apply independently (for `rich-text` they count the stored markup).

`rich-text` declares that the string holds formatted text stored as a canonical HTML subset. The subset is part of what EDS keeps when it delivers a page, and [src/html/rich-text/allowlist.js](../src/html/rich-text/allowlist.js) lists it. The rich-text editor mirrors that list.

```json
{ "type": "string", "title": "Body", "x-semantic-type": "rich-text" }
```

| Allowed markup | Notes |
| -------------- | ----- |
| `<p>`, `<h1>`–`<h6>`, `<ul>`, `<ol>`, `<li>` | Block structure. Lists may nest inside `<li>`; headings inside `<li>` are flattened to text. |
| `<blockquote>` | Holds paragraphs, headings, lists and nested quotes. Loose text inside is wrapped in `<p>`. |
| `<strong>`, `<em>`, `<u>`, `<s>`, `<code>`, `<sup>`, `<sub>`, `<br>` | Inline formatting. `b`, `i`, `del` and `strike` become `strong`, `em` and `s`, the tags the DA editor uses. EDS delivers `<s>` as `<del>`, which reads back as `<s>`. `<pre>` becomes a paragraph with its line breaks as `<br>`. |
| `<a href title>` | The `href` is dropped when its protocol runs script (`javascript:`, `data:`, `vbscript:`) or starts a Windows app (`ms-…:`, `search:`, `search-ms:`). Relative links and other protocols, including custom app schemes, are kept. An optional `title` is kept with whitespace collapsed and trimmed (empty titles are dropped); other attributes are dropped. |

- Values are sanitized to this subset on both write and read: unknown wrappers are unwrapped, active content (`script`, `iframe`, `img`, event handlers, …) is dropped, loose inline content is wrapped in `<p>`, and empty paragraphs, headings, quotes and items are removed.
- Plain text without markup (e.g. a former `long-text` value) is converted into paragraphs split on blank lines, with single newlines kept as `<br>`.
- Marks are written the way EDS writes them, so a value read back from a delivered page equals the stored one. Marks on the same text nest in the order `s`, `em`, `strong`, `a`, `u`, `sub`, `sup`, `code`, outermost first. Neighbouring identical marks merge, and spaces at the start or end of a mark move outside it, except in `code`. Line breaks stay outside marks, as the DA editor writes them.
- EDS changes the text in one case, which the SDK does not copy. It puts spaces around a mark inside a word, so `a<strong>b</strong>c` is delivered as `a <strong>b</strong> c`.

Each value with text content is stored in a block of its own. The block has one row with one cell, and that cell holds the markup. The value's cell, or its list item inside an array, holds the reference `self://rich-text#<key>-<id>`. The key is lowercased, and `<id>` numbers the blocks of a document in the order they are written.

```html
<div class="article">
  <div><div><h3>body</h3></div><div><p>self://rich-text#body-1</p></div></div>
  <div><div><h3>notes</h3></div><div><ul><li>self://rich-text#notes-2</li></ul></div></div>
</div>
<div class="body body-1"><div><div><p>Hello <strong>bold</strong></p></div></div></div>
<div class="notes notes-2"><div><div><p>A note</p></div></div></div>
```

- `convertJsonToHtml({ json, model })` writes this form. Without the model, the value is escaped and written as text in its cell.
- `convertJsonToHtml` leaves out a value without text content, like an empty value.
- `convertHtmlToJson({ html })` reads the cell of the referenced block and sanitizes it. It needs no schema.
- Markup inside the value's cell itself is not read as rich text. It reads like any other cell, as text or, with a list, as an array.
- A `self://<type>#…` reference whose type has no markup codec stays text.

---

## 5. Supported constraints

These keywords restrict the value. Validation reports an error when violated.

| Keyword              | Type   | Applies to       |
| -------------------- | ------ | ---------------- |
| `enum`               | array  | string           |
| `minLength`          | int    | string           |
| `maxLength`          | int    | string           |
| `pattern`            | string | string (ECMA regex) |
| `format`             | string | string (`date` / `time` / `date-time`) |
| `minimum`            | number | number, integer  |
| `maximum`            | number | number, integer  |
| `minItems`           | int    | array            |
| `maxItems`           | int    | array            |

On a single `string` node, do not combine `enum`, `format`, and `x-semantic-type` — they are mutually exclusive. If more than one is present, precedence is `enum` > `format` > `x-semantic-type`, and the losers are ignored.

`enum` example:

```json
{
  "type": "string",
  "title": "Status",
  "enum": ["Planning", "Active", "Completed", "On Hold"]
}
```

`minimum` and `maximum` are inclusive bounds. For numeric range constraints, only these are supported.

`pattern` is a regular expression following the ECMA 262 grammar. Use it for shape constraints (slugs, identifiers); use `enum` for closed value sets. There is no `format` for email addresses or URLs; use `pattern` for them too.

```json
{
  "type": "string",
  "title": "Slug",
  "minLength": 3,
  "maxLength": 30,
  "pattern": "^[a-z0-9-]+$"
}
```

```json
{
  "type": "string",
  "title": "Email",
  "pattern": "^[^@\\s]+@[^@\\s]+$"
}
```

### Date and time (`format`)

`format` on a `string` declares the value as a date, time, or timestamp. When it
is present the field renders as the matching `date` / `time` / `date-time`
control, and the stored value is constrained to a single canonical shape.

| `format`    | Kind                                | Stored value              | Example                  |
| ----------- | ----------------------------------- | ------------------------- | ------------------------ |
| `date`      | Floating calendar date              | `YYYY-MM-DD`              | `2026-08-14`             |
| `time`      | Floating wall-clock time (24-hour)  | `HH:MM` or `HH:MM:SS`     | `09:30`                  |
| `date-time` | Absolute instant, in UTC            | `YYYY-MM-DDTHH:MM:00Z`    | `2026-08-14T13:00:00Z`   |

- Use it only on `string`.
- If `enum` is also present, `enum` applies and `format` has no effect.
- If `x-semantic-type` is also present, `format` wins — a supported `format` beats the vendor `x-semantic-type` hint.
- **`date` and `time` are floating** — they carry no time zone and mean the same
  everywhere (a publish date, store opening hours).
- **`date-time` is an absolute instant, stored in UTC** (trailing `Z`) at minute
  precision with zero seconds — exactly `YYYY-MM-DDTHH:MM:00Z`. A single
  canonical form guarantees that any two writers produce identical, comparable
  values. To store an instant with seconds, truncate it to the minute:
  `2026-08-14T11:00:30Z` is stored as `2026-08-14T11:00:00Z`.

The value is validated for both shape and real calendar/clock validity:

| `format`    | Accepts                     | Rejects                                            | Message                        |
| ----------- | --------------------------- | -------------------------------------------------- | ------------------------------ |
| `date`      | a real `YYYY-MM-DD` date    | `2026-02-30`, `08/14/2026`                         | `Must be a valid date.`        |
| `time`      | a real 24-hour time         | `24:00`, `9:5`, `23:59:60` (no leap seconds)      | `Must be a valid time.`        |
| `date-time` | UTC `…:00Z`, zero seconds   | an offset (`+02:00`), non-zero seconds, missing `Z` | `Must be a valid date and time.` |

> `date-time` is deliberately **stricter than RFC 3339**: only UTC `Z` with zero
> seconds is accepted, so every writer produces one identical value.

```json
{ "type": "string", "title": "Publish date", "format": "date" }
{ "type": "string", "title": "Opening time",  "format": "time" }
{ "type": "string", "title": "Event start",   "format": "date-time" }
```

An empty value is absent (§8): an optional date/time field may be left blank, and
`format` is not enforced on an absent value.

---

## 6. Supported structural keywords

| Keyword       | Type   | Notes |
| ------------- | ------ | ----- |
| `type`        | string | Rules R1–R3. |
| `properties`  | object | Required on every `object`. |
| `items`       | object | Required on every `array`. A single schema, not an array. |
| `$ref`        | string | An entry of `$defs` (`#/$defs/<name>`), or the `$id` of a shared schema. |
| `$defs`       | object | Container for reusable schemas referenced via `$ref`. In a document schema, it is on the root (§2). |

`$ref` and `$defs`:

```json
{
  "$defs": {
    "Contact": {
      "type": "object",
      "title": "Contact",
      "required": ["name"],
      "properties": {
        "name":  { "type": "string", "title": "Name" },
        "email": { "type": "string", "title": "Email" }
      }
    }
  },
  "type": "object",
  "title": "Project",
  "properties": {
    "owner":  { "$ref": "#/$defs/Contact" },
    "editor": { "$ref": "#/$defs/Contact" }
  }
}
```

In a document schema, `$defs` is on the root, next to `properties.data`, as in §2.

A local `$ref` MUST point to an entry of `$defs`, such as `#/$defs/Contact`.
A pointer into another part of the schema, such as `#/properties/owner` or
`#/$defs/Contact/properties/name`, is an `unsupported-ref` error.

`definitions` is the deprecated draft-07 name of `$defs`. Don't use it. In
older schemas, a `#/definitions/<name>` reference still resolves, and the
schema gets a `deprecated-definitions` warning at `/definitions`. To fix it,
rename `definitions` to `$defs`, and change each reference to `#/$defs/<name>`.

Next to a local `$ref`, only `title`, `description`, `readOnly` and `default`
may be set; each replaces the target's keyword. A `type` that is the same as
the target's type may also be set; it changes nothing. Any other keyword, or a
`type` that differs from the target's, is an
`unsupported-adjacent-keywords` error, and `details.keywords` names them. For a
different shape, add another entry to `$defs`.

### Shared schemas

A shared schema is a common shape, such as an image, that the SDK publishes
(see [shared-schemas.md](shared-schemas.md)). Reference it with its `$id`.

```txt
https://headless.adobe.net/schemas/shared/{name}/versions/{version}
```

| Name | Use for | Current version |
| ---- | ------- | --------------- |
| `image` | Images, such as a photo or a logo | 1.1.0 |
| `file` | Any other asset, such as a document (e.g. a PDF) or a video | 1.1.0 |
| `metadata` | The root `metadata` of a [document schema](#2-document-schema), and nowhere else | 1.0.0 |

The properties of `image` and `file` (the properties of `metadata` are in
[§2](#2-document-schema)):

| Shared schema | Property | Type | Required |
| ------------- | -------- | ---- | -------- |
| `image` | `src` — the URL or path of the asset | `string` | yes |
| `image` | `alt` — a text alternative | `string` | no |
| `file` | `src` — the URL or path of the asset | `string` | yes |

A shared schema has no other properties, and the kind of file (such as PDF or
video) can't be restricted.

```json
{
  "type": "object",
  "title": "Product",
  "properties": {
    "hero": {
      "$ref": "https://headless.adobe.net/schemas/shared/image/versions/1.1.0",
      "title": "Hero image",
      "required": ["alt"]
    }
  }
}
```

The SDK holds every shared schema and never fetches one. A `$ref` to a shared
schema this SDK doesn't have is an `external-ref` error. For a newer
version of a shared schema it knows, the message asks to update the SDK.

The field's value has the shape of the shared schema. The model node of the
field has `sharedSchemaName`, such as `image`, so an editor can render it as one
control.

The shared schema owns its shape. Only these keywords may be adjacent to the
`$ref`.

| Keyword | Effect |
| ------- | ------ |
| `title` | The label of the field (R4). The shared schema's own title is not used. |
| `description` | Help text, as on any field. |
| `readOnly` | Disables the input, as on any field. |
| `default` | A value in the shape of the shared schema. |
| `required` | Makes properties of the shared schema required, such as `["alt"]` for an image. Listing one it already requires changes nothing. |

No other keyword may be set next to a shared schema `$ref`, and `required` may
name only properties of the shared schema. This also applies to keywords
adjacent to a local `$ref` that resolves to a shared schema. Any other keyword,
including `$comment` and `x-*` keywords, or a `required` that names other
properties, is an `unsupported-adjacent-keywords` error, and `details.keywords`
names them.

A shared schema value whose properties are all empty has no value (§8). A
required one that is empty is flagged as a field, `"This field is required."`,
and its own required properties are checked only once it has a value. An item of
an array is checked like any other item, so a blank image item reports its `src`
as required.

---

## 7. Scope

This specification is an allowlist. Any keyword, type, value or construct not
listed in §2–6 MUST NOT be used.

The SDK doesn't check every case: it reports some as errors and ignores the
rest. A schema without issues can still be non-conformant.

---

## 8. Empty value semantics

The SDK validates an unfilled value as absent. These rules are about
validation only: whether the saved document keeps an empty value depends on
the storage, and a schema MUST NOT depend on it.

- An empty string (`""`), a whitespace-only string, an empty array (`[]`), and an empty object (`{}` or one whose fields are all empty) are considered absent.
- Constraints (`enum`, `pattern`, `minLength`, `minItems`, etc.) are not enforced on absent optional fields. So `minItems` alone doesn't make an array require items; to require at least one, list the array in `required`.
- A `required` value that is absent is flagged. The message matches the control: `"This field is required."` for a field, `"This section is required."` for an object, and the item count for an array.
- There is no `null` value (R3). An optional field is unknown when it is absent.

For the schema

```json
{
  "type": "object",
  "title": "Item",
  "properties": {
    "status": {
      "type": "string",
      "title": "Status",
      "enum": ["Active", "Done"]
    }
  }
}
```

| Document          | Outcome                                |
| ----------------- | -------------------------------------- |
| `{}`              | Valid. `status` is absent.             |
| `{ "status": "" }` | Valid. `status` is treated as absent. |
| `{ "status": "Other" }` | Invalid. `enum` is enforced.     |
| `{ "status": "Active" }` | Valid.                          |

---

## 9. Best practices

Conventions that produce a usable document and a maintainable schema.

- **Set `title` on every node, including `$defs` entries and `items`.** Without it consumers fall back to the property name, which is rarely the right label.
- **Use `enum` for closed value sets**, not `pattern`. A select dropdown communicates intent and prevents typos.
- **Factor repeated shapes into `$defs`.** If the same object appears in two places, define it once and `$ref` to it.
- **Use `default` to seed the most likely value.** It pre-fills the input, so the user doesn't have to enter it.
- **Use `readOnly` for fields the user must not modify.** Useful for IDs and audit fields whose value comes from the server.
- **Reserve `required` for fields whose absence makes the document meaningless.** Do not mark a field required just to force a default — set `default` instead.
- **Keep the schema flat.** A flat list of fields is easier to scan than a tree of nested objects.

---

## 10. Complete example

A document schema that uses every supported keyword, including reusable shapes that reference each other, inline nested structures and a shared schema:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Project",
  "type": "object",
  "properties": {
    "metadata": {
      "title": "Metadata",
      "$ref": "https://headless.adobe.net/schemas/shared/metadata/versions/1.0.0"
    },
    "data": {
      "type": "object",
      "title": "Project",
      "required": ["title", "slug", "status"],
      "properties": {
        "title": {
          "type": "string",
          "title": "Title",
          "default": "Untitled project"
        },
        "slug": {
          "type": "string",
          "title": "Slug",
          "minLength": 3,
          "maxLength": 30,
          "pattern": "^[a-z0-9-]+$"
        },
        "summary": {
          "type": "string",
          "title": "Summary",
          "description": "A short abstract shown in listings.",
          "maxLength": 280,
          "x-semantic-type": "long-text"
        },
        "hero": {
          "$ref": "https://headless.adobe.net/schemas/shared/image/versions/1.1.0",
          "title": "Hero image",
          "required": ["alt"]
        },
        "status": {
          "type": "string",
          "title": "Status",
          "enum": ["Planning", "Active", "Completed", "On Hold"],
          "default": "Planning"
        },
        "priority": {
          "type": "integer",
          "title": "Priority",
          "minimum": 1,
          "maximum": 5,
          "default": 3
        },
        "score": {
          "type": "number",
          "title": "Score",
          "minimum": 0,
          "maximum": 100
        },
        "publishDate": {
          "type": "string",
          "title": "Publish date",
          "format": "date"
        },
        "publishedAt": {
          "type": "string",
          "title": "Published at",
          "format": "date-time"
        },
        "dailyStandup": {
          "type": "string",
          "title": "Daily standup",
          "format": "time"
        },
        "archived": {
          "type": "boolean",
          "title": "Archived",
          "default": false
        },
        "ownerId": {
          "type": "string",
          "title": "Owner ID",
          "readOnly": true
        },
        "tags": {
          "type": "array",
          "title": "Tags",
          "maxItems": 10,
          "items": { "type": "string", "title": "Tag" }
        },
        "owner": {
          "$ref": "#/$defs/Contact"
        },
        "collaborators": {
          "type": "array",
          "title": "Collaborators",
          "items": { "$ref": "#/$defs/Contact" }
        },
        "milestones": {
          "type": "array",
          "title": "Milestones",
          "items": { "$ref": "#/$defs/Milestone" }
        },
        "links": {
          "type": "array",
          "title": "Links",
          "items": {
            "type": "object",
            "title": "Link",
            "required": ["url"],
            "properties": {
              "label": { "type": "string", "title": "Label" },
              "url":   { "type": "string", "title": "URL", "pattern": "^https?://" }
            }
          }
        }
      }
    }
  },
  "required": ["metadata", "data"],
  "additionalProperties": false,
  "$defs": {
    "Address": {
      "type": "object",
      "title": "Address",
      "required": ["country"],
      "properties": {
        "street":  { "type": "string", "title": "Street" },
        "city":    { "type": "string", "title": "City" },
        "country": { "type": "string", "title": "Country" }
      }
    },
    "Contact": {
      "type": "object",
      "title": "Contact",
      "required": ["name"],
      "properties": {
        "name":    { "type": "string", "title": "Name" },
        "email":   { "type": "string", "title": "Email" },
        "address": { "$ref": "#/$defs/Address" }
      }
    },
    "Milestone": {
      "type": "object",
      "title": "Milestone",
      "required": ["name"],
      "properties": {
        "name":      { "type": "string", "title": "Name", "minLength": 1, "maxLength": 80 },
        "completed": { "type": "boolean", "title": "Completed", "default": false },
        "owner":     { "$ref": "#/$defs/Contact" }
      }
    }
  }
}
```
