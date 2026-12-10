import PDFDocument from 'pdfkit';
import { ACCEPTANCE } from './quote-signature';

export function makeSignatureReceipt(data: { id: string; documentNumber: string; companyName: string; documentHash: string; cgvVersion: string | null; signedAt: Date; signerName: string; signerRole: string }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.fontSize(20).fillColor('#0f172a').text('Preuve d’acceptation électronique');
    doc.moveDown().fontSize(12).text(data.companyName).text('Devis : ' + data.documentNumber);
    doc.moveDown().fontSize(10).text('Référence de preuve : ' + data.id)
      .text('Nom déclaré : ' + data.signerName).text('Qualité déclarée : ' + (data.signerRole || 'Client'))
      .text('Date et heure UTC : ' + data.signedAt.toISOString())
      .text('Méthode : lien individuel et code de confirmation à 8 chiffres.');
    doc.moveDown().font('Helvetica-Bold').text('Consentement enregistré :').font('Helvetica').text(ACCEPTANCE);
    doc.moveDown().font('Helvetica-Bold').text('Empreinte SHA-256 du PDF original :').font('Helvetica').text(data.documentHash);
    if (data.cgvVersion) doc.moveDown().text('Version des CGV : ' + data.cgvVersion);
    doc.moveDown().text('Ce reçu est associé au PDF original archivé. Le procédé est une acceptation électronique simple, non une signature qualifiée. Le nom est déclaré par le signataire et le code ne constitue pas une vérification d’identité officielle.');
    doc.end();
  });
}
