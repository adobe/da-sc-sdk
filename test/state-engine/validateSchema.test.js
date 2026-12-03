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
import { validateSchema } from '../../src/state-engine/index.js';
import image from '../../src/types/shared/image/1.0.0.js';

const errorsOf = ({ schemaIssues }) => schemaIssues.filter(({ severity }) => severity === 'error');

describe('validateSchema', () => {
  it('returns valid=true with only the missing-document-schema warning for a well-formed data schema', () => {
    const result = validateSchema({
      schema: {
        type: 'object',
        title: 'Project',
        properties: {
          name: { type: 'string', title: 'Name' },
        },
      },
    });
    expect(result.valid).to.equal(true);
    expect(result.schemaIssues).to.deep.equal([{
      reason: 'missing-document-schema',
      severity: 'warning',
      message: 'The schema has no "metadata" and "data" at its root. Wrap it in a document schema with toDocumentSchema.',
      schemaPath: '/',
      pointer: '',
      details: null,
    }]);
  });

  it('returns valid=false with issues for a schema using composition keywords', () => {
    const result = validateSchema({
      schema: { oneOf: [{ type: 'string' }, { type: 'number' }] },
    });
    expect(result.valid).to.equal(false);
    expect(result.schemaIssues).to.have.lengthOf.at.least(1);
    expect(result.schemaIssues[0].reason).to.equal('unsupported-composition');
  });

  it('returns valid=false for a schema with an unsupported type', () => {
    const result = validateSchema({
      schema: {
        type: 'object',
        properties: {
          weird: { type: 'never', title: 'Weird' },
        },
      },
    });
    expect(result.valid).to.equal(false);
    expect(result.schemaIssues.some((i) => i.reason === 'unsupported-type')).to.equal(true);
  });

  it('returns valid=false for a schema with an external $ref', () => {
    const result = validateSchema({
      schema: {
        type: 'object',
        properties: {
          link: { $ref: 'https://elsewhere.example/schema.json' },
        },
      },
    });
    expect(result.valid).to.equal(false);
    expect(result.schemaIssues.some((i) => i.reason === 'external-ref')).to.equal(true);
  });

  it('does NOT report data-level issues (it only checks the schema)', () => {
    // Required field with no data — would trigger a data error in validateData,
    // but validateSchema doesn't validate data at all.
    const result = validateSchema({
      schema: {
        type: 'object',
        title: 'Project',
        required: ['name'],
        properties: { name: { type: 'string', title: 'Name' } },
      },
    });
    expect(result.valid).to.equal(true);
    expect(result.schemaIssues.map(({ reason }) => reason)).to.deep.equal(['missing-document-schema']);
    // No `errors` field in the return shape at all.
    expect(result.errors).to.equal(undefined);
  });

  it('reports an invalid regex pattern as a schema issue (matches ajv compile behavior)', () => {
    const result = validateSchema({
      schema: {
        type: 'object',
        properties: {
          code: { type: 'string', pattern: '[' },
        },
      },
    });
    expect(result.valid).to.equal(false);
    const issue = result.schemaIssues.find((i) => i.reason === 'invalid-pattern');
    expect(issue).to.exist;
    expect(issue.details).to.deep.equal({ pattern: '[' });
  });

  describe('shared schemas', () => {
    const withField = (field) => ({
      type: 'object',
      title: 'Brand',
      $defs: { Logo: field },
      properties: {
        logo: { $ref: '#/$defs/Logo' },
        gallery: { type: 'array', title: 'Gallery', items: { $ref: '#/$defs/Logo' } },
      },
    });

    it('accepts a reference to a shared schema', () => {
      const result = validateSchema({
        schema: withField({ $ref: image.$id, title: 'Logo' }),
      });
      expect(result.valid).to.equal(true);
      expect(result.schemaIssues.map(({ severity }) => severity)).to.deep.equal(['warning']);
    });

    it('rejects an external reference that is not a shared schema', () => {
      const result = validateSchema({
        schema: withField({ $ref: 'https://example.com/asset.json' }),
      });
      expect(result.valid).to.equal(false);
      const issues = errorsOf(result).map(({ reason, pointer }) => ({ reason, pointer }));
      expect(issues).to.deep.equal([
        { reason: 'external-ref', pointer: '/data/logo' },
        { reason: 'external-ref', pointer: '/data/gallery/0' },
      ]);
    });
  });

  describe('local references', () => {
    const withRef = (usage, defs = { Person: { type: 'object', title: 'Person', properties: { name: { type: 'string', title: 'Name' } } } }) => ({
      type: 'object',
      title: 'Team',
      $defs: defs,
      properties: { lead: usage },
    });
    const errors = (schema) => errorsOf(validateSchema({ schema }))
      .map(({ reason, pointer, details }) => ({ reason, pointer, details }));

    it('accepts annotations next to a local $ref', () => {
      expect(errors(withRef({
        $ref: '#/$defs/Person', title: 'Lead', description: 'Team lead', readOnly: true, default: null,
      }))).to.deep.equal([]);
    });

    it('rejects other keywords next to a local $ref', () => {
      expect(errors(withRef({
        $ref: '#/$defs/Person', title: 'Lead', required: ['name'], minimum: 1, $comment: 'note',
      }))).to.deep.equal([{
        reason: 'unsupported-adjacent-keywords',
        pointer: '/data/lead',
        details: { ref: '#/$defs/Person', keywords: ['required', 'minimum', '$comment'] },
      }]);
    });

    it('accepts a type next to a local $ref only when it matches the target', () => {
      expect(errors(withRef({ $ref: '#/$defs/Person', type: 'object' }))).to.deep.equal([]);
      expect(errors(withRef({ $ref: '#/$defs/Person', type: 'string' }))).to.deep.equal([{
        reason: 'unsupported-adjacent-keywords',
        pointer: '/data/lead',
        details: { ref: '#/$defs/Person', keywords: ['type'] },
      }]);
    });

    it('rejects a $ref that does not point to an entry of $defs', () => {
      // Each target exists, so only the form of the pointer is wrong.
      const withPointer = (ref) => ({ ...withRef({ $ref: ref }), components: withRef({}).$defs });
      ['#/$defs/Person/properties/name', '#/properties/lead', '#/components/Person'].forEach((ref) => {
        expect(errors(withPointer(ref))).to.deep.equal([{
          reason: 'unsupported-ref',
          pointer: '/data/lead',
          details: { ref },
        }]);
      });
    });

    it('accepts an older schema whose root references one of its $defs', () => {
      const schema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://example.com/faq.json',
        title: 'FAQ',
        type: 'object',
        $ref: '#/$defs/Faq',
        $defs: { Faq: { type: 'object', title: 'FAQ', properties: { q: { type: 'string', title: 'Q' } } } },
      };
      expect(errors(schema)).to.deep.equal([]);
      expect(errors({ ...schema, required: ['q'] })).to.deep.equal([{
        reason: 'unsupported-adjacent-keywords',
        pointer: '/data',
        details: { ref: '#/$defs/Faq', keywords: ['required'] },
      }]);
    });

    it('resolves the deprecated draft-07 definitions of older schemas, with a warning', () => {
      const result = validateSchema({
        schema: {
          type: 'object',
          title: 'Team',
          definitions: withRef({}).$defs,
          properties: { lead: { $ref: '#/definitions/Person' } },
        },
      });
      expect(result.valid).to.equal(true);
      expect(result.schemaIssues.filter(({ reason }) => reason === 'deprecated-definitions')
        .map(({ severity, schemaPath, pointer }) => ({ severity, schemaPath, pointer })))
        .to.deep.equal([{ severity: 'warning', schemaPath: '/definitions', pointer: '' }]);
    });
  });

  it('warns about x-semantic-type on a non-string or with an unknown value, and stays valid', () => {
    const result = validateSchema({
      schema: {
        type: 'object',
        title: 'Post',
        properties: {
          count: { type: 'integer', title: 'Count', 'x-semantic-type': 'long-text' },
          body: { type: 'string', title: 'Body', 'x-semantic-type': 'markdown' },
          intro: { type: 'string', title: 'Intro', 'x-semantic-type': 'rich-text' },
        },
      },
    });
    expect(result.valid).to.equal(true);
    const hints = result.schemaIssues.filter(({ reason }) => reason === 'unsupported-semantic-type');
    expect(hints.map(({ severity, pointer, details }) => ({ severity, pointer, details })))
      .to.deep.equal([
        { severity: 'warning', pointer: '/data/count', details: { semanticType: 'long-text', type: 'integer' } },
        { severity: 'warning', pointer: '/data/body', details: { semanticType: 'markdown', type: 'string' } },
      ]);
  });

  it('warns about property keys that break R9, and stays valid', () => {
    const result = validateSchema({
      schema: {
        type: 'object',
        title: 'Project',
        properties: {
          display_value: { type: 'string', title: 'Value' },
          'ok-key2': { type: 'string', title: 'Fine' },
          items: {
            type: 'array',
            title: 'Items',
            items: {
              type: 'object',
              title: 'Item',
              properties: { '1st': { type: 'string', title: 'First' } },
            },
          },
        },
      },
    });
    expect(result.valid).to.equal(true);
    const keyIssues = result.schemaIssues.filter(({ reason }) => reason === 'invalid-key');
    expect(keyIssues).to.deep.equal([{
      reason: 'invalid-key',
      severity: 'warning',
      message: 'Property key "display_value" should begin with a letter and contain only letters, digits and hyphens.',
      schemaPath: '/properties/display_value',
      pointer: '/data/display_value',
      details: { key: 'display_value' },
    }, {
      reason: 'invalid-key',
      severity: 'warning',
      message: 'Property key "1st" should begin with a letter and contain only letters, digits and hyphens.',
      schemaPath: '/properties/items/items/properties/1st',
      pointer: '/data/items/0/1st',
      details: { key: '1st' },
    }]);
  });

  it('warns about nodes without a title, and stays valid', () => {
    const result = validateSchema({
      schema: {
        type: 'object',
        title: 'Project',
        properties: {
          name: { type: 'string', title: 'Name' },
          summary: { type: 'string' },
          tags: { type: 'array', title: 'Tags', items: { type: 'string', title: '  ' } },
        },
      },
    });
    expect(result.valid).to.equal(true);
    const titleIssues = result.schemaIssues.filter(({ reason }) => reason === 'missing-title');
    expect(titleIssues).to.deep.equal([{
      reason: 'missing-title',
      severity: 'warning',
      message: 'A title is required. Until one is set, forms show "summary".',
      schemaPath: '/properties/summary',
      pointer: '/data/summary',
      details: { label: 'summary' },
    }, {
      reason: 'missing-title',
      severity: 'warning',
      message: 'A title is required.',
      schemaPath: '/properties/tags/items',
      pointer: '/data/tags/0',
      details: { label: '  ' },
    }]);
  });

  it('handles null / undefined / non-object input without throwing', () => {
    expect(validateSchema({ schema: null })).to.deep.equal({ valid: false, schemaIssues: [] });
    expect(validateSchema({ schema: undefined })).to.deep.equal({ valid: false, schemaIssues: [] });
    expect(validateSchema({ schema: 'not a schema' })).to.deep.equal({ valid: false, schemaIssues: [] });
    // Calling with no arg at all also handled gracefully.
    expect(validateSchema()).to.deep.equal({ valid: false, schemaIssues: [] });
  });

  describe('schemaPath', () => {
    it('points at the schema root for a missing type', () => {
      const [issue] = validateSchema({ schema: {} }).schemaIssues;
      expect(issue.reason).to.equal('missing-type');
      expect(issue.pointer).to.equal('/data');
      expect(issue.schemaPath).to.equal('/');
    });

    it('points at the property, not the data-instance path', () => {
      const [issue] = validateSchema({
        schema: {
          type: 'object',
          properties: { code: { type: 'string', pattern: '[' } },
        },
      }).schemaIssues.filter(({ severity }) => severity === 'error');
      expect(issue.reason).to.equal('invalid-pattern');
      expect(issue.pointer).to.equal('/data/code');
      expect(issue.schemaPath).to.equal('/properties/code');
    });

    it('re-roots at the $def a ref points to', () => {
      const [issue] = validateSchema({
        schema: {
          $defs: {
            Achievement: { type: ['object'], properties: { year: { type: 'integer' } } },
          },
          type: 'object',
          properties: {
            timeline: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  achievements: { type: 'array', items: { $ref: '#/$defs/Achievement' } },
                },
              },
            },
          },
        },
      }).schemaIssues.filter(({ severity }) => severity === 'error');
      expect(issue.reason).to.equal('type-as-array');
      // Instance path threads through the arrays; schema path lands on the def.
      expect(issue.pointer).to.equal('/data/timeline/0/achievements/0');
      expect(issue.schemaPath).to.equal('/$defs/Achievement');
    });

    it('re-roots a ref nested inside another ref\'d def', () => {
      const [issue] = validateSchema({
        schema: {
          $defs: {
            YearAchievement: { type: ['object'], properties: { year: { type: 'integer' } } },
            TimelinePeriod: {
              type: 'object',
              properties: {
                notableAchievements: { type: 'array', items: { $ref: '#/$defs/YearAchievement' } },
              },
            },
          },
          type: 'object',
          properties: {
            historicalTimeline: { type: 'array', items: { $ref: '#/$defs/TimelinePeriod' } },
          },
        },
      }).schemaIssues.filter(({ severity }) => severity === 'error');
      // The offender is two ref hops deep; the path must land on the inner def,
      // not the outer def's usage site.
      expect(issue.reason).to.equal('type-as-array');
      expect(issue.schemaPath).to.equal('/$defs/YearAchievement');
    });

    it('points a ref\'d property at its def, not the usage site', () => {
      const [issue] = validateSchema({
        schema: {
          $defs: { Project: { type: 'object', properties: { name: { type: ['string', 'number'] } } } },
          type: 'object',
          properties: { projects: { type: 'array', items: { $ref: '#/$defs/Project' } } },
        },
      }).schemaIssues.filter(({ severity }) => severity === 'error');
      expect(issue.schemaPath).to.equal('/$defs/Project/properties/name');
    });
  });

  describe('message and details', () => {
    it('carries a human message and reason-specific details', () => {
      const typeArray = validateSchema({ schema: { type: ['object'] } }).schemaIssues[0];
      expect(typeArray.message).to.equal('The type must be a single value, not an array.');
      expect(typeArray.details).to.deep.equal({ type: ['object'] });

      const [missing] = validateSchema({ schema: {} }).schemaIssues;
      expect(missing.message).to.equal('A type is required.');
      expect(missing.details).to.equal(null);
    });

    it('folds composition keyword and branch count into details', () => {
      const [issue] = validateSchema({
        schema: { type: 'object', properties: { a: { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }] } } },
      }).schemaIssues.filter(({ severity }) => severity === 'error');
      expect(issue.reason).to.equal('unsupported-composition');
      expect(issue.message).to.equal('Composition "oneOf" is not supported.');
      expect(issue.details).to.deep.equal({ keyword: 'oneOf', variants: 3 });
    });

    it('does not carry the removed legacy fields', () => {
      const [issue] = validateSchema({ schema: { type: ['object'] } }).schemaIssues;
      expect(issue).to.not.have.any.keys('feature', 'compositionKeyword', 'variants', 'scope');
      expect(Object.keys(issue).sort()).to.deep.equal(
        ['details', 'message', 'pointer', 'reason', 'schemaPath', 'severity'],
      );
    });
  });
});
