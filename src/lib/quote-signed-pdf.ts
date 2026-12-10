import { createHash } from 'node:crypto';
import { PDFArray, PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';

type Proof = { id: string; documentHash: string; signerName: string | null; signedAt: Date | null; status: string };
type Point = { x: number; y: number; text: string };
function textPoints(content: string): Point[] {
  const points: Point[] = [];
  for (const match of content.matchAll(/\bBT\s([\s\S]*?)\bET\b/g)) {
    const block=match[1];
    const matrix=/\b1\s+0\s+0\s+1\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm\b/.exec(block);
    const show=/\[([^\]]*)\]\s*TJ\b/.exec(block);
    if (!matrix || !show) continue;
    const text=Array.from(show[1].matchAll(/<([a-fA-F0-9]+)>/g), m=>Buffer.from(m[1],'hex').toString('latin1')).join('');
    points.push({x:Number(matrix[1]),y:Number(matrix[2]),text});
  }
  return points;
}
function findBox(page: PDFPage): Point[] {
  const contents=page.node.Contents();
  if (!contents) return [];
  const streams = contents instanceof PDFArray
    ? Array.from({length:contents.size()},(_,i)=>contents.lookup(i))
    : [contents];
  const points=streams.flatMap(stream=>stream instanceof PDFRawStream
    ? textPoints(Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')) : []);
  // Require all three labels and the known PDFKit geometry, so a matching
  // phrase in a quote note or in an annex is never sufficient.
  return points.filter(title=>title.text==='BON POUR ACCORD' && points.some(p=>p.text==='Date' && Math.abs(p.x-title.x)<1 && Math.abs(title.y-p.y-36.7)<2) &&
    points.some(p=>p.text==='Signature et cachet' && p.x>title.x+200 && Math.abs(title.y-p.y-36.7)<2));
}
function printable(font:PDFFont,text:string):string {
  // Standard PDF fonts support French and most Western European names.
  // Unsupported Unicode characters are represented explicitly, never dropped
  // or substituted for a different letter. The evidence retains the exact name.
  return Array.from(text.normalize('NFC'),ch=>{
    try{font.encodeText(ch);return ch;}catch{return '[U+'+ch.codePointAt(0)!.toString(16).toUpperCase()+']';}
  }).join('');
}
function drawFitted(page:PDFPage,font:PDFFont,text:string,x:number,y:number,width:number,size=8.5){
  const value=printable(font,text);
  const measured=font.widthOfTextAtSize(value,size);
  const fit=measured>width?size*width/measured:size;
  if(fit>=5.5){
    page.drawText(value,{x,y,size:fit,font,color:rgb(0.06,0.28,0.16)});return;
  }
  // Exceptionally long names (including non-WinAnsi characters) must remain
  // complete and legible: wrap across two lines instead of silently truncating.
  const chunks:string[]=[];let current='';
  for(const ch of Array.from(value)){
    if(current && font.widthOfTextAtSize(current+ch,5.5)>width){chunks.push(current);current=ch;}
    else current+=ch;
  }
  if(current)chunks.push(current);
  if(chunks.length>2)throw Error('Nom trop long pour le cadre de signature');
  chunks.forEach((line,i)=>page.drawText(line,{x,y:y+3-i*6,size:5.5,font,color:rgb(0.06,0.28,0.16)}));
}
export function acceptanceDate(date:Date):string{
  return new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(date);
}
export async function makeAcceptedQuotePdf(original:Uint8Array, proof:Proof):Promise<Uint8Array>{
  if(proof.status!=='signed'||!proof.signerName||!proof.signedAt)throw Error('Accord électronique absent');
  if(createHash('sha256').update(original).digest('hex')!==proof.documentHash)throw Error('Intégrité du PDF original non vérifiée');
  const doc=await PDFDocument.load(original,{updateMetadata:false});
  const candidates=doc.getPages().flatMap(page=>findBox(page).map(point=>({page,point})));
  if(candidates.length!==1)throw Error('Cadre de signature introuvable ou ambigu dans le PDF archivé');
  const {page,point}=candidates[0];
  const {x,y}=point;
  const right=page.getWidth()-x;
  const width=right-x;
  if(width<300||y<70||y>page.getHeight()-20)throw Error('Géométrie du cadre invalide');
  const regular=await doc.embedFont(StandardFonts.Helvetica);
  const bold=await doc.embedFont(StandardFonts.HelveticaBold);
  // Only cover the two blank date/signature fields; preserve the frame,
  // contractual wording, page count, links and all original document content.
  page.drawRectangle({x:x-2,y:y-61,width:width+4,height:36,color:rgb(1,1,1)});
  drawFitted(page,bold,'ACCEPTÉ ÉLECTRONIQUEMENT',x,y-33,width*.49,8.5);
  drawFitted(page,regular,acceptanceDate(proof.signedAt)+' (Paris)',x+width*.50,y-33,width*.50,8);
  drawFitted(page,bold,'Signataire : '+proof.signerName,x,y-46,width,9);
  drawFitted(page,regular,'Code de confirmation validé  |  Réf. preuve : '+proof.id,x,y-57,width,7);
  return doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
}
