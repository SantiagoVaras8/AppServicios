import { createHash, randomBytes, randomUUID as uuid } from 'node:crypto';
export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' };
export const CryptoEncoding = { HEX: 'hex' };
export const randomUUID = () => uuid();
export const getRandomBytes = (n) => new Uint8Array(randomBytes(n));
export async function digestStringAsync(_alg, data) { return createHash('sha256').update(data).digest('hex'); }
