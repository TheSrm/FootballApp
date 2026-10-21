import * as json from "./db-json";
import * as postgres from "./db-postgres";

/**
 * Capa de datos. En local basta con `data/db.json` (cero configuración); en
 * producción, con DATABASE_URL definida, se usa Postgres. Las dos
 * implementaciones exponen exactamente las mismas funciones.
 */
const backend = process.env.DATABASE_URL ? postgres : json;

export const getGroupBySlug = backend.getGroupBySlug;
export const getGroupById = backend.getGroupById;
export const getFixtures = backend.getFixtures;
export const getSyncMeta = backend.getSyncMeta;
export const getPlayers = backend.getPlayers;
export const getPredictions = backend.getPredictions;
export const getPlayer = backend.getPlayer;
export const createGroup = backend.createGroup;
export const joinGroup = backend.joinGroup;
export const findPlayersByGoogleSub = backend.findPlayersByGoogleSub;
export const linkGoogle = backend.linkGoogle;
export const applyFixtures = backend.applyFixtures;
export const upsertPrediction = backend.upsertPrediction;
export const savePushSubscription = backend.savePushSubscription;
export const deletePushSubscription = backend.deletePushSubscription;
export const getPushSubscriptions = backend.getPushSubscriptions;
export const createSession = backend.createSession;
export const getSessionPlayer = backend.getSessionPlayer;
export const deleteSession = backend.deleteSession;
