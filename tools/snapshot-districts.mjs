// Maintainer-only public reads. Never imported by the verifier.
import { writeFileSync, renameSync } from 'node:fs';
import { liveDistricts } from '../src/data.js';
const read = async (url, options) => {
  const response = await fetch(url, {
    ...options,
    headers: { Origin: 'https://loopfunder.github.io', Accept: 'application/json' },
  });
  console.log(response.status, url, 'CORS', response.headers.get('access-control-allow-origin') ?? 'absent');
  return response;
};
const result = await liveDistricts(read);
const people = await read('https://loopfunder.com/api/desk?action=people', {
  signal: AbortSignal.timeout(8000),
});
if (!people.ok || !Array.isArray((await people.json()).people)) throw Error('Invalid people response');
const target = new URL('../src/districts.json', import.meta.url),
  temp = new URL('../src/districts.json.new', import.meta.url);
writeFileSync(temp, JSON.stringify(result, null, 2) + '\n');
renameSync(temp, target);
console.log('Saved', result.length, 'districts');
