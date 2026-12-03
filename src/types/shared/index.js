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

import fileV1 from './file/1.0.0.js';
import fileV110 from './file/1.1.0.js';
import imageV1 from './image/1.0.0.js';
import imageV110 from './image/1.1.0.js';
import metadataV1 from './metadata/1.0.0.js';

/** Every version of every shared schema, each a JS module with literal values only. */
export default [imageV1, imageV110, fileV1, fileV110, metadataV1];
