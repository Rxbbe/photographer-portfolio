// Ontsleutelt een dagelijkse back-up (backups/JJJJ-MM-DD-….bin uit Vercel Blob).
// Gebruik:  BACKUP_KEY=… node scripts/decrypt-backup.js back-up.bin > back-up.json
// Is er geen BACKUP_KEY ingesteld op Vercel, geef dan de waarde van JWT_SECRET mee.
const crypto = require('crypto');
const fs = require('fs');
const zlib = require('zlib');

const file = process.argv[2];
const secret = process.env.BACKUP_KEY || process.env.JWT_SECRET;
if (!file || !secret) {
  console.error('Gebruik: BACKUP_KEY=… node scripts/decrypt-backup.js back-up.bin > back-up.json');
  process.exit(1);
}

// Opbouw: 16 bytes salt, 12 bytes iv, 16 bytes controlegetal, daarna de inhoud
const data = fs.readFileSync(file);
const key = crypto.scryptSync(secret, data.subarray(0, 16), 32);
const decipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(16, 28));
decipher.setAuthTag(data.subarray(28, 44));
process.stdout.write(zlib.gunzipSync(Buffer.concat([decipher.update(data.subarray(44)), decipher.final()])));
