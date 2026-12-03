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

import { SHARED_SCHEMAS, findSharedSchemas, parseSharedSchemaName } from '../../types/index.js';
import { allowedRefAdjacentKeywords } from './shared.js';

/** The `reason` of each schema issue, the codes consumers branch on. */
export const ISSUE_REASONS = Object.freeze({
  missingType: 'missing-type',
  typeAsArray: 'type-as-array',
  unsupportedType: 'unsupported-type',
  unsupportedComposition: 'unsupported-composition',
  externalRef: 'external-ref',
  unresolvedRef: 'unresolved-ref',
  unsupportedRef: 'unsupported-ref',
  deprecatedDefinitions: 'deprecated-definitions',
  unsupportedAdjacentKeywords: 'unsupported-adjacent-keywords',
  invalidPattern: 'invalid-pattern',
  unsupportedSemanticType: 'unsupported-semantic-type',
  invalidDocumentSchema: 'invalid-document-schema',
  misplacedMetadata: 'misplaced-metadata',
  missingDocumentSchema: 'missing-document-schema',
  invalidKey: 'invalid-key',
  missingTitle: 'missing-title',
});

/**
 * How serious each schema issue is. An `error` stops the schema from compiling fully;
 * a `warning` doesn't, so a schema with only warnings is valid.
 */
export const ISSUE_SEVERITIES = Object.freeze({
  error: 'error',
  warning: 'warning',
});

/** The reasons of the issues that are warnings; every other issue is an error. */
const WARNING_REASONS = new Set([
  ISSUE_REASONS.missingDocumentSchema,
  ISSUE_REASONS.invalidKey,
  ISSUE_REASONS.missingTitle,
  ISSUE_REASONS.unsupportedSemanticType,
  ISSUE_REASONS.deprecatedDefinitions,
]);

/**
 * The severity of an issue with the given reason.
 * @param {string} reason The reason of the issue.
 * @returns {string} `warning` or `error`.
 */
export function issueSeverity(reason) {
  return WARNING_REASONS.has(reason) ? ISSUE_SEVERITIES.warning : ISSUE_SEVERITIES.error;
}

/**
 * Whether issues include an error, as opposed to only warnings.
 * @param {object[]} issues The issues.
 * @returns {boolean} True when an issue is an error.
 */
export function hasIssueErrors(issues) {
  return issues.some(({ reason }) => issueSeverity(reason) === ISSUE_SEVERITIES.error);
}

/** The message of an issue without a reason of its own. */
const UNSUPPORTED_MESSAGE = 'This schema construct is not supported.';

/**
 * Quotes values for a message.
 * @param {string[]} values The values.
 * @returns {string} The values in double quotes, separated by commas.
 */
function quotedList(values) {
  return values.map((value) => `"${value}"`).join(', ');
}

/**
 * The `$id` of the newest version of each shared schema a field can reference, quoted for
 * messages. The metadata schema belongs only at the root of a document schema.
 */
const QUOTED_SHARED_SCHEMA_IDS = quotedList(
  findSharedSchemas({ newest: true })
    .map(({ $id }) => $id)
    // `METADATA_SCHEMA_NAME` from document.js. Not imported: document.js imports this file.
    .filter(($id) => parseSharedSchemaName($id) !== 'metadata'),
);

/** The name of every shared schema. */
const SHARED_SCHEMA_NAMES = new Set(SHARED_SCHEMAS.map(({ $id }) => parseSharedSchemaName($id)));

/**
 * The message of an `external-ref` issue. A `$ref` to a version of a known shared
 * schema that this SDK doesn't have is most likely a newer version, so the message
 * asks to update the SDK.
 * @param {object} [details] The details of the issue.
 * @param {string} [details.ref] The `$ref`.
 * @returns {string} The message.
 */
function externalRefMessage({ ref: reference = '' } = {}) {
  if (SHARED_SCHEMA_NAMES.has(parseSharedSchemaName(reference))) {
    return `Shared schema "${reference}" is not in this version of the SDK. Update @adobe/da-sc-sdk to use it.`;
  }
  return `External reference "${reference}" is not supported. Use a local "#/…" reference or a shared schema (${QUOTED_SHARED_SCHEMA_IDS}).`;
}

/**
 * The message of an `unsupported-adjacent-keywords` issue. It lists the keywords that
 * may be adjacent to the `$ref` and the ones to remove.
 * @param {object} [details] The details of the issue.
 * @param {string} [details.ref] The local `$ref` or the `$id` of the shared schema.
 * @param {string[]} [details.keywords] The keywords to remove.
 * @returns {string} The message.
 */
