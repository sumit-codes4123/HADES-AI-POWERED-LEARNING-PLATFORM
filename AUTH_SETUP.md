# Google sign-in setup

Phone OTP is hidden. Email/password remains available. Firebase is no longer required.

1. In Google Cloud Console create or select a project. Configure Google Auth Platform branding, audience and contact email. Request only basic sign-in scopes (openid, email, profile).
2. Create an OAuth client ID of type Web application. Add http://localhost:3000 as an Authorized JavaScript origin. Add your exact HTTPS origin when deployed. This popup credential flow does not require a redirect URI or a client secret in HADES.
3. Put the same public client ID in GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID in the root .env. No API key, Firebase configuration or SMS provider is needed.
4. Restart frontend and backend. If the Google app is in testing, add your Google account as a test user.
5. Verify Google popup sign-in, cancellation, returning accounts, sign-out and email/password. Real Google login cannot be tested until the client ID is configured.

Backend uses google-auth-library to verify signature, audience, issuer and expiry. It requires a verified Gmail or Google Workspace address before matching an existing email account. Other Google account email types can use email/password. Google subjects are stored with a google: prefix in core.auth_identities. Existing records, including former Firebase mappings and phone accounts, are retained. Old Firebase phone sessions can remain valid until expiry or sign-out, but there is no new phone login flow.

References
- https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid
- https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
