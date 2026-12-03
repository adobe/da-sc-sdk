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
import { compileSchema } from '../../src/state-engine/schema/index.js';
import file from '../../src/types/shared/file/1.1.0.js';
import image from '../../src/types/shared/image/1.1.0.js';

/** The errors among the issues, without the warning every data schema has. */
const errorsOf = (issues) => issues.filter(({ severity }) => severity === 'error');

describe('compileSchema', () => {
  describe('basic types', () => {
    it('compiles a simple object schema', () => {
      const { definition, editable } = compileSchema({
        type: 'object',
        properties: {
          name: { type: 'string', title: 'Name' },
          age: { type: 'integer' },
        },
      });

      expect(editable).to.equal(true);
      expect(definition.kind).to.equal('object');
      expect(definition.children).to.have.lengthOf(2);
      expect(definition.children[0]).to.include({ key: 'name', kind: 'string', label: 'Name' });
      expect(definition.children[1]).to.include({ key: 'age', kind: 'integer' });
    });

    it('marks fields listed in required', () => {
      const { definition } = compileSchema({
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string' },
          age: { type: 'integer' },
        },
      });
      expect(definition.children.find((c) => c.key === 'name').required).to.equal(true);
      expect(definition.children.find((c) => c.key === 'age').required).to.equal(false);
    });

    it('compiles an array with an item schema', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: {
          tags: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'string' } },
        },
      });
      const tags = definition.children[0];
      expect(tags.kind).to.equal('array');
      expect(tags.minItems).to.equal(1);
      expect(tags.maxItems).to.equal(5);
      expect(tags.item.kind).to.equal('string');
    });

    it('captures enumValues for a string with enum', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { color: { type: 'string', enum: ['red', 'green'] } },
      });
      const color = definition.children[0];
      expect(color.kind).to.equal('string');
      expect(color.enumValues).to.deep.equal(['red', 'green']);
    });

    it('captures semanticType for a string with x-semantic-type', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { body: { type: 'string', 'x-semantic-type': 'long-text' } },
      });
      const body = definition.children[0];
      expect(body.kind).to.equal('string');
      expect(body.semanticType).to.equal('long-text');
    });

    it('captures the rich-text semanticType on a string', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { body: { type: 'string', 'x-semantic-type': 'rich-text' } },
      });
      expect(definition.children[0].semanticType).to.equal('rich-text');
    });

    it('ignores rich-text on a non-string type', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { body: { type: 'array', items: { type: 'string' }, 'x-semantic-type': 'rich-text' } },
      });
      expect(definition.children[0].semanticType).to.equal(undefined);
    });

    it('compiles an image as an object with the SDK-defined src and alt fields, src required', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        required: ['hero'],
        properties: { hero: { $ref: image.$id, title: 'Hero' } },
      });
      const hero = definition.children[0];
      expect(errorsOf(issues)).to.deep.equal([]);
      expect(hero).to.include({
        kind: 'object', sharedSchemaName: 'image', label: 'Hero', required: true,
      });
      expect(hero.children.map(({ key, kind, label, required }) => ({
        key, kind, label, required,
      }))).to.deep.equal([
        { key: 'src', kind: 'string', label: 'Source', required: true },
        { key: 'alt', kind: 'string', label: 'Alt text', required: false },
      ]);
      expect(hero.children[0].validation.pattern).to.equal(image.properties.src.pattern);
    });

    it('compiles a file as an object with only the SDK-defined src field', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        properties: { datasheet: { $ref: file.$id, title: 'Datasheet' } },
      });
      const datasheet = definition.children[0];
      expect(errorsOf(issues)).to.deep.equal([]);
      expect(datasheet).to.include({
        kind: 'object', sharedSchemaName: 'file', label: 'Datasheet',
      });
      expect(datasheet.children.map((child) => child.key)).to.deep.equal(['src']);
    });

    it('requires the alt text of an image when required lists it next to the $ref', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        properties: { hero: { $ref: image.$id, required: ['alt'] } },
      });
      expect(errorsOf(issues)).to.deep.equal([]);
      expect(definition.children[0].children.map(({ key, required }) => ({ key, required })))
        .to.deep.equal([
          { key: 'src', required: true },
          { key: 'alt', required: true },
        ]);
    });

    it('requires the alt text through a $defs entry and at the local reference', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        $defs: {
          Logo: { $ref: image.$id, title: 'Logo', required: ['alt'] },
          Photo: { $ref: image.$id },
        },
        properties: {
          logo: { $ref: '#/$defs/Logo' },
          photo: { $ref: '#/$defs/Photo', required: ['alt'] },
          gallery: { type: 'array', items: { $ref: image.$id, required: ['alt'] } },
        },
      });
      expect(errorsOf(issues)).to.deep.equal([]);
      const altRequired = (node) => node.children.find((child) => child.key === 'alt').required;
      const [logo, photo, gallery] = definition.children;
      expect(altRequired(logo)).to.equal(true);
      expect(altRequired(photo)).to.equal(true);
      expect(altRequired(gallery.item)).to.equal(true);
    });

    it('keeps annotations next to a shared schema $ref', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        properties: {
          hero: {
            $ref: image.$id,
            title: 'Hero',
            description: 'The main image',
            readOnly: true,
            default: null,
          },
        },
      });
      const hero = definition.children[0];
      expect(errorsOf(issues)).to.deep.equal([]);
      expect(hero).to.include({
        kind: 'object', sharedSchemaName: 'image', label: 'Hero', description: 'The main image', readonly: true,
      });
      expect(hero.children.map((child) => child.key)).to.deep.equal(['src', 'alt']);
    });

    it('rejects comments and vendor keywords next to a shared schema $ref', () => {
      const { issues } = compileSchema({
        type: 'object',
        properties: {
          hero: {
            $ref: image.$id, title: 'Hero', $comment: 'note', examples: [], 'x-hint': 1,
          },
        },
      });
      const found = errorsOf(issues).map(({ reason, details }) => [reason, details.keywords]);
      expect(found).to.deep.equal([
        ['unsupported-adjacent-keywords', ['$comment', 'examples', 'x-hint']],
      ]);
    });

    it('reports keywords next to an image reference that would change the image', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        properties: {
          hero: {
            $ref: image.$id,
            title: 'Hero',
            type: 'string',
            properties: { caption: { type: 'string' } },
          },
        },
      });
      expect(errorsOf(issues)).to.deep.equal([{
        reason: 'unsupported-adjacent-keywords',
        severity: 'error',
        message: 'Only these keywords can be adjacent to the image $ref (title, description, readOnly, default, type: "object", required: ["src","alt"]). Remove "type", "properties".',
        schemaPath: '/properties/hero',
        pointer: '/data/hero',
        details: { ref: image.$id, keywords: ['type', 'properties'] },
      }]);
      expect(definition.children[0]).to.include({ kind: 'unsupported', readonly: true });
    });

    it('accepts type object next to a shared schema $ref, as the shared schema declares it', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        properties: { hero: { $ref: image.$id, title: 'Hero', type: 'object' } },
      });
      expect(errorsOf(issues)).to.deep.equal([]);
      expect(definition.children[0]).to.include({ kind: 'object', sharedSchemaName: 'image' });
    });

    it('reports a required next to an image that lists anything but its properties once', () => {
      [['caption'], ['alt', 'alt'], 'alt'].forEach((required) => {
        const { issues } = compileSchema({
          type: 'object',
          properties: { hero: { $ref: image.$id, required } },
        });
        const found = errorsOf(issues).map((issue) => [issue.reason, issue.details.keywords]);
        expect(found).to.deep.equal([
          ['unsupported-adjacent-keywords', ['required']],
        ]);
      });
    });

    it('accepts a required next to a shared schema $ref that lists its properties once', () => {
      [[], ['src'], ['alt', 'src']].forEach((required) => {
        const { issues } = compileSchema({
          type: 'object',
          properties: { hero: { $ref: image.$id, title: 'Hero', required } },
        });
        expect(errorsOf(issues)).to.deep.equal([]);
      });
    });

    it('reports any keyword but annotations next to a file reference', () => {
      const { issues } = compileSchema({
        type: 'object',
        properties: { datasheet: { $ref: file.$id, required: ['alt'], type: 'array' } },
      });
      expect(errorsOf(issues)).to.deep.equal([{
        reason: 'unsupported-adjacent-keywords',
        severity: 'error',
        message: 'Only these keywords can be adjacent to the file $ref (title, description, readOnly, default, type: "object", required: ["src"]). Remove "required", "type".',
        schemaPath: '/properties/datasheet',
        pointer: '/data/datasheet',
        details: { ref: file.$id, keywords: ['required', 'type'] },
      }]);
    });

    it('reports keywords next to a shared schema $ref inside $defs and array items', () => {
      const { issues } = compileSchema({
        type: 'object',
        $defs: { Logo: { $ref: image.$id, required: ['caption'] } },
        properties: {
          logo: { $ref: '#/$defs/Logo' },
          gallery: { type: 'array', items: { $ref: image.$id, additionalProperties: true } },
        },
      });
      expect(errorsOf(issues).map(({ reason, schemaPath, pointer, details }) => ({
        reason, schemaPath, pointer, keywords: details.keywords,
      }))).to.deep.equal([
        {
          reason: 'unsupported-adjacent-keywords', schemaPath: '/$defs/Logo', pointer: '/data/logo', keywords: ['required'],
        },
        {
          reason: 'unsupported-adjacent-keywords', schemaPath: '/properties/gallery/items', pointer: '/data/gallery/0', keywords: ['additionalProperties'],
        },
      ]);
    });

    it('ignores a sharedSchemaRef key a schema writes itself', () => {
      ['zx9-qk', image.$id].forEach((sharedSchemaRef) => {
        const { definition, issues } = compileSchema({
          type: 'object',
          properties: { card: { type: 'object', sharedSchemaRef, properties: { title: { type: 'string' } } } },
        });
        expect(errorsOf(issues), sharedSchemaRef).to.deep.equal([]);
        expect(definition.children[0], sharedSchemaRef).to.not.have.property('sharedSchemaName');
        expect(definition.children[0].children.map((child) => child.key)).to.deep.equal(['title']);
      });
    });

    it('reports keywords next to a local $ref to a shared schema', () => {
      const { issues } = compileSchema({
        type: 'object',
        $defs: { Datasheet: { $ref: file.$id, title: 'Datasheet' } },
        properties: { sheet: { $ref: '#/$defs/Datasheet', title: 'Sheet', required: ['alt'] } },
      });
      const summary = errorsOf(issues).map(({ reason, schemaPath, details }) => ({
        reason, schemaPath, details,
      }));
      expect(summary).to.deep.equal([{
        reason: 'unsupported-adjacent-keywords',
        schemaPath: '/properties/sheet',
        details: { ref: file.$id, keywords: ['required'] },
      }]);
    });

    it('labels an untitled shared schema value with its key, not the shared schema title', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { hero: { $ref: image.$id } },
      });
      expect(definition.children[0].label).to.equal('hero');
    });

    it('compiles a shared schema value reached through a local $defs $ref', () => {
      const { definition, issues } = compileSchema({
        type: 'object',
        $defs: { Logo: { $ref: image.$id, title: 'Logo' } },
        properties: { logo: { $ref: '#/$defs/Logo' } },
      });
      expect(errorsOf(issues)).to.deep.equal([]);
      expect(definition.children[0]).to.include({ sharedSchemaName: 'image', label: 'Logo' });
    });

    it('compiles an array of shared schema values', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: {
          gallery: { type: 'array', items: { $ref: image.$id } },
          files: { type: 'array', items: { $ref: file.$id } },
        },
      });
      const [gallery, files] = definition.children;
      expect(gallery.item).to.include({ kind: 'object', sharedSchemaName: 'image' });
      expect(gallery.item.children.map((child) => child.key)).to.deep.equal(['src', 'alt']);
      expect(files.item).to.include({ kind: 'object', sharedSchemaName: 'file' });
      expect(files.item.children.map((child) => child.key)).to.deep.equal(['src']);
    });

    it('reports external references other than the shared schemas', () => {
      const { issues } = compileSchema({
        type: 'object',
        properties: { hero: { $ref: 'https://example.com/schemas/image.json' } },
      });
      expect(errorsOf(issues).map((issue) => issue.reason)).to.deep.equal(['external-ref']);
      expect(errorsOf(issues)[0].message).to.include(image.$id).and.include(file.$id);
    });

    it('asks to update the SDK for a shared schema version it does not have', () => {
      const reference = image.$id.replace(/[^/]+$/, '9.0.0');
      const { issues } = compileSchema({
        type: 'object',
        properties: { hero: { $ref: reference } },
      });
      expect(errorsOf(issues).map(({ reason, message }) => ({ reason, message }))).to.deep.equal([{
        reason: 'external-ref',
        message: `Shared schema "${reference}" is not in this version of the SDK. Update @adobe/da-sc-sdk to use it.`,
      }]);
    });

    it('does not list the metadata schema among the shared schemas a field can reference', () => {
      const { issues } = compileSchema({
        type: 'object',
        properties: { hero: { $ref: 'https://example.com/hero.json' } },
      });
      expect(errorsOf(issues)[0].message).to.include(image.$id);
      expect(errorsOf(issues)[0].message).not.to.include('/shared/metadata/');
    });

    it('does not ask to update the SDK for a shared schema name it does not know', () => {
      const reference = image.$id.replace('image', 'video');
      const { issues } = compileSchema({
        type: 'object',
        properties: { hero: { $ref: reference } },
      });
      expect(errorsOf(issues).map(({ reason }) => reason)).to.deep.equal(['external-ref']);
      expect(errorsOf(issues)[0].message).to.match(/^External reference ".+" is not supported\./);
    });

    it('lets enum win over x-semantic-type', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { color: { type: 'string', enum: ['red'], 'x-semantic-type': 'long-text' } },
      });
      const color = definition.children[0];
      expect(color.enumValues).to.deep.equal(['red']);
      expect(color.semanticType).to.equal(undefined);
    });

    it('ignores x-semantic-type on a non-string type', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { count: { type: 'number', 'x-semantic-type': 'long-text' } },
      });
      expect(definition.children[0].semanticType).to.equal(undefined);
    });

    it('drops an unrecognized x-semantic-type value', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { swatch: { type: 'string', 'x-semantic-type': 'color' } },
      });
      const swatch = definition.children[0];
      expect(swatch.kind).to.equal('string');
      expect(swatch.semanticType).to.equal(undefined);
    });

    ['date', 'date-time', 'time'].forEach((format) => {
      it(`captures format "${format}" on a string`, () => {
        const { definition } = compileSchema({
          type: 'object',
          properties: { when: { type: 'string', format } },
        });
        const when = definition.children[0];
        expect(when.kind).to.equal('string');
        expect(when.format).to.equal(format);
      });
    });

    it('lets enum win over format', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { when: { type: 'string', enum: ['2026-08-14'], format: 'date' } },
      });
      const when = definition.children[0];
      expect(when.enumValues).to.deep.equal(['2026-08-14']);
      expect(when.format).to.equal(undefined);
    });

    it('lets format win over x-semantic-type', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { when: { type: 'string', format: 'date', 'x-semantic-type': 'long-text' } },
      });
      const when = definition.children[0];
      expect(when.format).to.equal('date');
      expect(when.semanticType).to.equal(undefined);
    });

    it('drops an unsupported format value', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { email: { type: 'string', format: 'email' } },
      });
      expect(definition.children[0].format).to.equal(undefined);
    });

    it('ignores format on a non-string type', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { count: { type: 'number', format: 'date' } },
      });
      expect(definition.children[0].format).to.equal(undefined);
    });

    it('marks a property without an explicit type as unsupported', () => {
      const { definition, editable } = compileSchema({
        type: 'object',
        properties: { mystery: { enum: ['red', 'green'] } },
      });
      expect(definition.children[0].kind).to.equal('unsupported');
      expect(definition.children[0].unsupported.reason).to.equal('missing-type');
      expect(editable).to.equal(false);
    });

    it('marks a property with an unsupported type value as unsupported', () => {
      const { definition, editable } = compileSchema({
        type: 'object',
        properties: { x: { type: 'weird' } },
      });
      expect(definition.children[0].kind).to.equal('unsupported');
      expect(definition.children[0].unsupported.reason).to.equal('unsupported-type');
      expect(definition.children[0].unsupported.feature).to.equal('weird');
      expect(editable).to.equal(false);
    });

    it('marks a property whose type is an array as unsupported', () => {
      const { definition, editable } = compileSchema({
        type: 'object',
        properties: { x: { type: ['string', 'null'] } },
      });
      expect(definition.children[0].kind).to.equal('unsupported');
      expect(definition.children[0].unsupported.reason).to.equal('type-as-array');
      expect(editable).to.equal(false);
    });

    it('honours readOnly', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { id: { type: 'string', readOnly: true } },
      });
      expect(definition.children[0].readonly).to.equal(true);
    });

    it('picks up default values', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { name: { type: 'string', default: 'Untitled' } },
      });
      expect(definition.children[0].defaultValue).to.equal('Untitled');
    });

    it('carries description onto the node', () => {
      const { definition } = compileSchema({
        type: 'object',
        properties: { slug: { type: 'string', description: 'Lowercase, hyphen-separated.' } },
      });
      expect(definition.children[0].description).to.equal('Lowercase, hyphen-separated.');
    });
  });

  describe('$ref', () => {
    it('resolves an internal $ref', () => {
      const { definition, editable } = compileSchema({
        type: 'object',
        $defs: {
          Address: {
            type: 'object',
            properties: { street: { type: 'string' } },
          },
        },
        properties: {
          home: { $ref: '#/$defs/Address' },
        },
      });
      expect(editable).to.equal(true);
      const home = definition.children[0];
      expect(home.kind).to.equal('object');
      expect(home.children[0].key).to.equal('street');
    });

    it('terminates on cyclic refs without throwing', () => {
      const { definition } = compileSchema({
        type: 'object',
        $defs: {
          Node: {
            type: 'object',
            properties: { next: { $ref: '#/$defs/Node' } },
          },
        },
        properties: { head: { $ref: '#/$defs/Node' } },
      });
      // The second-level dereference is broken intentionally; we just want no infinite loop.
      expect(definition).to.exist;
      expect(definition.kind).to.equal('object');
    });

    it('marks an external $ref as unsupported', () => {
      const { definition, editable, issues } = compileSchema({
        type: 'object',
        properties: {
          remote: { $ref: 'https://example.com/schema.json' },
        },
      });
      const remote = definition.children[0];
      expect(remote.kind).to.equal('unsupported');
      expect(remote.unsupported.reason).to.equal('external-ref');
      expect(remote.unsupported.details.ref).to.equal('https://example.com/schema.json');
      expect(editable).to.equal(false);
      expect(issues.some((i) => i.reason === 'external-ref')).to.equal(true);
    });

    it('marks a $ref that does not resolve as unsupported', () => {
      const { definition, editable, issues } = compileSchema({
        type: 'object',
        properties: {
          ghost: { $ref: '#/$defs/Missing' },
        },
      });
      const ghost = definition.children[0];
      expect(ghost.kind).to.equal('unsupported');
      expect(ghost.unsupported.reason).to.equal('unresolved-ref');
      expect(ghost.unsupported.details.ref).to.equal('#/$defs/Missing');
      expect(editable).to.equal(false);
      expect(issues.some((i) => i.reason === 'unresolved-ref')).to.equal(true);
    });
  });

  describe('compositions', () => {
    it('marks a single-entry allOf as unsupported (no composition is allowed)', () => {
      const { definition, editable, issues } = compileSchema({
        type: 'object',
        properties: {
          x: { allOf: [{ type: 'string', minLength: 3 }] },
        },
      });
      expect(editable).to.equal(false);
      expect(definition.children[0].kind).to.equal('unsupported');
      expect(issues.some((i) => i.details?.keyword === 'allOf')).to.equal(true);
    });

    it('marks a property with oneOf as unsupported; root definition still exists and editable is false', () => {
      const { definition, editable, issues } = compileSchema({
        type: 'object',
        properties: {
          x: { oneOf: [{ type: 'string' }, { type: 'number' }] },
        },
      });
      expect(editable).to.equal(false);
      expect(issues.some((i) => i.details?.keyword === 'oneOf')).to.equal(true);
      expect(definition).to.exist;
      expect(definition.kind).to.equal('object');
      expect(definition.children[0].kind).to.equal('unsupported');
    });

    it('marks anyOf as unsupported', () => {
      const { editable, issues } = compileSchema({
        type: 'object',
        properties: { x: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
      });
      expect(editable).to.equal(false);
      expect(issues.some((i) => i.details?.keyword === 'anyOf')).to.equal(true);
    });

    it('marks multi-entry allOf as unsupported', () => {
      const { editable, issues } = compileSchema({
        type: 'object',
        properties: { x: { allOf: [{ type: 'string' }, { minLength: 3 }] } },
      });
      expect(editable).to.equal(false);
      expect(issues.some((i) => i.details?.keyword === 'allOf')).to.equal(true);
    });
  });

  describe('empty / unsupported root', () => {
    it('returns null definition for null schema', () => {
      const result = compileSchema(null);
      expect(result.definition).to.equal(null);
      expect(result.editable).to.equal(false);
    });

    it('returns an unsupported-kind definition when the root uses only unsupported composition (no properties)', () => {
      const result = compileSchema({ oneOf: [{ type: 'string' }, { type: 'number' }] });
      expect(result.definition).to.exist;
      expect(result.definition.kind).to.equal('unsupported');
      expect(result.editable).to.equal(false);
    });

    it('compiles root as object with unsupportedComposition when allOf is present alongside properties', () => {
      const result = compileSchema({
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'integer' },
        },
        allOf: [
          { required: ['name'] },
          { properties: { name: { minLength: 2 } } },
        ],
      });
      expect(result.definition.kind).to.equal('object');
      expect(result.definition.unsupportedComposition).to.deep.include({ compositionKeyword: 'allOf' });
      expect(result.definition.children).to.have.lengthOf(2);
      expect(result.editable).to.equal(false);
      expect(result.issues.some((i) => i.details?.keyword === 'allOf')).to.equal(true);
    });

    it('compiles a sub-property as object with unsupportedComposition when anyOf + properties co-exist', () => {
      const result = compileSchema({
        type: 'object',
        properties: {
          audience: {
            type: 'object',
            properties: {
              segments: { type: 'array', items: { type: 'string' } },
              regions: { type: 'array', items: { type: 'string' } },
            },
            anyOf: [{ required: ['segments'] }, { required: ['regions'] }],
          },
        },
      });
      expect(result.definition.kind).to.equal('object');
      const audience = result.definition.children[0];
      expect(audience.kind).to.equal('object');
      expect(audience.unsupportedComposition).to.deep.include({ compositionKeyword: 'anyOf' });
      expect(audience.children).to.have.lengthOf(2);
      expect(result.editable).to.equal(false);
    });

    it('marks a property as fully unsupported when oneOf has no direct properties', () => {
      const result = compileSchema({
        type: 'object',
        properties: {
          channel: {
            oneOf: [
              { type: 'object', properties: { email: { type: 'string' } } },
              { type: 'object', properties: { social: { type: 'string' } } },
            ],
          },
        },
      });
      const channel = result.definition.children[0];
      expect(channel.kind).to.equal('unsupported');
      expect(channel.unsupported.compositionKeyword).to.equal('oneOf');
    });
  });
});
