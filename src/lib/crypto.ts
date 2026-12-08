/**
 * Hashes a 4-digit member PIN with the trip ID as salt using Web Crypto SHA-256.
 * Fails loudly if crypto.subtle is unavailable so weak hashes never run in production.
 */
export async function hashMemberPin(tripId: string, rawPin: string): Promise<string> {
  const cleanPin = rawPin.trim();
  const input = `${tripId}:${cleanPin}`;

  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error(
      'Cryptographic hashing (crypto.subtle) is unavailable in this environment.'
    );
  }

  const data = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const bytes = Array.from(new Uint8Array(digest));
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `sha256:${hex}`;
}
