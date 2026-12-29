/**
 * Encodes a Uint8ClampedArray into a Base64 string in chunks to avoid call-stack limits.
 */
export function bytesToBase64(bytes: Uint8ClampedArray): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

/**
 * Decodes a Base64 string back into a Uint8ClampedArray of the expected byte length.
 * Throws if the input is malformed or length does not match.
 */
export function base64ToBytes(encoded: string, expectedLength: number): Uint8ClampedArray {
  if (typeof encoded !== 'string') {
    throw new Error('Pixel buffer must be a base64 string.');
  }
  // Reject whitespace/unexpected characters strictly.
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new Error('Pixel buffer contains invalid base64 characters.');
  }
  const binary = atob(encoded);
  if (binary.length !== expectedLength) {
    throw new Error(`Pixel buffer length mismatch (expected ${expectedLength}, got ${binary.length}).`);
  }
  const out = new Uint8ClampedArray(expectedLength);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}