function adjacentKeywordsMessage({ ref: reference, keywords = [] } = {}) {
  const allowed = allowedRefAdjacentKeywords(reference).join(', ');
  const remove = `Remove ${quotedList(keywords)}.`;
  if (reference?.startsWith('#/')) {
    return `Only these keywords can be adjacent to the $ref "${reference}" (${allowed}). ${remove} For a different shape, add another entry to $defs.`;
  }
  const name = parseSharedSchemaName(reference) ?? 'shared schema';
  return `Only these keywords can be adjacent to the ${name} $ref (${allowed}). ${remove}`;
}

/**
 * The message of an `unsupported-semantic-type` issue.
 * @param {object} [details] The details of the issue.
 * @param {unknown} [details.semanticType] The `x-semantic-type`.
 * @param {string} [details.type] The type of the node.
 * @returns {string} The message.
 */
function semanticTypeMessage({ semanticType, type } = {}) {
  if (type !== 'string') {
    return 'x-semantic-type can only be set on a string.';
  }
  return `x-semantic-type ${JSON.stringify(semanticType)} is not supported. Use "long-text" or "rich-text".`;
}

/** The message of each problem of an `invalid-document-schema` issue. */
const DOCUMENT_SCHEMA_MESSAGES = new Map([
  ['root-type', () => 'A document schema must have type "object".'],
  ['root-keyword', ({ keyword }) => `"${keyword}" is not supported at the root of a document schema.`],
  ['extra-property', ({ key }) => `A document schema has only "metadata" and "data". Move "${key}" into "data".`],
  ['required', () => 'A document schema must require "metadata" and "data".'],
  ['additional-properties', () => 'A document schema allows no other properties. Set additionalProperties to false or remove it.'],
  ['missing-data', () => 'A document schema must have "data".'],
  ['data-type', () => '"data" must have type "object" or "array".'],
]);

/**
 * The message of an `invalid-document-schema` issue.
 * @param {object} [details] The details of the issue.
 * @param {string} [details.problem] What is wrong.
 * @returns {string} The message.
 */
function documentSchemaMessage(details = {}) {
  return DOCUMENT_SCHEMA_MESSAGES.get(details.problem)?.(details) ?? 'The document schema is not valid.';
}

/**
 * The message of a `missing-title` issue. It names what forms show instead, if anything.
 * @param {object} [details] The details of the issue.
 * @param {string} [details.label] The label forms show instead of the title.
 * @returns {string} The message.
 */
function missingTitleMessage({ label = '' } = {}) {
  const title = 'A title is required.';
  return label.trim() ? `${title} Until one is set, forms show "${label}".` : title;
}

/** Builds the message of each issue from its `details`. */
const ISSUE_MESSAGES = new Map([
  [ISSUE_REASONS.missingType, () => 'A type is required.'],
  [ISSUE_REASONS.typeAsArray, () => 'The type must be a single value, not an array.'],
  [ISSUE_REASONS.unsupportedType, (details) => `The type "${details?.type ?? ''}" is not supported.`],
  [ISSUE_REASONS.unsupportedComposition, (details) => `Composition "${details?.keyword ?? ''}" is not supported.`],
  [ISSUE_REASONS.externalRef, externalRefMessage],
  [ISSUE_REASONS.unresolvedRef, (details) => `Reference "${details?.ref ?? ''}" could not be resolved.`],
  [ISSUE_REASONS.unsupportedRef, (details) => `Reference "${details?.ref ?? ''}" must point to an entry of $defs, such as "#/$defs/Name".`],
  [ISSUE_REASONS.deprecatedDefinitions, () => '"definitions" is deprecated. Rename it to "$defs", and change each "#/definitions/…" reference to "#/$defs/…".'],
  [ISSUE_REASONS.unsupportedAdjacentKeywords, adjacentKeywordsMessage],
  [ISSUE_REASONS.invalidPattern, () => 'The pattern is not a valid regular expression.'],
  [ISSUE_REASONS.unsupportedSemanticType, semanticTypeMessage],
  [ISSUE_REASONS.invalidDocumentSchema, documentSchemaMessage],
  [ISSUE_REASONS.misplacedMetadata, () => 'The metadata schema can only be referenced by "metadata" at the root of a document schema.'],
  [ISSUE_REASONS.missingDocumentSchema, () => 'The schema has no "metadata" and "data" at its root. Wrap it in a document schema with toDocumentSchema.'],
  [ISSUE_REASONS.missingTitle, missingTitleMessage],
  [ISSUE_REASONS.invalidKey, (details) => `Property key "${details?.key ?? ''}" should begin with a letter and contain only letters, digits and hyphens.`],
]);

/**
 * A readable summary of an issue, without its location. It ends with a period,
 * like the messages of validation errors.
 * @param {object} issue The issue.
 * @param {string} issue.reason The reason of the issue.
 * @param {object | null} [issue.details] More about the issue.
 * @returns {string} The message.
 */
export function issueMessage({ reason, details }) {
  return ISSUE_MESSAGES.get(reason)?.(details) ?? UNSUPPORTED_MESSAGE;
}
