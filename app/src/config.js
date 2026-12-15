import Constants from 'expo-constants';

/**
 * Adresse der Simulations-Steuereinheit (Projekt ../sim, Port 4000).
 * Sie laeuft auf demselben Laptop wie der Expo-Server. Deshalb wird die IP
 * automatisch aus der Adresse des Expo-Servers uebernommen (z. B. 172.20.10.2).
 */
function simUrl() {
  // Im Browser, wenn die Seite von der Simulation selbst ausgeliefert wird (localhost:4000/freeseat/)
  if (typeof window !== 'undefined' && window.location && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) && window.location.port && /^\/freeseat/.test(window.location.pathname)) {
    return window.location.origin;
  }
  const hostUri =
    (Constants.expoConfig && Constants.expoConfig.hostUri) ||
    (Constants.expoGoConfig && Constants.expoGoConfig.debuggerHost) ||
    '';
  const host = hostUri.split(':')[0];
  return `http://${host || 'localhost'}:4000`;
}

export const SIM_URL = simUrl();
export const SIM_POLL_MS = 1500;

/** Startwerte der Suche. */
export const DEFAULT_FROM = 'Zürich HB';
export const DEFAULT_TO = 'St. Gallen';
