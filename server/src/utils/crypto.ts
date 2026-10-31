import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import config from '../config';

const ALGORITHM = 'aes-256-gcm';

// AES-256-GCM for secrets you must be able to read back (third-party API keys and the like). Never
// use it for passwords — those are bcrypt hashes. Requires ENCRYPTION_KEY (64 hex chars).
const getKey = (): Buffer => {
    const key = String(config.get('encryption.key'));
    if (!key) {
        throw new Error('ENCRYPTION_KEY is not set; generate one with `openssl rand -hex 32`');
    }
    return Buffer.from(key, 'hex');
};

export const encrypt = (plaintext: string): string => {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

export const decrypt = (ciphertext: string): string => {
    const parts = ciphertext.split(':');
    const decipher = createDecipheriv(ALGORITHM, getKey(), Buffer.from(parts[0]!, 'hex'));
    decipher.setAuthTag(Buffer.from(parts[1]!, 'hex'));
    return decipher.update(Buffer.from(parts[2]!, 'hex')).toString('utf8') + decipher.final('utf8');
};
