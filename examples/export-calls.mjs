// Write every completed call from the last 30 days to calls.csv.
import { writeFileSync } from 'node:fs';
import Dotclone from '@dotclone/node';

const client = new Dotclone();
const rows = ['id,status,created_at'];
for await (const call of client.calls.listAll({ status: 'completed', date_range: 'last_30_days' })) {
  rows.push([call.id, call.status, call.created_at].join(','));
}
writeFileSync('calls.csv', rows.join('\n') + '\n');
console.log(`${rows.length - 1} calls written to calls.csv`);
