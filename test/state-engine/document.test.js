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

import { expect } from '@esm-bundle/chai';
import { createEngine, validateData, validateSchema } from '../../src/state-engine/index.js';
import {
  isDocumentSchema, toDocumentSchema,
} from '../../src/state-engine/schema/document.js';

const METADATA = 'https://headless.adobe.net/schemas/shared/metadata/versions/1.0.0';
const IMAGE = 'https://headless.adobe.net/schemas/shared/image/versions/1.0.0';

const dataSchema = () => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Book',
  type: 'object',
  properties: {
    name: { type: 'string', title: 'Name', minLength: 2 },
    author: { $ref: '#/$defs/author' },
    cover: { title: 'Cover', $ref: IMAGE },
  },
  required: ['name'],
  $defs: {
    author: {
      type: 'object', title: 'Author', properties: { name: { type: 'string', title: 'Name' } },
    },
  },
});

const documentSchema = () => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Book',
  type: 'object',
  properties: {
    metadata: { title: 'Metadata', $ref: METADATA },
    data: {
      title: 'Book',
      type: 'object',
      properties: {
        name: { type: 'string', title: 'Name', minLength: 2 },
        author: { $ref: '#/$defs/author' },
        cover: { title: 'Cover', $ref: IMAGE },
      },
      required: ['name'],
    },
  },
  required: ['metadata', 'data'],
  additionalProperties: false,
  $defs: dataSchema().$defs,
});

const reasons = (schema) => validateSchema({ schema }).schemaIssues
  .map(({ reason, schemaPath, details }) => [reason, schemaPath, details?.problem]);

describe('isDocumentSchema', () => {
  it('is true exactly when the root metadata references the metadata schema', () => {
    expect(isDocumentSchema({ schema: documentSchema() })).to.equal(true);
    const future = documentSchema();
    future.properties.metadata.$ref = METADATA.replace('1.0.0', '9.0.0');
    expect(isDocumentSchema({ schema: future })).to.equal(true);
    expect(isDocumentSchema({ schema: dataSchema() })).to.equal(false);
    const inline = documentSchema();
    inline.properties.metadata = { type: 'object', title: 'Metadata', properties: {} };
    expect(isDocumentSchema({ schema: inline })).to.equal(false);
    expect(isDocumentSchema({ schema: null })).to.equal(false);
    expect(isDocumentSchema()).to.equal(false);
  });
});

describe('validateSchema with a document schema', () => {
  it('accepts a document schema whose data references the root $defs', () => {
    expect(validateSchema({ schema: documentSchema() }))
      .to.deep.equal({ valid: true, schemaIssues: [] });
  });

  it('reports each problem with the root', () => {
    const schema = documentSchema();
    schema.type = 'array';
    schema.allOf = [{}];
    schema.properties.extra = { type: 'string', title: 'Extra' };
    schema.required = ['data'];
    schema.additionalProperties = true;
    expect(reasons(schema)).to.deep.equal([
      ['invalid-document-schema', '/', 'root-type'],
      ['invalid-document-schema', '/', 'root-keyword'],
      ['invalid-document-schema', '/properties/extra', 'extra-property'],
      ['invalid-document-schema', '/required', 'required'],
      ['invalid-document-schema', '/additionalProperties', 'additional-properties'],
    ]);
  });

  it('requires data to be an object or an array', () => {
    const missing = documentSchema();
    delete missing.properties.data;
    expect(validateSchema({ schema: missing }).valid).to.equal(false);
    expect(reasons(missing)).to.deep.include(['invalid-document-schema', '/properties', 'missing-data']);
    const array = documentSchema();
    array.properties.data = { type: 'array', title: 'Books', items: { type: 'string', title: 'Name' } };
    expect(reasons(array)).to.deep.equal([]);
    const string = documentSchema();
    string.properties.data = { type: 'string', title: 'Name' };
    expect(reasons(string)).to.deep.equal([['invalid-document-schema', '/properties/data', 'data-type']]);
  });

  it('reports a metadata $ref anywhere but the root metadata', () => {
    const nested = documentSchema();
    nested.properties.data.properties.meta = { title: 'Meta', $ref: METADATA };
    nested.properties.data.properties.viaDefs = { $ref: '#/$defs/meta' };
    nested.properties.data.properties.viaRoot = { $ref: '#/properties/metadata' };
    nested.$defs.meta = { title: 'Meta', $ref: METADATA };
    expect(reasons(nested)).to.deep.equal([
      ['misplaced-metadata', '/properties/data/properties/meta', undefined],
      ['misplaced-metadata', '/$defs/meta', undefined],
      ['unsupported-ref', '/properties/data/properties/viaRoot', undefined],
    ]);
    const data = dataSchema();
    data.properties.meta = { title: 'Meta', $ref: METADATA };
    expect(reasons(data)).to.deep.equal([
      ['misplaced-metadata', '/properties/meta', undefined],
      ['missing-document-schema', '/', undefined],
    ]);
  });

  it('reports keywords next to the metadata $ref that change it, and unknown versions', () => {
    const adjacent = documentSchema();
    adjacent.properties.metadata.properties = { other: { type: 'string' } };
    expect(reasons(adjacent)).to.deep.equal([
      ['unsupported-adjacent-keywords', '/properties/metadata', undefined],
    ]);
    const future = documentSchema();
    future.properties.metadata.$ref = METADATA.replace('1.0.0', '9.0.0');
    const [issue] = validateSchema({ schema: future }).schemaIssues;
    expect(issue.reason).to.equal('external-ref');
    expect(issue.message).to.include('Update @adobe/da-sc-sdk');
  });
});

