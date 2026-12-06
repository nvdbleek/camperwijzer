#!/usr/bin/env node
/**
 * Gives (or takes away) the Camperwijzer admin role: the custom claim `admin: true` on a Firebase Auth user.
 * Admins see Meer → Aanvragen and may call approveUser / rejectUser (DESIGN §11a). The admin is never named
 * in the repository; run this once per admin.
 *
 *   node scripts/set-admin.mjs <email> --project <project-id> [--remove]
 *   (or set GOOGLE_CLOUD_PROJECT / GCLOUD_PROJECT instead of --project)
 *
 * Credentials: application-default credentials (`gcloud auth application-default login`) of an account with
 * the role "Firebase Authentication Admin" (or Owner). The user must have signed in to the app at least once.
 * Afterwards the user signs out and in again (or waits up to an hour) to get a token with the new claim.
 *
 * firebase-admin is resolved from functions/node_modules (run `npm ci` in functions/ first).
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const remove = args.includes('--remove');
if (remove) args.splice(args.indexOf('--remove'), 1);
const projectId = flag('--project') ?? process.env.GOOGLE_CLOUD_PROJECT ?? process.env.GCLOUD_PROJECT;
const email = args[0]?.trim().toLowerCase();

if (!email || !email.includes('@') || !projectId) {
  console.error('Gebruik: node scripts/set-admin.mjs <email> --project <project-id> [--remove]');
  process.exit(1);
}

const require = createRequire(fileURLToPath(new URL('../functions/package.json', import.meta.url)));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

initializeApp({ credential: applicationDefault(), projectId });
const auth = getAuth();

try {
  const user = await auth.getUserByEmail(email);
  const claims = { ...user.customClaims };
  if (remove) delete claims.admin;
  else claims.admin = true;
  await auth.setCustomUserClaims(user.uid, Object.keys(claims).length ? claims : null);
  console.log(`${remove ? 'Admin-rol verwijderd voor' : 'Admin-rol gezet voor'} ${email} (uid ${user.uid}) in ${projectId}.`);
  console.log('Laat deze gebruiker uit- en weer inloggen om de nieuwe rol te krijgen.');
} catch (e) {
  console.error(`Mislukt: ${e?.message ?? e}`);
  process.exit(1);
}
