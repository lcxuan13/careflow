import { seed } from '../src/data.js';
import { toRecords } from '../src/domain/records.js';
process.stdout.write(JSON.stringify([...toRecords(seed()).values()]));