describe('validateData with a document schema', () => {
  const file = (metadata, data = { name: 'Dune' }) => ({ metadata, data });

  it('validates the whole file', () => {
    const result = validateData({
      schema: documentSchema(),
      data: file({ schemaName: 'book', title: 'Dune', lastModified: 'today' }),
    });
    expect(result).to.deep.equal({ valid: true, errors: {}, schemaIssues: [] });
  });

  it('reports metadata errors at their pointers, before data errors', () => {
    const errors = (data) => validateData({ schema: documentSchema(), data }).errors;
    expect(Object.keys(errors(file({}, { name: 'D' })))).to.deep.equal(['/metadata/schemaName', '/data/name']);
    expect(errors(file({ schemaName: '' }))['/metadata/schemaName'].keyword).to.equal('required');
    expect(errors(file({ schemaName: 1 }))['/metadata/schemaName'].keyword).to.equal('type');
    expect(errors(file({ schemaName: 'book', title: 2 }))['/metadata/title'].keyword).to.equal('type');
    expect(errors({ data: { name: 'Dune' } })['/metadata'].keyword).to.equal('required');
    expect(errors(file('book'))['/metadata'].keyword).to.equal('type');
    expect(errors({ metadata: { schemaName: 'book' } })['/data'].keyword).to.equal('required');
    expect(errors(null)['/metadata'].keyword).to.equal('required');
  });
});

describe('createEngine with a document schema', () => {
  it('edits data and validates metadata', () => {
    const engine = createEngine({
      schema: documentSchema(),
      document: { metadata: {}, data: { name: 'Dune' } },
    });
    const { model, validation } = engine.getState();
    expect(model.root.pointer).to.equal('/data');
    expect(model.root.children.map(({ key }) => key)).to.deep.equal(['name', 'author', 'cover']);
    expect(Object.keys(validation.errors)).to.deep.equal(['/metadata/schemaName']);
    const next = engine.setField('/data/name', 'D');
    expect(Object.keys(next.validation.errors)).to.deep.equal(['/metadata/schemaName', '/data/name']);
  });

  it('still edits with a data schema, which only warns that it is no document schema', () => {
    const engine = createEngine({ schema: dataSchema(), document: { data: { name: 'Dune' } } });
    const { model, schemaIssues } = engine.getState();
    expect(model.root.children.map(({ key }) => key)).to.deep.equal(['name', 'author', 'cover']);
    expect(schemaIssues.map(({ reason, severity }) => [reason, severity]))
      .to.deep.equal([['missing-document-schema', 'warning']]);
    expect(engine.setField('/data/name', 'Dune 2').document.data.name).to.equal('Dune 2');
  });
});

