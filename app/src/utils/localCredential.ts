export interface LocalCredential {
  email: string;
  role: string;
  name: string;
  salt?: string;
  passwordHash?: string;
  /** Older local accounts are migrated after their next successful sign-in. */
  password?: string;
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => new Uint8Array(hex.match(/.{2}/g)?.map((pair) => Number.parseInt(pair, 16)) || []);

async function derive(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 120_000, hash: 'SHA-256' }, key, 256);
  return toHex(new Uint8Array(bits));
}

export async function makeLocalCredential(email: string, name: string, role: string, password: string): Promise<LocalCredential> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { email, name, role, salt: toHex(salt), passwordHash: await derive(password, salt) };
}

export async function verifyLocalCredential(credential: LocalCredential, password: string) {
  if (credential.salt && credential.passwordHash) {
    const supplied = await derive(password, fromHex(credential.salt));
    return supplied === credential.passwordHash;
  }
  return credential.password === password;
}
