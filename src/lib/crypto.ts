/**
 * Hashes a 4-digit member PIN with the trip ID as salt using SHA-256.
 * Uses Web Crypto API (browser + Node 20+) so plaintext PINs are never stored or sent.
 */
export async function hashMemberPin(tripId: string, rawPin: string): Promise<string> {
  const cleanPin = rawPin.trim();
  const input = `${tripId}:${cleanPin}`;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(digest));
    const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
    return `sha256:${hex}`;
  }

  // Fallback deterministic FNV-1a mix for constrained test environments without subtle crypto
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv:${(hash >>> 0).toString(16)}`;
}