describe('toDocumentSchema', () => {
  it('wraps a data schema', () => {
    const wrapped = toDocumentSchema({ schema: dataSchema() });
    expect(wrapped).to.deep.equal(documentSchema());
  });

  it('wraps an array data schema', () => {
    const books = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'Books',
      type: 'array',
      items: { $ref: '#/$defs/author' },
      $defs: dataSchema().$defs,
    };
    const wrapped = toDocumentSchema({ schema: books });
    expect(wrapped.properties.data).to.deep.equal({
      title: 'Books', type: 'array', items: { $ref: '#/$defs/author' },
    });
    expect(validateSchema({ schema: wrapped })).to.deep.equal({ valid: true, schemaIssues: [] });
    expect(wrapped.$defs).to.deep.equal(books.$defs);
    const file = { metadata: { schemaName: 'books' }, data: [{ name: 'Frank Herbert' }] };
    expect(validateData({ schema: wrapped, data: file }).valid).to.equal(true);
    const invalid = validateData({ schema: wrapped, data: { ...file, data: [{ name: 1 }] } });
    expect(Object.keys(invalid.errors)).to.deep.equal(['/data/0/name']);
    const engine = createEngine({ schema: wrapped, document: file });
    expect(engine.getState().model.root.pointer).to.equal('/data');
    expect(engine.setField('/data/0/name', 'F. Herbert').document.data).to.deep.equal([{ name: 'F. Herbert' }]);
  });

  it('wraps a data schema that only references one of its $defs', () => {
    const page = {
      title: 'Page',
      $ref: '#/$defs/page',
      $defs: {
        page: { $ref: '#/$defs/content' },
        content: {
          type: 'object', title: 'Content', properties: { name: { type: 'string', title: 'Name' } },
        },
      },
    };
    const wrapped = toDocumentSchema({ schema: page });
    expect(wrapped.properties.data).to.deep.equal({ title: 'Page', $ref: '#/$defs/page' });
    expect(wrapped.$defs).to.deep.equal(page.$defs);
    expect(validateSchema({ schema: wrapped })).to.deep.equal({ valid: true, schemaIssues: [] });
    const file = { metadata: { schemaName: 'page' }, data: { name: 'Home' } };
    expect(validateData({ schema: wrapped, data: file }).valid).to.equal(true);
    const invalid = validateData({ schema: wrapped, data: { ...file, data: { name: 1 } } });
    expect(Object.keys(invalid.errors)).to.deep.equal(['/data/name']);
  });

  it('keeps the draft-07 definitions of an older schema at the root', () => {
    const page = {
      title: 'Page',
      $ref: '#/definitions/content',
      definitions: {
        content: { type: 'object', title: 'Content', properties: { name: { type: 'string', title: 'Name' } } },
      },
    };
    const wrapped = toDocumentSchema({ schema: page });
    expect(wrapped.properties.data).to.deep.equal({ title: 'Page', $ref: '#/definitions/content' });
    expect(wrapped.definitions).to.deep.equal(page.definitions);
    const { valid, schemaIssues } = validateSchema({ schema: wrapped });
    expect(valid).to.equal(true);
    expect(schemaIssues.map((issue) => issue.reason)).to.deep.equal(['deprecated-definitions']);
  });

  it('returns null for a schema it cannot use', () => {
    expect(toDocumentSchema({ schema: documentSchema() })).to.equal(null);
    expect(toDocumentSchema({ schema: { type: 'string', title: 'Name' } })).to.equal(null);
    expect(toDocumentSchema()).to.equal(null);
    const defs = { name: { type: 'string', title: 'Name' }, loop: { $ref: '#/$defs/loop' } };
    [
      { $ref: '#/$defs/name', $defs: defs },
      { $ref: '#/$defs/loop', $defs: defs },
      { $ref: '#/$defs/missing', $defs: defs },
      { $ref: '#/properties/x', $defs: defs },
      { $ref: 'https://example.com/page.json' },
    ].forEach((schema) => expect(toDocumentSchema({ schema })).to.equal(null));
  });
});
