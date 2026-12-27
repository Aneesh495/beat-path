// Offline finite symbolic mathematics CLI; no game, media or track inputs.
import {
  affineAlignment, rankAffineAlignment, unrankAffineAlignment,
  buildAlignmentCertificate, encodeAlignmentCertificate,
  decodeAlignmentCertificate, verifyAlignmentCertificate
} from '../src/symbol-alignment.mjs';

function emit(value) {
  process.stdout.write(JSON.stringify(value, (_,v)=>typeof v==='bigint'?v.toString():v)+'\n');
}
function parseWord(value) {
  if(typeof value!=='string'||value.length>1024) throw new Error('Invalid word argument');
  return JSON.parse(value);
}
function parseCosts(value) {
  if(value===undefined) return undefined;
  if(!/^(0|[1-9][0-9]?),(0|[1-9][0-9]?),(0|[1-9][0-9]?)$/.test(value)) {
    throw new Error('Expected three integer costs');
  }
  const [substitution,open,extend]=value.split(',').map(Number);
  return {substitution,open,extend};
}
async function readCertificate() {
  const chunks=[];let length=0;
  for await(const chunk of process.stdin) {
    length+=chunk.length;
    if(length>8_000_000) throw new Error('Certificate exceeds bound');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
async function run(args) {
  const [command,...rest]=args;
  if(command==='verify'&&rest.length===0) {
    emit(verifyAlignmentCertificate(decodeAlignmentCertificate(await readCertificate())));
    return;
  }
  if(!['align','rank','unrank','proof'].includes(command)) throw new Error('Unknown command');
  const extended=command==='rank'||command==='unrank';
  if(rest.length<(extended?3:2)||rest.length>(extended?4:3)) throw new Error('Invalid argument count');
  const [a,b,third,fourth]=rest,left=parseWord(a),right=parseWord(b);
  const costs=parseCosts(extended?fourth:third);
  if(command==='align') emit(affineAlignment(left,right,costs));
  else if(command==='rank') emit(rankAffineAlignment(left,right,third,costs));
  else if(command==='unrank') {
    if(!/^(0|[1-9][0-9]{0,159})$/.test(third)) throw new Error('Invalid decimal rank');
    emit(unrankAffineAlignment(left,right,BigInt(third),costs));
  } else {
    const cert=buildAlignmentCertificate(left,right,costs);
    if(cert.status==='unknown') emit(cert);
    else process.stdout.write(encodeAlignmentCertificate(cert));
  }
}
try { await run(process.argv.slice(2)); }
catch(error) {
  process.stderr.write('symbol alignment: '+error.message+'\n');
  process.exitCode=2;
}
