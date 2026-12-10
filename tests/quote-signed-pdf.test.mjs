import test from 'node:test';
import assert from 'node:assert/strict';
import PDFKit from 'pdfkit';
import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { createHash } from 'node:crypto';
import { acceptanceDate, makeAcceptedQuotePdf } from '../src/lib/quote-signed-pdf.ts';

function fixture(withBox=true){
 return new Promise((resolve,reject)=>{
  const doc=new PDFKit({size:'A4',margin:0,autoFirstPage:false});
  const chunks=[];doc.on('data',c=>chunks.push(c));doc.on('error',reject);doc.on('end',()=>resolve(Buffer.concat(chunks)));
  doc.addPage();doc.font('Helvetica').fontSize(9).text('Devis fictif',45,30);
  doc.addPage();doc.font('Helvetica-Bold').fontSize(8.8).text('BON POUR ACCORD',59,560);
  if(withBox){doc.font('Helvetica').fontSize(7).text('Date',59,598).text('Signature et cachet',328,598);}
  doc.end();
 });
}
const hash=b=>createHash('sha256').update(b).digest('hex');
const proof=b=>({id:'test-proof-001',documentHash:hash(b),status:'signed',signerName:'Eyup Temizoz',signedAt:new Date('2026-12-10T17:03:00Z')});
test('accepted copy keeps original intact, same pages, and prints recorded evidence in the correct page',async()=>{
 const original=await fixture();const p=proof(original);
 const output=await makeAcceptedQuotePdf(original,p);
 assert.equal(hash(original),p.documentHash);
 assert.notEqual(hash(output),p.documentHash);
 const pdf=await PDFDocument.load(output);
 assert.equal(pdf.getPageCount(),2);
 const streams=pdf.getPage(1).node.Contents();
 const decoded=Array.from({length:streams.size()},(_,i)=>streams.lookup(i)).filter(s=>s instanceof PDFRawStream).map(s=>Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
 assert.ok(decoded.toLowerCase().includes(Buffer.from('Signataire : Eyup Temizoz').toString('hex')));
 assert.ok(decoded.toLowerCase().includes(Buffer.from('test-proof-001').toString('hex')));
 assert.ok(acceptanceDate(p.signedAt).includes('18:03:00'));
});
test('fails closed on unsigned, changed or unknown template',async()=>{
 const pdf=await fixture();const p=proof(pdf);
 await assert.rejects(makeAcceptedQuotePdf(pdf,{...p,status:'pending'}));
 await assert.rejects(makeAcceptedQuotePdf(pdf,{...p,documentHash:'bad'}));
 const noBox=await fixture(false);await assert.rejects(makeAcceptedQuotePdf(noBox,proof(noBox)));
});
