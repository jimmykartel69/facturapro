import {PDFDocument,StandardFonts,rgb,type PDFPage} from 'pdf-lib';

export async function makePdf(lines:string[][]){
  const pdf=await PDFDocument.create();
  const regular=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported=new Set(regular.getCharacterSet());
  const clean=(s:string)=>Array.from(s.replace(/\s+/g,' '),c=>supported.has(c.codePointAt(0)!)?c:'?').join('');
  const navy=rgb(.06,.16,.3),blue=rgb(.02,.38,.72);
  let page:PDFPage,y=0;
  function start(){
    page=pdf.addPage([842,595]);
    page.drawText('FACTURAPRO     /     '+clean(lines[0][0]),{x:32,y:554,size:15,font:bold,color:navy});
    page.drawText(String(pdf.getPageCount()),{x:780,y:554,size:10,font:bold,color:blue});
    y=520;
  }
  start();
  for(const [i,row] of lines.entries()){
    if(!i)continue;
    const heading=i===4||row[0]==='Date de règlement';
    const font=heading||i===5?bold:regular;
    const widths=row.length===7?[107,120,143,109,84,108,104]:row.length===3?[240,240,290]:row.length===2?[115,650]:row.length===5?[160,160,160,140,145]:[770];
    const cells=row.map((v,j)=>{
      let s=clean(v);
      const parts:string[]=[];
      while(s){
        let n=Math.min(145,s.length);
        while(n>1&&font.widthOfTextAtSize(s.slice(0,n),10)>widths[j]-14)n--;
        parts.push(s.slice(0,n));s=s.slice(n);
      }
      return parts;
    });
    const h=Math.max(1,...cells.map(c=>c.length));
    if(y-13*Math.min(h,30)<35)start();
    for(let k=0;k<h;k++){
      if(y<35)start();
      if(heading||i%2===0)page!.drawRectangle({x:30,y:y-5,width:780,height:18,color:heading?navy:rgb(.94,.97,.99)});
      let x=36;
      cells.forEach((c,j)=>{
        if(c[k])page.drawText(c[k],{x,y,size:10,font,color:heading?rgb(1,1,1):i===5?blue:navy});
        x+=widths[j];
      });
      y-=15;
    }
    y-=9;
  }
  return new Uint8Array(await pdf.save());
}
