// Borra la base de datos local: grupos, jugadores y pronósticos.
// La próxima petición vuelve a descargar el calendario de la Champions.
import { promises as fs } from "node:fs";
import path from "node:path";

const file = process.env.PORRA_DB_PATH ?? path.join(process.cwd(), "data", "db.json");

await fs.rm(file, { force: true });
console.log(`Base de datos borrada (${file}).`);
