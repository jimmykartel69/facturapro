import test from 'node:test';
import assert from 'node:assert/strict';
import { needsQuoteDeletionConfirmation, quoteDeletionError } from '../src/lib/quote-deletion.ts';
const quote=(status,signatureLocked=false)=>({number:'DEV-TEST',status,signatureLocked});
test('unsigned quotes can be deleted without additional text',()=>{for(const status of ['draft','sent','refused']){assert.equal(needsQuoteDeletionConfirmation(quote(status)),false);assert.equal(quoteDeletionError(quote(status),undefined),null);}});
test('pending and accepted quotes require the exact document number',()=>{for(const q of [quote('sent',true),quote('accepted',true),quote('accepted')]){assert.equal(needsQuoteDeletionConfirmation(q),true);assert.ok(quoteDeletionError(q,undefined));assert.ok(quoteDeletionError(q,'another'));assert.equal(quoteDeletionError(q,'DEV-TEST'),null);}});
test('converted quote stays protected even with correct confirmation',()=>{assert.ok(quoteDeletionError(quote('converted',true),'DEV-TEST'));});
