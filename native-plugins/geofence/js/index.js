import { registerPlugin, WebPlugin } from '@capacitor/core';

/** Web-stub: geofencing bestaat alleen in de Android-app. */
class GeofenceWeb extends WebPlugin {
  fail() {
    return Promise.reject(this.unavailable('Geofence is alleen beschikbaar in de Android-app.'));
  }
  requestPermissions() { return this.fail(); }
  checkPermissions() { return this.fail(); }
  setRegions() { return this.fail(); }
  clear() { return this.fail(); }
  getStatus() { return this.fail(); }
  openSettings() { return this.fail(); }
  openDocument() { return this.fail(); }
  clearDocuments() { return Promise.resolve(); }
}

export const Geofence = registerPlugin('Geofence', { web: () => new GeofenceWeb() });
