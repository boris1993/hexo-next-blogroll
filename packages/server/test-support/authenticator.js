'use strict';

import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';

const hash = bytes => createHash('sha256').update(bytes).digest();
const encode = bytes => Buffer.from(bytes).toString('base64url');

// A single ES256 test credential. The real server library checks the registration
// structure, signature, RP ID, challenge, origin and user-verification flags.
export function testAuthenticator(origin, aaguid = '00000000-0000-0000-0000-000000000000') {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const key = publicKey.export({ format: 'jwk' });
  const publicCose = isoCBOR.encode(new Map([
    [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(key.x, 'base64url')], [-3, Buffer.from(key.y, 'base64url')],
  ]));
  const id = randomBytes(32);
  const rpHash = hash(new URL(origin).hostname);
  const descriptor = { id: encode(id), rawId: encode(id), type: 'public-key', clientExtensionResults: {} };
  const client = (challenge, type) => Buffer.from(JSON.stringify({ challenge, origin, type }));
  let count = 0;
  return {
    enroll(options) {
      const length = Buffer.alloc(2);
      length.writeUInt16BE(id.length);
      const data = Buffer.concat([rpHash, Buffer.from([0x45]), Buffer.alloc(4), Buffer.from(aaguid.replaceAll('-', ''), 'hex'), length, id, publicCose]);
      const attestation = isoCBOR.encode(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', data]]));
      return { ...descriptor, response: {
        clientDataJSON: encode(client(options.challenge, 'webauthn.create')), attestationObject: encode(attestation), transports: ['internal'],
      } };
    },
    authenticate(options, userHandle) {
      const data = client(options.challenge, 'webauthn.get');
      const counter = Buffer.alloc(4);
      counter.writeUInt32BE(++count);
      const authenticatorData = Buffer.concat([rpHash, Buffer.from([0x05]), counter]);
      const signature = sign('sha256', Buffer.concat([authenticatorData, hash(data)]), privateKey);
      return { ...descriptor, response: { userHandle, clientDataJSON: encode(data), authenticatorData: encode(authenticatorData), signature: encode(signature) } };
    },
  };
}
