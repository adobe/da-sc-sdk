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

const HTTP_PROTOCOLS = Object.freeze(['http:', 'https:']);

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

/**
 * Parses an absolute http(s) URL.
 * @param {string} value The value to parse.
 * @returns {URL | undefined} The URL, or undefined when the value is not an absolute
 * http(s) URL.
 */
export function parseHttpUrl(value) {
  const url = parseUrl(value);
  return HTTP_PROTOCOLS.includes(url?.protocol) ? url : undefined;
}
