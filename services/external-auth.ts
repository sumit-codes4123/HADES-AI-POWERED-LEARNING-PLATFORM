import { OAuth2Client } from 'google-auth-library';
import { HttpError } from './support.ts';
const client=new OAuth2Client();
export async function verifyExternal(idToken: unknown) {
  const audience=process.env.GOOGLE_CLIENT_ID;
  if(!audience) throw new HttpError(503,'Google sign-in is not configured yet.');
  if(typeof idToken!=='string'||idToken.length>16000)throw new HttpError(400,'Invalid sign-in token.');
  try{
    const ticket=await client.verifyIdToken({idToken,audience});
    const token=ticket.getPayload();
    if(!token?.sub||!token.email||!token.email_verified)throw Error();
    if(!token.email.toLowerCase().endsWith('@gmail.com')&&!token.hd)throw new HttpError(403,'Use Gmail or Google Workspace, or continue with email.');
    return {uid:'google:'+token.sub,email:token.email.toLowerCase(),phone:'',name:token.name||'Learner'};
  }catch(error){if(error instanceof HttpError)throw error;throw new HttpError(401,'Google sign-in expired or invalid. Please try again.');}
}
