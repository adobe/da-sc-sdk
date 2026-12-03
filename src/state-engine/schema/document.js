/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */

// Document schemas describe the whole stored file, `{ metadata, data }`: the root has
// `metadata`, a `$ref` to the shared metadata schema, and `data`, the object or array the
// author designs. A schema is a document schema exactly when its root `metadata` references
// the shared metadata schema, so there is no guessing from its shape.

import { deepClone } from '../../shared/clone.js';
import { isJsonObject } from '../../shared/object.js';
import { escapeSegment, parsePointer } from '../../shared/pointer.js';
import { findSharedSchemas, parseSharedSchemaName } from '../../types/index.js';
import { ISSUE_REASONS, issueMessage } from './issues.js';

/** The name of the shared metadata schema. */
export const METADATA_SCHEMA_NAME = 'metadata';

/** Where a document schema references the shared metadata schema. */
export const METADATA_SCHEMA_PATH = '/properties/metadata';

/** The properties of a document schema. */
const DOCUMENT_PROPERTIES = ['metadata', 'data'];

/** Root keywords that would change what a document schema allows. */
const UNSUPPORTED_ROOT_KEYWORDS = ['$ref', 'allOf', 'oneOf', 'anyOf'];

/** The types `data` can have. */
const DATA_TYPES = ['object', 'array'];

/**
 * Root keywords of a data schema that stay at the root of its document schema.
 * `definitions` is the deprecated draft-07 `$defs` of older schemas.
 */
export const ROOT_KEYWORDS = ['$schema', '$id', '$defs', 'definitions'];

const DEFAULT_DIALECT = 'https://json-schema.org/draft/2020-12/schema';

/**
 * Whether a `$ref` references the shared metadata schema, in any version.
 * @param {unknown} reference The `$ref`.
 * @returns {boolean} True for a metadata schema `$id`.
 */
export function isMetadataReference(reference) {
  return parseSharedSchemaName(reference) === METADATA_SCHEMA_NAME;
}

/**
 * Whether a schema is a document schema: its root `metadata` references the shared
 * metadata schema.
 * @param {object} [options] The schema.
 * @param {unknown} [options.schema] The schema.
 * @returns {boolean} True for a document schema.
 */
export function isDocumentSchema({ schema } = {}) {
  return isJsonObject(schema)
    && isJsonObject(schema.properties)
    && isJsonObject(schema.properties.metadata)
    && isMetadataReference(schema.properties.metadata.$ref);
}

/**
 * An `invalid-document-schema` issue.
 * @param {string} problem What is wrong, a key of the issue messages.
 * @param {string} schemaPath Where it is wrong.
 * @param {object} [details] More about the problem.
 * @returns {object} The issue.
 */
function shapeIssue(problem, schemaPath, details = {}) {
  const issueDetails = { problem, ...details };
  return {
    reason: ISSUE_REASONS.invalidDocumentSchema,
    message: issueMessage({ reason: ISSUE_REASONS.invalidDocumentSchema, details: issueDetails }),
    schemaPath,
    pointer: '',
    details: issueDetails,
  };
}

/**
 * The `missing-document-schema` warning of a data schema: it isn't wrapped in a
 * document schema yet. Older schemas are data schemas, so this is a warning, not an
 * error.
 * @returns {object} The issue.
 */
export function missingDocumentIssue() {
  const reason = ISSUE_REASONS.missingDocumentSchema;
  return {
    reason,
    message: issueMessage({ reason, details: null }),
    schemaPath: '/',
    pointer: '',
    details: null,
  };
}

/**
 * The issues with the root of a document schema. The compiler checks `metadata` and
 * `data` themselves.
 * @param {object} options The schema.
 * @param {object} options.schema The document schema as written.
 * @param {object} options.resolved The schema with its references resolved.
 * @returns {object[]} The issues, empty for a valid root.
 */
export function documentShapeIssues({ schema, resolved }) {
  const issues = [];
  if (schema.type !== 'object') {
    issues.push(shapeIssue('root-type', '/'));
  }
  UNSUPPORTED_ROOT_KEYWORDS
    .filter((keyword) => schema[keyword] !== undefined)
    .forEach((keyword) => issues.push(shapeIssue('root-keyword', '/', { keyword })));
  Object.keys(schema.properties)
    .filter((key) => !DOCUMENT_PROPERTIES.includes(key))
    .forEach((key) => issues.push(shapeIssue('extra-property', `/properties/${escapeSegment(key)}`, { key })));
  const required = Array.isArray(schema.required) ? schema.required : [];
  if (!DOCUMENT_PROPERTIES.every((key) => required.includes(key))) {
    issues.push(shapeIssue('required', '/required'));
  }
  if (schema.additionalProperties !== undefined && schema.additionalProperties !== false) {
    issues.push(shapeIssue('additional-properties', '/additionalProperties'));
  }
  const data = resolved.properties?.data;
  if (!isJsonObject(data)) {
    issues.push(shapeIssue('missing-data', '/properties'));
  } else if (typeof data.type === 'string' && !DATA_TYPES.includes(data.type)) {
    issues.push(shapeIssue('data-type', '/properties/data'));
  }
  return issues;
}

/** The `$id` of the newest shared metadata schema. */
function metadataSchemaId() {
  return findSharedSchemas({ name: METADATA_SCHEMA_NAME, newest: true })[0].$id;
}

/**
 * The type of data schema `schema`: its `type`, or for a root that only references one of
 * its `$defs` (`"$ref": "#/$defs/Page"`), the type of that definition.
 * @param {object} schema A data schema.
 * @returns {unknown} The type, or undefined.
 */
function dataTypeOf(schema) {
  let node = schema;
  const seen = new Set();
  while (node.type === undefined && typeof node.$ref === 'string' && !seen.has(node.$ref)) {
    seen.add(node.$ref);
    const [defs, name, ...rest] = parsePointer(node.$ref.replace(/^#/, ''));
    if (!node.$ref.startsWith('#/') || !['$defs', 'definitions'].includes(defs) || rest.length
      || !isJsonObject(schema[defs]?.[name])) {
      return undefined;
    }
    node = schema[defs][name];
  }
  return node.type;
}

/**
 * Wraps a data schema into its document schema. The `$schema`, `$id` and `$defs` of
 * the data schema move to the root, so its `#/$defs/…` references stay as they are.
 * The root takes the data title and description.
 * @param {object} [options] The data schema.
 * @param {unknown} [options.schema] A data schema with `type: "object"` or `"array"`, or
 *   one that only references such a schema in its `$defs`.
 * @returns {object | null} The document schema, or null for anything but an object or
 *   array data schema or for a document schema.
 */
export function toDocumentSchema({ schema } = {}) {
  if (!isJsonObject(schema) || !DATA_TYPES.includes(dataTypeOf(schema))
    || isDocumentSchema({ schema })) {
    return null;
  }
  const data = deepClone(schema);
  ROOT_KEYWORDS.forEach((keyword) => delete data[keyword]);
  return {
    $schema: schema.$schema ?? DEFAULT_DIALECT,
    ...(schema.$id !== undefined && { $id: schema.$id }),
    ...(schema.title !== undefined && { title: schema.title }),
    ...(schema.description !== undefined && { description: schema.description }),
    type: 'object',
    properties: {
      metadata: { title: 'Metadata', $ref: metadataSchemaId() },
      data,
    },
    required: [...DOCUMENT_PROPERTIES],
    additionalProperties: false,
    ...(schema.$defs !== undefined && { $defs: deepClone(schema.$defs) }),
    ...(schema.definitions !== undefined && { definitions: deepClone(schema.definitions) }),
  };
}
