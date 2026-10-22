import { syncFixtures } from "../src/lib/sync.ts";

const result = await syncFixtures();
console.log(JSON.stringify(result, null, 2));