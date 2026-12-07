/** Firestore paths (DESIGN §10). Shared by app and functions. */
export const P = {
  group: (g: string) => `groups/${g}`,
  members: (g: string) => `groups/${g}/members`,
  member: (g: string, uid: string) => `groups/${g}/members/${uid}`,
  invites: (g: string) => `groups/${g}/invites`,
  invite: (g: string, email: string) => `groups/${g}/invites/${email.toLowerCase()}`,
  profiles: (g: string) => `groups/${g}/profiles`,
  vehicles: (g: string) => `groups/${g}/vehicles`,
  vehicle: (g: string, v: string) => `groups/${g}/vehicles/${v}`,
  trips: (g: string) => `groups/${g}/trips`,
  trip: (g: string, t: string) => `groups/${g}/trips/${t}`,
  checks: (g: string, t: string) => `groups/${g}/trips/${t}/checks`,
  check: (g: string, t: string, c: string) => `groups/${g}/trips/${t}/checks/${c}`,
  custom: (g: string, t: string) => `groups/${g}/trips/${t}/custom`,
  /** Recurring own tasks of the group, joining every trip ("Bij elke trip", RecurringItem). */
  groupCustom: (g: string) => `groups/${g}/customItems`,
  /** Shared shopping list of the trip (src/model/shopping.ts). */
  shopping: (g: string, t: string) => `groups/${g}/trips/${t}/shopping`,
  /** Weight plan of the trip (src/engine/load.ts): one document. */
  load: (g: string, t: string) => `groups/${g}/trips/${t}/load/plan`,
  /** Weather and road warnings, written only by the Cloud Functions (src/model/weather.ts). */
  weather: (g: string, t: string) => `groups/${g}/trips/${t}/weather/current`,
  /** Travel documents (metadata; the file is in Cloud Storage, model/documents.ts docFilePath). Adults only. */
  documents: (g: string) => `groups/${g}/documents`,
  document: (g: string, id: string) => `groups/${g}/documents/${id}`,
  home: (g: string) =>`groups/${g}/places/home`,
  events: (g: string) => `groups/${g}/events`,
  notifications: (g: string) => `groups/${g}/notifications`,
  /** users/{uid}: { groups: string[] } — index of the groups a user is in. */
  user: (uid: string) => `users/${uid}`,
  tokens: (uid: string) => `users/${uid}/tokens`,
  /** accounts/{uid}: access request + approval status, written only by Cloud Functions (model/access.ts). */
  accounts: () => 'accounts',
  account: (uid: string) => `accounts/${uid}`,
} as const;
