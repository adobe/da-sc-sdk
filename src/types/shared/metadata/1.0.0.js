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

/**
 * The metadata schema, version 1.0.0: the `metadata` of every document. A document
 * schema references it at the root (see docs/schema-spec.md), and nowhere else. It
 * stays open, so a later version can add optional properties.
 */
export default {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://headless.adobe.net/schemas/shared/metadata/versions/1.0.0',
  title: 'Metadata',
  description: 'The metadata of a document, such as the name of its schema.',
  type: 'object',
  properties: {
    schemaName: {
      type: 'string',
      title: 'Schema name',
      description: 'The name of the schema of the document.',
      minLength: 1,
    },
    title: {
      type: 'string',
      title: 'Title',
      description: 'The title of the document.',
    },
  },
  required: ['schemaName'],
};
