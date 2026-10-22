import fs from "node:fs";
const file = "src/lib/db-postgres.ts";
const lines = fs.readFileSync(file, "utf8").split("\n");
// 0-indexed: 409, 410, 411
lines[409] = "         `insert into groups (id, slug, name, competition, competitions) values ($1, $2, $3, $4, $5)";
lines[410] = "          returning id, slug, name, competition, competitions, created_at`,";
lines[411] = "         [randomUUID(), slug, groupName, competitions[0] ?? \"uefa.champions\", competitions],";
fs.writeFileSync(file, lines.join("\n"));
console.log("done");
console.log(lines[409]);
console.log(lines[410]);
console.log(lines[411]);