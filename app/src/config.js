import Constants from 'expo-constants';

/**
 * Adresse der Simulations-Steuereinheit (Projekt ../sim, Port 4000).
 * Sie laeuft auf demselben Laptop wie der Expo-Server. Deshalb wird die IP
 * automatisch aus der Adresse des Expo-Servers uebernommen (z. B. 172.20.10.2).
 */
function simUrl() {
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
