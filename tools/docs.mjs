import { execFileSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

const directory = 'docs/diagrams';
const graphs = (await readdir(directory)).filter(name => name.endsWith('.dot')).sort();
if (graphs.length !== 12) throw new Error('Expected 12 editable diagrams');
for (const graph of graphs) {
  const path = join(directory, graph);
  execFileSync('dot', ['-Tsvg', path, '-o', path.replace(/\.dot$/, '.svg')], { stdio: 'inherit' });
}
execFileSync('dot', ['-V'], { stdio: 'inherit' });
console.log(graphs.length + ' diagrams rendered');
