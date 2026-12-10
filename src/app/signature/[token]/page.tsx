'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
type Info={number:string;company:string;hasCgv:boolean;expiresAt:string;signed:boolean;signedAt?:string;signerName?:string};
export default function SignaturePage(){
 const {token}=useParams<{token:string}>();
 const endpoint='/api/signature/'+encodeURIComponent(token);
 const [info,setInfo]=useState<Info|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [name,setName]=useState(''),[role,setRole]=useState(''),[code,setCode]=useState(''),[accept,setAccept]=useState(false);
 async function load(){try{const r=await fetch(endpoint,{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error);setInfo(d);setError('');}catch(e){setError(e instanceof Error?e.message:'Lien indisponible.');}finally{setLoading(false);}}
 useEffect(()=>{void load();},[endpoint]);
 async function sign(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,role,code,accept})});const d=await r.json();if(!r.ok)throw Error(d.error);setCode('');await load();}catch(e){setError(e instanceof Error?e.message:'Impossible de confirmer.');}finally{setBusy(false);}}
 return <main className="min-h-screen bg-slate-50 p-4 sm:p-8 text-slate-900"><section className="max-w-xl mx-auto rounded-2xl bg-white border border-slate-200 shadow-sm p-5 sm:p-8 space-y-5">
 <p className="text-sm font-semibold text-blue-700">FacturaPro • Acceptation de devis</p>
 {loading?<p>Chargement…</p>:!info?<p role="alert">{error}</p>:<>
 <div><h1 className="text-2xl font-bold">{info.company}</h1><p className="text-slate-600 mt-1">Devis {info.number}</p></div>
 <a className="block rounded-lg bg-blue-700 text-white text-center py-3 font-semibold" href={endpoint+'/pdf'} target="_blank" rel="noreferrer">{info.signed?'Télécharger le devis accepté':'Consulter ou télécharger le devis PDF'}</a>
 {info.hasCgv&&<a className="block underline text-blue-700" href={endpoint+'/cgv'} target="_blank" rel="noreferrer">Lire les conditions générales associées</a>}
 {info.signed?<div className="space-y-3"><h2 className="text-lg font-bold text-green-700">Devis accepté</h2><p>Accord enregistré au nom de {info.signerName}. Téléchargez et conservez les documents : ce lien reste accessible pendant 30 jours après l’accord.</p><a className="underline text-blue-700" href={endpoint+'/receipt'}>Télécharger la preuve d’acceptation</a><a className="block underline text-blue-700" href={endpoint+'/pdf?original=1'} target="_blank" rel="noreferrer">Télécharger le PDF original archivé</a></div>:<form className="space-y-4" onSubmit={sign}>
 <p className="text-sm text-slate-600">Après avoir lu les documents, renseignez votre identité et le code communiqué séparément par votre prestataire. Lien valable jusqu’au {new Date(info.expiresAt).toLocaleDateString('fr-FR')}.</p>
 <label className="block text-sm font-medium">Nom et prénom<input className="mt-1 w-full border rounded-lg p-3" autoComplete="name" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label className="block text-sm font-medium">Fonction / qualité (facultatif)<input className="mt-1 w-full border rounded-lg p-3" maxLength={120} value={role} onChange={e=>setRole(e.target.value)}/></label>
 <label className="block text-sm font-medium">Code de confirmation<input className="mt-1 w-full border rounded-lg p-3 font-mono" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" required maxLength={8} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>
 <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 size-5" required checked={accept} onChange={e=>setAccept(e.target.checked)}/><span>Je confirme avoir pris connaissance du devis et, le cas échéant, des CGV associées. Je l’accepte sans réserve et déclare être habilité à engager le client. Bon pour accord.</span></label>
 <p className="text-xs text-slate-600">Le nom déclaré, la qualité, la date et l’heure, le navigateur et la preuve du document sont conservés par le prestataire pour justifier l’accord. Ce procédé ne constitue pas une signature électronique qualifiée. Il ne vaut pas demande de commencement anticipé des travaux ni renonciation au droit de rétractation.</p>
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 <button type="submit" disabled={busy||!accept} className="w-full rounded-lg bg-green-700 text-white font-semibold py-3 disabled:opacity-50">{busy?'Enregistrement…':'Bon pour accord — accepter le devis'}</button>
 </form>}</>}
 </section></main>;
}
