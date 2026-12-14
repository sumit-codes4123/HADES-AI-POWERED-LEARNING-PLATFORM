import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyExternal } from '../services/external-auth.ts';

test('External authentication fails closed without setup or a valid token',async()=>{
  const prior=process.env.GOOGLE_CLIENT_ID;
  try {
    delete process.env.GOOGLE_CLIENT_ID;
    await assert.rejects(verifyExternal('anything'),/not configured/);
    process.env.GOOGLE_CLIENT_ID='hades-test';
    await assert.rejects(verifyExternal(null),/Invalid sign-in token/);
    await assert.rejects(verifyExternal('forged.token.value'),/expired or invalid/);
  } finally {
    if(prior===undefined)delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID=prior;
  }
});
